import { History, apply, flowsOf, kidsOf, newId, rankAt, removeOps, subtree, type Arg, type Doc, type Flow, type Op } from '../core/doc.ts';
import { between } from '../core/rank.ts';
import { drops, latestCol, sideOf, story, type Drop } from '../core/status.ts';
import { fromOld, toOld } from '../core/legacy.ts';
import { Board, COL, useFont } from './view.ts';
import { bringIn, load, save, whenSaveFails } from './store.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PF = ['AC', 'NC', 'AR', 'NR', 'AS', 'NS', 'AFF', 'NFF'];

const doc: Doc = await load();
const history = new History(doc);
const scroller = $('scroller');
const board = new Board(doc, scroller, $('surface'));
useFont(getComputedStyle(document.body).fontFamily);

// the speech being given, per flow, once tapped; otherwise the latest one written in
const nowOf = new Map<string, number>();
const now = () => nowOf.get(board.flow) ?? latestCol(doc, board.flow);
let panel: 'alerts' | 'story' | null = null;
let typing: { id: string; was: string } | null = null;

function run(ops: Op[]) {
	settle();
	save(doc, history.do(ops));
	refresh();
}
// closes the current typing visit, so it undoes as one step
function settle() {
	if (!typing) return;
	const a = doc.args.get(typing.id);
	if (a && a.text !== typing.was) history.record([{ t: 'set', id: a.id, patch: { text: typing.was } }]);
	typing = null;
}
function step(dir: 'undo' | 'redo') {
	settle();
	save(doc, history[dir]());
	if (!doc.flows.has(board.flow)) board.flow = flowsOf(doc)[0]?.id ?? '';
	refresh();
}

let queued = 0;
const refresh = () => {
	cancelAnimationFrame(queued);
	queued = 0;
	draw();
};
const later = () => (queued ||= requestAnimationFrame(refresh));

function draw() {
	const flows = flowsOf(doc);
	if (!doc.flows.has(board.flow)) board.flow = flows[0]?.id ?? '';
	const flow = doc.flows.get(board.flow);
	localStorage.setItem('rt-beta-flow', board.flow);
	const missed = flow ? drops(doc, flow.id, now()) : [];
	// shown first, so the board can measure its window
	$('empty').hidden = !!flow;
	scroller.hidden = !flow;
	board.update(missed);

	const tabs = $('tabs');
	tabs.replaceChildren(
		...flows.map((f) => {
			const b = document.createElement('button');
			b.textContent = f.title || 'no name';
			b.className = f.id === board.flow ? 'on' : '';
			b.onclick = () => open(f.id);
			b.ondblclick = () => {
				const title = prompt('Name this flow', f.title);
				if (title !== null) run([{ t: 'flow', id: f.id, value: { ...f, title: title.slice(0, 96) } }]);
			};
			return b;
		})
	);
	const heads = $('heads');
	const adders = $('adders');
	const key = flow ? flow.id + flow.columns.join() + flow.invert : '';
	if (heads.dataset.key !== key) {
		heads.dataset.key = key;
		heads.style.width = adders.style.width = (flow?.columns.length ?? 0) * COL + 'px';
		heads.replaceChildren(
			...(flow?.columns ?? []).map((name, i) => {
				const b = document.createElement('button');
				b.textContent = name;
				b.className = sideOf(flow!, i);
				b.title = 'Mark this as the speech being given';
				b.onclick = () => {
					nowOf.set(board.flow, i);
					refresh();
				};
				return b;
			})
		);
		adders.replaceChildren(
			...(flow?.columns ?? []).map((name, i) => {
				const b = document.createElement('button');
				b.textContent = '+';
				b.setAttribute('aria-label', `New argument in ${name}`);
				b.onclick = () => add(null, i);
				return b;
			})
		);
	}
	[...heads.children].forEach((h, i) => h.classList.toggle('now', i === now()));
	adders.style.transform = `translateY(${-scroller.clientHeight * 0.5 + 6}px)`;

	const mine = flow?.side;
	const owed = missed.filter((d) => !mine || d.by === mine).length;
	$('alerts').textContent = missed.length ? `Alerts ${mine ? owed : missed.length}` : 'Alerts';
	$('alerts').classList.toggle('hot', !!(mine ? owed : missed.length));
	drawPanel(missed, flow);
	$('touch').hidden = !board.focus || !doc.args.has(board.focus);
}

function drawPanel(missed: Drop[], flow?: Flow) {
	const el = $('panel');
	el.hidden = !panel || !flow;
	$('alerts').setAttribute('aria-expanded', String(panel === 'alerts'));
	$('story').setAttribute('aria-expanded', String(panel === 'story'));
	if (!panel || !flow) return;
	const out: HTMLElement[] = [];
	const head = (text: string) => out.push(Object.assign(document.createElement('h2'), { textContent: text }));
	const row = (small: string, text: string, id: string) => {
		const b = document.createElement('button');
		b.append(Object.assign(document.createElement('small'), { textContent: small }), text || '(empty)');
		b.onclick = () => board.show(id);
		out.push(b);
	};
	const note = (text: string) => out.push(Object.assign(document.createElement('p'), { textContent: text }));
	if (panel === 'alerts') {
		const sides = document.createElement('div');
		sides.className = 'sides';
		sides.append('I am ');
		for (const side of ['aff', 'neg'] as const) {
			const b = Object.assign(document.createElement('button'), { textContent: side });
			b.className = flow.side === side ? 'on' : '';
			b.onclick = () => run([{ t: 'flow', id: flow.id, value: { ...flow, side } }]);
			sides.append(b);
		}
		out.push(sides);
		note(`Speech now: ${flow.columns[now()]}. Tap a speech name to change it.`);
		const list = (title: string, items: Drop[]) => {
			head(title);
			if (!items.length) note('Nothing.');
			for (const d of items) row(`${flow.columns[d.col]}, missed in ${flow.columns[d.due]}`, doc.args.get(d.id)!.text, d.id);
		};
		if (flow.side) {
			list('You have not answered', missed.filter((d) => d.by === flow.side));
			list('They dropped', missed.filter((d) => d.by !== flow.side));
		} else list('Not answered', missed);
	} else {
		const s = board.focus ? story(doc, board.focus, now()) : null;
		head('Story of this argument');
		if (!s) note('Click an argument to see where it came from and where it went.');
		else {
			for (const t of s.steps) row(`${t.speech} · ${t.side} ${t.what}`, t.text, t.id);
			for (const d of s.dropped) row(`dropped by ${d.by} in ${flow.columns[d.due]}`, doc.args.get(d.id)!.text, d.id);
		}
	}
	el.replaceChildren(...out);
}

function open(id: string) {
	settle();
	board.flow = id;
	board.focus = null;
	refresh();
}

function newFlow(side: 'aff' | 'neg') {
	const flows = flowsOf(doc);
	const id = newId();
	const n = flows.length + 1;
	const first = newId();
	board.flow = id;
	// the neg flow starts at the neg case, so its columns alternate the other way
	const columns = side === 'aff' ? PF : ['NC', 'AR', 'NR', 'AS', 'NS', 'AFF', 'NFF'];
	run([
		{ t: 'flow', id, value: { id, title: `${side} ${n}`, invert: side === 'neg', columns, rank: between(flows.at(-1)?.rank ?? '') } },
		{ t: 'arg', id: first, value: { id: first, flow: id, col: 0, from: null, rank: 'U', text: '' } }
	]);
	board.show(first);
}

function add(from: string | null, col: number, index?: number, extra: Partial<Arg> = {}) {
	const flow = doc.flows.get(board.flow);
	if (!flow || col >= flow.columns.length || col < 0) return;
	const key = from ?? flow.id;
	const id = newId();
	run([{ t: 'arg', id, value: { id, flow: flow.id, col, from, rank: rankAt(doc, key, index ?? kidsOf(doc, key).length), text: '', ...extra } }]);
	board.show(id);
}

const actions = {
	answer: (a: Arg) => add(a.id, a.col + 1),
	below: (a: Arg) => add(a.from, a.col, kidsOf(doc, a.from ?? a.flow).indexOf(a.id) + 1),
	above: (a: Arg) => add(a.from, a.col, kidsOf(doc, a.from ?? a.flow).indexOf(a.id)),
	// carried to your own side's next speech, skipping theirs
	extend: (a: Arg) => add(a.id, a.col + 2, 0, { ext: true, text: a.text }),
	cross: (a: Arg) => run([{ t: 'set', id: a.id, patch: { crossed: !a.crossed } }]),
	bold: (a: Arg) => run([{ t: 'set', id: a.id, patch: { bold: !a.bold } }]),
	remove: (a: Arg) => {
		const next = board.near(a.id, -1) ?? a.from ?? board.near(a.id, 1);
		const size = subtree(doc, a.id).length;
		run(removeOps(doc, a.id));
		board.focus = null;
		if (next && doc.args.has(next)) board.show(next);
		else refresh();
		if (size > 1) say(`Deleted ${size} arguments. Undo brings them back.`);
	},
	// move an argument to an earlier or later speech, leaving a gap if need be
	shift: (a: Arg, by: 1 | -1) => {
		const flow = doc.flows.get(a.flow)!;
		const col = a.col + by;
		const floor = a.from ? doc.args.get(a.from)!.col + 1 : 0;
		const ceiling = Math.min(flow.columns.length, ...kidsOf(doc, a.id).map((k) => doc.args.get(k)!.col)) - 1;
		if (col < floor || col > ceiling) return;
		run([{ t: 'set', id: a.id, patch: { col } }]);
		board.show(a.id);
	}
};

let hide = 0;
function say(text: string) {
	const el = $('status');
	el.textContent = text;
	el.hidden = false;
	clearTimeout(hide);
	hide = window.setTimeout(() => (el.hidden = true), 4000);
}
whenSaveFails(() => say('Not saved: this device refused. Download the flow to keep it.'));
board.answer = (id) => actions.answer(doc.args.get(id)!);

document.addEventListener('focusin', (e) => {
	const id = (e.target as HTMLElement).dataset?.id;
	if (!id) return;
	if (typing?.id !== id) settle();
	board.focus = id;
	const a = doc.args.get(id);
	if (a) typing ??= { id, was: a.text };
	later();
});
document.addEventListener('input', (e) => {
	const area = e.target as HTMLTextAreaElement;
	const id = area.dataset?.id;
	if (!id || !doc.args.has(id)) return;
	typing ??= { id, was: doc.args.get(id)!.text };
	const ops: Op[] = [{ t: 'set', id, patch: { text: area.value } }];
	apply(doc, ops);
	save(doc, ops);
	later();
});

document.addEventListener('keydown', (e) => {
	const mod = e.ctrlKey || e.metaKey;
	const key = e.key.toLowerCase();
	if (mod && key === 'z') {
		e.preventDefault();
		return step(e.shiftKey ? 'redo' : 'undo');
	}
	const area = e.target as HTMLTextAreaElement;
	const a = area.dataset?.id ? doc.args.get(area.dataset.id) : undefined;
	if (!a) return;
	const go = (id: string | null | undefined) => {
		if (id) board.show(id);
	};
	const atStart = area.selectionStart === 0 && area.selectionEnd === 0;
	const atEnd = area.selectionStart === area.value.length;
	let did = true;
	if (key === 'enter') e.shiftKey ? actions.answer(a) : e.altKey ? actions.above(a) : actions.below(a);
	else if (mod && key === 'e') actions.extend(a);
	else if (mod && key === 'b') actions.bold(a);
	else if (mod && e.shiftKey && key === 'x') actions.cross(a);
	else if (mod && key === 'backspace') actions.remove(a);
	else if (key === 'backspace' && !area.value && !kidsOf(doc, a.id).length) actions.remove(a);
	else if (e.altKey && key === 'arrowright') actions.shift(a, 1);
	else if (e.altKey && key === 'arrowleft') actions.shift(a, -1);
	else if (key === 'arrowup' && atStart) go(board.near(a.id, -1));
	else if (key === 'arrowdown' && atEnd) go(board.near(a.id, 1));
	else if (key === 'arrowleft' && atStart) go(a.from);
	else if (key === 'arrowright' && atEnd) go(board.firstChild(a.id));
	else if (key === 'tab') {
		const next = board.near(a.id, e.shiftKey ? -1 : 1);
		if (next) go(next);
		else if (!e.shiftKey) actions.below(a);
	} else did = false;
	if (did) e.preventDefault();
});

// keep the keyboard up when a touch button is pressed
$('touch').addEventListener('pointerdown', (e) => e.preventDefault());
$('touch').addEventListener('click', (e) => {
	const what = (e.target as HTMLElement).dataset.do as keyof typeof actions | undefined;
	const a = board.focus ? doc.args.get(board.focus) : undefined;
	if (what && a && what !== 'shift') actions[what](a);
});
$('aff').onclick = () => newFlow('aff');
$('neg').onclick = () => newFlow('neg');
$('undo').onclick = () => step('undo');
$('redo').onclick = () => step('redo');
for (const name of ['alerts', 'story'] as const)
	$(name).onclick = () => {
		panel = panel === name ? null : name;
		refresh();
	};
const menu = (open: boolean) => {
	$('menu').hidden = !open;
	$('more').setAttribute('aria-expanded', String(open));
};
$('more').onclick = () => menu(!!$('menu').hidden);
addEventListener('click', (e) => {
	if (!(e.target as HTMLElement).closest('#more, #menu')) menu(false);
});
function copyIn(quiet = false) {
	settle();
	const ops = bringIn(doc);
	save(doc, ops);
	const count = ops.filter((o) => o.t === 'flow').length;
	if (count) say(`Copied ${count} flow${count === 1 ? '' : 's'} from the main site.`);
	else if (!quiet) say('No new flows to copy.');
	refresh();
}
$('bring').onclick = () => (menu(false), copyIn());
$('download').onclick = () => {
	menu(false);
	const flow = doc.flows.get(board.flow);
	if (!flow) return;
	const one: Doc = { flows: new Map([[flow.id, flow]]), args: doc.args, kids: doc.kids };
	const url = URL.createObjectURL(new Blob([JSON.stringify(toOld(one))], { type: 'application/json' }));
	const link = Object.assign(document.createElement('a'), { href: url, download: `${flow.title || 'flow'}.json` });
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$<HTMLInputElement>('file').onchange = async (e) => {
	const input = e.target as HTMLInputElement;
	const file = input.files?.[0];
	input.value = '';
	menu(false);
	if (!file) return;
	try {
		const read = fromOld(JSON.parse(await file.text()));
		const ids = new Map<string, string>();
		const fresh = (id: string) => ids.get(id) ?? ids.set(id, newId()).get(id)!;
		let rank = flowsOf(doc).at(-1)?.rank ?? '';
		const ops: Op[] = [];
		for (const f of flowsOf(read)) {
			rank = between(rank);
			ops.push({ t: 'flow', id: fresh(f.id), value: { ...f, id: fresh(f.id), rank } });
		}
		for (const a of read.args.values())
			ops.push({ t: 'arg', id: fresh(a.id), value: { ...a, id: fresh(a.id), flow: fresh(a.flow), from: a.from && fresh(a.from) } });
		board.flow = ops[0]?.id ?? board.flow;
		run(ops);
	} catch {
		say('That is not a flow file.');
	}
};
$('drop-flow').onclick = () => {
	menu(false);
	const flow = doc.flows.get(board.flow);
	if (!flow) return;
	const ops: Op[] = [...kidsOf(doc, flow.id)].flatMap((id) => removeOps(doc, id));
	run([...ops, { t: 'flow', id: flow.id, value: null }]);
	say('Flow deleted. Undo brings it back.');
};
addEventListener('resize', later);

board.flow = localStorage.getItem('rt-beta-flow') ?? '';
if (!doc.flows.size) copyIn(true);
refresh();
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/beta/sw.js', { scope: '/beta/' });
