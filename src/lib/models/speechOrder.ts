// The speech as one list in the order it gets read: each answer from the flow,
// then the cards that back it. The list can be reordered and every piece edited.
import type { BoxId, Nodes } from './node';

export type Answer = { key: string; flow: string; text: string; against: string; extend: boolean };
export type Card = { key: string; index: number; text: string; section?: string; under?: string };
export type Item = {
	key: string;
	kind: 'answer' | 'card' | 'line';
	source: string;
	text: string;
	flow?: string;
	index?: number;
	section?: string;
};

// Walks each flow top to bottom, so answers come out in the order of the case they answer.
export function answersOf(nodes: Nodes): Answer[] {
	const answers: Answer[] = [];
	for (const id of nodes.root.children) {
		const flow = nodes[id];
		if (!flow) continue;
		const title = flow.value.content.trim() || (flow.value.invert ? 'Neg' : 'Aff');
		const seen = new Set<BoxId>();
		const visit = (boxId: BoxId, against: string) => {
			if (seen.has(boxId) || answers.length >= 300) return;
			seen.add(boxId);
			const box = nodes[boxId];
			if (!box) return;
			const text = box.value.content.trim();
			const prep = box.value.prep;
			if (
				text &&
				!box.value.empty &&
				!box.value.isExtension &&
				(prep === 'read' || prep === 'extend')
			)
				answers.push({
					key: `a:${String(boxId)}`,
					flow: title,
					text,
					against,
					extend: prep === 'extend'
				});
			for (const child of box.children) visit(child, text || against);
		};
		for (const child of flow.children) visit(child, '');
	}
	return answers;
}

const COMMON = new Set(
	'this that with from their they have will would about than then them there what when were been into only more most some such also very because which while data'.split(
		' '
	)
);
const terms = (s: string) =>
	new Set(
		(s.toLowerCase().match(/[a-z]{4,}/g) ?? [])
			.filter((w) => !COMMON.has(w))
			.map((w) => w.slice(0, 6))
	);

// Debate subjects that use different words for the same thing.
const TOPICS = [
	/econom|bubble|debt|financ|recession|crisis|gdp|invest|market|crowd ?out|dollar/,
	/renewab|fossil|climate|emission|co2|warming|carbon|clean|green|nuclear (power|energy)/,
	/circumv|loophole|substitut|switch|smaller|edge|offshor|evade|exempt|enforc|rollback/,
	/\bwar\b|iran|china|conflict|escalat|nuclear war|hegemon|military|taiwan/
];
const topics = (s: string) => TOPICS.flatMap((t, i) => (t.test(s.toLowerCase()) ? [i] : []));

// The answer a card most likely backs, going by subject and shared words. Words
// that show up in many answers count for less. Null when nothing is clearly related.
// worked out once per set of answers, since every card asks
const known = new WeakMap<Answer[], { sets: Set<string>[]; topics: number[][] }>();
function reading(answers: Answer[]) {
	let found = known.get(answers);
	if (!found) {
		const all = answers.map((a) => `${a.text} ${a.against}`);
		known.set(answers, (found = { sets: all.map(terms), topics: all.map(topics) }));
	}
	return found;
}

export function bestAnswer(card: Card, answers: Answer[]) {
	const { sets, topics: subjects } = reading(answers);
	const shared = new Map<string, number>();
	for (const set of sets) for (const word of set) shared.set(word, (shared.get(word) ?? 0) + 1);
	// the block's own heading says more about it than anything in the evidence
	const label = card.section?.split(' / ').slice(1).join(' ') ?? '';
	const tag = card.text.split('\n\n')[0];
	const about = topics(label).length ? topics(label) : topics(tag);
	const head = terms(tag);
	let best: string | null = null;
	let top = 0.6;
	answers.forEach((a, i) => {
		const mine = subjects[i];
		// an answer that is only about this subject beats one that mentions it in passing
		let score = (3 * about.filter((t) => mine.includes(t)).length) / Math.max(1, mine.length);
		for (const word of sets[i]) if (head.has(word)) score += 1 / shared.get(word)!;
		if (score > top) {
			top = score;
			best = a.key;
		}
	});
	return best as string | null;
}

// Where a new card goes: after its answer and the cards already under it.
function after(items: Item[], key: string) {
	let at = items.findIndex((i) => i.key === key);
	if (at < 0) return items.length;
	while (items[at + 1] && items[at + 1].kind !== 'answer') at++;
	return at + 1;
}

// Brings the list up to date without undoing the user's order or wording.
export function syncItems(
	items: Item[],
	answers: Answer[],
	cards: Card[],
	hidden: Set<string>,
	target: string,
	keepAnswers = false
): Item[] {
	const wanted = new Map<string, Item>();
	for (const a of answers) {
		const source = a.extend ? `Extend: ${a.text}` : a.text;
		wanted.set(a.key, { key: a.key, kind: 'answer', source, text: source, flow: a.flow });
	}
	for (const c of cards)
		wanted.set(c.key, {
			key: c.key,
			kind: 'card',
			source: c.text,
			text: c.text,
			index: c.index,
			section: c.section
		});
	const list = items
		.filter(
			(i) =>
				i.kind === 'line' ||
				(!hidden.has(i.key) && (wanted.has(i.key) || (keepAnswers && i.kind === 'answer')))
		)
		.map((i) => {
			const now = wanted.get(i.key);
			// wording the user changed stays; untouched wording follows the flow
			return now ? { ...now, text: i.text === i.source ? now.source : i.text } : i;
		});
	const have = new Set(list.map((i) => i.key));
	answers.forEach((a, n) => {
		if (have.has(a.key) || hidden.has(a.key)) return;
		const before = answers
			.slice(0, n)
			.reverse()
			.find((b) => have.has(b.key));
		const next = answers.slice(n + 1).find((b) => have.has(b.key));
		const at = before
			? after(list, before.key)
			: next
			? list.findIndex((i) => i.key === next.key)
			: 0;
		list.splice(at, 0, wanted.get(a.key)!);
		have.add(a.key);
	});
	for (const c of cards) {
		if (have.has(c.key)) continue;
		let at = -1;
		const theirs = c.under && answers.find((a) => a.text === c.under && have.has(a.key));
		if (theirs) at = after(list, theirs.key);
		else if (target && have.has(target)) at = after(list, target);
		else if (!target) {
			// cards from one block stay together
			// (a lone top heading is just the side of the file, not one block)
			const kin = c.section?.includes(' / ')
				? list.map((i) => i.section).lastIndexOf(c.section)
				: -1;
			const under = kin < 0 ? bestAnswer(c, answers) : null;
			at = kin >= 0 ? kin + 1 : under ? after(list, under) : -1;
		}
		list.splice(at < 0 ? list.length : at, 0, wanted.get(c.key)!);
		have.add(c.key);
	}
	return list;
}

export function move(items: Item[], from: number, to: number) {
	if (from === to || from < 0 || to < 0 || to >= items.length) return items;
	const list = [...items];
	list.splice(to, 0, ...list.splice(from, 1));
	return list;
}

export function composeSpeech(items: Item[]) {
	const parts = ['SPEECH DRAFT | review before reading'];
	const titles = new Set(items.map((i) => i.flow).filter(Boolean));
	let flow = '';
	for (const item of items) {
		if (!item.text.trim()) continue;
		if (titles.size > 1 && item.flow && item.flow !== flow)
			parts.push((flow = item.flow).toUpperCase());
		parts.push(item.text.trim());
	}
	return parts.length < 2 ? '' : parts.join('\n\n\n');
}
