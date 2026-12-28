import test from 'node:test';
import assert from 'node:assert/strict';
import { between } from '../core/rank.ts';
import { apply, History, newDoc, rankAt, removeOps, kidsOf, type Arg, type Doc, type Op } from '../core/doc.ts';
import { layout } from '../core/layout.ts';
import { drops, story } from '../core/status.ts';
import { fromOld, toOld } from '../core/legacy.ts';

const PF = ['AC', 'NC', 'AR', 'NR', 'AS', 'NS', 'AFF', 'NFF'];
function flow(): Doc {
	const doc = newDoc();
	apply(doc, [{ t: 'flow', id: 'f', value: { id: 'f', title: 'R1', invert: false, columns: PF, rank: 'U' } }]);
	return doc;
}
function add(doc: Doc, id: string, col: number, from: string | null, text = id, extra: Partial<Arg> = {}) {
	const key = from ?? 'f';
	const value: Arg = { id, flow: 'f', col, from, rank: rankAt(doc, key, kidsOf(doc, key).length), text, ...extra };
	apply(doc, [{ t: 'arg', id, value }]);
}
let seed = 7;
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;

test('order keys always fit between their neighbours', () => {
	const keys: string[] = [];
	for (let i = 0; i < 4000; i++) {
		const at = random(3) === 0 ? random(keys.length + 1) : random(2) ? 0 : keys.length;
		const key = between(keys[at - 1] ?? '', keys[at]);
		assert.ok((keys[at - 1] ?? '') < key && (keys[at] === undefined || key < keys[at]), key);
		keys.splice(at, 0, key);
	}
});

test('random edits undo all the way back and redo to the same place', () => {
	const doc = flow();
	const history = new History(doc);
	const snap = () => JSON.stringify([[...doc.args.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), layout(doc, 'f')]);
	const start = snap();
	for (let i = 0; i < 600; i++) {
		const ids = [...doc.args.keys()];
		const pick = ids[random(ids.length || 1)];
		const roll = random(10);
		if (roll < 5 || !pick) {
			const parent = pick && random(2) ? doc.args.get(pick)! : null;
			const from = parent && parent.col < 7 ? parent.id : null;
			const key = from ?? 'f';
			const id = 'n' + i;
			history.do([{ t: 'arg', id, value: { id, flow: 'f', col: from ? parent!.col + 1 : 0, from, rank: rankAt(doc, key, random(kidsOf(doc, key).length + 1)), text: 'x' } }]);
		} else if (roll < 8) history.do([{ t: 'set', id: pick, patch: { text: 't' + i, bold: !!random(2) } }]);
		else history.do(removeOps(doc, pick));
	}
	const end = snap();
	while (history.undo().length);
	assert.equal(snap(), start);
	while (history.redo().length);
	assert.equal(snap(), end);
});

test('two devices applying the same edits in either order agree', () => {
	const a = flow();
	const b = flow();
	const make = (id: string): Op => ({ t: 'arg', id, value: { id, flow: 'f', col: 0, from: null, rank: 'U', text: id } });
	apply(a, [make('one'), make('two')]);
	apply(b, [make('two'), make('one')]);
	assert.deepEqual(kidsOf(a, 'f'), kidsOf(b, 'f'));
});

test('dropped arguments are the ones whose answer speech has gone by', () => {
	const doc = flow();
	add(doc, 'prices', 0, null);
	add(doc, 'jobs', 0, null);
	add(doc, 'nolink', 1, 'prices');
	assert.deepEqual(drops(doc, 'f', 1), [], 'NC is still being given');
	assert.deepEqual(drops(doc, 'f', 2).map((d) => [d.id, d.by]), [['jobs', 'neg']]);
	add(doc, 'front', 2, 'nolink');
	add(doc, 'turn', 3, 'jobs');
	assert.deepEqual(drops(doc, 'f', 4).map((d) => [d.id, d.by]), [['front', 'neg']]);
	assert.deepEqual(drops(doc, 'f', 5).map((d) => [d.id, d.by]), [['front', 'neg'], ['turn', 'aff']]);
});

test('an argument can skip speeches and keeps its story', () => {
	const doc = flow();
	add(doc, 'prices', 0, null);
	add(doc, 'nolink', 1, 'prices');
	add(doc, 'front', 2, 'nolink');
	add(doc, 'ext', 4, 'front', 'extend', { ext: true });
	assert.deepEqual(story(doc, 'ext')!.steps.map((s) => [s.speech, s.what]), [
		['AC', 'introduced'], ['NC', 'answered'], ['AR', 'frontlined'], ['AS', 'extended']
	]);
	assert.equal(layout(doc, 'f').cells.find((c) => c.id === 'ext')!.col, 4);
});

test('today’s flow files open, and go back without losing anything', () => {
	const box = (parent: string, level: number, content: string, children: string[] = [], extra = {}) =>
		({ value: { tag: 'box', content, flowId: 'f', ...extra }, level, parent, children });
	const old = {
		version: 1,
		sideDocText: 'side',
		nodes: {
			root: { value: { tag: 'root' }, level: -1, parent: null, children: ['f'] },
			f: { value: { tag: 'flow', content: 'R1', invert: true, columns: PF }, level: 0, parent: 'root', children: ['a', 'gap'] },
			a: box('f', 1, 'case', ['arrow'], { bold: true, note: 'say the year', prep: 'read' as const }),
			arrow: box('a', 2, '', ['later'], { isExtension: true }),
			later: box('arrow', 3, 'extended'),
			gap: box('f', 1, '', ['new'], { empty: true }),
			new: box('gap', 2, 'their own offence', [], { crossed: true })
		}
	};
	const before = JSON.stringify(old);
	const doc = fromOld(old);
	assert.equal(JSON.stringify(old), before);
	assert.deepEqual([...doc.args.keys()].sort(), ['a', 'later', 'new']);
	assert.equal(doc.args.get('later')!.from, 'a');
	assert.equal(doc.args.get('later')!.ext, true);
	assert.equal(doc.args.get('new')!.col, 1);
	const again = fromOld(toOld(doc));
	assert.deepEqual([...again.args.values()], [...doc.args.values()]);
});

test('a huge flow stays quick', () => {
	const doc = flow();
	for (let r = 0; r < 2500; r++) {
		let from: string | null = null;
		for (let c = 0; c < 4; c++) {
			const id: string = `${r}-${c}`;
			add(doc, id, c, from, 'argument');
			from = id;
		}
	}
	const t = performance.now();
	layout(doc, 'f');
	drops(doc, 'f', 5);
	const ms = performance.now() - t;
	console.log(`10,000 arguments: layout and drop check in ${ms.toFixed(0)}ms`);
	assert.ok(ms < 250);
});
