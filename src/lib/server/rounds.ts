// Shapes shared by the API route and the Durable Object in worker/rooms.ts.
export type Doc = { id: string; author: string; name: string; text: string };
export type Member = { name: string; team: boolean; flow: unknown; updated: number };
export type State = {
	version: string;
	docs: Doc[];
	partners: { name: string; flow: unknown; updated: number }[];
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
	snapshot(token: string, flow: unknown): Promise<State | Failure>;
	leave(token: string): Promise<{ ok: true } | Failure>;
}
export type RoomNamespace = { getByName(name: string): RoomStub };
