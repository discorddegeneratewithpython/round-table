import { json } from '@sveltejs/kit';
import { randomBytes, randomUUID } from 'node:crypto';
import {
	createRoom,
	readRoom,
	rounds,
	sweepRooms,
	updateRoom,
	RoomError,
	type Member,
	type Room
} from '$lib/server/rounds';
import type { RequestHandler } from './$types';

export const prerender = false;
const lifetime = 4 * 60 * 60 * 1000;
const code = () => randomBytes(10).toString('hex').toUpperCase();
const headers = { 'cache-control': 'no-store' };
const reply = (body: unknown, status = 200) => json(body, { status, headers });
const fail = (error: string, status = 400) => reply({ error }, status);
const denied = () => fail('Room expired or access is invalid.', 401);
function state(room: Room, token: string, version: string) {
	const member = room.members[token];
	return {
		version,
		docs: room.docs,
		partners: member.team
			? Object.entries(room.members)
					.filter(([t, m]) => m.team && t !== token && m.flow !== null)
					.map(([, { name, flow, updated }]) => ({ name, flow, updated }))
			: []
	};
}
const member = (room: Room, token: string) =>
	Object.hasOwn(room.members, token) ? room.members[token] : undefined;
export const GET: RequestHandler = async ({ request }) => {
	const found = await readRoom(request.headers.get('x-round-code') ?? '');
	const token = request.headers.get('x-round-token') ?? '';
	if (!found || !member(found.room, token)) return denied();
	// Skip resending speeches and flows the caller already has.
	if (request.headers.get('x-round-version') === found.etag) return reply({ unchanged: true });
	return reply(state(found.room, token, found.etag));
};
export const POST: RequestHandler = async ({ request, url }) => {
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) return fail('This request must come from the app.', 401);
	if (!request.headers.get('content-type')?.startsWith('application/json')) return fail('Expected JSON.');
	const reader = request.body?.getReader();
	if (!reader) return fail('Missing input.');
	let bytes = 0;
	const decoder = new TextDecoder();
	let payload = '';
	while (true) {
		const item = await reader.read();
		if (item.done) break;
		bytes += item.value.byteLength;
		if (bytes > 180_000) { await reader.cancel(); return fail('Input is too large.', 413); }
		payload += decoder.decode(item.value, { stream: true });
	}
	payload += decoder.decode();
	let data;
	try { data = JSON.parse(payload); } catch { return fail('Invalid JSON.'); }
	if (!data || typeof data !== 'object') return fail('Invalid input.');
	try {
		return await act(data, request.headers.get('x-round-token') ?? '');
	} catch (e) {
		if (e instanceof RoomError) return fail(e.message, e.status);
		throw e;
	}
};

async function act(data: Record<string, unknown>, token: string) {
	let key = typeof data.code === 'string' ? data.code.replace(/[\s-]/g, '').toUpperCase() : '';
	if (data.action === 'create' || data.action === 'join') {
		const name = typeof data.name === 'string' ? data.name.trim().slice(0, 30) : '';
		if (!name) return fail('Enter a display name.');
		const newToken = code() + code();
		const entry = (team: boolean): Member => ({ name, team, flow: null, updated: 0 });
		if (data.action === 'create') {
			// The cap is approximate: simultaneous creates can pass it by a few.
			if ((await rounds().list()).blobs.length >= 80 && (await sweepRooms()) >= 80)
				return fail('Room capacity reached, try later.', 503);
			key = code();
			const room: Room = {
				expires: Date.now() + lifetime,
				teamCode: code(),
				docs: [],
				members: { [newToken]: entry(true) }
			};
			const version = await createRoom(key, room);
			if (version === null) return fail('Could not create a room. Try again.', 503);
			return reply({ code: key, token: newToken, teamCode: room.teamCode, ...state(room, newToken, version) });
		}
		let team = false;
		const { room, etag } = await updateRoom(key, (room) => {
			if (Object.keys(room.members).length >= 12) throw new RoomError('Room is full.', 409);
			if (data.teamCode && data.teamCode !== room.teamCode)
				throw new RoomError('The partner code is incorrect.', 401);
			team = data.teamCode === room.teamCode;
			room.members[newToken] = entry(team);
		});
		return reply({ code: key, token: newToken, teamCode: team ? room.teamCode : '', ...state(room, newToken, etag) });
	}

	const current = await readRoom(key);
	if (!current || !member(current.room, token)) return denied();
	// Every write rechecks access against the copy it is about to replace.
	const write = (change: (room: Room, me: Member) => void) =>
		updateRoom(key, (room) => {
			const me = member(room, token);
			if (!me) throw new RoomError('Room expired or access is invalid.', 401);
			change(room, me);
		});

	if (data.action === 'leave') {
		await write((room) => delete room.members[token]);
		return reply({ ok: true });
	}
	if (data.action === 'drop') {
		const { name, text } = data;
		if (typeof name !== 'string' || !name.trim() || typeof text !== 'string' || !text.trim() || text.length > 24_000)
			return fail('Use a nonempty speech of 24,000 characters or fewer.');
		const id = randomUUID();
		const { room, etag } = await write((room, me) => {
			if (room.docs.length >= 16) throw new RoomError('This room already has 16 documents.');
			room.docs.push({ id, name: name.trim().slice(0, 100), text, author: me.name });
		});
		return reply({ ...state(room, token, etag), ownId: id });
	}
	if (data.action === 'snapshot') {
		const flow = data.flow;
		if (flow !== null && (!Array.isArray(flow) || flow.length > 800 || !flow.every(validNote)))
			return fail('Invalid flow summary.');
		const { room, etag } = await write((_, me) => {
			if (!me.team) throw new RoomError('A partner code is required.', 401);
			me.flow = flow;
			me.updated = Date.now();
		});
		return reply(state(room, token, etag));
	}
	return fail('Unknown action.');
}

function validNote(value: unknown) {
	if (!value || typeof value !== 'object') return false;
	const n = value as Record<string, unknown>;
	return typeof n.tab === 'string' && typeof n.speech === 'string' && typeof n.text === 'string' &&
		typeof n.gap === 'boolean' && Number.isInteger(n.depth) && Number(n.depth) >= 1 &&
		(n.prep === undefined || n.prep === 'extend' || n.prep === 'read' || n.prep === 'drop');
}
