import { desktop } from './desktop';
import type { CardDoc, Run as Marked } from './speechDoc';
// Reads a Word file the way Verbatim (and files cut in its style) are laid out:
// Pocket, Hat, Block and Tag are Heading 1 to 4, the cite follows the tag, and
// the highlighted words are the ones read out loud.

export type Paragraph = { level: number; text: string; read: string; runs?: Marked[] };
export type Card = {
	where: string;
	tag: string;
	cite: string;
	read: string;
	analytic: string | null;
	full: string;
	doc: CardDoc;
};

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
export const wordCount = words;

// Highlighted author notes and links are never spoken.
const spoken = (s: string) =>
	s
		.replace(/\[[^\]]*\]/g, ' ')
		.replace(/https?:\/\/\S+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

export function shortCite(cite: string, read: string) {
	if (read && words(read) <= 6) return read;
	const short = cite.match(/^[^,([“"]{0,50}?,?\s[’']?\d{2}\b/)?.[0].trim();
	if (short && !/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{2}$/.test(short))
		return short;
	const name = cite
		.split(/[,([“"]/)[0]
		.trim()
		.slice(0, 50);
	const year = cite.match(/\b20(\d{2})\b/)?.[1];
	return year && name ? `${name} ${year}` : name;
}

// An author and year at the start, or a short line carrying a link or a date and title.
const looksLikeCite = (p: Paragraph) =>
	p.level === 0 &&
	(/^[A-Z][^.!?]{0,50}?\s[’']?\d{2}\b/.test(p.text) ||
		(words(p.text) <= 80 &&
			(/https?:\/\//.test(p.text) || /^[A-Z][^\n]{0,80}\b(19|20)\d{2}\b.*[“"]/.test(p.text))));

// The line under a tag: a cite, or the author's qualifications in brackets.
const underTag = (p?: Paragraph) => !!p && (looksLikeCite(p) || /^\[\s*[A-Z]/.test(p.text));

export function toCards(paragraphs: Paragraph[]): Card[] {
	const cards: Card[] = [];
	const path = ['', '', ''];
	let card: { where: string; tag: string; body: Paragraph[] } | null = null;
	const close = () => {
		if (!card) return;
		const body = [...card.body];
		const cite = body.length && looksLikeCite(body[0]) ? body.shift()! : null;
		const read = body
			.map((p) => spoken(p.read))
			.filter(Boolean)
			.join(' ');
		// No cite and no highlighting: your own analytic, read as written.
		const rest = body.map((p) => p.text).join('\n');
		const short = cite ? shortCite(cite.text, spoken(cite.read)) : '';
		// Anything with a link or a bracketed source note is evidence, never an analytic.
		const analytic =
			!read && !cite && words(rest) <= 120 && !/https?:\/\/|^\[/m.test(rest) ? rest : null;
		const runs = (p: Paragraph) => p.runs ?? [{ t: p.text }];
		cards.push({
			where: card.where,
			tag: card.tag,
			cite: short,
			read,
			analytic,
			doc: { tag: card.tag, short, read, analytic, cite: cite ? runs(cite) : [], body: body.map(runs) },
			full: [card.tag, cite?.text ?? '', ...body.map((p) => p.text)].join('\n')
		});
		card = null;
	};
	const start = (tag: string) => {
		close();
		card = { where: path.filter(Boolean).join(' / '), tag, body: [] };
	};
	// Lines before the first heading with nothing highlighted are the front page: a
	// title, a typed table of contents. They are not cards.
	const first = paragraphs.findIndex((p) => p.level > 0);
	const front = paragraphs.slice(0, Math.max(0, first));
	const skip = front.every((p) => !p.read && words(p.text) <= 25) ? front.length : 0;
	paragraphs.forEach((p, i) => {
		if (i < skip) return;
		const next = paragraphs[i + 1];
		if (p.level >= 1 && p.level <= 3) {
			// Plenty of files style a tag as a bigger heading: the cite underneath gives it away.
			if (next && looksLikeCite(next)) return start(p.text);
			close();
			path[p.level - 1] = p.text;
			path.fill('', p.level);
		} else if (p.level === 4) start(p.text);
		// a tag typed without any heading style
		else if (!p.read && words(p.text) <= 40 && !looksLikeCite(p) && underTag(next)) start(p.text);
		else if (card) card.body.push(p);
		else start(p.text);
	});
	close();
	// a heading used as a label for cards below it has nothing of its own
	return cards.filter((c) => c.full.trim() !== c.tag.trim() || words(c.tag) > 3);
}

type Run = { text: string; lit: boolean };

// The highlighted words of a paragraph. A word with any letter highlighted is read
// whole, so cut-down highlighting ("econ", "warn") doesn't come out clipped. First
// letters of two or more words in a row are an acronym ("U" "S" is "US"), and
// numbers stay as highlighted, so "26" out of "2026" is still "26".
export function readAloud(runs: Run[]) {
	const chars = runs
		.map((r) => r.text)
		.join('')
		.split('');
	const lit: boolean[] = [];
	for (const run of runs) for (let i = 0; i < run.text.length; i++) lit.push(run.lit);
	const words = Array.from(chars.join('').matchAll(/[\p{L}’']+/gu), (m) => {
		const from = m.index ?? 0;
		const to = from + m[0].length;
		const on = lit.slice(from, to);
		const initial = m[0].length > 2 && on[0] && !on.slice(1).includes(true);
		return { from, to, initial, any: on.some((l, i) => l && /\p{L}/u.test(m[0][i])) };
	});
	const joined = new Set<number>();
	const acronym = new Set<number>();
	words.forEach((word, i) => {
		const last = words[i - 1];
		if (!word.initial || !last?.initial) return;
		const between = chars.slice(last.to, word.from);
		if (between.some((c, j) => lit[last.to + j] || /[^\s\-–]/.test(c))) return;
		joined.add(word.from);
		acronym.add(last.from).add(word.from);
	});
	for (const word of words)
		if (acronym.has(word.from)) chars[word.from] = chars[word.from].toUpperCase();
		else if (word.any) lit.fill(true, word.from, word.to);
	let read = '';
	let gap = false;
	for (let i = 0; i < chars.length; i++) {
		if (lit[i]) {
			if (gap && !joined.has(i) && read && !read.endsWith(' ')) read += ' ';
			read += chars[i];
			gap = false;
			// a lone bracket in the middle of a word is not a gap
		} else if (!/[[\]]/.test(chars[i])) gap = true;
	}
	return read;
}

// <w:u/> and <w:b/> count unless they are switched off
const on = (el: Element, name: string) => {
	const tag = el.getElementsByTagNameNS(W, name)[0];
	return !!tag && !['none', 'false', '0'].includes(tag.getAttributeNS(W, 'val') ?? '');
};

export async function docxParagraphs(data: ArrayBuffer): Promise<Paragraph[]> {
	const { default: JSZip } = await import('jszip');
	const zip = await JSZip.loadAsync(data);
	const xml = async (name: string) => {
		const text = await zip.file(name)?.async('string');
		return text ? new DOMParser().parseFromString(text, 'application/xml') : null;
	};
	const document = await xml('word/document.xml');
	if (!document)
		throw new Error("Couldn't read that .docx. Save it again, or paste the text instead.");
	const styles = await xml('word/styles.xml');
	const levels = new Map<string, number>();
	for (const style of Array.from(styles?.getElementsByTagNameNS(W, 'style') ?? [])) {
		const name = style.getElementsByTagNameNS(W, 'name')[0]?.getAttributeNS(W, 'val') ?? '';
		const level = name.match(/^heading ([1-4])$/i);
		if (level) levels.set(style.getAttributeNS(W, 'styleId') ?? '', Number(level[1]));
	}
	// character styles that underline or bold without saying so on the run
	const marks = new Map<string, { u: boolean; b: boolean }>();
	for (const style of Array.from(styles?.getElementsByTagNameNS(W, 'style') ?? [])) {
		const name = style.getElementsByTagNameNS(W, 'name')[0]?.getAttributeNS(W, 'val') ?? '';
		if (style.getAttributeNS(W, 'type') !== 'character') continue;
		marks.set(style.getAttributeNS(W, 'styleId') ?? '', {
			u: /underline|emphasis/i.test(name) || on(style, 'u'),
			b: on(style, 'b')
		});
	}
	const paragraphs: Paragraph[] = [];
	for (const p of Array.from(document.getElementsByTagNameNS(W, 'p'))) {
		const style = p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? '';
		// the file's title and its table of contents are not cards
		const contents = Array.from(p.getElementsByTagNameNS(W, 'hyperlink')).some((h) =>
			h.getAttributeNS(W, 'anchor')
		);
		if (style === 'Title' || (!levels.has(style) && contents)) continue;
		const runs: Run[] = [];
		const marked: Marked[] = [];
		for (const run of Array.from(p.getElementsByTagNameNS(W, 'r'))) {
			let piece = '';
			for (const part of Array.from(run.children)) {
				if (part.localName === 't') piece += part.textContent ?? '';
				else if (part.localName === 'tab' || part.localName === 'br') piece += ' ';
			}
			const colour = run.getElementsByTagNameNS(W, 'highlight')[0]?.getAttributeNS(W, 'val');
			const lit = !!colour && colour !== 'white' && colour !== 'none';
			runs.push({ text: piece, lit });
			const own = run.getElementsByTagNameNS(W, 'rPr')[0];
			const style = marks.get(own?.getElementsByTagNameNS(W, 'rStyle')[0]?.getAttributeNS(W, 'val') ?? '');
			const next: Marked = { t: piece };
			if (lit) next.h = 1;
			if (style?.u || (own && on(own, 'u'))) next.u = 1;
			if (style?.b || (own && on(own, 'b'))) next.b = 1;
			const last = marked[marked.length - 1];
			if (!piece) continue;
			if (last && last.h === next.h && last.u === next.u && last.b === next.b) last.t += piece;
			else marked.push(next);
		}
		const text = runs.map((r) => r.text).join('');
		const read = readAloud(runs);
		if (text.trim())
			paragraphs.push({ level: levels.get(style) ?? 0, text: text.trim(), read: read.trim(), runs: marked });
	}
	return paragraphs;
}

export async function verbatimCards(file: File) {
	if (!desktop && file.size > 40_000_000) throw new Error('Choose a file under 40 MB.');
	const paragraphs = await docxParagraphs(await file.arrayBuffer());
	if (!paragraphs.some((p) => p.read))
		throw new Error('No highlighting found in that file, so it was split at blank lines instead.');
	return toCards(paragraphs);
}

// What goes into the speech for one card: the tag and cite, to be read slowly,
// then a blank line, then only the highlighted words.
export const spokenCard = (c: Card) =>
	c.analytic !== null
		? [c.tag, c.cite, c.analytic].filter(Boolean).join('\n')
		: `${[c.tag, c.cite].filter(Boolean).join('\n')}\n\n${
				c.read || '(nothing highlighted in this card)'
		  }`;

/** What gets read out from a card after its highlighting changes. */
export const readOf = (body: Marked[][]) =>
	body
		.map((p) => spoken(readAloud(p.map((r) => ({ text: r.t, lit: !!r.h })))))
		.filter(Boolean)
		.join(' ');
