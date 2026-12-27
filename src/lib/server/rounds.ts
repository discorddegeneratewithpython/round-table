// Shapes shared by the API route and the Durable Object in worker/rooms.ts.
export type Doc = { id: string; author: string; name: string; text: string };
export type Member = {
	id?: string;
	name: string;
	team: boolean;
	flow: unknown;
	boards?: unknown;
	updated: number;
};
export type State = {
	version: string;
	docs: Doc[];
	partners: { id?: string; name: string; flow: unknown; boards?: unknown; updated: number; edits?: unknown[] }[];
	// Partners' changes to my flow that I have not applied yet.
	edits?: unknown[];
};
export type Failure = { error: string; status: number };
export type Joined = State & { teamCode: string };
export type View = State | { unchanged: true };

export interface RoomStub {
	reserve(code: string, expires: number): Promise<boolean>;
	create(expires: number, teamCode: string, token: string, name: string): Promise<Joined>;
	join(token: string, name: string, teamCode: string): Promise<Joined | Failure>;
	view(token: string, version: string): Promise<View | Failure>;
	drop(token: string, id: string, name: string, text: string): Promise<State | Failure>;
	snapshot(token: string, flow: unknown, boards: unknown, ack?: string[]): Promise<State | Failure>;
	edit(token: string, to: string, edit: { oid: string }): Promise<State | Failure>;
	leave(token: string): Promise<{ ok: true } | Failure>;
}
export type RoomNamespace = { getByName(name: string): RoomStub };
