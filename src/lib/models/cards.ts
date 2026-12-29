// Sending cards to a partner in the round, and hearing about the ones they send.
import { writable, get } from 'svelte/store';
import { base } from '$app/paths';
import type { Block, CardDoc, Received } from './speechDoc';

export type Incoming = Received & { from: string; key: string };
export type Receipt = { cid: string; to: string; key: string; state: 'sent' | 'added' | 'dismissed' };
export type Outgoing = {
	key: string;
	text: string;
	under: string;
	ready: boolean;
	doc?: CardDoc;
	/** Where I want it in their speech: a line's id, '' for the top, null for the end. */
	after?: string | null;
	afterLabel?: string;
	batch?: string;
	n?: number;
};
/** One heading of a speech: all a partner ever sees of it. */
export type Line = { id: string; kind: Block['kind']; label: string };

export const lineLabel = (b: Block) =>
	((b.doc && !b.edited ? b.doc.tag : b.text.split('\n')[0]) || '(empty line)').slice(0, 100);
/** A line's name between partners, without giving away my file names. */
export function lineId(key: string) {
	let a = 0x811c9dc5;
	let b = 0x01000193;
	for (let i = 0; i < key.length; i++) {
		a = Math.imul(a ^ key.charCodeAt(i), 0x01000193);
		b = Math.imul(b ^ key.charCodeAt(i), 0x5bd1e995);
	}
	return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** Cards waiting for me to choose their spots before they go. */
export type Placing = { to: string; who: string; from: string; cards: Outgoing[]; close: () => void };
export const placingCards = writable<Placing | null>(null);
export const placeCards = (to: string, who: string, from: string, cards: Outgoing[]) =>
	new Promise<void>((close) => placingCards.set({ to, who, from, cards, close }));

type Box = {
	/** Connected to the round's card box. */
	on: boolean;
	/** Partners who have this round open in Revolution right now. */
	here: string[];
	inbox: Incoming[];
	sent: Receipt[];
};

const empty: Box = { on: false, here: [], inbox: [], sent: [] };
export const cardBox = writable<Box>(empty);

let code = '';
let token = '';
let timer: ReturnType<typeof setTimeout> | undefined;

const gone = new Set<string>();
let line: WebSocket | undefined;

/** Told to look as soon as something changes; the timer below covers a dropped line. */
function listen() {
	const at = token;
	if (!at || (line && line.readyState <= WebSocket.OPEN)) return;
	const ws = new WebSocket(
		`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${base}/api/cards?code=${code}`
	);
	line = ws;
	ws.onopen = () => ws.send(at);
	ws.onmessage = () => void poll();
}

async function post(data: object) {
	let res: Response;
	let value: any;
	try {
		res = await fetch(`${base}/api/cards`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'x-round-token': token },
			body: JSON.stringify({ code, ...data }),
			signal: AbortSignal.timeout(10_000)
		});
		value = await res.json();
	} catch {
		// the browser's own words ("Load failed") tell a debater nothing
		throw new Error("Couldn't reach your partner. Check your connection and try again.");
	}
	if (!res.ok) throw new Error(value.error || "That didn't send. Try again.");
	return value;
}

async function ask(data: object) {
	const at = token;
	const value = await post(data);
	if (at !== token) return;
	// a reply already on its way can't bring back a card I've just dealt with
	const inbox = (value.inbox as Incoming[]).filter((c) => !gone.has(c.cid));
	cardBox.set({ on: true, here: value.here, inbox, sent: value.sent });
}

/** Their speech's headings, or null if their phone hasn't said yet. */
export const theirSpeech = async (of: string): Promise<Line[] | null> =>
	(await post({ action: 'speech', of })).lines;

let shared = '';
let sharing: ReturnType<typeof setTimeout> | undefined;
/** Keep my speech's headings where a partner can place cards against them. */
export function shareSpeech(blocks: Block[]) {
	const lines: Line[] = blocks
		.slice(0, 200)
		.map((b) => ({ id: lineId(b.key), kind: b.kind, label: lineLabel(b) }));
	const next = token + JSON.stringify(lines);
	if (!token || next === shared) return;
	shared = next;
	clearTimeout(sharing);
	sharing = setTimeout(
		() => ask({ action: 'outline', lines }).catch(() => (shared = '')),
		400
	);
}

async function poll() {
	clearTimeout(timer);
	const at = token;
	if (!at) return;
	if (document.visibilityState === 'visible') {
		await tell();
		await ask({ action: 'poll' }).catch(() => undefined);
		if (at === token) listen();
	}
	if (at === token) {
		clearTimeout(timer);
		timer = setTimeout(poll, 4000);
	}
}

/** An empty token means no round, or no partner code. */
export function followCards(nextCode: string, nextToken: string) {
	if (nextToken === token) return;
	line?.close();
	line = undefined;
	code = nextCode;
	token = nextToken;
	cardBox.set(empty);
	void poll();
}

// a phone coming back to the tab looks at once
if (typeof document !== 'undefined')
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') void poll();
	});

export async function sendCards(to: string, name: string, cards: Outgoing[]) {
	for (let i = 0; i < cards.length; i += 10)
		await ask({ action: 'send', to, name, cards: cards.slice(i, i + 10) });
}

export async function finishCard(cid: string, added: boolean) {
	cardBox.update((b) => ({ ...b, inbox: b.inbox.filter((c) => c.cid !== cid) }));
	gone.add(cid);
	unsaid.set(cid, added);
	await tell();
}
/** Answers a dropped connection kept from the sender; said again until they land. */
const unsaid = new Map<string, boolean>();
async function tell() {
	for (const [cid, added] of unsaid)
		await ask({ action: 'done', cid, added }).then(
			() => unsaid.delete(cid),
			() => undefined
		);
}

/** Where a card of mine stands with each partner, newest word wins. */
export function standing(key: string, names: Map<string, string>, sent = get(cardBox).sent) {
	const latest = new Map<string, Receipt['state']>();
	for (const r of sent) if (r.key === key) latest.set(r.to, r.state);
	return [...latest]
		.map(([to, state]) => {
			const who = names.get(to) ?? 'your partner';
			return state === 'sent'
				? `Sent to ${who}`
				: state === 'added'
				? `${who} added it`
				: `${who} dismissed it`;
		})
		.join(' · ');
}
