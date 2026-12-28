// The flow screen. Row heights are worked out without touching the page, and only the
// cards on screen exist, so a 2,000 argument flow costs the same as a short one.
import { type Doc, type Arg, kidsOf } from '../core/doc.ts';
import { layout, type Cell } from '../core/layout.ts';
import { sideOf, type Drop } from '../core/status.ts';

export const COL = 240;
const LINE = 21;
const PAD = 16;
const MIN = LINE + PAD;

const ruler = document.createElement('canvas').getContext('2d')!;
const seen = new Map<string, number>();
let family = 'sans-serif';
export const useFont = (name: string) => {
	family = name;
	seen.clear();
};

function lines(text: string, bold: boolean): number {
	const key = (bold ? 'b' : ' ') + text;
	let n = seen.get(key);
	if (n) return n;
	ruler.font = `${bold ? 700 : 400} 15px ${family}`;
	// the card less its gap, side bar and padding, less a pixel so we never guess short
	const max = COL - 2 - 3 - 24 - 1;
	n = 0;
	for (const para of text.split('\n')) {
		n++;
		let width = 0;
		for (const word of para.split(/(\s+)/)) {
			const w = ruler.measureText(word).width;
			if (width + w > max && width > 0 && word.trim()) {
				n++;
				width = 0;
			}
			width += w;
			while (width > max) {
				n++;
				width -= max;
			}
		}
	}
	if (seen.size > 20000) seen.clear();
	seen.set(key, n);
	return n;
}
export const heightOf = (a: Arg) =>
	lines(a.text, !!a.bold) * LINE + PAD + (a.note ? lines(a.note, false) * LINE : 0) + (a.ext || a.prep ? 16 : 0);

export type Placed = Cell & { y: number; h: number };

export function place(doc: Doc, flowId: string): { cells: Placed[]; byId: Map<string, Placed>; height: number } {
	const { cells, rows } = layout(doc, flowId);
	const rowH = new Array<number>(rows).fill(MIN);
	for (const c of cells)
		if (c.span === 1) rowH[c.row] = Math.max(rowH[c.row], heightOf(doc.args.get(c.id)!));
	// a card taller than all its answers stretches the last of their rows; inner cards first
	for (let i = cells.length - 1; i >= 0; i--) {
		const c = cells[i];
		if (c.span === 1) continue;
		let have = 0;
		for (let r = c.row; r < c.row + c.span; r++) have += rowH[r];
		const need = heightOf(doc.args.get(c.id)!);
		if (need > have) rowH[c.row + c.span - 1] += need - have;
	}
	const top = new Array<number>(rows + 1).fill(0);
	for (let r = 0; r < rows; r++) {
		// a little air between separate arguments
		top[r + 1] = top[r] + rowH[r] + 2;
	}
	const placed = cells.map((c) => ({ ...c, y: top[c.row], h: top[c.row + c.span] - top[c.row] - 2 }));
	return { cells: placed, byId: new Map(placed.map((c) => [c.id, c])), height: top[rows] };
}

type Card = { el: HTMLDivElement; area: HTMLTextAreaElement; sig: string };

export class Board {
	private cards = new Map<string, Card>();
	private holes = new Map<string, HTMLButtonElement>();
	private doc: Doc;
	private scroller: HTMLElement;
	private surface: HTMLElement;
	flow = '';
	focus: string | null = null;
	at = place({ flows: new Map(), args: new Map(), kids: new Map() }, '');
	drops = new Map<string, Drop>();
	answer: (id: string) => void = () => {};

	constructor(doc: Doc, scroller: HTMLElement, surface: HTMLElement) {
		this.doc = doc;
		this.scroller = scroller;
		this.surface = surface;
		scroller.addEventListener('scroll', () => this.paint(), { passive: true });
		new ResizeObserver(() => this.paint()).observe(scroller);
	}

	update(drops: Drop[]) {
		this.at = place(this.doc, this.flow);
		this.drops = new Map(drops.map((d) => [d.id, d]));
		const columns = this.doc.flows.get(this.flow)?.columns.length ?? 0;
		this.surface.style.width = columns * COL + 'px';
		this.surface.style.height = this.at.height + this.scroller.clientHeight * 0.5 + 'px';
		this.paint();
	}

	paint() {
		const flow = this.doc.flows.get(this.flow);
		const from = this.scroller.scrollTop - 400;
		const to = this.scroller.scrollTop + this.scroller.clientHeight + 400;
		const want = new Set<string>();
		const holes = new Set<string>();
		for (const c of this.at.cells) {
			if (!flow || ((c.y + c.h < from || c.y > to) && c.id !== this.focus)) continue;
			want.add(c.id);
			const a = this.doc.args.get(c.id)!;
			let card = this.cards.get(c.id);
			if (!card) this.cards.set(c.id, (card = this.make(c.id)));
			const drop = this.drops.get(c.id);
			const sig = [c.col, c.y, c.h, a.text, a.note, a.bold, a.crossed, a.ext, a.prep, sideOf(flow, c.col)].join('\u0001') + (drop ? 'd' : '');
			if (card.sig !== sig) {
				card.sig = sig;
				const s = card.el.style;
				s.transform = `translate(${c.col * COL}px, ${c.y}px)`;
				s.height = c.h + 'px';
				card.el.className = `card ${sideOf(flow, c.col)}${a.bold ? ' bold' : ''}${a.crossed ? ' crossed' : ''}${a.ext ? ' ext' : ''}${drop ? ' missed' : ''}`;
				card.el.dataset.tag = [a.ext && '→ extended', a.prep].filter(Boolean).join(' · ');
				card.el.dataset.note = a.note ?? '';
				// never rewrite the box being typed in
				if (card.area.value !== a.text) card.area.value = a.text;
				card.area.style.height = lines(a.text, !!a.bold) * LINE + 'px';
				card.area.scrollTop = 0;
			}
			if (drop) {
				holes.add(c.id);
				let hole = this.holes.get(c.id);
				if (!hole) {
					hole = document.createElement('button');
					hole.className = 'hole';
					hole.onclick = () => this.answer(c.id);
					this.holes.set(c.id, hole);
					this.surface.append(hole);
				}
				hole.textContent = `not answered in ${flow.columns[drop.due]}`;
				hole.style.transform = `translate(${drop.due * COL}px, ${c.y}px)`;
				hole.style.height = c.h + 'px';
			}
		}
		for (const [id, card] of this.cards)
			if (!want.has(id)) {
				this.cards.delete(id);
				card.el.remove();
			}
		for (const [id, hole] of this.holes)
			if (!holes.has(id)) {
				this.holes.delete(id);
				hole.remove();
			}
	}

	private make(id: string): Card {
		const el = document.createElement('div');
		const area = document.createElement('textarea');
		area.dataset.id = id;
		area.rows = 1;
		area.spellcheck = false;
		area.setAttribute('aria-label', 'argument');
		el.append(area);
		this.surface.append(el);
		return { el, area, sig: '' };
	}

	show(id: string, focus = true) {
		const c = this.at.byId.get(id);
		if (!c) return;
		this.focus = id;
		const s = this.scroller;
		if (c.y < s.scrollTop) s.scrollTop = c.y - 20;
		else if (c.y + Math.min(c.h, s.clientHeight) > s.scrollTop + s.clientHeight) s.scrollTop = c.y + c.h - s.clientHeight + 40;
		const x = c.col * COL;
		if (x < s.scrollLeft) s.scrollLeft = x;
		else if (x + COL > s.scrollLeft + s.clientWidth) s.scrollLeft = x + COL - s.clientWidth;
		this.paint();
		if (focus) this.cards.get(id)?.area.focus({ preventScroll: true });
	}

	/** The nearest argument above or below in the same speech. */
	near(id: string, step: 1 | -1): string | null {
		const from = this.at.byId.get(id);
		if (!from) return null;
		let best: Placed | null = null;
		for (const c of this.at.cells)
			if (c.col === from.col && (c.y - from.y) * step > 0 && (!best || (c.y - best.y) * step < 0)) best = c;
		return best?.id ?? null;
	}

	firstChild = (id: string) => kidsOf(this.doc, id)[0] ?? null;
}
