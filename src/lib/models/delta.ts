// Sends only what changed between two copies of a seat's flows. Used by the room
// (worker/rooms.ts) and by the app. A list change is one cut: at, how many to drop,
// what to put there. Typing in one box sends that one box.
export type Cut = [number, number, ...unknown[]];
type Sheet = { id?: string; boxes: unknown[] } & Record<string, unknown>;
export type Seat = { flow?: unknown; boards?: unknown };
// A board is just its id when nothing on it changed.
export type Patch = {
	flow: Cut | null;
	boards: (string | { id: string; head: Record<string, unknown>; cut: Cut | null })[];
};

const text = (v: unknown) => JSON.stringify(v);

function cut(was: unknown[], now: unknown[]): Cut | null {
	const a = was.map(text);
	const b = now.map(text);
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let tail = 0;
	while (
		tail < a.length - start &&
		tail < b.length - start &&
		a[a.length - 1 - tail] === b[b.length - 1 - tail]
	)
		tail++;
	if (start === a.length && start === b.length) return null;
	return [start, a.length - start - tail, ...now.slice(start, b.length - tail)];
}

function paste(was: unknown[], change: Cut | null) {
	if (!change) return was;
	const [start, drop, ...add] = change;
	if (!(start >= 0 && drop >= 0 && start + drop <= was.length)) throw new Error('Stale change.');
	return was.slice(0, start).concat(add, was.slice(start + drop));
}

const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const sheets = (v: unknown) => list(v) as Sheet[];

export function diff(was: Seat, now: Seat): Patch {
	const old = new Map(sheets(was.boards).map((b) => [b.id, b]));
	return {
		flow: cut(list(was.flow), list(now.flow)),
		boards: sheets(now.boards).map((board) => {
			const before = old.get(board.id);
			if (before && text(before) === text(board)) return board.id!;
			const { boxes, ...head } = board;
			return { id: board.id!, head, cut: cut(before?.boxes ?? [], boxes) };
		})
	};
}

export function patched(was: Seat, patch: Patch): { flow: unknown[]; boards: Sheet[] } {
	const old = new Map(sheets(was.boards).map((b) => [b.id, b]));
	return {
		flow: paste(list(was.flow), patch.flow),
		boards: patch.boards.map((entry) => {
			const id = typeof entry === 'string' ? entry : entry.id;
			const before = old.get(id);
			if (typeof entry === 'string') {
				if (!before) throw new Error('Stale change.');
				return before;
			}
			return { ...entry.head, id, boxes: paste(before?.boxes ?? [], entry.cut) };
		})
	};
}
