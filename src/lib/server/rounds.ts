// Shapes shared by the API route and the Durable Object in worker/rooms.ts.
import type { Patch } from '../models/delta';
export type Doc = {
	id: string;
	author: string;
	name: string;
	text: string;
	file?: { name: string; size: number };
};
export type Upload = { name: string; bytes: Uint8Array };
export const MAX_FILE = 10_000_000;
export const MAX_ROOM_FILES = 25_000_000;
export type Member = {
	id?: string;
	name: string;
	team: boolean;
	flow: unknown;
	boards?: unknown;
	updated: number;
	// Counts my flow copies, and the change from the one before.
	rev?: number;
	last?: { from: number; patch: Patch };
	// When this seat's app last talked to the room.
	seen?: number;
};
export type State = {
	version: string;
	docs: Doc[];
	partners: {
		id?: string;
		name: string;
		flow: unknown;
		boards?: unknown;
		updated: number;
		edits?: unknown[];
		// Only for apps that take changes: my copy of them is current, or needs this patch.
		rev?: number;
		same?: boolean;
		from?: number;
		patch?: Patch;
	}[];
	// The number of my own copy the room holds, and whether it needs all of it again.
	mine?: number;
	resend?: boolean;
	// Partners' changes to my flow that I have not applied yet.
	edits?: unknown[];
	// The team's shared notes page. Partners only.
	notes?: string;
	// The box each teammate has their cursor in.
	at?: Peer[];
};
// "id:rev,id:rev" and "docId,docId".
export type Have = { partners: string; docs: string };
export type Peer = { id: string; name: string; at: string };
export type Failure = { error: string; status: number };
export type Joined = State & { teamCode: string };
export type View = State | { unchanged: true; at?: Peer[] };

export type Creator = { ip?: string; device?: string };

export interface RoomStub {
	rememberInvite(index: string, code: string, expires: number): Promise<void>;
	findInvite(index: string): Promise<string | undefined>;
	inviteUntil(token: string, teamCode: string): Promise<number | undefined>;
	reserve(code: string, expires: number, who?: Creator): Promise<'ok' | 'full' | 'slow'>;
	create(expires: number, teamCode: string, token: string, name: string): Promise<Joined>;
	join(token: string, name: string, teamCode: string): Promise<Joined | Failure>;
	view(token: string, version: string, at?: string, have?: Have): Promise<View | Failure>;
	drop(
		token: string,
		id: string,
		name: string,
		text: string,
		file?: Upload
	): Promise<State | Failure>;
	file(token: string, id: string): Promise<Upload | Failure>;
	snapshot(
		token: string,
		flow: unknown,
		boards: unknown,
		ack?: string[],
		at?: string,
		have?: Have
	): Promise<State | Failure>;
	patch(
		token: string,
		base: number,
		patch: Patch,
		ack?: string[],
		at?: string,
		have?: Have
	): Promise<State | Failure>;
	edit(token: string, to: string, edit: { oid: string }): Promise<State | Failure>;
	notes(token: string, base: string, text: string): Promise<State | Failure>;
	leave(token: string): Promise<{ ok: true } | Failure>;
}
export type RoomNamespace = { getByName(name: string): RoomStub };

export function validNote(value: unknown) {
	if (!value || typeof value !== 'object') return false;
	const n = value as Record<string, unknown>;
	return (
		typeof n.tab === 'string' &&
		typeof n.speech === 'string' &&
		typeof n.text === 'string' &&
		typeof n.gap === 'boolean' &&
		Number.isInteger(n.depth) &&
		Number(n.depth) >= 1 &&
		(n.prep === undefined || n.prep === 'extend' || n.prep === 'read' || n.prep === 'drop')
	);
}

export function validBoards(value: unknown) {
	if (!Array.isArray(value) || value.length > 20) return false;
	let total = 0;
	return value.every((board) => {
		if (!board || typeof board !== 'object') return false;
		const { title, invert, columns, boxes } = board as Record<string, unknown>;
		if (typeof title !== 'string' || typeof invert !== 'boolean') return false;
		if (
			!Array.isArray(columns) ||
			columns.length > 16 ||
			!columns.every((c) => typeof c === 'string')
		)
			return false;
		if (!Array.isArray(boxes) || (total += boxes.length) > 1500) return false;
		return boxes.every(
			(b) =>
				b &&
				typeof b === 'object' &&
				typeof b.t === 'string' &&
				Number.isInteger(b.d) &&
				b.d >= 1 &&
				b.d <= 16 &&
				(b.p === undefined || ['extend', 'read', 'drop'].includes(b.p)) &&
				(b.n === undefined || (typeof b.n === 'string' && b.n.length <= 1000))
		);
	});
}
