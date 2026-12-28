// Merges two edits of the same text. Used by the room and by the app, so partners can type at once.
export type Splice = { from: number; to: number; ins: string };

export function splice(was: string, now: string): Splice {
	const max = Math.min(was.length, now.length);
	let head = 0;
	while (head < max && was[head] === now[head]) head++;
	let tail = 0;
	while (tail < max - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
	return { from: head, to: was.length - tail, ins: now.slice(head, now.length - tail) };
}

export function merge(base: string, mine: string, theirs: string): string {
	if (mine === base || mine === theirs) return theirs;
	if (theirs === base) return mine;
	const a = splice(base, theirs);
	const b = splice(base, mine);
	const [first, second] = a.from < b.from || (a.from === b.from && a.to <= b.to) ? [a, b] : [b, a];
	if (first.to <= second.from)
		return (
			base.slice(0, first.from) +
			first.ins +
			base.slice(first.to, second.from) +
			second.ins +
			base.slice(second.to)
		);
	// Both changed the same words: keep what each of us typed rather than pick one.
	return base.slice(0, first.from) + a.ins + b.ins + base.slice(Math.max(a.to, b.to));
}

// Where my cursor should be after the text changed under it.
export function follow(at: number, was: string, now: string): number {
	const s = splice(was, now);
	if (at <= s.from) return at;
	if (at >= s.to) return at + s.ins.length - (s.to - s.from);
	return s.from + s.ins.length;
}
