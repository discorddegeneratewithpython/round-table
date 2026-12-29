// The line to the room that stays open, so partners see typing as it happens.
// It only carries what's on screen. Saving still goes through the normal requests,
// so if this drops (blocked wifi, dead spot) nothing is lost, it's just slower.
import { get, writable } from 'svelte/store';
import { peers } from './presence';
import type { Board } from './partnerView';
import { shift } from './marks';
import { splice } from './merge';

type Typing = Record<string, { t: string; when: number }>;
// What each partner has typed that the room's copy may not show yet.
export const liveText = writable<Record<string, Typing>>({});
export const liveOpen = writable(false);

const KEEP = 5000;
const GAP = 24; // send the first change immediately; bundle bursts
let socket: WebSocket | undefined;
let open = false;
let canPreview = false;
let session = '';
let retry: ReturnType<typeof setTimeout> | undefined;
let beat: ReturnType<typeof setInterval> | undefined;
let wait = 1000;
let heard = 0;
let changed: (version: number) => void = () => {};

// Boxes I've sent lately, and what I last said was in them.
const mine = new Map<string, { t: string; when: number }>();
const queued = new Map<string, object>();
let sendTimer: ReturnType<typeof setTimeout> | undefined;
let at = '';

function push(message: object) {
	if (open && socket?.readyState === 1 && socket.bufferedAmount < 32_000)
		socket.send(JSON.stringify(message));
}

function drain() {
	sendTimer = undefined;
	for (const message of queued.values()) push(message);
	queued.clear();
}

export function sendText(box: string, text: string) {
	if (!open) return;
	const t = text.slice(0, 4000);
	mine.set(box, { t, when: Date.now() });
	enqueue(`text:${box}`, { t: 'text', box, text: t });
}

function enqueue(key: string, value: object) {
	queued.set(key, value);
	// The first letter goes at once; the rest are bundled.
	if (!sendTimer) {
		drain();
		sendTimer = setTimeout(drain, GAP);
	}
}

// Send just the changed words, never the whole card. The saved edit still goes
// through the ordinary outbox, including when this hint is blocked or dropped.
export function sendDraft(to: string, box: string, base: string, draft: string) {
	if (!canPreview) return;
	const { from, to: end, ins } = splice(base, draft);
	const cut = end > from;
	enqueue(`draft:${to}:${box}`, { t: 'draft', to, box, text: ins.slice(0, 160), cut });
}

type Draft = { from: string; name: string; text: string; cut: boolean };
const cards = new Map<
	string,
	{
		show: (drafts: Draft[]) => void;
		drafts: Map<string, Draft>;
		timers: Map<string, ReturnType<typeof setTimeout>>;
	}
>();

// Only the mounted card being edited updates. Other cards don't subscribe.
export function showDrafts(box: string, show: (drafts: Draft[]) => void) {
	const card = {
		show,
		drafts: new Map<string, Draft>(),
		timers: new Map<string, ReturnType<typeof setTimeout>>()
	};
	cards.set(box, card);
	return () => {
		for (const timer of card.timers.values()) clearTimeout(timer);
		if (cards.get(box) === card) cards.delete(box);
	};
}

function showDraft(box: string, draft: Draft) {
	const card = cards.get(box);
	if (!card) return;
	clearTimeout(card.timers.get(draft.from));
	const remove = () => {
		card.timers.delete(draft.from);
		if (card.drafts.delete(draft.from)) card.show([...card.drafts.values()]);
	};
	if (!draft.text && !draft.cut) return remove();
	card.drafts.set(draft.from, draft);
	card.show([...card.drafts.values()]);
	card.timers.set(draft.from, setTimeout(remove, 2400));
}

// Undo, a partner's change or a merge can alter a box I already described.
export function resend(current: (box: string) => string | undefined) {
	for (const [box, sent] of mine) {
		if (Date.now() - sent.when > KEEP * 2) mine.delete(box);
		else {
			const now = current(box);
			if (now !== undefined && now.slice(0, 4000) !== sent.t) sendText(box, now);
		}
	}
}

export function sendPlace(box: string) {
	if (box === at) return;
	at = box;
	push({ t: 'at', box });
}

function place(id: string, name: string, box: string) {
	const list = get(peers);
	const previous = list.find((p) => p.id === id);
	if ((!previous && !box) || (previous?.at === box && previous.name === name)) return;
	const rest = list.filter((p) => p.id !== id);
	peers.set(box ? [...rest, { id, name, at: box }] : rest);
}

function hear(data: string) {
	heard = Date.now();
	if (data === 'pong') return;
	let m;
	try {
		m = JSON.parse(data);
	} catch {
		return;
	}
	if (m.t === 'ready') {
		open = true;
		canPreview = m.preview === true;
		wait = 1000;
		liveOpen.set(true);
		if (at) push({ t: 'at', box: at });
	} else if (m.t === 'changed') changed(Number(m.v));
	else if (m.t === 'text') {
		liveText.update((all) => ({
			...all,
			[m.from]: { ...all[m.from], [m.box]: { t: m.text, when: Date.now() } }
		}));
		place(m.from, m.name, m.box);
	} else if (m.t === 'draft') showDraft(m.box, m);
	else if (m.t === 'at') place(m.from, m.name, m.box);
}

// Forgets what the room's copy has caught up with, or what's too old to trust.
export function settle(partners: { id?: string; boards?: Board[] | null }[]) {
	const all = get(liveText);
	if (!Object.keys(all).length) return;
	const next: Record<string, Typing> = {};
	for (const p of partners) {
		const typing = p.id ? all[p.id] : undefined;
		if (!p.id || !typing) continue;
		const saved = new Map(p.boards?.flatMap((b) => b.boxes.map((x) => [x.id, x.t] as const)));
		const left = Object.entries(typing).filter(
			([box, v]) => Date.now() - v.when < KEEP && saved.get(box) !== v.t
		);
		if (left.length) next[p.id] = Object.fromEntries(left);
	}
	const size = (t: Record<string, Typing>) =>
		Object.values(t).reduce((n, v) => n + Object.keys(v).length, 0);
	if (size(next) !== size(all)) liveText.set(next);
}

export function withLive(board: Board, typing?: Typing): Board {
	if (!typing) return board;
	return {
		...board,
		boxes: board.boxes.map((box) => {
			const now = box.id ? typing[box.id] : undefined;
			return now && now.t !== box.t
				? { ...box, t: now.t, m: box.m && shift(box.m, box.t, now.t) }
				: box;
		})
	};
}

function close() {
	open = false;
	canPreview = false;
	clearTimeout(sendTimer);
	sendTimer = undefined;
	queued.clear();
	for (const card of cards.values()) {
		for (const timer of card.timers.values()) clearTimeout(timer);
		card.timers.clear();
		if (card.drafts.size) {
			card.drafts.clear();
			card.show([]);
		}
	}
	liveOpen.set(false);
	// Without the line these would only go stale; the saved copy takes over.
	liveText.set({});
	clearInterval(beat);
	if (socket) {
		socket.onclose = socket.onmessage = socket.onopen = null;
		socket.close();
		socket = undefined;
	}
}

function dial(code: string, token: string) {
	close();
	clearTimeout(retry);
	const again = () => {
		close();
		clearTimeout(retry);
		if (session !== token) return;
		retry = setTimeout(() => dial(code, token), wait);
		wait = Math.min(wait * 2, 15_000);
	};
	try {
		socket = new WebSocket(
			`${location.protocol === 'https:' ? 'wss' : 'ws'}://${
				location.host
			}/api/round/live?code=${code}`
		);
	} catch {
		again();
		return;
	}
	heard = Date.now();
	socket.onopen = () => socket?.send(JSON.stringify({ t: 'hello', token, preview: 1 }));
	socket.onmessage = (e) => hear(String(e.data));
	socket.onclose = again;
	// A dead spot doesn't always close the line, so silence does.
	beat = setInterval(() => {
		if (Date.now() - heard > 25_000) again();
		else if (socket?.readyState === 1) socket.send('ping');
	}, 10_000);
}

// An empty token hangs up.
export function follow(code: string, token: string, onChanged: (version: number) => void) {
	changed = onChanged;
	if (token === session) return;
	session = token;
	mine.clear();
	queued.clear();
	liveText.set({});
	wait = 1000;
	if (token) dial(code, token);
	else {
		clearTimeout(retry);
		close();
	}
}
