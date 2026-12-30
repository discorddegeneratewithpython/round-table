import { json } from '@sveltejs/kit';
import { randomBytes, randomUUID } from 'node:crypto';
import {
	MAX_FILE,
	type Creator,
	type Have,
	type Failure,
	type RoomNamespace,
	type Upload,
	validBoards,
	validNote
} from '$lib/server/rounds';
import type { Patch } from '$lib/models/delta';
import type { RequestHandler } from './$types';

export const prerender = false;
const lifetime = 4 * 60 * 60 * 1000;
const code = () => randomBytes(10).toString('hex').toUpperCase();
// Spaces and invisible characters alone don't count as a name.
const visible = (s: string) =>
	/[^\p{C}\p{Z}\s\u115f\u1160\u3164\u2800\ufe00-\ufe0f\u034f\u180e]/u.test(s);
const validCode = (key: string) => /^[0-9A-F]{20}$/.test(key);
const normalized = (key: unknown) => typeof key === 'string' ? key.replace(/[\s-]/g, '').toUpperCase() : '';
const inviteId = async (key: string) => (await hash(`round-partner:${key}`))!;
const headers = { 'cache-control': 'no-store' };
const reply = (body: unknown, status = 200) => json(body, { status, headers });
const fail = (error: string, status = 400) => reply({ error }, status);
const denied = () => fail('Room expired or access is invalid.', 401);
const send = (result: object | Failure) =>
	'error' in result ? fail(result.error, result.status) : reply(result);
export const GET: RequestHandler = async ({ request, platform }) => {
	const key = request.headers.get('x-round-code') ?? '';
	const token = request.headers.get('x-round-token') ?? '';
	if (!platform || !validCode(key) || !token) return denied();
	const version = request.headers.get('x-round-version') ?? '';
	return send(
		await platform.env.ROOMS.getByName(key).view(token, version, place(request), have(request), request.headers.get('x-round-typed') === '1')
	);
};
// An app that can take only the changes says what it already holds.
const have = (request: Request): Have | undefined => {
	const partners = request.headers.get('x-round-have');
	if (partners === null) return;
	return {
		partners: partners.slice(0, 2000),
		docs: (request.headers.get('x-round-docs') ?? '').slice(0, 2000)
	};
};
// The id of the box a cursor is in, and nothing else.
const place = (request: Request) => {
	const at = request.headers.get('x-round-at') ?? '';
	return /^[\w-]{1,64}$/.test(at) ? at : '';
};
export const POST: RequestHandler = async ({ request, url, platform }) => {
	if (!platform) return fail('Rooms are unavailable.', 503);
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) return fail('This request must come from the app.', 401);
	// A speech with its original file arrives as a form; everything else is JSON.
	const type = request.headers.get('content-type') ?? '';
	const form = type.startsWith('multipart/form-data');
	if (!form && !type.startsWith('application/json')) return fail('Expected JSON.');
	const limit = form ? MAX_FILE + 900_000 : 900_000;
	const reader = request.body?.getReader();
	if (!reader) return fail('Missing input.');
	let bytes = 0;
	const chunks: Uint8Array[] = [];
	while (true) {
		const item = await reader.read();
		if (item.done) break;
		bytes += item.value.byteLength;
		if (bytes > limit) {
			await reader.cancel();
			return fail('Input is too large.', 413);
		}
		chunks.push(item.value);
	}
	let data;
	let file: Upload | undefined;
	try {
		const body = new Response(new Blob(chunks as BlobPart[]), {
			headers: { 'content-type': type }
		});
		if (form) {
			const fields = await body.formData();
			data = JSON.parse(String(fields.get('data')));
			const sent = fields.get('file');
			if (!sent || typeof sent === 'string' || data?.action !== 'drop')
				return fail('Invalid input.');
			file = await checkFile(sent);
			if (!file) return fail('Attach a PDF or .docx under 10 MB.');
		} else data = await body.json();
	} catch {
		return fail(form ? 'Invalid upload.' : 'Invalid JSON.');
	}
	if (!data || typeof data !== 'object') return fail('Invalid input.');
	const who = {
		ip: await hash(request.headers.get('cf-connecting-ip')),
		device: await hash(request.headers.get('x-device'))
	};
	const token = request.headers.get('x-round-token') ?? '';
	return act(data, token, platform.env.ROOMS, file, who, place(request), have(request));
};

// Only a short fingerprint is kept, never the address itself.
async function hash(value: string | null) {
	if (!value) return undefined;
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(value.slice(0, 100))
	);
	return [...new Uint8Array(digest.slice(0, 12))]
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

async function checkFile(sent: File): Promise<Upload | undefined> {
	// eslint-disable-next-line no-control-regex
	const clean = sent.name
		.replace(/%22/g, '"')
		.replace(/%0[AD]/gi, '')
		.replace(/[\u0000-\u001f\u007f/\\]/g, '')
		.trim();
	const kind = clean.match(/\.(pdf|docx)$/i)?.[1].toLowerCase();
	if (!kind || !sent.size || sent.size > MAX_FILE) return;
	const content = new Uint8Array(await sent.arrayBuffer());
	// The first bytes have to match what the name says it is.
	const start = new TextDecoder().decode(content.slice(0, 1024));
	if (kind === 'pdf' ? !start.includes('%PDF') : !start.startsWith('PK')) return;
	return {
		name: clean.length > 100 ? `${clean.slice(0, 95 - kind.length)}.${kind}` : clean,
		bytes: content
	};
}

async function act(
	data: Record<string, unknown>,
	token: string,
	rooms: RoomNamespace,
	file?: Upload,
	who: Creator = {},
	at = '',
	holding?: Have
) {
	let key = normalized(data.code);
	if (data.action === 'create' || data.action === 'join') {
		const name = typeof data.name === 'string' ? data.name.trim().slice(0, 30) : '';
		if (!visible(name)) return fail('Enter a display name.');
		const newToken = code() + code();
		if (data.action === 'create') {
			key = code();
			const expires = Date.now() + lifetime;
			const slot = await rooms.getByName('lobby').reserve(key, expires, who);
			if (slot === 'slow')
				return fail(
					"That's a lot of new rounds from here. Give it a few minutes, or join one you already made.",
					429
				);
			if (slot === 'full') return fail('Room capacity reached, try later.', 503);
			const teamCode = code();
			const joined = await rooms.getByName(key).create(expires, teamCode, newToken, name);
			if (data.invite === true) await rooms.getByName('lobby').rememberInvite(await inviteId(teamCode), key, expires);
			return reply({ code: key, token: newToken, ...joined });
		}
		const teamCode = typeof data.teamCode === 'string' ? data.teamCode : '';
		if (!key && data.invite === true && validCode(teamCode)) {
			key = await rooms.getByName('lobby').findInvite(await inviteId(teamCode)) ?? '';
			if (!key) return fail('Partner code not found. Check the code or ask for a fresh invite.', 410);
		}
		if (!validCode(key)) return fail('Room not found or expired.', 410);
		const joined = await rooms.getByName(key).join(newToken, name, teamCode);
		if ('error' in joined) return send(joined);
		if (data.invite === true && joined.teamCode) {
			const expires = await rooms.getByName(key).inviteUntil(newToken, joined.teamCode);
			if (expires) await rooms.getByName('lobby').rememberInvite(await inviteId(joined.teamCode), key, expires);
		}
		return reply({ code: key, token: newToken, ...joined });
	}

	if (!validCode(key) || !token) return denied();
	const room = rooms.getByName(key);
	if (data.action === 'partner-invite') {
		const teamCode = normalized(data.teamCode);
		const expires = validCode(teamCode) && await room.inviteUntil(token, teamCode);
		if (!expires) return denied();
		await rooms.getByName('lobby').rememberInvite(await inviteId(teamCode), key, expires);
		return reply({ ok: true });
	}
	if (data.action === 'leave') return send(await room.leave(token));
	if (data.action === 'drop') {
		const { name, text } = data;
		if (
			typeof name !== 'string' ||
			!visible(name) ||
			typeof text !== 'string' ||
			!text.trim() ||
			text.length > 200_000
		)
			return fail('Use a nonempty speech of 200,000 characters or fewer.');
		const id = randomUUID();
		const result = await room.drop(token, id, name.trim().slice(0, 100), text, file);
		return 'error' in result ? send(result) : reply({ ...result, ownId: id });
	}
	if (data.action === 'snapshot') {
		const flow = data.flow;
		if (flow !== null && (!Array.isArray(flow) || flow.length > 800 || !flow.every(validNote)))
			return fail('Invalid flow summary.');
		const boards = data.boards ?? null;
		if (boards !== null && !validBoards(boards)) return fail('Invalid flow.');
		const ack = Array.isArray(data.ack)
			? data.ack.filter((a): a is string => typeof a === 'string').slice(0, 100)
			: [];
		return send(await room.snapshot(token, flow, flow === null ? null : boards, ack, at, holding));
	}
	// Like snapshot, but only what changed since my last one. The room checks the result.
	if (data.action === 'patch') {
		const patch = data.patch as Patch;
		if (!Number.isInteger(data.base) || !patch || !Array.isArray(patch.boards))
			return fail('Invalid change.');
		const ack = Array.isArray(data.ack)
			? data.ack.filter((a): a is string => typeof a === 'string').slice(0, 100)
			: [];
		return send(await room.patch(token, Number(data.base), patch, ack, at, holding));
	}
	if (data.action === 'notes') {
		const { base, text } = data;
		if (typeof base !== 'string' || typeof text !== 'string' || text.length > 20_000)
			return fail('Team notes are limited to 20,000 characters.');
		return send(await room.notes(token, base.slice(0, 20_000), text));
	}
	if (data.action === 'edit') {
		const edit = cleanEdit(data.edit);
		if (!edit || typeof data.to !== 'string') return fail('Invalid change.');
		return send(await room.edit(token, data.to, edit));
	}
	return fail('Unknown action.');
}

// Only known fields are kept, and ids must be UUIDs.
function cleanEdit(value: unknown) {
	if (!value || typeof value !== 'object') return null;
	const e = value as Record<string, unknown>;
	const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);
	const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 4000;
	const { oid, k, id } = e;
	if (!uuid(oid) || !uuid(id)) return null;
	if (k === 'set' && text(e.was) && text(e.t)) return { oid, k, id, was: e.was, t: e.t };
	if (k === 'del' && text(e.was)) return { oid, k, id, was: e.was };
	if (k === 'cross' && typeof e.v === 'boolean') return { oid, k, id, v: e.v };
	if (k === 'note' && text(e.was) && text(e.t) && e.t.length <= 1000)
		return { oid, k, id, was: e.was, t: e.t };
	if (k === 'add' && uuid(e.parent))
		return { oid, k, id, parent: e.parent, after: uuid(e.after) ? e.after : undefined };
	return null;
}
