// Cards on their way between partners, one box per round. Only someone who can open
// the round's partner line gets in, and a card is deleted once it is added or
// dismissed, or when the round runs out.
import { DurableObject } from 'cloudflare:workers';
import { previewEdits } from '../src/lib/models/partnerView';

// The one flow both partners type in. It isn't either of theirs, so it lives here.
const SHARED = '00000000-0000-0000-0000-000000000000';
const CARD_IDLE = 6000;
const MAX_BOXES = 600;

const LIFETIME = 4 * 60 * 60 * 1000;
const HERE = 20_000;
const MAX_CARD = 60_000;
const MAX_WAITING = 40;
const ID = /^[-0-9a-f]{36}$/;

export class CardBox extends DurableObject {
	async fingerprint(token) {
		const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
		return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
	}

	// The main site's partner line only greets partner-code holders, and tells them
	// which seat is theirs. Asking it is how we know who this is.
	async greet(code, token, origin) {
		const res = await this.env.MAIN.fetch(
			new Request(`${origin}/api/round/live?code=${code}`, {
				headers: { upgrade: 'websocket', origin }
			})
		);
		const ws = res.webSocket;
		if (!ws) return null;
		ws.accept();
		return new Promise((done) => {
			const finish = (id) => {
				clearTimeout(timer);
				try {
					ws.close(1000);
				} catch {}
				done(id);
			};
			const timer = setTimeout(() => finish(null), 5000);
			ws.addEventListener('message', (e) => {
				try {
					const m = JSON.parse(e.data);
					if (m.t === 'ready') finish(m.self ?? null);
				} catch {}
			});
			ws.addEventListener('close', () => finish(null));
			ws.send(JSON.stringify({ t: 'hello', token, lock: 1 }));
		});
	}

	async who(code, token, origin) {
		const key = `member:${await this.fingerprint(token)}`;
		const kept = await this.ctx.storage.get(key);
		if (kept && kept.until > Date.now()) return kept.id;
		const id = await this.greet(code, token, origin);
		if (!id) {
			await this.ctx.storage.delete(key);
			return null;
		}
		if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + LIFETIME);
		await this.ctx.storage.put(key, { id, until: Date.now() + 10 * 60_000 });
		return id;
	}

	async handle(code, token, origin, data) {
		const me = await this.who(code, token, origin);
		if (!me) return { status: 401, error: 'A partner code is required.' };
		const store = this.ctx.storage;
		const now = Date.now();
		const seen = await store.get(`seen:${me}`);
		if (!seen || now - seen > 5000) await store.put(`seen:${me}`, now);

		if (data.action === 'send') {
			const { to, cards } = data;
			if (!ID.test(to) || to === me || !Array.isArray(cards) || !cards.length || cards.length > 20)
				return { status: 400, error: 'Pick a partner and up to 20 cards.' };
			if (!(await store.get(`seen:${to}`)))
				return { status: 409, error: "Your partner hasn't opened this round in Revolution." };
			const waiting = await store.list({ prefix: `card:${to}:` });
			if (waiting.size + cards.length > MAX_WAITING)
				return { status: 409, error: 'Too many cards are waiting for your partner.' };
			const entries = {};
			// one millisecond apart, so they arrive in the order they were ticked
			for (const [n, card] of cards.entries()) {
				const clean = tidy(card);
				if (!clean) return { status: 400, error: 'That card is too long to send.' };
				const cid = crypto.randomUUID();
				const name = String(data.name ?? '').slice(0, 40) || 'Your partner';
				entries[`card:${to}:${cid}`] = { ...clean, cid, from: me, name, at: now + n };
				entries[`sent:${me}:${cid}`] = { cid, to, key: clean.key, state: 'sent', at: now };
			}
			await store.put(entries);
			this.poke(to);
		} else if (data.action === 'outline') {
			// the headings of my speech, so a partner can say where a card goes
			await store.put(
				`outline:${me}`,
				(Array.isArray(data.lines) ? data.lines : []).slice(0, 200).map((l) => ({
					id: String(l?.id ?? '').slice(0, 40),
					kind: ['answer', 'card', 'line'].includes(l?.kind) ? l.kind : 'line',
					label: String(l?.label ?? '').slice(0, 100)
				}))
			);
		} else if (data.action === 'speech') {
			if (!ID.test(data.of)) return { status: 400, error: 'Pick a partner.' };
			return { me, lines: (await store.get(`outline:${data.of}`)) ?? null };
		} else if (data.action === 'done') {
			const key = `card:${me}:${data.cid}`;
			const card = await store.get(key);
			if (card) {
				const receipt = `sent:${card.from}:${card.cid}`;
				const sent = await store.get(receipt);
				if (sent) await store.put(receipt, { ...sent, state: data.added ? 'added' : 'dismissed' });
				await store.delete(key);
				this.poke(card.from);
			}
		} else if (data.action === 'shared-start') {
			// the first one to start it wins; the other gets that one
			if (!(await store.get('shared'))) {
				const columns = (Array.isArray(data.columns) ? data.columns : [])
					.slice(0, 16)
					.map((c) => String(c).slice(0, 40));
				if (!columns.length) return { status: 400, error: 'Pick a side first.' };
				const board = {
					id: crypto.randomUUID(),
					title: String(data.title ?? 'Shared').slice(0, 96),
					invert: !!data.invert,
					columns,
					boxes: [{ id: crypto.randomUUID(), d: 1, t: '' }]
				};
				await store.put('shared', { board, oids: [], v: 1 });
				this.pokeOthers(me);
			}
		} else if (data.action === 'shared-edit') {
			const edit = cleanEdit(data.edit);
			const held = await store.get('shared');
			if (!edit || !held) return { status: 400, error: 'That change did not fit the shared flow.' };
			// said again after a dropped reply: once is enough
			if (!held.oids.includes(edit.oid)) {
				if (edit.k === 'add' && held.board.boxes.length >= MAX_BOXES)
					return { status: 409, error: 'The shared flow is full.' };
				const board = previewEdits(held.board, [edit]);
				if (JSON.stringify(board).length > 500_000)
					return { status: 409, error: 'The shared flow is full.' };
				await store.put('shared', { board, oids: [...held.oids, edit.oid].slice(-300), v: held.v + 1 });
				this.pokeOthers(me);
			}
		} else if (data.action !== 'poll') return { status: 400, error: 'Unknown action.' };

		const inbox = [...(await store.list({ prefix: `card:${me}:` })).values()].sort(
			(a, b) => a.at - b.at
		);
		const sent = [...(await store.list({ prefix: `sent:${me}:` })).values()].sort(
			(a, b) => a.at - b.at
		);
		const here = [...(await store.list({ prefix: 'seen:' }))]
			.filter(([key, at]) => key !== `seen:${me}` && now - at < HERE)
			.map(([key]) => key.slice(5));
		const kept = await store.get('shared');
		// only sent when they don't have it yet
		const shared = kept && kept.v !== data.sharedV ? { board: kept.board, v: kept.v } : undefined;
		return { me, inbox, sent, here, shared };
	}

	// A line that only ever says "look now", so a card shows up as it's sent instead
	// of at the next poll. Cards themselves still travel by the checked POST above.
	async fetch(request) {
		const url = new URL(request.url);
		const [client, server] = Object.values(new WebSocketPair());
		this.ctx.acceptWebSocket(server);
		server.serializeAttachment({ code: url.searchParams.get('code'), origin: url.origin });
		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(ws, message) {
		const held = ws.deserializeAttachment();
		if (typeof message !== 'string' || message.length > 30_000) return ws.close(1009);
		if (!held.id) {
			if (message.length > 200) return ws.close(1009);
			const id = await this.who(held.code, message, held.origin);
			if (!id) return ws.close(1008, 'A partner code is required.');
			ws.serializeAttachment({ ...held, id });
			this.say(ws, { t: 'ready', self: id });
			for (const { seat } of this.seats()) {
				const card = seat.card;
				if (card && card.until > Date.now())
					this.say(ws, { t: 'cardBusy', owner: SHARED, box: card.box, from: seat.id, name: seat.name, ms: card.until - Date.now() });
			}
			return;
		}
		let m;
		try {
			m = JSON.parse(message);
		} catch {
			return ws.close(1003);
		}
		this.cardMessage(ws, held, m);
	}

	// One person per card, and their words as they type. Nothing here is a save.
	cardMessage(ws, who, m) {
		if (m?.owner !== SHARED || typeof m.box !== 'string' || !/^[\w-]{1,64}$/.test(m.box)) return;
		const { box } = m;
		if (m.t === 'cardFree') {
			if (who.card?.box === box) this.clearCard(ws, who);
			return;
		}
		if (m.t !== 'cardClaim' && m.t !== 'cardText') return;
		const held = this.seats().find(({ seat }) => seat.card?.box === box && seat.card.until > Date.now());
		if (held && held.socket !== ws)
			return this.say(ws, { t: 'cardDenied', owner: SHARED, box, from: held.seat.id, name: held.seat.name,
				ms: Math.max(0, held.seat.card.until - Date.now()) });
		const text = (v) => typeof v === 'string' && v.length <= 4000;
		if (m.t === 'cardText' && (!held || !text(m.text) || !text(m.was)))
			return this.say(ws, { t: 'cardExpired', owner: SHARED, box });
		if (who.card && who.card.box !== box) this.clearCard(ws, who);
		const name = String(m.name ?? who.name ?? '').slice(0, 30) || 'Your partner';
		const next = { ...who, name, card: { box, until: Date.now() + CARD_IDLE } };
		ws.serializeAttachment(next);
		const ref = { owner: SHARED, box, from: who.id, name, ms: CARD_IDLE };
		for (const { socket } of this.seats())
			if (socket !== ws)
				this.say(socket, m.t === 'cardText' ? { t: 'cardText', ...ref, text: m.text, was: m.was } : { t: 'cardBusy', ...ref });
		this.say(ws, { t: 'cardHeld', owner: SHARED, box });
	}

	seats() {
		return this.ctx.getWebSockets().flatMap((socket) => {
			const seat = socket.deserializeAttachment();
			return seat?.id ? [{ socket, seat }] : [];
		});
	}

	say(ws, message) {
		try {
			ws.send(JSON.stringify(message));
		} catch {}
	}

	clearCard(ws, who) {
		if (!who.card) return;
		const { box, until } = who.card;
		const { card, ...rest } = who;
		ws.serializeAttachment(rest);
		if (until > Date.now())
			for (const { socket } of this.seats())
				if (socket !== ws) this.say(socket, { t: 'cardFree', owner: SHARED, box, from: who.id });
	}

	webSocketClose(ws) {
		const who = ws.deserializeAttachment();
		if (who?.id) this.clearCard(ws, who);
		try {
			ws.close(1000);
		} catch {}
	}

	webSocketError(ws) {
		this.webSocketClose(ws);
	}

	pokeOthers(me) {
		for (const { socket, seat } of this.seats())
			if (seat.id !== me)
				try {
					socket.send('look');
				} catch {}
	}

	poke(id) {
		for (const ws of this.ctx.getWebSockets()) {
			if (ws.deserializeAttachment()?.id !== id) continue;
			try {
				ws.send('look');
			} catch {}
		}
	}

	async alarm() {
		await this.ctx.storage.deleteAll();
	}
}

// Only the fields a card has, each the right kind, and not too big.
function tidy(card) {
	const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
	const runs = (list) =>
		(Array.isArray(list) ? list : []).map((r) => {
			const out = { t: text(r?.t, MAX_CARD) };
			for (const mark of ['h', 'u', 'b']) if (r?.[mark]) out[mark] = 1;
			return out;
		});
	if (!card || typeof card !== 'object') return null;
	const d = card.doc;
	const clean = {
		key: text(card.key, 300),
		text: text(card.text, MAX_CARD),
		under: text(card.under, 600),
		ready: !!card.ready,
		// where the sender wants it: under which of their partner's lines
		after: typeof card.after === 'string' ? card.after.slice(0, 40) : null,
		afterLabel: text(card.afterLabel, 100),
		batch: text(card.batch, 40),
		n: Number.isInteger(card.n) ? card.n : 0,
		doc: d
			? {
					tag: text(d.tag, 2000),
					short: text(d.short, 300),
					read: text(d.read, MAX_CARD),
					analytic: typeof d.analytic === 'string' ? d.analytic.slice(0, MAX_CARD) : null,
					cite: runs(d.cite),
					body: (Array.isArray(d.body) ? d.body : []).map(runs)
			  }
			: undefined
	};
	return JSON.stringify(clean).length > MAX_CARD ? null : clean;
}

// Only the changes the shared flow takes so far: typing, adding, crossing, notes.
function cleanEdit(e) {
	const uuid = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);
	const text = (v, max = 4000) => typeof v === 'string' && v.length <= max;
	if (!e || !uuid(e.oid) || !uuid(e.id)) return null;
	const { oid, k, id } = e;
	if (k === 'set' && text(e.was) && text(e.t)) return { oid, k, id, was: e.was, t: e.t };
	if (k === 'cross' && typeof e.v === 'boolean') return { oid, k, id, v: e.v };
	if (k === 'note' && text(e.was) && text(e.t, 1000)) return { oid, k, id, was: e.was, t: e.t };
	if (k === 'add' && uuid(e.parent))
		return { oid, k, id, parent: e.parent, after: uuid(e.after) ? e.after : undefined };
	return null;
}
