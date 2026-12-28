// Shapes shared by the API route and the Durable Object in worker/rooms.ts.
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
	}[];
	// Partners' changes to my flow that I have not applied yet.
	edits?: unknown[];
	// The box each teammate has their cursor in.
	at?: Peer[];
};
export type Peer = { id: string; name: string; at: string };
export type Failure = { error: string; status: number };
export type Joined = State & { teamCode: string };
export type View = State | { unchanged: true; at?: Peer[] };

export type Creator = { ip?: string; device?: string };

export interface RoomStub {
	reserve(code: string, expires: number, who?: Creator): Promise<'ok' | 'full' | 'slow'>;
	create(expires: number, teamCode: string, token: string, name: string): Promise<Joined>;
	join(token: string, name: string, teamCode: string): Promise<Joined | Failure>;
	view(token: string, version: string, at?: string): Promise<View | Failure>;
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
		at?: string
	): Promise<State | Failure>;
	edit(token: string, to: string, edit: { oid: string }): Promise<State | Failure>;
	leave(token: string): Promise<{ ok: true } | Failure>;
}
export type RoomNamespace = { getByName(name: string): RoomStub };
