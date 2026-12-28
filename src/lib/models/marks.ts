// Bold or highlight on part of a card. Kept beside the text as ranges, so the text itself
// stays plain for search, speeches, partners and older copies of the app.
import { splice } from './merge';

export type Kind = 'b' | 'h';
export type Mark = [from: number, to: number, kind: Kind];

// Ranges can arrive from a file or a partner, so anything odd is dropped.
export function clean(marks: unknown, length: number): Mark[] {
	if (!Array.isArray(marks)) return [];
	return marks.slice(0, 200).flatMap((mark): Mark[] => {
		if (!Array.isArray(mark)) return [];
		const [from, to, kind] = mark;
		if (!Number.isInteger(from) || !Number.isInteger(to) || (kind !== 'b' && kind !== 'h'))
			return [];
		const a = Math.max(0, from);
		const b = Math.min(length, to);
		return b > a ? [[a, b, kind]] : [];
	});
}

// Moves the ranges along with an edit. Typing inside a marked word stays marked.
export function shift(marks: Mark[] | undefined, was: string, now: string): Mark[] | undefined {
	if (!marks?.length || was === now) return marks;
	const s = splice(was, now);
	const grown = s.ins.length - (s.to - s.from);
	const start = (at: number) =>
		at < s.from ? at : at >= s.to ? at + grown : s.from + s.ins.length;
	const end = (at: number) => (at <= s.from ? at : at >= s.to ? at + grown : s.from);
	const next = marks.flatMap(([from, to, kind]): Mark[] => {
		const a = start(from);
		const b = end(to);
		return b > a ? [[a, b, kind]] : [];
	});
	return next.length ? next : undefined;
}

// Takes the mark off when the whole range already has it, puts it on otherwise.
export function toggle(marks: Mark[] | undefined, from: number, to: number, kind: Kind) {
	const same = (marks ?? []).filter((m) => m[2] === kind);
	const rest = (marks ?? []).filter((m) => m[2] !== kind);
	const covered = same.some(([a, b]) => a <= from && b >= to);
	let ranges: [number, number][] = [];
	if (covered)
		for (const [a, b] of same) {
			if (a < from) ranges.push([a, Math.min(b, from)]);
			if (b > to) ranges.push([Math.max(a, to), b]);
		}
	else {
		for (const [a, b] of [...same.map(([a, b]) => [a, b]), [from, to]].sort((x, y) => x[0] - y[0])) {
			const last = ranges[ranges.length - 1];
			if (last && a <= last[1]) last[1] = Math.max(last[1], b);
			else ranges.push([a, b]);
		}
	}
	ranges = ranges.filter(([a, b]) => b > a);
	const next = [...rest, ...ranges.map(([a, b]): Mark => [a, b, kind])];
	return next.length ? next : undefined;
}

export type Run = { text: string; b: boolean; h: boolean };

export function runs(text: string, marks: unknown): Run[] {
	const good = clean(marks, text.length);
	const cuts = [...new Set([0, text.length, ...good.flatMap(([a, b]) => [a, b])])].sort(
		(a, b) => a - b
	);
	return cuts.slice(0, -1).map((from, i) => {
		const to = cuts[i + 1];
		const has = (kind: Kind) => good.some(([a, b, k]) => k === kind && a <= from && b >= to);
		return { text: text.slice(from, to), b: has('b'), h: has('h') };
	});
}
