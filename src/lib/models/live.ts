// The line to the room that stays open, so partners see typing as it happens.
// It only carries what's on screen. Saving still goes through the normal requests,
// so if this drops (blocked wifi, dead spot) nothing is lost, it's just slower.
import { get, writable } from 'svelte/store';
import { peers } from './presence';
import type { Board } from './partnerView';
import { shift } from './marks';
import { splice } from './merge';

// The flow both partners type in has its own line (see cards.ts). Card locks for it
// travel there.
export const SHARED = '00000000-0000-0000-0000-000000000000';
let sharedSend: ((message: object) => void) | undefined;
let sharedDrop = () => {};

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
// Hangs up and redials now, without waiting for the browser to notice the line is dead.
let giveUp = () => {};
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
	if ((message as { owner?: string }).owner === SHARED) return void sharedSend?.(message);
	if (open && socket?.readyState === 1 && socket.bufferedAmount < 32_000)
		socket.send(JSON.stringify(message));
}

// Read-only rendering of a partner's confirmed typing. This must never set the
// card's own value: the normal edit outbox is how the words get saved and merged.
export type CardView = { from: string; name: string; until: number; preview?: { text: string; was: string } };
const cardViews = new Map<string, CardView>();
const cardTimers = new Map<string, ReturnType<typeof setTimeout>>();
const cardListeners = new Map<string, Set<() => void>>();
let ownSeat = '';
type QueuedKey = { field: HTMLTextAreaElement; text: string; pending: (input: InputEvent) => void };
let claim: { owner: string; box: string; until: number; pending?: ReturnType<typeof setTimeout>; firstKeys?: QueuedKey } | undefined;
const legacySeats = new Map<string, number>();
const cardKey = (owner: string, box: string) => `${owner}/${box}`;
const updateCard = (box: string) => cardListeners.get(box)?.forEach((fn) => fn());

export function watchCard(box: string, to: string, fn: (view?: CardView) => void) {
	const list = cardListeners.get(box) ?? new Set();
	const read = () => fn(cardViews.get(cardKey(to || ownSeat, box)));
	list.add(read);
	cardListeners.set(box, list);
	read();
	return () => { list.delete(read); if (!list.size) cardListeners.delete(box); };
}

export function requestCard(box: string, to = ''): 'off' | 'held' | 'pending' | { name: string } {
	const owner = to || ownSeat;
	if (owner === SHARED ? !sharedSend : !open || !ownSeat || (legacySeats.get(owner) ?? 0) > Date.now()) return 'off';
	const view = cardViews.get(cardKey(owner, box));
	if (view && view.until > Date.now()) return { name: view.name };
	if (claim?.owner === owner && claim.box === box) {
		if (claim.until > Date.now()) return 'held';
		if (claim.pending) return 'pending';
	}
	if (claim) releaseCard(claim.box, claim.owner);
	const next: NonNullable<typeof claim> = { owner, box, until: 0 };
	claim = next;
	next.pending = setTimeout(() => {
		// socket.close() alone can sit for 20s on a dead line, holding the typed letters
		if (claim === next && !next.until) (owner === SHARED ? sharedDrop : giveUp)();
	}, 1400);
	push({ t: 'cardClaim', owner, box });
	return 'pending';
}

// A letter can arrive before a round trip (especially after an idle expiry).
// Keep plain typing locally until the room says yes, rather than dropping the
// first key or exposing an unapproved edit. Never replay into a different field.
export function keepFirstKey(event: InputEvent, pending: QueuedKey['pending'], box: string, to = '') {
	if (!claim || !claim.pending || claim.box !== box || claim.owner !== (to || ownSeat) ||
		!(event.target instanceof HTMLTextAreaElement) || !event.cancelable ||
		event.isComposing || event.inputType !== 'insertText' || !event.data) return false;
	const field = event.target;
	if (!claim.firstKeys || claim.firstKeys.field !== field) claim.firstKeys = { field, pending, text: '' };
	claim.firstKeys.text += event.data;
	event.preventDefault();
	return true;
}

function playFirstKeys(queued?: QueuedKey) {
	if (!queued) return;
	const { field, text, pending } = queued;
	if (document.activeElement !== field || !field.isConnected || field.readOnly) return;
	const options = { inputType: 'insertText', data: text, cancelable: true, bubbles: true };
	const before = new InputEvent('beforeinput', options);
	pending(before);
	if (before.defaultPrevented) return;
	const start = field.selectionStart;
	const end = field.selectionEnd;
	const cap = field.maxLength < 0 ? text.length : Math.max(0, field.maxLength - (field.value.length - end + start));
	if (!cap) return;
	field.setRangeText(text.slice(0, cap), start, end, 'end');
	field.dispatchEvent(new InputEvent('input', { ...options, cancelable: false }));
}

export function releaseCard(box: string, to = '') {
	const owner = to || ownSeat;
	if (!claim || claim.owner !== owner || claim.box !== box) return;
	if (sendTimer) clearTimeout(sendTimer);
	drain(); // the last input on this lease goes before the release frame
	clearTimeout(claim.pending);
	claim = undefined;
	push({ t: 'cardFree', owner, box });
}

// Some flow buttons deliberately keep the old textarea focused. A tap outside
// the card should still end the lease, without changing what those buttons do.
export function releaseAway(target: EventTarget | null) {
	if (!claim || !(target instanceof Element)) return;
	const area = target.closest<HTMLElement>('[data-box]');
	if (area?.dataset.box !== claim.box) releaseCard(claim.box, claim.owner);
}

export function lineText(box: string, text: string, to = '', was = '') {
	const owner = to || ownSeat;
	if (!claim || claim.owner !== owner || claim.box !== box || claim.until <= Date.now()) return false;
	enqueue(`card:${owner}:${box}`, { t: 'cardText', owner, box, text: text.slice(0, 4000), was: was.slice(0, 4000) });
	return true;
}

function showCard(owner: string, box: string, view?: CardView) {
	const key = cardKey(owner, box);
	clearTimeout(cardTimers.get(key));
	cardTimers.delete(key);
	if (view) {
		cardViews.set(key, view);
		const delay = view.until - Date.now();
		// Let the HTTP save catch up after release, without leaving the card locked.
		cardTimers.set(key, setTimeout(() => showCard(owner, box,
			delay > 0 && view.preview ? { ...view, until: 0 } : undefined), delay > 0 ? delay : 5000));
	} else cardViews.delete(key);
	updateCard(box);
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
	if (!canPreview || to === SHARED) return;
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

function hearCard(m: any) {
	if (m.t === 'cardHeld' || m.t === 'cardLegacy' || m.t === 'cardExpired' || m.t === 'cardDenied') {
		if (claim && claim.owner === m.owner && claim.box === m.box) {
			clearTimeout(claim.pending);
			claim.pending = undefined;
			const keys = claim.firstKeys;
			claim.firstKeys = undefined;
			if (m.t === 'cardHeld') {
				claim.until = Date.now() + 4500;
				playFirstKeys(keys);
			} else {
				claim = undefined;
				if (m.t === 'cardLegacy') {
					legacySeats.set(m.owner, Date.now() + 3000);
					playFirstKeys(keys);
				}
			}
		}
		if (m.t === 'cardDenied') showCard(m.owner, m.box, { from: m.from, name: m.name, until: Date.now() + m.ms });
	} else if (m.t === 'cardBusy' || m.t === 'cardText' || m.t === 'cardFree') {
		const previous = cardViews.get(cardKey(m.owner, m.box));
		if (m.t === 'cardFree') {
			if (previous && previous.from === m.from) showCard(m.owner, m.box, previous.preview
				? { ...previous, until: 0 } : undefined);
		} else {
			showCard(m.owner, m.box, { from: m.from, name: m.name, until: Date.now() + m.ms,
				preview: m.t === 'cardText' ? { text: m.text, was: m.was } : previous && previous.from === m.from ? previous.preview : undefined });
			if (m.t === 'cardText' && m.from === m.owner) {
				liveText.update((all) => ({ ...all, [m.owner]: { ...all[m.owner], [m.box]: { t: m.text, when: Date.now() } } }));
			}
		}
	}
}

// The shared line is up (send) or gone (nothing).
export function sharedLine(send?: (message: object) => void, drop: () => void = () => {}) {
	const lost = !send;
	sharedSend = send;
	sharedDrop = drop;
	if (!lost) return;
	const keys = claim?.owner === SHARED ? claim.firstKeys : undefined;
	if (claim?.owner === SHARED) {
		clearTimeout(claim.pending);
		claim = undefined;
	}
	for (const key of [...cardViews.keys()])
		if (key.startsWith(SHARED)) showCard(SHARED, key.slice(SHARED.length + 1));
	playFirstKeys(keys);
}
export function hearShared(data: string) {
	try {
		const m = JSON.parse(data);
		if (String(m.t).startsWith('card')) hearCard(m);
	} catch {
		/* not ours */
	}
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
		ownSeat = m.lock === true ? m.self : '';
		wait = 1000;
		liveOpen.set(true);
		if (at) push({ t: 'at', box: at });
	} else if (String(m.t).startsWith('card')) {
		hearCard(m);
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

function close(recoverInput = false) {
	const mineShared = claim?.owner === SHARED;
	const keys = mineShared ? undefined : claim?.firstKeys;
	open = false;
	canPreview = false;
	ownSeat = '';
	if (!mineShared) {
		clearTimeout(claim?.pending);
		claim = undefined;
	}
	legacySeats.clear();
	for (const [key, timer] of cardTimers) if (!key.startsWith(SHARED)) clearTimeout(timer), cardTimers.delete(key);
	for (const key of [...cardViews.keys()]) if (!key.startsWith(SHARED)) cardViews.delete(key);
	for (const box of cardListeners.keys()) updateCard(box);
	if (recoverInput) playFirstKeys(keys);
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
		close(true);
		clearTimeout(retry);
		if (session !== token) return;
		retry = setTimeout(() => dial(code, token), wait);
		wait = Math.min(wait * 2, 15_000);
	};
	giveUp = again;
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
	socket.onopen = () => socket?.send(JSON.stringify({ t: 'hello', token, preview: 1, lock: 1 }));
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
