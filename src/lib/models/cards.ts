// Sending cards to a partner in the round, and hearing about the ones they send.
import { writable, get } from 'svelte/store';
import { base } from '$app/paths';
import type { CardDoc, Received } from './speechDoc';

export type Incoming = Received & { from: string; key: string };
export type Receipt = { cid: string; to: string; key: string; state: 'sent' | 'added' | 'dismissed' };
export type Outgoing = {
	key: string;
	text: string;
	under: string;
	ready: boolean;
	doc?: CardDoc;
};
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

async function ask(data: object) {
	const at = token;
	const res = await fetch(`${base}/api/cards`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-round-token': token },
		body: JSON.stringify({ code, ...data }),
		signal: AbortSignal.timeout(10_000)
	});
	const value = await res.json();
	if (!res.ok) throw new Error(value.error || "That didn't send. Try again.");
	if (at !== token) return;
	// a reply already on its way can't bring back a card I've just dealt with
	const inbox = (value.inbox as Incoming[]).filter((c) => !gone.has(c.cid));
	cardBox.set({ on: true, here: value.here, inbox, sent: value.sent });
}

async function poll() {
	clearTimeout(timer);
	const at = token;
	if (!at) return;
	if (document.visibilityState === 'visible') {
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
	await ask({ action: 'done', cid, added }).catch(() => gone.delete(cid));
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
