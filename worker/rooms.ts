// One Durable Object per round. Cloudflare runs each object single-threaded and
// holds other requests while storage is in flight, so simultaneous writes cannot
// overwrite each other. An alarm deletes the room when it expires.
// The object named "lobby" only counts open rooms.
import { DurableObject } from 'cloudflare:workers';
import {
	MAX_ROOM_FILES,
	validBoards,
	validNote,
	type Have,
	type Doc,
	type Failure,
	type Joined,
	type Member,
	type Peer,
	type State,
	type Upload,
	type View,
	type Creator
} from '../src/lib/server/rounds';
import { diff, patched, type Patch } from '../src/lib/models/delta';
import { merge } from '../src/lib/models/merge';

// Storage values are capped at 2 MB, so original files are kept in pieces.
const CHUNK = 1_000_000;

const CARD_IDLE = 6000;
type CardClaim = { owner: string; box: string; until: number };
type LineSeat = { id: string; name: string; preview?: boolean; lock?: boolean; card?: CardClaim };

type Meta = {
	expires: number;
	teamCode: string;
	version: number;
	present?: string;
	// last time anyone typed, dropped a speech or joined
	active?: number;
};

// A partner drops off the list after 2 quiet minutes. After 15, their seat no longer
// counts toward the 12. Coming back just works.
const HIDE_AFTER = 120_000;
const FREE_AFTER = 900_000;
// A round where nobody types, drops a speech or joins for this long ends itself.
const IDLE_AFTER = 600_000;
// Limits on new rounds. The address limit is loose because a whole school can share one.
const PER_DEVICE = { max: 5, within: 600_000 };
const PER_ADDRESS = { max: 30, within: 3_600_000 };

const gone = (): Failure => ({ error: 'Room not found or expired.', status: 410 });
const denied = (): Failure => ({ error: 'Room expired or access is invalid.', status: 401 });

export class RoomObject extends DurableObject {
	// Cursors live in memory only: they're stale in seconds and not worth a write.
	private cursors = new Map<string, Peer & { when: number }>();

	private cursorsFor(me: Member, at: string): Peer[] {
		if (!me.team || !me.id) return [];
		const now = Date.now();
		if (at) this.cursors.set(me.id, { id: me.id, name: me.name, at, when: now });
		else this.cursors.delete(me.id);
		return [...this.cursors.values()]
			.filter((c) => c.id !== me.id && now - c.when < 8000)
			.map(({ id, name, at }) => ({ id, name, at }));
	}

	// The open line partners type over. The token comes in the first message, not the address.
	async fetch(): Promise<Response> {
		if (!(await this.meta())) return new Response(null, { status: 410 });
		if (this.ctx.getWebSockets().length >= 40) return new Response(null, { status: 429 });
		const [client, server] = Object.values(new WebSocketPair());
		this.ctx.acceptWebSocket(server);
		this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
		return new Response(null, { status: 101, webSocket: client });
	}

	private send(ws: WebSocket, message: object | string) {
		try {
			ws.send(typeof message === 'string' ? message : JSON.stringify(message));
		} catch {
			// Already gone.
		}
	}

	// Everyone on the line who has shown a partner code.
	private tell(message: object, not?: WebSocket) {
		const wire = JSON.stringify(message);
		for (const ws of this.ctx.getWebSockets())
			if (ws !== not && ws.deserializeAttachment()) this.send(ws, wire);
	}

	private lines() {
		return this.ctx.getWebSockets().flatMap((socket) => {
			const seat = socket.deserializeAttachment() as LineSeat | null;
			return seat?.lock ? [{ socket, seat }] : [];
		});
	}

	private cardWire(ws: WebSocket, message: object) {
		const wire = JSON.stringify(message);
		for (const { socket } of this.lines()) if (socket !== ws) this.send(socket, wire);
	}

	private clearCard(ws: WebSocket, who: LineSeat) {
		if (!who.card) return;
		const { owner, box, until } = who.card;
		delete who.card;
		ws.serializeAttachment(who);
		if (until > Date.now()) this.cardWire(ws, { t: 'cardFree', owner, box, from: who.id });
	}

	private cardMessage(ws: WebSocket, who: LineSeat, m: Record<string, unknown>) {
		if (!who.lock || !m.box || typeof m.box !== 'string' || typeof m.owner !== 'string' || !/^[-0-9a-f]{36}$/.test(m.owner)) return;
		const { owner, box } = m;
		const ref = { owner, box, from: who.id, name: who.name };
		const mine = who.card?.owner === owner && who.card.box === box;
		if (m.t === 'cardFree') {
			if (mine) this.clearCard(ws, who);
			return;
		}
		const lines = this.lines();
		if (m.t === 'cardClaim' && !lines.some(({ seat }) => seat.id === owner))
			return this.send(ws, { t: 'cardLegacy', owner, box });
		// Attachments survive worker hibernation; an expired socket cannot renew a lease with text.
		const held = lines.find(({ seat }) => seat.card?.owner === owner && seat.card.box === box && seat.card.until > Date.now());
		if (held && held.socket !== ws)
			return this.send(ws, { t: 'cardDenied', owner, box, from: held.seat.id, name: held.seat.name,
				ms: Math.max(0, held.seat.card!.until - Date.now()) });
		if (m.t === 'cardText') {
			if (!held || held.socket !== ws || typeof m.text !== 'string' || m.text.length > 4000 ||
				typeof m.was !== 'string' || m.was.length > 4000) return this.send(ws, { t: 'cardExpired', owner, box });
		} else if (!mine) this.clearCard(ws, who);
		ws.serializeAttachment({ ...who, card: { owner, box, until: Date.now() + CARD_IDLE } });
		// A display update, not a save. The existing outbox remains authoritative.
		this.cardWire(ws, m.t === 'cardText'
			? { t: 'cardText', ...ref, ms: CARD_IDLE, text: m.text, was: m.was }
			: { t: 'cardBusy', ...ref, ms: CARD_IDLE });
		this.send(ws, { t: 'cardHeld', owner, box });
	}

	// Stops one seat from flooding the others. Memory only.
	private pace = new WeakMap<WebSocket, { since: number; count: number }>();

	async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
		if (typeof data !== 'string' || data.length > 30_000) return ws.close(1009);
		const rate = this.pace.get(ws) ?? { since: Date.now(), count: 0 };
		if (Date.now() - rate.since >= 1000) Object.assign(rate, { since: Date.now(), count: 0 });
		this.pace.set(ws, rate);
		if (++rate.count > 80) return;
		let m;
		try {
			m = JSON.parse(data);
		} catch {
			return ws.close(1003);
		}
		const who = ws.deserializeAttachment() as LineSeat | null;
		if (!who) {
			const meta = await this.meta();
			const me = meta && typeof m?.token === 'string' && (await this.member(m.token));
			if (!me || !me.team || !me.id || m.t !== 'hello') return ws.close(4001);
			const preview = m.preview === 1;
			const lock = m.lock === 1;
			ws.serializeAttachment({ id: me.id, name: me.name, preview, lock });
			this.send(ws, { t: 'ready', preview, ...(lock ? { lock, self: me.id } : {}) });
			if (lock) for (const { seat } of this.lines()) {
				const card = seat.card;
				if (card && card.until > Date.now()) this.send(ws, { t: 'cardBusy', owner: card.owner,
					box: card.box, from: seat.id, name: seat.name, ms: card.until - Date.now() });
			}
			return;
		}
		if (typeof m?.box !== 'string' || !/^[\w-]{0,64}$/.test(m.box)) return;
		if (m.t === 'draft' || m.t === 'text' || m.t === 'cardText') {
			const meta = await this.meta();
			if (meta) await this.touch(meta);
		}
		if (['cardClaim', 'cardFree', 'cardText'].includes(m.t)) return this.cardMessage(ws, who, m);
		const from = { from: who.id, name: who.name, box: m.box };
		if (m.t === 'draft') {
			// A draft is a short, disposable hint, not an edit. Relay only to the
			// named partner's compatible, authenticated sockets in this room.
			if (
				!who.preview ||
				!m.box ||
				typeof m.to !== 'string' ||
				m.to === who.id ||
				!/^[-0-9a-f]{36}$/.test(m.to) ||
				typeof m.text !== 'string' ||
				m.text.length > 160 ||
				typeof m.cut !== 'boolean'
			)
				return;
			const wire = JSON.stringify({ t: 'draft', ...from, text: m.text, cut: m.cut });
			for (const target of this.ctx.getWebSockets()) {
				const seat = target.deserializeAttachment();
				if (seat?.preview && seat.id === m.to) this.send(target, wire);
			}
			return;
		}
		if (m.t === 'at') this.tell({ t: 'at', ...from }, ws);
		else if (m.t === 'text' && m.box && typeof m.text === 'string' && m.text.length <= 4000)
			this.tell({ t: 'text', ...from, text: m.text }, ws);
	}

	webSocketClose(ws: WebSocket) {
		this.hangUp(ws);
	}

	webSocketError(ws: WebSocket) {
		this.hangUp(ws);
	}

	private hangUp(ws: WebSocket) {
		const who = ws.deserializeAttachment() as LineSeat | null;
		if (who) {
			this.clearCard(ws, who);
			this.tell({ t: 'at', from: who.id, name: who.name, box: '' }, ws);
		}
		try {
			ws.close(1000);
		} catch {
			// Already closed.
		}
	}

	private after(name: 'SEAT_HIDE_MS' | 'SEAT_FREE_MS' | 'IDLE_MS', normal: number) {
		return Number((this.env as Record<string, string>)[name]) || normal;
	}

	// Notes that this seat is here, and tells partners when someone arrives or goes quiet.
	private async attend(meta: Meta, token: string, me: Member) {
		if (
			Date.now() - (me.seen ?? 0) >
			Math.min(30_000, this.after('SEAT_HIDE_MS', HIDE_AFTER) / 3)
		) {
			me.seen = Date.now();
			await this.ctx.storage.put(`member:${token}`, me);
		}
		if (!me.team) return;
		const members = await this.ctx.storage.list<Member>({ prefix: 'member:' });
		const present = [...members.values()]
			.filter((m) => m.team && this.here(m))
			.map((m) => m.id)
			.join();
		if (present !== meta.present) {
			meta.present = present;
			await this.bump(meta);
		}
	}

	private here(m: Member) {
		return Date.now() - (m.seen ?? Date.now()) < this.after('SEAT_HIDE_MS', HIDE_AFTER);
	}

	// Each speech and each member has its own key, which keeps every value well
	// under the per-value storage limit.
	private async meta() {
		const meta = await this.ctx.storage.get<Meta>('meta');
		const now = Date.now();
		return meta && meta.expires > now && now - (meta.active ?? now) < this.idle() ? meta : undefined;
	}

	private idle() {
		return this.after('IDLE_MS', IDLE_AFTER);
	}

	// Writes at most every half minute, however fast someone types.
	private async touch(meta: Meta) {
		const now = Date.now();
		if (now - (meta.active ?? 0) < Math.min(30_000, this.idle() / 4)) return;
		meta.active = now;
		await this.ctx.storage.put('meta', meta);
	}

	private async close() {
		for (const ws of this.ctx.getWebSockets()) ws.close(1000);
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.deleteAll();
	}

	private member(token: string) {
		return this.ctx.storage.get<Member>(`member:${token}`);
	}

	private async bump(meta: Meta) {
		meta.version++;
		await this.ctx.storage.put('meta', meta);
		// Nobody has to wait for their next check to hear about it.
		this.tell({ t: 'changed', v: meta.version });
	}

	private async state(meta: Meta, token: string, me: Member, have?: Have): Promise<State> {
		const revs = new Map(have?.partners.split(',').map((p) => p.split(':') as [string, string]));
		const held = new Set(have?.docs.split(','));
		// Whole copies for apps that don't say what they hold, as before.
		const copy = (m: Member) => {
			if (!have) return { flow: m.flow, boards: m.boards };
			const theirs = revs.get(m.id ?? '');
			const rev = m.rev ?? 0;
			const none = { flow: undefined, rev };
			if (theirs === String(rev)) return { ...none, same: true };
			if (m.last && theirs === String(m.last.from)) return { ...none, ...m.last };
			return { flow: m.flow, boards: m.boards, rev };
		};
		const docs = await this.ctx.storage.list<Doc & { order: number }>({ prefix: 'doc:' });
		const members = me.team
			? await this.ctx.storage.list<Member>({ prefix: 'member:' })
			: new Map<string, Member>();
		// Keys sort by room version, so changes come back in the order they were made.
		const waiting = me.team
			? await this.ctx.storage.list<{ oid: string }>({ prefix: 'edit:' })
			: new Map<string, { oid: string }>();
		const editsFor = (id?: string) =>
			[...waiting].filter(([key]) => key.startsWith(`edit:${id}:`)).map(([, edit]) => edit);
		return {
			edits: editsFor(me.id),
			// Only partners get the team's notes page.
			...(me.team ? { notes: (await this.ctx.storage.get<string>('notes')) ?? '' } : {}),
			version: String(meta.version),
			docs: [...docs.values()]
				.sort((a, b) => a.order - b.order)
				.map(({ id, author, name, text, file }) => ({
					id,
					author,
					name,
					// A shared speech never changes, so it only needs to travel once.
					text: held.has(id) ? '' : text,
					file
				})),
			partners: [...members]
				.filter(
					([key, m]) => m.team && key !== `member:${token}` && m.flow !== null && this.here(m)
				)
				.map(([, m]) => ({
					id: m.id,
					name: m.name,
					updated: m.updated,
					edits: editsFor(m.id),
					...copy(m)
				})),
			...(have ? { mine: me.rev ?? 0 } : {})
		};
	}

	// The lobby only keeps an expiring lookup for the beta's partner-code-only join.
	// Normal joins still validate the actual partner code inside the selected room.
	async rememberInvite(index: string, code: string, expires: number) {
		const previous = await this.ctx.storage.get<{ code: string; expires: number }>(`invite:${index}`);
		const now = Date.now();
		if (previous && previous.expires > now) return;
		const invites = await this.ctx.storage.list<{ expires: number }>({ prefix: 'invite:' });
		for (const [key, entry] of invites) if (entry.expires <= now) await this.ctx.storage.delete(key);
		await this.ctx.storage.put(`invite:${index}`, { code, expires });
	}

	async findInvite(index: string) {
		const key = `invite:${index}`;
		const entry = await this.ctx.storage.get<{ code: string; expires: number }>(key);
		if (entry && entry.expires > Date.now()) return entry.code;
		if (entry) await this.ctx.storage.delete(key);
	}

	async inviteUntil(token: string, teamCode: string) {
		const meta = await this.meta();
		const me = meta && await this.member(token);
		return me?.team && meta?.teamCode === teamCode ? meta.expires : undefined;
	}

	async reserve(code: string, expires: number, who: Creator = {}): Promise<'ok' | 'full' | 'slow'> {
		const now = Date.now();
		const rates = await this.ctx.storage.list<number[]>({ prefix: 'rate:' });
		for (const [key, times] of rates)
			if (times.every((t) => now - t >= PER_ADDRESS.within)) await this.ctx.storage.delete(key);
		const counted: [string, number[]][] = [];
		for (const [value, limit] of [
			[who.device && `device:${who.device}`, PER_DEVICE],
			[who.ip && `ip:${who.ip}`, PER_ADDRESS]
		] as const) {
			if (!value) continue;
			const key = `rate:${value}`;
			const recent = (rates.get(key) ?? []).filter((t) => now - t < limit.within);
			if (recent.length >= limit.max) return 'slow';
			counted.push([key, [...recent, now]]);
		}
		const open = await this.ctx.storage.list<number>({ prefix: 'room:' });
		const old = [...open].filter(([, until]) => until <= Date.now()).map(([key]) => key);
		for (const key of old) await this.ctx.storage.delete(key);
		if (open.size - old.length >= 200) return 'full';
		await this.ctx.storage.put(`room:${code}`, expires);
		for (const [key, times] of counted) await this.ctx.storage.put(key, times);
		return 'ok';
	}

	async create(expires: number, teamCode: string, token: string, name: string): Promise<Joined> {
		const meta: Meta = { expires, teamCode, version: 1, active: Date.now() };
		const me: Member = {
			id: crypto.randomUUID(),
			name,
			team: true,
			flow: null,
			updated: 0,
			seen: Date.now()
		};
		meta.present = me.id;
		await this.ctx.storage.put({ meta, [`member:${token}`]: me });
		await this.ctx.storage.setAlarm(Math.min(expires, Date.now() + this.idle()));
		return { teamCode, ...(await this.state(meta, token, me)) };
	}

	async join(token: string, name: string, teamCode: string): Promise<Joined | Failure> {
		const meta = await this.meta();
		if (!meta) return gone();
		const members = await this.ctx.storage.list<Member>({ prefix: 'member:' });
		const free = this.after('SEAT_FREE_MS', FREE_AFTER);
		const gone_ = [...members].filter(([, m]) => Date.now() - (m.seen ?? Date.now()) >= free);
		// Old records are only cleared once there are far too many of them.
		if (members.size >= 40) for (const [key] of gone_) await this.ctx.storage.delete(key);
		if (members.size - gone_.length >= 12) return { error: 'Room is full.', status: 409 };
		if (teamCode && teamCode !== meta.teamCode)
			return { error: 'The partner code is incorrect.', status: 401 };
		const me: Member = {
			id: crypto.randomUUID(),
			name,
			team: teamCode === meta.teamCode,
			flow: null,
			updated: 0,
			seen: Date.now()
		};
		await this.ctx.storage.put(`member:${token}`, me);
		meta.active = Date.now();
		await this.bump(meta);
		return { teamCode: me.team ? meta.teamCode : '', ...(await this.state(meta, token, me)) };
	}

	async view(token: string, version: string, at = '', have?: Have, typed = false): Promise<View | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		await this.attend(meta, token, me);
		if (typed) await this.touch(meta);
		const cursors = this.cursorsFor(me, at);
		if (version === String(meta.version))
			return cursors.length ? { unchanged: true, at: cursors } : { unchanged: true };
		return { ...(await this.state(meta, token, me, have)), at: cursors };
	}

	async drop(
		token: string,
		id: string,
		name: string,
		text: string,
		file?: Upload
	): Promise<State | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		const docs = await this.ctx.storage.list<Doc>({ prefix: 'doc:' });
		if (docs.size >= 16) return { error: 'This room already has 16 documents.', status: 400 };
		const used = [...docs.values()].reduce((sum, doc) => sum + (doc.file?.size ?? 0), 0);
		if (file && used + file.bytes.byteLength > MAX_ROOM_FILES)
			return {
				error:
					"This round is out of file space (25 MB). Tap 'or drop text', remove the file and share the words.",
				status: 400
			};
		const entries: Record<string, unknown> = {
			[`doc:${id}`]: {
				id,
				name,
				text,
				author: me.name,
				order: meta.version,
				file: file && { name: file.name, size: file.bytes.byteLength }
			}
		};
		// slice copies, so each piece stores only its own bytes.
		for (let i = 0; file && i * CHUNK < file.bytes.byteLength; i++)
			entries[`blob:${id}:${i}`] = file.bytes.slice(i * CHUNK, (i + 1) * CHUNK);
		// One put, so a speech and its file are saved together or not at all.
		await this.ctx.storage.put(entries);
		meta.active = Date.now();
		await this.bump(meta);
		return this.state(meta, token, me);
	}

	async file(token: string, id: string): Promise<Upload | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		const doc = await this.ctx.storage.get<Doc>(`doc:${id}`);
		if (!doc?.file) return { error: 'That file is not in this round.', status: 404 };
		const bytes = new Uint8Array(doc.file.size);
		for (let i = 0; i * CHUNK < doc.file.size; i++)
			bytes.set((await this.ctx.storage.get<Uint8Array>(`blob:${id}:${i}`))!, i * CHUNK);
		return { name: doc.file.name, bytes };
	}

	async edit(token: string, to: string, edit: { oid: string }): Promise<State | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		if (!me.team) return { error: 'A partner code is required.', status: 401 };
		await this.touch(meta);
		const members = await this.ctx.storage.list<Member>({ prefix: 'member:' });
		if (![...members.values()].some((m) => m.team && m.id === to && m.id !== me.id))
			return { error: 'That partner has left.', status: 409 };
		const waiting = await this.ctx.storage.list<{ oid: string }>({ prefix: `edit:${to}:` });
		if (![...waiting.values()].some((e) => e.oid === edit.oid)) {
			if (waiting.size >= 100)
				return {
					error: 'Too many changes are waiting for your partner to open the app.',
					status: 409
				};
			await this.ctx.storage.put(`edit:${to}:${String(meta.version).padStart(9, '0')}`, edit);
			await this.bump(meta);
		}
		return this.state(meta, token, me);
	}

	async notes(token: string, base: string, text: string): Promise<State | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		if (!me.team) return { error: 'A partner code is required.', status: 401 };
		const held = (await this.ctx.storage.get<string>('notes')) ?? '';
		const next = merge(base, text, held).slice(0, 20_000);
		if (next !== held) {
			meta.active = Date.now();
			await this.ctx.storage.put('notes', next);
			await this.bump(meta);
		}
		return this.state(meta, token, me);
	}

	async snapshot(
		token: string,
		flow: unknown,
		boards: unknown,
		ack: string[] = [],
		at = '',
		have?: Have
	): Promise<State | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		if (!me.team) return { error: 'A partner code is required.', status: 401 };
		// only a changed flow counts; a partner merely confirming an edit does not
		if (JSON.stringify([me.flow, me.boards]) !== JSON.stringify([flow, boards])) await this.touch(meta);
		const rev = me.rev ?? 0;
		// Kept only while small, so a seat's record stays well under the storage limit.
		const change = me.flow && flow ? diff(me, { flow, boards }) : undefined;
		me.last =
			change && JSON.stringify(change).length < 200_000 ? { from: rev, patch: change } : undefined;
		me.rev = rev + 1;
		me.flow = flow;
		me.boards = boards;
		me.updated = Date.now();
		me.seen = Date.now();
		await this.ctx.storage.put(`member:${token}`, me);
		const waiting = await this.ctx.storage.list<{ oid: string }>({ prefix: `edit:${me.id}:` });
		for (const [key, edit] of waiting)
			if (ack.includes(edit.oid)) await this.ctx.storage.delete(key);
		await this.bump(meta);
		return { ...(await this.state(meta, token, me, have)), at: this.cursorsFor(me, at) };
	}

	async patch(
		token: string,
		base: number,
		patch: Patch,
		ack: string[] = [],
		at = '',
		have?: Have
	): Promise<State | Failure> {
		const me = (await this.meta()) && (await this.member(token));
		if (!me) return denied();
		const resend = { version: '', docs: [], partners: [], resend: true };
		if (!me.flow || (me.rev ?? 0) !== base) return resend;
		let next;
		try {
			next = patched(me, patch);
			// The same limits a whole copy has to meet.
			if (
				next.flow.length > 800 ||
				!next.flow.every(validNote) ||
				!validBoards(next.boards) ||
				JSON.stringify(next).length > 900_000
			)
				return { error: 'Invalid flow.', status: 400 };
		} catch {
			return resend;
		}
		return this.snapshot(token, next.flow, next.boards, ack, at, have);
	}

	async leave(token: string): Promise<{ ok: true } | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		const waiting = await this.ctx.storage.list({ prefix: `edit:${me.id}:` });
		for (const key of waiting.keys()) await this.ctx.storage.delete(key);
		this.cursors.delete(me.id ?? '');
		for (const ws of this.ctx.getWebSockets())
			if (ws.deserializeAttachment()?.id === me.id) ws.close(1000);
		await this.ctx.storage.delete(`member:${token}`);
		// The last one out ends the round. Seats not heard from in a while don't count.
		const left = await this.ctx.storage.list<Member>({ prefix: 'member:' });
		const free = this.after('SEAT_FREE_MS', FREE_AFTER);
		if (![...left.values()].some((m) => Date.now() - (m.seen ?? Date.now()) < free))
			await this.close();
		else await this.bump(meta);
		return { ok: true };
	}

	async alarm() {
		const meta = await this.meta();
		if (meta) {
			const next = Math.min(meta.expires, (meta.active ?? Date.now()) + this.idle());
			await this.ctx.storage.setAlarm(next);
		} else await this.close();
	}
}
