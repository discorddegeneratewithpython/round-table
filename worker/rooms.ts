// One Durable Object per round. Cloudflare runs each object single-threaded and
// holds other requests while storage is in flight, so simultaneous writes cannot
// overwrite each other. An alarm deletes the room when it expires.
// The object named "lobby" only counts open rooms.
import { DurableObject } from 'cloudflare:workers';
import type { Doc, Failure, Joined, Member, State, View } from '../src/lib/server/rounds';

type Meta = { expires: number; teamCode: string; version: number };

const gone = (): Failure => ({ error: 'Room not found or expired.', status: 410 });
const denied = (): Failure => ({ error: 'Room expired or access is invalid.', status: 401 });

export class RoomObject extends DurableObject {
	// Each speech and each member has its own key, which keeps every value well
	// under the per-value storage limit.
	private async meta() {
		const meta = await this.ctx.storage.get<Meta>('meta');
		return meta && meta.expires > Date.now() ? meta : undefined;
	}

	private member(token: string) {
		return this.ctx.storage.get<Member>(`member:${token}`);
	}

	private async bump(meta: Meta) {
		meta.version++;
		await this.ctx.storage.put('meta', meta);
	}

	private async state(meta: Meta, token: string, me: Member): Promise<State> {
		const docs = await this.ctx.storage.list<Doc & { order: number }>({ prefix: 'doc:' });
		const members = me.team
			? await this.ctx.storage.list<Member>({ prefix: 'member:' })
			: new Map<string, Member>();
		return {
			version: String(meta.version),
			docs: [...docs.values()]
				.sort((a, b) => a.order - b.order)
				.map(({ id, author, name, text }) => ({ id, author, name, text })),
			partners: [...members]
				.filter(([key, m]) => m.team && key !== `member:${token}` && m.flow !== null)
				.map(([, { id, name, flow, boards, updated }]) => ({ id, name, flow, boards, updated }))
		};
	}

	async reserve(code: string, expires: number) {
		const open = await this.ctx.storage.list<number>({ prefix: 'room:' });
		const old = [...open].filter(([, until]) => until <= Date.now()).map(([key]) => key);
		for (const key of old) await this.ctx.storage.delete(key);
		if (open.size - old.length >= 80) return false;
		await this.ctx.storage.put(`room:${code}`, expires);
		return true;
	}

	async create(expires: number, teamCode: string, token: string, name: string): Promise<Joined> {
		const meta: Meta = { expires, teamCode, version: 1 };
		const me: Member = { id: crypto.randomUUID(), name, team: true, flow: null, updated: 0 };
		await this.ctx.storage.put({ meta, [`member:${token}`]: me });
		await this.ctx.storage.setAlarm(expires);
		return { teamCode, ...(await this.state(meta, token, me)) };
	}

	async join(token: string, name: string, teamCode: string): Promise<Joined | Failure> {
		const meta = await this.meta();
		if (!meta) return gone();
		const members = await this.ctx.storage.list({ prefix: 'member:' });
		if (members.size >= 12) return { error: 'Room is full.', status: 409 };
		if (teamCode && teamCode !== meta.teamCode)
			return { error: 'The partner code is incorrect.', status: 401 };
		const me: Member = { id: crypto.randomUUID(), name, team: teamCode === meta.teamCode, flow: null, updated: 0 };
		await this.ctx.storage.put(`member:${token}`, me);
		await this.bump(meta);
		return { teamCode: me.team ? meta.teamCode : '', ...(await this.state(meta, token, me)) };
	}

	async view(token: string, version: string): Promise<View | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		if (version === String(meta.version)) return { unchanged: true };
		return this.state(meta, token, me);
	}

	async drop(token: string, id: string, name: string, text: string): Promise<State | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		const docs = await this.ctx.storage.list({ prefix: 'doc:' });
		if (docs.size >= 16) return { error: 'This room already has 16 documents.', status: 400 };
		await this.ctx.storage.put(`doc:${id}`, { id, name, text, author: me.name, order: meta.version });
		await this.bump(meta);
		return this.state(meta, token, me);
	}

	async snapshot(token: string, flow: unknown, boards: unknown): Promise<State | Failure> {
		const meta = await this.meta();
		const me = meta && (await this.member(token));
		if (!meta || !me) return denied();
		if (!me.team) return { error: 'A partner code is required.', status: 401 };
		me.flow = flow;
		me.boards = boards;
		me.updated = Date.now();
		await this.ctx.storage.put(`member:${token}`, me);
		await this.bump(meta);
		return this.state(meta, token, me);
	}

	async leave(token: string): Promise<{ ok: true } | Failure> {
		const meta = await this.meta();
		if (!meta || !(await this.member(token))) return denied();
		await this.ctx.storage.delete(`member:${token}`);
		await this.bump(meta);
		return { ok: true };
	}

	async alarm() {
		await this.ctx.storage.deleteAll();
	}
}
