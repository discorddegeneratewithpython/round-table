// A card as a small document, and the speech as a list of blocks the Speech tab reads.
// The builder, the Speech tab and (next) partner sending all use this one shape.
import { writable } from 'svelte/store';

/** Words with the same marks: highlighted, underlined, bold. */
export type Run = { t: string; h?: 1; u?: 1; b?: 1 };
export type CardDoc = {
	tag: string;
	/** Author and year, as said out loud. */
	short: string;
	/** Only the highlighted words. */
	read: string;
	/** Your own argument, with no evidence under it. */
	analytic: string | null;
	cite: Run[];
	body: Run[][];
};

export type Block = {
	key: string;
	kind: 'answer' | 'card' | 'line';
	text: string;
	/** Reworded in the builder, so the text wins over the card. */
	edited: boolean;
	flow?: string;
	doc?: CardDoc;
	/** A partner sent it: their name, and whether only the read words came over. */
	from?: string;
	ready?: boolean;
};

export const speechBlocks = writable<Block[]>([]);

const plain = (runs: Run[]) => runs.map((r) => r.t).join('');
export const fullText = (d: CardDoc) =>
	[d.tag, plain(d.cite), ...d.body.map(plain)].filter(Boolean).join('\n');

const flag = (key: string, start: boolean) => {
	let kept = start;
	try {
		const held = localStorage.getItem(key);
		if (held) kept = held === 'on';
	} catch {}
	const store = writable(kept);
	let first = true;
	store.subscribe((on) => {
		if (first) return void (first = false);
		try {
			localStorage.setItem(key, on ? 'on' : 'off');
		} catch {}
	});
	return store;
};

/** A card a partner sent that I added to my speech. */
export type Received = {
	cid: string;
	name: string;
	text: string;
	/** The answer they had it under, so it lands by mine. */
	under: string;
	/** Sent with R2R on: only the words to read came over. */
	ready: boolean;
	doc?: CardDoc;
	/** The sender's choice of spot, and their order among cards sent together. */
	after?: string | null;
	afterLabel?: string;
	batch?: string;
	n?: number;
};

export const spokenDoc = (d: CardDoc) =>
	d.analytic !== null
		? [d.tag, d.short, d.analytic].filter(Boolean).join('\n')
		: `${[d.tag, d.short].filter(Boolean).join('\n')}\n\n${
				d.read || '(nothing highlighted in this card)'
		  }`;

/** Ready to read: only the highlighted words. Off brings the whole card. */
export const r2r = typeof localStorage === 'undefined' ? writable(true) : flag('rt-r2r', true);

/** How fast I read, kept on this device. */
const pace = () => {
	let start = 175;
	try {
		const held = Number(localStorage.getItem('rt-wpm'));
		if (held >= 50 && held <= 600) start = held;
	} catch {}
	const store = writable(start);
	store.subscribe((n) => {
		try {
			if (n !== 175) localStorage.setItem('rt-wpm', String(n));
			else localStorage.removeItem('rt-wpm');
		} catch {}
	});
	return store;
};
export const wpm = typeof localStorage === 'undefined' ? writable(175) : pace();

/** A paragraph as words and the spaces between them, each keeping its marks. */
export const words = (para: Run[]): Run[] =>
	para.flatMap((r) => r.t.split(/(\s+)/).filter(Boolean).map((t) => ({ ...r, t })));

/** Highlights one word, or takes the highlight off. The wording never changes. */
export function toggleWord(para: Run[], at: number): Run[] {
	const list = words(para);
	if (!list[at]) return para;
	if (list[at].h) delete list[at].h;
	else list[at].h = 1;
	// a space is highlighted only between two highlighted words
	list.forEach((r, i) => {
		if (r.t.trim()) return;
		if (list[i - 1]?.h && list[i + 1]?.h) r.h = 1;
		else delete r.h;
	});
	return list.reduce<Run[]>((out, r) => {
		const last = out[out.length - 1];
		if (last && last.h === r.h && last.u === r.u && last.b === r.b) last.t += r.t;
		else out.push({ ...r });
		return out;
	}, []);
}

/** The speech timer keeps running while I flip back to the flow. */
const clock = () => {
	let start = { since: 0, held: 0 };
	try {
		const kept = JSON.parse(localStorage.getItem('rt-speech-clock') ?? 'null');
		// a clock left running since some other round is not this speech
		if (kept && Date.now() - (kept.since || kept.at) < 30 * 60_000)
			start = { since: kept.since, held: kept.held };
	} catch {}
	const store = writable(start);
	store.subscribe(({ since, held }) => {
		try {
			if (since || held)
				localStorage.setItem('rt-speech-clock', JSON.stringify({ since, held, at: Date.now() }));
			else localStorage.removeItem('rt-speech-clock');
		} catch {}
	});
	return store;
};
/** Survives a reload, which a phone does on its own when the app has sat in the background. */
export const speechClock = typeof localStorage === 'undefined' ? writable({ since: 0, held: 0 }) : clock();
