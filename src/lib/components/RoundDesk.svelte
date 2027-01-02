<script lang="ts">
	import { AI } from '$lib/models/ai';
	import { hold } from '$lib/models/hold';
	import { onMount, tick } from 'svelte';
	import { nodes } from '$lib/models/store';
	import { selectedFlowId, focusId } from '$lib/models/focus';
	import { newBoxId, newFlowId } from '$lib/models/node';
	import { doActionBundle, type ActionBundle } from '$lib/models/nodeAction';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import {
		askPrep,
		documentText,
		BLOCK_LIMITS,
		warmReaders,
		NeedsReload,
		SPEECH_FILE,
		splitBlocks,
		summarize,
		type Note
	} from '$lib/models/roundPrep';

	import {
		boardsOf,
		inTeam,
		myName,
		outbox,
		partnerKey,
		partners as boardPartners,
		viewing,
		type Board,
		type Edit
	} from '$lib/models/partnerView';
	import { applyPartnerEdits } from '$lib/models/partnerEdits';
	import { diff, patched, type Patch } from '$lib/models/delta';
	import { engine } from '$lib/beta/engine';
	import { teamNotes } from '$lib/models/teamNotes';
	import { settings } from '$lib/models/settings';
	import { merge } from '$lib/models/merge';
	import { lost, myPlace, peers } from '$lib/models/presence';
	import * as live from '$lib/models/live';
	type Doc = {
		id: string;
		author: string;
		name: string;
		text: string;
		file?: { name: string; size: number };
	};
	type Partner = {
		id?: string;
		name: string;
		flow: Note[];
		boards?: Board[] | null;
		updated: number;
		edits?: Edit[];
		rev?: number;
		same?: boolean;
		from?: number;
		patch?: Patch;
	};
	type RoomState = {
		code?: string;
		token?: string;
		teamCode?: string;
		docs: Doc[];
		partners: Partner[];
		ownId?: string;
		error?: string;
		version?: string;
		unchanged?: boolean;
		edits?: Edit[];
		mine?: number;
		resend?: boolean;
	};
	let inbox: Edit[] = [],
		sending = false;
	$: if ($outbox.length) void flush();
	import TableMark from './TableMark.svelte';
	import Chair from './Chair.svelte';
	import RoundInvite from './RoundInvite.svelte';
	let dialog: HTMLDialogElement;
	let joining: '' | 'create' | 'join' = '';
	let tab: 'room' | 'partner' | 'prep' | 'analytics' | 'seat' = 'partner';
	let code = '',
		token = '',
		team = '',
		joinCode = '',
		joinTeam = '',
		name = '';
	let partnerReady = false;
	let inviteOpen: '' | 'round' | 'partner' = '';
	let roomBody: HTMLDivElement;
	let gotInvite: '' | 'round' | 'partner' = '';
	let inviteError = false;
	let docs: Doc[] = [],
		partners: Partner[] = [];
	let ownIds = new Set<string>();
	let seen = new Set<string>();
	let activeDoc = '';
	let dropName = '',
		dropText = '',
		roomError = '',
		roomStatus = '';
	let dropMode: 'file' | 'text' = 'file';
	let dragging = false,
		dropError = '';
	let needsReload = false;
	$: if (token) warmReaders();
	// The PDF or Word file the speech text came from; it is shared along with the text.
	let attached: File | null = null;
	let sharing = false;
	let busy = false,
		polling = false,
		lastSnapshot = '';
	let version = '';
	let access = '',
		auto = false,
		aiStatus = '',
		aiBusy = false,
		aiAllowed = false;
	let preflow = '',
		preflowDoc = '';
	let analyticsText = '',
		analyticsTarget = '';
	import { verbatimCards, spokenCard, wordCount, readOf } from '$lib/models/verbatim';
	import { keep, recall, forget } from '$lib/models/speechStore';
	import { speechBlocks, r2r, wpm, fullText, spokenDoc, type CardDoc, type Received } from '$lib/models/speechDoc';
	import { cardBox, followCards, placeCards, shareSpeech, lineId, lineLabel, finishCard, standing, type Incoming, type Outgoing } from '$lib/models/cards';
	import { revolution } from '$lib/beta/track';
	import SpeechOrder from './SpeechOrder.svelte';
	import Seat13 from './Seat13.svelte';
	import { opensTheChair } from '$lib/models/seatCode';
	let knocking = false,
		seated = false,
		secret = '';
	async function knock() {
		if (!(await opensTheChair(secret))) return;
		seated = true;
		knocking = false;
		secret = '';
		tab = 'seat';
	}
	import {
		answersOf,
		syncItems,
		move,
		composeSpeech,
		type Answer,
		type Card,
		type Item
	} from '$lib/models/speechOrder';
	let reading = false,
		blockSearch = '';
	// Verbatim files mark their own cards and the words to read; see verbatim.ts
	let verbatim =
		typeof localStorage === 'undefined' || localStorage.getItem('rt-verbatim') !== 'off';
	let cardInfo: { where: string; read: number; analytic: boolean; search: string; doc?: CardDoc }[] = [],
		blockNote = '',
		blockFile: File | null = null;
	function setVerbatim() {
		try {
			localStorage.setItem('rt-verbatim', verbatim ? 'on' : 'off');
		} catch {}
		if (blockFile) void readFile(blockFile, 'blocks');
	}
	let blocks: string[] = [],
		selected = new Set<number>(),
		blockName = '',
		draft = '',
		prepError = '',
		copied = false;
	let notes: Note[] = [];
	let scoped: Note[] = [];
	$: inTeam.set(Boolean(token && team));
	// Fixed once seated, so typing in the name box never renames me mid-round.
	let seatName = '';
	$: myName.set(seatName);
	$: boardPartners.set(partners);
	// Fall back to my own board if the partner I'm watching leaves.
	$: if ($viewing && !partners.some((p) => p.boards && partnerKey(p) === $viewing?.key))
		viewing.set(null);
	$: notes = summarize($nodes);
	$: scoped = notes.filter((n) => n.prep === 'extend' || n.prep === 'read');
	// The speech in reading order. Ticked cards land under the answer they back.
	let speech: Item[] = [],
		removed = new Set<string>(),
		cardTarget = '';
	$: answers = answersOf($nodes);
	// cards partners sent that I added
	let received: Received[] = [];
	$: cards = [
		...[...selected]
			.filter((i) => blocks[i] !== undefined)
			.map((i) => ({
				key: `b:${blockName}:${i}`,
				index: i,
				text: wholeCard(i, $r2r) ?? blocks[i],
				section: cardInfo[i]?.where,
				under: undefined as string | undefined
			})),
		...received.map((r) => ({
			key: `r:${r.cid}`,
			index: -1,
			text: r.doc && !r.ready ? ($r2r ? spokenDoc(r.doc) : fullText(r.doc)) : r.text,
			section: undefined,
			under: r.under
		}))
	];
	// R2R off brings the whole card into the speech, not just the words read out
	function wholeCard(i: number, ready: boolean) {
		const doc = cardInfo[i]?.doc;
		return revolution && !ready && doc ? fullText(doc) : null;
	}
	$: refresh(answers, cards, removed);
	$: speechBlocks.set(
		speech.map((i) => {
			const sent = i.key.startsWith('r:') ? received.find((r) => `r:${r.cid}` === i.key) : undefined;
			return {
				key: i.key,
				kind: i.kind,
				text: i.text,
				edited: i.text !== i.source,
				flow: i.flow,
				doc: sent ? sent.doc : i.kind === 'card' ? cardInfo[i.index ?? -1]?.doc : undefined,
				from: sent?.name,
				ready: sent?.ready
			};
		})
	);
	$: if (revolution && restored && $cardBox.on) shareSpeech($speechBlocks);
	// Sending needs a round and the partner code.
	$: if (revolution) followCards(code, token && team ? token : '');
	$: names = new Map(partners.map((p) => [p.id ?? '', p.name]));
	$: reachable = partners.filter((p) => p.id && $cardBox.here.includes(p.id));
	let sendNote = '';
	// What goes to a partner follows my R2R switch: read words only, or the whole card.
	function outgoing(key: string): Outgoing | null {
		const at = speech.findIndex((i) => i.key === key);
		const item = speech[at];
		// an answer or a line of mine goes as the words on screen
		if (item && item.kind !== 'card') {
			if (!item.text.trim()) return null;
			const under = item.kind === 'answer' ? answers.find((a) => a.key === item.key)?.against : '';
			return { key, text: item.text, under: under ?? '', ready: false };
		}
		const index = item?.index ?? (key.startsWith(`b:${blockName}:`) ? Number(key.split(':').pop()) : -1);
		const got = received.find((r) => `r:${r.cid}` === key);
		const doc = got ? got.doc : cardInfo[index]?.doc;
		const edited = item && item.text !== item.source;
		const ready = $r2r || !!got?.ready;
		const text = edited
			? item.text
			: doc
			? ready
				? spokenDoc(doc)
				: fullText(doc)
			: got?.text ?? blocks[index];
		if (!text) return null;
		const answer = item && speech.slice(0, at).reverse().find((i) => i.kind === 'answer');
		return {
			key,
			text,
			under: answers.find((a) => a.key === answer?.key)?.text ?? '',
			ready,
			// reworded cards go as the words on screen
			doc: doc && !edited ? (ready ? { ...doc, cite: [], body: [] } : doc) : undefined
		};
	}
	export async function speechSend(to: string, keys: string[]) {
		const list = keys.map(outgoing).filter((c): c is Outgoing => !!c);
		if (!list.length) return;
		sendNote = '';
		await placeCards(to, names.get(to) ?? 'your partner', seatName || 'Your partner', list);
	}
	// it goes where the sender chose; if that line is gone, at the end
	export function speechReceive(card: Incoming) {
		if (!received.some((r) => r.cid === card.cid)) {
			const { cid, name, text, under, ready, doc, after, afterLabel, batch, n } = card;
			const words = doc && !ready ? ($r2r ? spokenDoc(doc) : fullText(doc)) : text;
			const item: Item = { key: `r:${cid}`, kind: 'card', index: -1, source: words, text: words };
			let found = after ? speech.findIndex((i) => lineId(i.key) === after) : -1;
			if (found < 0 && after)
				found = $speechBlocks.findIndex((b) => lineLabel(b) === afterLabel);
			let at = after === '' ? 0 : found < 0 ? speech.length : found + 1;
			// behind the ones sent with it that come first
			const before = (key?: string) =>
				received.some((r) => `r:${r.cid}` === key && r.batch === batch && (r.n ?? 0) < (n ?? 0));
			while (batch && before(speech[at]?.key)) at++;
			speech = [...speech.slice(0, at), item, ...speech.slice(at)];
			draft = '';
			received = [...received, { cid, name, text, under, ready, doc, after, afterLabel, batch, n }];
		}
		// saved here first: telling the server deletes its copy, and a reload in between lost the card
		void tick()
			.then(keepSpeech)
			.then(() => finishCard(card.cid, true));
	}
	$: tickedKeys = [...selected].filter((i) => blocks[i] !== undefined).map((i) => `b:${blockName}:${i}`);
	/** The Speech tab reorders and removes through here, so there is one speech. */
	export function speechMove(key: string, step: -1 | 1) {
		const from = speech.findIndex((i) => i.key === key);
		if (from >= 0) speech = move(speech, from, from + step);
		draft = '';
	}
	export function speechEdit(key: string, text: string) {
		speech = speech.map((i) => (i.key === key ? { ...i, text } : i));
		draft = '';
	}
	/** Back to the wording from the flow or the card. */
	export function speechReset(key: string) {
		speech = speech.map((i) => (i.key === key ? { ...i, text: i.source } : i));
		draft = '';
	}
	export function speechLineAfter(key: string) {
		const at = speech.findIndex((i) => i.key === key);
		const line: Item = { key: `l:${crypto.randomUUID()}`, kind: 'line', source: '', text: '' };
		speech = [...speech.slice(0, at + 1), line, ...speech.slice(at + 1)];
		return line.key;
	}
	/** New highlighting on a card changes what gets read, never the wording. */
	export function speechMarks(key: string, body: CardDoc['body']) {
		const read = readOf(body);
		const got = received.find((r) => `r:${r.cid}` === key);
		if (got?.doc) {
			const doc = { ...got.doc, body, read };
			received = received.map((r) => (r === got ? { ...r, doc, text: fullText(doc) } : r));
			return;
		}
		const index = speech.find((i) => i.key === key)?.index;
		const info = index === undefined ? undefined : cardInfo[index];
		if (index === undefined || !info?.doc) return;
		const doc = { ...info.doc, body, read };
		cardInfo[index] = { ...info, read: wordCount(read), doc };
		blocks[index] = spokenDoc(doc);
		cardInfo = cardInfo;
		blocks = blocks;
		draft = '';
	}
	/** Removes a block, and hands back a way to put it where it was. */
	export function speechRemove(key: string) {
		const at = speech.findIndex((i) => i.key === key);
		const item = speech[at];
		if (!item) return null;
		const got = received.find((r) => `r:${r.cid}` === key);
		const file = blockName;
		removeItem(item);
		if (!item.text.trim()) return null;
		return () => {
			// a different block file since then means its card numbers mean something else
			if (speech.some((i) => i.key === key) || (key.startsWith('b:') && blockName !== file)) return;
			if (got) received = [...received, got];
			else if (item.kind === 'card' && item.index !== undefined)
				selected = new Set([...selected, item.index]);
			removed = new Set([...removed].filter((k) => k !== key));
			speech = [...speech.slice(0, at), item, ...speech.slice(at)];
			draft = '';
		};
	}
	export function showBuilder() {
		tab = 'prep';
		open();
	}
	function refresh(a: Answer[], c: Card[], hidden: Set<string>) {
		// Until a flow is open again after a reload, saved answers have nothing to match.
		if ($nodes.root.children.length) awaitingFlows = false;
		speech = syncItems(speech, a, c, hidden, cardTarget, awaitingFlows);
	}
	// The block file and the speech survive a reload; see speechStore.ts
	let restored = false,
		awaitingFlows = false,
		saveTimer: ReturnType<typeof setTimeout>;
	type KeptFile = {
		blockName: string;
		blocks: string[];
		cardInfo: typeof cardInfo;
		blockNote: string;
		blockFile: File | null;
	};
	type KeptSpeech = {
		selected: number[];
		speech: Item[];
		removed: string[];
		cardTarget: string;
		received?: Received[];
	};
	async function restore() {
		const file = await recall<KeptFile>('file');
		const kept = await recall<KeptSpeech>('speech');
		// answers from the flow may already be listed; only a new file is newer than what was kept
		if (!blockName) {
			if (file) ({ blockName, blocks, cardInfo, blockNote, blockFile } = file);
			if (kept) {
				awaitingFlows = !$nodes.root.children.length;
				cardTarget = kept.cardTarget;
				speech = kept.speech;
				removed = new Set(kept.removed);
				selected = new Set(kept.selected);
				received = kept.received ?? [];
			}
		}
		restored = true;
	}
	$: if (restored) keepFile(blockName, blocks, cardInfo);
	function keepFile(..._changed: unknown[]) {
		if (blockName) void keep('file', { blockName, blocks, cardInfo, blockNote, blockFile });
	}
	$: if (restored) keepSoon(speech, selected, removed, cardTarget, received);
	function keepSoon(..._changed: unknown[]) {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(keepSpeech, 300);
	}
	function keepSpeech() {
		clearTimeout(saveTimer);
		if (restored)
			return keep('speech', {
				selected: [...selected],
				speech,
				removed: [...removed],
				cardTarget,
				received
			});
	}
	function clearBuilder() {
		if (!confirm('Clear the block file and speech from this device? Your flows stay.')) return;
		blockName = '';
		blocks = [];
		cardInfo = [];
		blockFile = null;
		blockNote = '';
		blockSearch = '';
		selected = new Set();
		received = [];
		removed = new Set();
		speech = [];
		cardTarget = '';
		draft = '';
		prepError = '';
		awaitingFlows = false;
		void forget();
	}
	function tickHighlighted() {
		const found = matches.filter((i) => cardInfo[i]?.read);
		selected = new Set([...selected, ...found]);
		draft = '';
	}
	$: highlighted = matches.filter((i) => cardInfo[i]?.read).length;
	function resort() {
		const wording = new Map(speech.map((i) => [i.key, i]));
		const lines = speech.filter((i) => i.kind === 'line');
		if (awaitingFlows) return;
		speech = [
			...syncItems([], answers, cards, removed, '').map((i) => wording.get(i.key) ?? i),
			...lines
		];
	}
	function addLine() {
		speech = [...speech, { key: `l:${crypto.randomUUID()}`, kind: 'line', source: '', text: '' }];
		draft = '';
	}
	function removeItem(item: Item) {
		if (item.key.startsWith('r:')) received = received.filter((r) => `r:${r.cid}` !== item.key);
		else if (item.kind === 'card' && item.index !== undefined) toggleBlock(item.index);
		else if (item.kind === 'line') speech = speech.filter((i) => i.key !== item.key);
		else removed = new Set([...removed, item.key]);
		draft = '';
	}
	$: localOutline = composeSpeech(speech);
	// A real block file runs to thousands of blocks, too many to put on screen at once.
	$: matches = blocks
		.map((_, i) => i)
		.filter(
			(i) =>
				!blockSearch.trim() ||
				(cardInfo[i]?.search ?? blocks[i].toLowerCase()).includes(blockSearch.trim().toLowerCase())
		);
	// headings and the (AR): labels in the outline are not said out loud
	// whole cards are on screen, but only the highlighted words are said
	$: said = composeSpeech(
		speech.map((i) => {
			if (i.kind !== 'card' || i.text !== i.source) return i;
			const got = received.find((r) => `r:${r.cid}` === i.key);
			const read = got ? (got.doc ? spokenDoc(got.doc) : got.text) : blocks[i.index ?? -1];
			return read ? { ...i, text: read } : i;
		})
	);
	$: speechWords = wordCount(
		(draft || said).replace(
			/^SPEECH DRAFT.*$|^Extend:|\(nothing highlighted in this card\)/gm,
			''
		)
	);
	const clock = (minutes: number) =>
		`${Math.floor(minutes)}:${String(Math.round((minutes % 1) * 60) % 60).padStart(2, '0')}`;
	$: shown = [...new Set([...[...selected].slice(0, 100), ...matches.slice(0, 40)])].sort(
		(a, b) => a - b
	);

	export function open() {
		if (dialog.open) return;
		// computers get it as a side panel next to the flow
		const side = matchMedia('(min-width: 1200px) and (min-height: 640px) and (pointer: fine)').matches;
		dialog.classList.toggle('docked', side);
		if (side) {
			dialog.show();
			document.documentElement.classList.add('rt-docked');
		} else dialog.showModal();
	}
	function undock() {
		document.documentElement.classList.remove('rt-docked');
	}
	function escapeDock(e: KeyboardEvent) {
		if (e.key === 'Escape' && dialog.classList.contains('docked')) dialog.close();
	}
	export function generateFor(text: string) {
		analyticsTarget = text;
		analyticsText = '';
		tab = 'analytics';
		open();
	}
	// A random id for this browser, used only to limit how fast it can make rounds.
	function deviceId() {
		let id = localStorage.getItem('round-device');
		if (!id) localStorage.setItem('round-device', (id = crypto.randomUUID()));
		return id;
	}
	// a short window shouldn't hide why nothing happened
	const intoView = (node: HTMLElement) => node.scrollIntoView({ block: 'nearest' });
	let typed = false;
	const noteTyping = () => (typed = true);
	// Ending takes a second tap, so a stray one does nothing.
	let ending = false;
	let endingTimer: ReturnType<typeof setTimeout>;
	function endRound() {
		clearTimeout(endingTimer);
		if (!ending) {
			ending = true;
			endingTimer = setTimeout(() => (ending = false), 4000);
			return;
		}
		ending = false;
		void leave();
	}
	async function api(action?: string, data = {}, file?: File | null): Promise<RoomState> {
		let body: string | FormData | undefined = action
			? JSON.stringify({ code, ...data, action })
			: undefined;
		if (body && file) {
			const form = new FormData();
			form.set('data', body);
			form.set('file', file);
			body = form;
		}
		const tell = !action && typed;
		if (tell) typed = false;
		const res = await fetch('/api/round', {
			// A file needs longer on tournament wifi. The browser sets the form's content type.
			method: action ? 'POST' : 'GET',
			signal: AbortSignal.timeout(file ? 90_000 : 8000),
			headers: {
				...(file ? {} : { 'content-type': 'application/json' }),
				...(action === 'create' ? { 'x-device': deviceId() } : {}),
				'x-round-code': code,
				'x-round-token': token,
				'x-round-version': version,
				...(tell ? { 'x-round-typed': '1' } : {}),
				...(team ? { 'x-round-at': myPlace() } : {}),
				...(engine ? holding() : {})
			},
			body
		});
		const value = await res.json();
		lost.set(false);
		// No list from a poll means nobody else has a cursor out.
		if (res.ok && (!action || action === 'snapshot' || action === 'patch') && !value.resend)
			peers.set(value.at ?? []);
		if (!res.ok)
			throw Object.assign(new Error(value.error || 'Room request failed.'), { status: res.status });
		return value;
	}
	function apply(state: RoomState) {
		if (state.unchanged || state.resend) return;
		// A slow poll can land after a newer response; keep the newer one.
		if (Number(state.version) < Number(version)) return;
		version = state.version ?? '';
		docs = state.docs.map((d) => ({ ...d, text: d.text || textOf(d.id) }));
		partners = state.partners.map(whole);
		// Anything that couldn't be filled in is asked for again in full.
		if (partners.some((p) => p.rev === -1) || docs.some((d) => !d.text)) version = '';
		// Set now, so a change never drops off the board before the new copy is on it.
		boardPartners.set(partners);
		if (engine) live.settle(partners);
		inbox = state.edits ?? [];
		if (typeof state.notes === 'string') {
			const theirs = state.notes;
			// A different round starts its own page.
			if ($teamNotes.code !== code) teamNotes.set({ code, text: '', base: '', live: true });
			teamNotes.update((n) => ({ ...n, base: theirs, text: merge(n.base, n.text, theirs) }));
		}
		// New speeches or partner changes count as activity; a bare version bump does not.
		const room = JSON.stringify([
			docs.map((d) => d.id),
			partners.map((p) => [p.id, p.flow, p.boards, p.edits]),
			inbox
		]);
		if (room !== seenRoom) {
			seenRoom = room;
			lastActive = Date.now();
		}
		if (state.ownId) ownIds.add(state.ownId);
	}
	// What I already hold, so the room sends only what changed.
	function holding(): Record<string, string> {
		return {
			'x-round-have': partners
				.filter((p) => p.id && (p.rev ?? -1) >= 0)
				.map((p) => `${p.id}:${p.rev}`)
				.join(),
			'x-round-docs': docs
				.filter((d) => d.text)
				.map((d) => d.id)
				.join()
		};
	}
	const textOf = (id: string) => docs.find((d) => d.id === id)?.text ?? '';
	// Puts a partner's flows back together from a "same" or "changed" reply.
	function whole(p: RoomState['partners'][number]) {
		if (!p.same && !p.patch) return p;
		const { same, patch, from, ...rest } = p;
		const old = partners.find((o) => o.id === p.id);
		if (old && old.rev === (same ? p.rev : from))
			try {
				const copy = patch ? patched(old, patch) : old;
				return { ...rest, flow: copy.flow as Note[], boards: copy.boards as Board[] | null };
			} catch {
				/* fall through and ask again */
			}
		return { ...rest, flow: old?.flow ?? [], boards: old?.boards, rev: -1 };
	}
	// The copy of my flows the room confirmed last.
	let sent: { rev: number; flow: Note[]; boards: Board[] | null } | null = null;
	async function share(flow: Note[], boards: Board[] | null, ack: string[]) {
		const base = sent;
		sent = null;
		const state = await (base
			? api('patch', { base: base.rev, patch: diff(base, { flow, boards }), ack })
			: api('snapshot', { flow, boards, ack }));
		// A room that answers without a number gets whole copies.
		if (engine && state.mine !== undefined && !state.resend)
			sent = JSON.parse(JSON.stringify({ rev: state.mine, flow, boards }));
		return state;
	}
	// My changes to a partner's flow go up one at a time, in the order I made them.
	async function flush() {
		if (sending || !token) return;
		sending = true;
		const session = token;
		try {
			while ($outbox.length && session === token) {
				const next = $outbox[0];
				try {
					apply(await api('edit', { to: next.to, edit: next.edit }));
					roomError = '';
				} catch (e) {
					const status = (e as { status?: number }).status;
					if (status !== 400 && status !== 409) {
						failed(e);
						break;
					}
					roomError = (e as Error).message;
				}
				$outbox = $outbox.filter((o) => o !== next);
			}
		} finally {
			sending = false;
		}
	}
	function readInvite() {
		const fields = new URLSearchParams(location.hash.slice(1));
		const round = fields.get('round') ?? '';
		const partner = fields.get('partner') ?? '';
		const valid = (s: string) => /^[0-9A-F]{20}$/.test(s);
		if (valid(partner) && !round) { joinTeam = entry = partner; gotInvite = 'partner'; }
		else if (valid(round) && !partner) { joinCode = entry = round; gotInvite = 'round'; }
		else return;
		// Invite secrets stay in the fragment and out of request URLs and referrers.
		history.replaceState(history.state, '', location.pathname + location.search);
		tab = gotInvite === 'partner' ? 'partner' : 'room';
		open();
	}
	async function registerInvite() {
		const seat = token;
		inviteError = false;
		try {
			await api('partner-invite', { teamCode: team });
			if (token === seat) partnerReady = true;
		} catch {
			if (token === seat) inviteError = true;
		}
	}
	let entry = '';
	// Partner and round codes look alike, so ask for a partner seat first, then a round.
	// Two codes pasted together still work, for rounds started without a partner invite.
	async function joinByCode() {
		const link = entry.match(/#(partner|round)=([0-9a-f]{20})/i);
		const given = link ? link[2].toUpperCase() : entry.replace(/[\s-]/g, '').toUpperCase();
		if (link)
			return api('join', {
				name,
				code: link[1].toLowerCase() === 'round' ? given : '',
				teamCode: link[1].toLowerCase() === 'partner' ? given : '',
				invite: true
			});
		if (given.length === 40)
			return api('join', { name, code: given.slice(0, 20), teamCode: given.slice(20), invite: true });
		try {
			return await api('join', { name, code: '', teamCode: given, invite: true });
		} catch (e) {
			if ((e as { status?: number }).status !== 410) throw e;
		}
		try {
			return await api('join', { name, code: given, teamCode: '', invite: true });
		} catch (e) {
			if ((e as { status?: number }).status !== 410) throw e;
			throw new Error("That code didn't match a round. Check it, or ask for a fresh one.");
		}
	}
	async function join(create: boolean) {
		const scanned = create ? '' : gotInvite;
		busy = true;
		roomError = '';
		roomStatus = '';
		joining = create ? 'create' : 'join';
		try {
			const result = engine && !create ? await joinByCode() : await api(create ? 'create' : 'join', {
				name,
				code: joinCode,
				...(engine ? { invite: true } : {}),
				teamCode: joinTeam.replace(/[\s-]/g, '').toUpperCase()
			});
			try { localStorage.setItem('rt-name', name.trim()); } catch {}
			code = result.code ?? '';
			token = result.token ?? '';
			team = result.teamCode ?? '';
			partnerReady = !!team;
			gotInvite = '';
			seatName = name.trim().slice(0, 30);
			apply(result);
			for (const doc of docs) seen.add(doc.id);
			if (engine) { await tick(); if (roomBody) roomBody.scrollTop = 0; }
			// scanned a partner invite: straight to the table
			if (scanned === 'partner') dialog.close();
		} catch (e) {
			roomError = navigator.onLine
				? (e as Error).message
				: "You're offline. Rounds need a connection. Your flow and speech builder still work.";
		} finally {
			busy = false;
			joining = '';
		}
		void tickRoom();
	}
	// With the line open: hang on to news that arrives mid-request, and save a new or
	// removed card right away so it shows on their side. Typing needs no extra saves.
	const { liveOpen } = live;
	let news = 0,
		soon: ReturnType<typeof setTimeout> | undefined;
	function heard(v: number) {
		news = Math.max(news, v);
		if (!polling && news > Number(version)) void tickRoom();
	}
	function saveSoon(wait = 150) {
		if (soon || !$liveOpen || !partners.length) return;
		soon = setTimeout(() => {
			soon = undefined;
			if (polling) return saveSoon();
			void tickRoom();
		}, wait);
	}
	let boxCount = 0;
	function counted(all: typeof $nodes) {
		const now = Object.keys(all).length;
		if (now !== boxCount) saveSoon();
		boxCount = now;
	}
	$: if (engine && ready) live.follow(code, team ? token : '', heard);
	$: if (engine) counted($nodes);
	// Every letter goes over the line as it is typed, from my flows only.
	function typing(e: Event) {
		const el = e.target;
		if (!(el instanceof HTMLTextAreaElement) || el.closest('.partner-board')) return;
		const box = el.closest<HTMLElement>('[data-box]')?.dataset.box;
		if (!box) return;
		const text = el.value.replace(/[\r\n]/g, '');
		if (!live.lineText(box, text)) live.sendText(box, text);
	}
	const moved = () => setTimeout(() => live.sendPlace(myPlace()), 0);
	const tapAway = (event: MouseEvent) => live.releaseAway(event.target);
	async function tickRoom() {
		if (!token || polling || busy) return;
		// A hidden page only calls the server if a partner is following its flow.
		if (document.hidden && !team) return;
		if ($outbox.length) void flush();
		const session = token;
		polling = true;
		lastTick = Date.now();
		const before = news;
		try {
			if (engine && team && $teamNotes.code === code && $teamNotes.text !== $teamNotes.base) {
				const text = $teamNotes.text;
				const state = await api('notes', { base: $teamNotes.base, text });
				if (session !== token) return;
				// The room has seen what I sent, so only newer typing is still mine to add.
				teamNotes.update((n) => ({ ...n, base: text }));
				apply(state);
			}
			// Partners (same partner code) always see each other's flows.
			if (team) resolvePendingAction($nodes);
			// Undo or a merged change can alter words I already sent over the line.
			if (engine)
				live.resend((box) => {
					const value = $nodes[box as keyof typeof $nodes]?.value;
					return value?.tag === 'box' ? value.content : undefined;
				});
			const ack = team ? applyPartnerEdits(inbox) : [];
			const flow = team ? summarize($nodes) : null;
			const boards = team ? boardsOf($nodes) : null;
			const snap = JSON.stringify({ flow, boards });
			if (team && new TextEncoder().encode(snap).byteLength > 350_000)
				throw new Error('This flow is too large to share live.');
			const update = Boolean(team && (snap !== lastSnapshot || ack.length));
			const state = await (update ? share(flow!, boards, ack) : api());
			if (session !== token) return;
			if (update) lastSnapshot = state.resend ? '' : snap;
			apply(state);
			roomError = '';
			if (auto && aiAllowed && !aiBusy && access && !preflow) {
				const next = docs.find((d) => !ownIds.has(d.id) && !seen.has(d.id));
				if (next) {
					seen.add(next.id);
					void flowDoc(next);
				}
			}
		} catch (e) {
			if (session === token) failed(e);
		} finally {
			polling = false;
		}
		// Changes that just arrived from a partner go onto my flow right away.
		if (team && inbox.length) setTimeout(tickRoom, 300);
		else if (news > before && news > Number(version)) setTimeout(tickRoom, 60);
	}
	// Phones reload background tabs, so the seat in the room is kept for this tab.
	$: if (engine && ready && $teamNotes.live !== Boolean(token && team))
		teamNotes.update((n) => ({ ...n, live: Boolean(token && team) }));
	const SEAT = 'flower-round';
	let ready = false;
	$: if (ready) {
		if (token) sessionStorage.setItem(SEAT, JSON.stringify({ code, token, team, seatName }));
		else sessionStorage.removeItem(SEAT);
	}
	// The last thing the room sent, and edits still waiting to go, so a reload with
	// no signal keeps the speeches on screen and loses nothing.
	const LAST = 'flower-round-last';
	$: if (ready) {
		try {
			if (token)
				sessionStorage.setItem(
					LAST,
					JSON.stringify({ token, version, docs, partners, inbox, waiting: $outbox })
				);
			else sessionStorage.removeItem(LAST);
		} catch {
			// Too big to keep: better nothing than a stale copy.
			sessionStorage.removeItem(LAST);
		}
	}
	function failed(e: unknown) {
		if ((e as { status?: number }).status === 401) {
			reset();
			roomError = 'That round has ended (rooms close after 4 hours, or after 10 quiet minutes). Create or join a new one.';
		} else if (e instanceof TypeError || (e as Error).name === 'TimeoutError') {
			lost.set(true);
			peers.set([]);
			roomError = 'No connection. Retrying automatically.';
		} else roomError = (e as Error).message;
	}
	async function resume() {
		try {
			const seat = JSON.parse(sessionStorage.getItem(SEAT) || 'null');
			if (seat?.code && seat?.token) {
				({ code, token, team } = seat);
				seatName = seat.seatName ?? '';
				const last = JSON.parse(sessionStorage.getItem(LAST) || 'null');
				if (last?.token === token) {
					({ version, docs, partners, inbox } = last);
					boardPartners.set(partners);
					$outbox = last.waiting ?? [];
					for (const doc of docs) seen.add(doc.id);
				}
			}
		} catch {
			/* a damaged entry just means joining again */
		}
		ready = true;
		if (!token) return;
		try {
			apply(await api());
			for (const doc of docs) seen.add(doc.id);
		} catch (e) {
			failed(e);
		}
	}
	function reset() {
		partnerReady = false;
		inviteOpen = '';
		inviteError = false;
		code = '';
		token = '';
		version = '';
		team = '';
		seatName = '';
		docs = [];
		partners = [];
		auto = false;
		lastSnapshot = '';
		sent = null;
		joinCode = '';
		joinTeam = '';
		entry = '';
		preflow = '';
		preflowDoc = '';
		activeDoc = '';
		inbox = [];
		$outbox = [];
		peers.set([]);
		lost.set(false);
		news = 0;
		seen = new Set();
		ownIds = new Set();
		dropName = '';
		dropText = '';
		attached = null;
		dropError = '';
		dropMode = 'file';
		queued = false;
	}
	// Every seat asking every 1.5s uses up the server's daily requests, so a quiet
	// seat asks less often and goes straight back to full speed on any activity.
	let lastActive = Date.now(),
		lastTick = 0,
		seenRoom = '';
	function pace() {
		if (engine) live.settle(partners);
		const quiet = Date.now() - lastActive;
		const wait = quiet < 60_000 ? (document.hidden ? 5000 : 1500) : quiet < 300_000 ? 5000 : 10_000;
		if (Date.now() - lastTick >= wait - 200) void tickRoom();
	}
	function wake() {
		if (document.hidden) return;
		lastActive = Date.now();
		if (Date.now() - lastTick >= 1500) void tickRoom();
	}
	onMount(() => {
		void resume().then(() => { if (engine && team && token) void registerInvite(); });
		if (engine) readInvite();
		void restore();
		try { name ||= localStorage.getItem('rt-name') ?? ''; } catch {}
		window.addEventListener('pagehide', keepSpeech);
		window.addEventListener('input', noteTyping, true);
		const timer = setInterval(pace, 500);
		const dropped = () => {
			if (!token) return;
			lost.set(true);
			peers.set([]);
		};
		window.addEventListener('offline', dropped);
		const signs = ['keydown', 'pointerdown', 'input', 'focus', 'online'];
		for (const sign of signs) window.addEventListener(sign, wake, true);
		document.addEventListener('visibilitychange', wake);
		window.addEventListener('online', back);
		if (engine) {
			document.addEventListener('input', typing, true);
			document.addEventListener('click', tapAway);
			document.addEventListener('focusin', moved);
			document.addEventListener('focusout', moved);
		}
		return () => {
			document.removeEventListener('input', typing, true);
			document.removeEventListener('click', tapAway);
			document.removeEventListener('focusin', moved);
			document.removeEventListener('focusout', moved);
			live.follow('', '', heard);
			clearInterval(timer);
			window.removeEventListener('offline', dropped);
			window.removeEventListener('pagehide', keepSpeech);
			window.removeEventListener('input', noteTyping, true);
			for (const sign of signs) window.removeEventListener(sign, wake, true);
			document.removeEventListener('visibilitychange', wake);
			window.removeEventListener('online', back);
		};
	});
	async function leave() {
		busy = true;
		try {
			await api('leave');
		} catch (e) {
			failed(e);
			return;
		} finally {
			busy = false;
		}
		reset();
		roomError = '';
	}
	async function loadFile(event: Event, kind: 'drop' | 'blocks') {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (file) await readFile(file, kind);
		input.value = '';
	}
	function dropFile(event: DragEvent) {
		dragging = false;
		const file = event.dataTransfer?.files?.[0];
		if (file) void readFile(file, 'drop');
	}
	/** A damaged .docx fails inside the zip reader, in words nobody can act on. */
	const plainly = (e: unknown) =>
		/zip|central directory|corrupt/i.test((e as Error).message)
			? "That .docx looks damaged, or isn't really a Word file. Save it again from Word or Google Docs."
			: (e as Error).message;
	async function readFile(file: File, kind: 'drop' | 'blocks') {
		if (kind === 'drop') dropError = '';
		needsReload = false;
		// PDFs lose the layout the builder cuts cards by, so turn them away and keep what's loaded.
		// The picker still offers PDFs, so picking one explains itself instead of being greyed out.
		if (kind === 'blocks' && !/\.(docx|txt|md)$/i.test(file.name)) {
			prepError = `${/\.pdf$/i.test(file.name) ? "PDFs don't" : "That file doesn't"} work here. The Speech builder needs a .docx with Verbatim formatting: save the original from Word or Google Docs as .docx.`;
			return;
		}
		if (kind === 'blocks') {
			prepError = '';
			reading = true;
		}
		if (kind === 'blocks') {
			blockFile = file;
			blockNote = '';
			if (verbatim && /\.docx$/i.test(file.name)) {
				try {
					const cards = await verbatimCards(file);
					blocks = cards.map(spokenCard);
					cardInfo = cards.map((c) => ({
						where: c.where,
						read: c.read ? wordCount(c.read) : 0,
						analytic: c.analytic !== null,
						search: c.full.toLowerCase(),
						doc: c.doc
					}));
					blockName = file.name;
					selected = new Set();
					blockSearch = '';
					draft = '';
					reading = false;
					blockNote = `Read as Verbatim: ${cards.length.toLocaleString()} cards. Ticking one adds its tag, cite and highlighted words.`;
					return;
				} catch (e) {
					blockNote = plainly(e);
				}
			} else if (verbatim)
				blockNote =
					'Highlighting and headings can only be read from a .docx, so this file is split at blank lines.';
		}
		try {
			const text = await documentText(file, kind === 'blocks' ? BLOCK_LIMITS : undefined);
			if (!text) throw new Error('No readable text in that file.');
			if (kind === 'drop') {
				dropName = file.name.slice(0, 100);
				dropText = text;
				attached = /\.(pdf|docx)$/i.test(file.name) ? file : null;
			} else {
				// only once the new file has been read: a bad one must leave the last one whole
				cardInfo = [];
				blocks = splitBlocks(text.slice(0, BLOCK_LIMITS.chars));
				blockName = file.name;
				selected = new Set();
				blockSearch = '';
				prepError =
					text.length >= BLOCK_LIMITS.chars
						? 'That file is very long, so only the first part was read.'
						: '';
				draft = '';
			}
		} catch (e) {
			needsReload = e instanceof NeedsReload;
			if (kind === 'drop') dropError = plainly(e);
			else {
				prepError = plainly(e);
				blockNote = '';
			}
		} finally {
			if (kind === 'blocks') reading = false;
		}
	}
	// Shared with no signal: it goes by itself once the device is back online.
	let queued = false;
	function back() {
		if (queued && token) void drop();
	}
	async function drop() {
		if (!navigator.onLine) {
			queued = true;
			roomError = '';
			roomStatus = "You're offline. This speech will send when you're back. Keep this tab open.";
			return;
		}
		queued = false;
		busy = true;
		sharing = true;
		roomError = '';
		roomStatus = '';
		try {
			apply(await api('drop', { name: dropName, text: dropText }, attached));
			dropName = '';
			dropText = '';
			attached = null;
			roomStatus = 'Speech shared with the room.';
		} catch (e) {
			roomError =
				(e as Error).name === 'TimeoutError'
					? 'The upload timed out. Check the speeches list before trying again.'
					: (e as Error).message;
		} finally {
			busy = false;
			sharing = false;
		}
	}
	async function downloadFile(doc: Doc) {
		roomError = '';
		try {
			const res = await fetch(`/api/round/file?id=${doc.id}`, {
				headers: { 'x-round-code': code, 'x-round-token': token },
				signal: AbortSignal.timeout(90_000)
			});
			if (!res.ok)
				throw Object.assign(new Error((await res.json()).error || 'Download failed.'), {
					status: res.status
				});
			save(await res.blob(), doc.file!.name);
		} catch (e) {
			failed(e);
		}
	}
	function save(blob: Blob, filename: string) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}
	async function flowDoc(doc: Doc) {
		const session = token;
		aiBusy = true;
		aiStatus = `Pre-flowing ${doc.name}…`;
		preflow = '';
		preflowDoc = doc.name;
		try {
			const text = await askPrep('preflow', doc.text, access);
			if (session === token) {
				preflow = text;
				aiStatus = 'Draft ready. Check it against the speech before importing.';
			}
		} catch (e) {
			aiStatus = (e as Error).message;
		} finally {
			aiBusy = false;
		}
	}
	function importFlow() {
		const lines = preflow
			.split(/\n/)
			.map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
			.filter(Boolean)
			.slice(0, 25);
		if (!lines.length) return;
		resolvePendingAction($nodes);
		const existing = $selectedFlowId ? $nodes[$selectedFlowId]?.value : null;
		const id = newFlowId();
		const actions: ActionBundle = [
			{
				tag: 'add',
				parent: 'root',
				id,
				index: $nodes.root.children.length,
				value: {
					tag: 'flow',
					content: `Pre-flow: ${preflowDoc}`.slice(0, 96),
					columns: existing?.columns ?? ['Case', 'Response', 'Reply', 'Summary', 'Final Focus'],
					invert: existing?.invert ?? false
				}
			}
		];
		lines.forEach((content, index) =>
			actions.push({
				tag: 'add',
				parent: id,
				id: newBoxId(),
				index,
				value: { tag: 'box', flowId: id, content: content.slice(0, 1000) }
			})
		);
		doActionBundle(actions, 'root');
		if (!$nodes[id]) return;
		$selectedFlowId = id;
		$focusId = null;
		preflow = '';
		dialog.close();
	}
	async function generateSpeech() {
		aiBusy = true;
		prepError = '';
		draft = '';
		try {
			draft = await askPrep('speech', localOutline, access);
		} catch (e) {
			prepError = (e as Error).message;
		} finally {
			aiBusy = false;
		}
	}
	async function generateAnalytics() {
		const target = analyticsTarget;
		aiBusy = true;
		aiStatus = '';
		analyticsText = '';
		try {
			const text = await askPrep('analytics', target, access);
			if (analyticsTarget === target) analyticsText = text;
		} catch (e) {
			aiStatus = (e as Error).message;
		} finally {
			aiBusy = false;
		}
	}
	function toggleBlock(index: number) {
		if (selected.has(index)) selected.delete(index);
		else selected.add(index);
		selected = new Set(selected);
		draft = '';
	}
	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
	function downloadText(doc: Doc) {
		save(new Blob([doc.text], { type: 'text/plain' }), doc.name.replace(SPEECH_FILE, '') + '.txt');
	}
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<dialog bind:this={dialog} aria-labelledby="round-title" on:close={undock} on:keydown={escapeDock}>
	<header>
		<h2 id="round-title"><TableMark size={26} /> Round Table</h2>
		<div class="head-buttons">
			{#if token}<button class="quiet end" class:armed={ending} type="button" disabled={busy} on:click={endRound}
					>{ending ? 'Tap again to end' : 'End round'}</button
				>{/if}
			<button class="quiet" type="button" on:click={() => dialog.close()}>Close</button>
		</div>
	</header>
	{#if ending}<p class="end-note" role="status">
			You leave the round. If nobody else is in it, it closes and dropped speeches are deleted. Your flows stay.
		</p>{/if}
	<nav aria-label="Round tools">
		<button class:active={tab === 'partner'} on:click={() => (tab = 'partner')}
			>Partner flow</button
		>
		<button class:active={tab === 'prep'} on:click={() => (tab = 'prep')}
			>Speech builder</button
		>
		<button class:active={tab === 'room'} on:click={() => (tab = 'room')}
			>Speech drop</button
		>
		{#if analyticsTarget}<button
				class:active={tab === 'analytics'}
				on:click={() => (tab = 'analytics')}>Analytics</button
			>{/if}
		{#if seated}<button class:active={tab === 'seat'} on:click={() => (tab = 'seat')}
				>13th chair</button
			>{/if}
	</nav>
	<div class="body" bind:this={roomBody}>
		{#if !code && (tab === 'room' || tab === 'partner')}
			{#if engine}
				<form class="seat" on:submit|preventDefault={() => join(false)}>
					<div class="welcome">
						<TableMark size={72} />
						<h3>{gotInvite === 'partner' ? 'join your partner.' : gotInvite ? 'join the round.' : 'pull up a chair.'}</h3>
						<p class="hint" role="status">{gotInvite ? "Just your name, then you're in." : tab === 'partner' ? 'flow with your partner, live.' : 'share speeches with the whole round.'}</p>
					</div>
					<input aria-label="Your display name" bind:value={name} maxlength="30" placeholder="what's your name?" autocomplete="nickname" />
					{#if !gotInvite}<input aria-label="Code" class="codebox" bind:value={entry} maxlength="600" placeholder="got a code? paste it here" autocapitalize="characters" autocomplete="off" spellcheck="false" />{/if}
					{#if roomError}<div class="notice" role="alert" use:intoView>
							<p>{roomError}</p>
						</div>{/if}
					<button class="primary" aria-label="Join round" disabled={busy || !name.trim() || !entry.trim()}>{gotInvite ? 'Join' : 'Join the table'}</button>
					{#if joining}<p class="loading" role="status">
							<TableMark spin size={28} /> {joining === 'create' ? 'Setting the table…' : 'Pulling up a chair…'}
						</p>{/if}
					{#if !gotInvite}<div class="or" role="separator"><span>or</span></div>
					<button type="button" class="create" aria-label="Create round" disabled={busy || !name.trim()} on:click={() => join(true)}
						>Start a new table</button
					>{/if}
					{#if !name.trim()}<p class="hint">tell us your name first.</p>{/if}
				</form>
			{:else}
				<p>
					One table per round. Everyone with the round code can read dropped speeches. Partners who
					also enter the partner code see and edit each other's flows.
				</p>
				
				<label
					>Your display name <input
						bind:value={name}
						maxlength="30"
						placeholder="e.g. Alex"
					/></label
				>
				{#if !name.trim()}<p class="needs">
						Type your display name above to create or join a round.
					</p>{/if}
				<button class="primary" disabled={busy || !name.trim()} on:click={() => join(true)}
					>Create round</button
				>
				{#if joining === 'create'}<p class="loading" role="status">
						<TableMark spin size={28} /> Setting the table. Creating your round…
					</p>{/if}
				<h3>or join one</h3>
				<div class="card join">
					<p class="hint">{engine ? "One code is enough: partner code for your teammate, round code for speeches only." : "Join a round someone else made. Enter their codes."}</p>
					<label>Round code <input bind:value={joinCode} maxlength="28" /></label><label
						>Partner code <small>(team only)</small><input
							bind:value={joinTeam}
							maxlength="28"
						/></label
					><button disabled={busy || !name.trim() || (!joinCode.trim() && (!engine || !joinTeam.trim()))} on:click={() => join(false)}
						>Join round</button
					>{#if joinTeam.trim() && joinTeam.replace(/[\s-]/g, '').toUpperCase() === joinCode
								.replace(/[\s-]/g, '')
								.toUpperCase()}<p class="needs" role="alert">
							Both boxes have the same code. The partner code is a different one. Copy it from your
							partner, or leave that box empty to join for speeches only.
						</p>{/if}
				</div>
				{#if joining === 'join'}<p class="loading" role="status">
						<TableMark spin size={28} /> Pulling up a chair. Joining the round…
					</p>{/if}
			{/if}
			{#if roomStatus}<p role="status">{roomStatus}</p>{/if}
		{:else if tab === 'room'}
				<h3>Your table</h3>
				{#if engine}
					{#if gotInvite}<p class="hint" role="status">You're already in a round. Leave it first to use the new invite.</p>{/if}
					<div class="invite-list">
						{#key code}<RoundInvite kind="round" {code} bind:active={inviteOpen} />{/key}
						{#if team}{#key team}<RoundInvite kind="partner" code={team} ready={partnerReady} bind:active={inviteOpen} />{/key}
							{#if inviteError}<p class="hint">Couldn't prepare the partner invite. <button on:click={registerInvite}>Try again</button></p>{/if}
						{/if}
					</div>
				{:else}
				<div class="card">
					<div class="row codes">
						<strong>Round code</strong><code>{code}</code><button
							aria-label="Copy round code"
							on:click={() => copy(code)}>Copy</button
						>
					</div>
					{#if team}<div class="row codes">
							<strong>Partner code</strong><code>{team}</code><button
								aria-label="Copy partner code"
								on:click={() => copy(team)}>Copy</button
							>
						</div>
						<small>Keep the partner code within your team.</small>{/if}
				</div>
				{/if}
				<div class="card">
					<h3>Drop a speech</h3>
					{#if dropMode === 'file'}
						<label
							class="dropzone"
							class:dragging
							class:loaded={dropText}
							on:dragenter|preventDefault={() => (dragging = true)}
							on:dragover|preventDefault={() => (dragging = true)}
							on:dragleave={(e) => {
								if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
									dragging = false;
							}}
							on:drop|preventDefault|stopPropagation={dropFile}
						>
							<input
								type="file"
								aria-label="Choose a speech file"
								accept=".pdf,.docx,.txt,.md"
								on:change={(e) => loadFile(e, 'drop')}
							/>
							<svg
								viewBox="0 0 24 24"
								width="38"
								height="38"
								aria-hidden="true"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								{#if dropText}<path d="M20 6 9 17l-5-5" />{:else}<path
										d="M12 3v11m0 0-4-4m4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"
									/>{/if}
							</svg>
							{#if dragging}<strong>Let go to add it</strong>
							{:else if dropText}<strong>{dropName || 'Speech text ready'}</strong><span
									>Drop or choose another file to replace it</span
								>
							{:else}<strong>Drop your speech here</strong><span
									>or tap to choose a PDF, .docx, .txt or .md file</span
								>{/if}
						</label>
						<button
							type="button"
							class="swap"
							on:click={() => {
								dropMode = 'text';
								dropError = '';
							}}>or drop text</button
						>
					{:else}
						<label
							>Speech text <textarea
								bind:value={dropText}
								rows="6"
								maxlength="200000"
								placeholder="Paste or type your speech"
							/></label
						>
						<button type="button" class="swap" on:click={() => (dropMode = 'file')}
							>or drop a file</button
						>
					{/if}
					{#if dropMode === 'text' || dropText}<label
							>Title <input bind:value={dropName} maxlength="100" /></label
						>{/if}
					{#if attached && (dropMode === 'text' || dropText)}
						<p class="attached">
							Original file: <strong>{attached.name}</strong>
							<button type="button" class="swap" on:click={() => (attached = null)}
								>Remove file</button
							><small
								>Everyone in the round can download it, comments and author name included.</small
							>
						</p>
					{/if}
					{#if dropText.length > 200000}<p class="error" role="alert">
							That speech is too long to share ({dropText.length.toLocaleString()} of 200,000 characters).
						</p>{/if}
					{#if dropError}<p class="error" role="alert">{dropError}</p>{/if}
					{#if dropError && needsReload}<button type="button" on:click={() => location.reload()}
							>Reload</button
						>{/if}
					{#if dropMode === 'text' || dropText}<button
							class="primary"
							disabled={busy || !dropText.trim() || !dropName.trim() || dropText.length > 200000}
							on:click={drop}>Share speech with room</button
						>{/if}
					{#if sharing}<p class="loading" role="status">
							<TableMark spin size={28} /> Putting it on the table…
						</p>{/if}
				</div>
				<h3>Speeches on the table <small>({docs.length})</small></h3>
				{#if !docs.length}<div class="empty">
						<TableMark size={44} /><strong>The table is clear</strong><span
							>No speeches have been dropped yet.</span
						>
					</div>{/if}
				{#each docs as doc (doc.id)}
					<article class="card">
						<div class="row"><strong>{doc.name}</strong><small>by {doc.author}</small></div>
						<div class="row">
							<button on:click={() => (activeDoc = activeDoc === doc.id ? '' : doc.id)}
								>{activeDoc === doc.id ? 'Hide speech' : 'Read speech'}</button
							>{#if doc.file}<button on:click={() => downloadFile(doc)}
									>Download {doc.file.name.toLowerCase().endsWith('.pdf')
										? 'PDF'
										: 'Word file'}</button
								>{/if}<button on:click={() => downloadText(doc)}>Download text</button><button
								disabled={!access || !aiAllowed || aiBusy}
								on:click={() => flowDoc(doc)}>AI pre-flow</button
							>
						</div>
						{#if activeDoc === doc.id}<pre>{doc.text}</pre>{/if}
					</article>
				{/each}
				<label class="check"
					><input
						type="checkbox"
						bind:checked={auto}
						on:change={() => {
							if (auto) for (const doc of docs) seen.add(doc.id);
						}}
						disabled={!aiAllowed || !access}
					/> Auto-draft a pre-flow for new speeches other people drop</label
				>
				{#if preflow}<div class="card">
						<h3>Review pre-flow: {preflowDoc}</h3>
						<label>One argument per line <textarea rows="7" bind:value={preflow} /></label>
						<div class="row">
							<button class="primary" on:click={importFlow}>Import as new flow tab</button><button
								on:click={() => {
									preflow = '';
									aiStatus = '';
								}}>Dismiss draft</button
							>
						</div>
					</div>{/if}
			{#if roomError}<p class="error" role="alert">{roomError}</p>{/if}
			{#if roomStatus}<p role="status">{roomStatus}</p>{/if}
		{:else if tab === 'partner'}
			{#if !team}<div class="empty">
					<TableMark size={44} /><strong>Save your partner a chair</strong><span
						>Join your round with the partner code to see team-only notes. The round code alone only
						shares speech documents.</span
					>
				</div>
			{:else}
				{#if partners.length}<p class="muted">
					View on board to read and edit their flow. "Possible gap" only means the next column is empty.
				</p>{/if}
				{#if roomError}<p class="error" role="alert">{roomError}</p>{/if}
				{#if engine}<button class="notes"
						type="button"
						on:click={() => {
							settings.setValue('showSideDoc', true);
							settings.saveToLocalStorage();
							dialog.close();
						}}>Open team notes</button
					>{/if}
				{#if !partners.length}<div class="empty chair">
						<TableMark size={44} /><strong>Your partner's chair is empty</strong><span
							><b>For your partner only.</b> They can see and edit your flows.</span
						>
						{#if engine}<RoundInvite bare kind="partner" code={team} ready={partnerReady} bind:active={inviteOpen} />{/if}
					</div>
					{#if code}<div class="empty opponents">
						<strong>For opponents</strong><span>They only see dropped speeches.</span>
						<RoundInvite bare kind="round" {code} bind:active={inviteOpen} />
					</div>{/if}{/if}
				{#each partners as partner}
					<article class="card partner">
						<h3>{partner.name}</h3>
						<small>Last change: {new Date(partner.updated).toLocaleTimeString()}</small>
						{#if partner.boards}<button
								class="primary"
								on:click={() => {
									viewing.set({ key: partnerKey(partner), name: partner.name });
									dialog.close();
								}}>View on board</button
							>{/if}
						{#if !partner.flow.length}<p>No notes yet.</p>{/if}
						{#each partner.flow as note}
							<p class="note" style:margin-left={`${Math.min(note.depth - 1, 4) * 0.7}rem`}>
								<strong>{note.tab} / {note.speech}</strong>
								{note.text}
								{#if note.prep}<span class="chip">{note.prep}</span>{/if}
								{#if note.gap}<span class="chip gap">Possible gap</span>{/if}
							</p>
						{/each}
					</article>
				{/each}
			{/if}
		{:else if tab === 'prep'}
			<div class="seat builder">
				{#if !blockName && !speech.length}<div class="welcome">
						<TableMark size={72} />
						<h3>build your speech.</h3>
						<p class="hint">your flow and your blocks, in speaking order.</p>
					</div>{/if}
				<label class="upload" class:again={blockName}
					><span>{blockName ? 'Choose another file' : 'Upload a block file'}</span><input
						type="file"
						accept=".pdf,.docx,.txt,.md"
						on:change={(e) => loadFile(e, 'blocks')}
					/></label
				>
				<p class="fine">Needs a .docx with Verbatim formatting (headings and highlighting). Without it, cards and highlighting won't work: the file is only split at blank lines. PDFs don't work at all.</p>
				{#if blockName}<p class="fine">
						<strong>{blockName}</strong>{#if !cardInfo.length}<br />Blank lines or lines of three dashes
							separate blocks.{/if}
					</p>{/if}
				<label class="check toggle"
					><input type="checkbox" bind:checked={verbatim} on:change={setVerbatim} /> Use Verbatim cards
					and highlighting</label
				>
				{#if revolution}<label class="check toggle"
						><input type="checkbox" bind:checked={$r2r} /> R2R (ready to read): bring in only the highlighted
						words</label
					>{/if}
				<p class="fine">
					{#if scoped.length}<strong>{scoped.length} flow note{scoped.length === 1 ? '' : 's'}</strong> in
						your draft.{:else}To add flow notes, press and hold an argument to mark it <strong>Read</strong>, or tap its ⋯ for
						<strong>Extend</strong>.{/if}
				</p>
			</div>
			<div class:card={blocks.length > 0 || reading || blockNote}>
				{#if blockNote}<p class="muted" role="status">{blockNote}</p>{/if}
				{#if blocks.length && answers.length}<label
						>Put the next ticked card under
						<select bind:value={cardTarget}
							><option value="">Best match</option>{#each answers as a (a.key)}<option value={a.key}
									>{a.text.slice(0, 70)}</option
								>{/each}<option value="end">The end</option></select
						></label
					>{/if}
				{#if cardInfo.length && blocks.length}<div class="row">
						<button type="button" disabled={!highlighted} on:click={tickHighlighted}
							>{blockSearch.trim() ? 'Tick highlighted matches' : 'Tick every highlighted card'} ({highlighted.toLocaleString()})</button
						><button
							type="button"
							on:click={() => {
								selected = new Set();
								draft = '';
							}}>Untick all</button
						>
					</div>{/if}
				{#if revolution && $cardBox.on && tickedKeys.length && reachable.length}<div class="row">
						{#each reachable as p (p.id)}<button type="button" on:click={() => speechSend(p.id ?? '', tickedKeys)}
								>Send {tickedKeys.length === 1 ? 'the ticked card' : `${tickedKeys.length} ticked cards`} to {p.name}</button
							>{/each}
					</div><p class="muted">
						You choose where they go. Partners here can see each other's speech headings for that, opponents never.
					</p>{:else if revolution && $cardBox.on && tickedKeys.length && partners.length}<p class="muted">
						To send cards, your partner opens this round in Revolution too.
					</p>{/if}
				{#if revolution && tickedKeys.length && $cardBox.sent.length}{@const last = tickedKeys
						.map((k) => standing(k, names, $cardBox.sent))
						.filter(Boolean)}{#if last.length}<p class="muted" role="status">
							{[...new Set(last)].join(' · ')}{last.length > 1 ? ` (${last.length} cards)` : ''}
						</p>{/if}{/if}
				{#if blockName && !speech.length}<button type="button" class="swap" on:click={clearBuilder}
						>Clear builder</button
					>{/if}
				{#if reading}<p class="muted" role="status">
						Reading the file. A long one takes a little while.
					</p>{/if}
				{#if blocks.length > 40}
					<label
						>Search {blocks.length.toLocaleString()} blocks
						<input
							type="search"
							bind:value={blockSearch}
							placeholder="Type a word from the tag or card"
						/></label
					>
					<small
						>{matches.length.toLocaleString()} match{matches.length === 1 ? '' : 'es'}, {shown.length}
						listed{selected.size ? `, ${selected.size} ticked` : ''}. Search to narrow it down. {selected.size >
						100
							? 'The first 100 ticked stay listed here; all of them are in the speech below.'
							: 'Ticked blocks stay listed.'}</small
					>
				{/if}
				{#each shown as i (i)}
					<label class="check block" use:hold={{ can: () => true, run: () => toggleBlock(i) }}
						><input type="checkbox" checked={selected.has(i)} on:change={() => toggleBlock(i)} />
						<span
							>{#if cardInfo[i]}<small
									>{cardInfo[i].where}{cardInfo[i].where ? ' · ' : ''}{cardInfo[i].read
										? `${cardInfo[i].read} words read`
										: cardInfo[i].analytic
										? 'analytic'
										: 'nothing highlighted'}</small
								><br />{/if}{blocks[i].length > 600
								? blocks[i].slice(0, 600) + '…'
								: blocks[i]}</span
						></label
					>
				{/each}
			</div>
			{#if localOutline || speech.length}
				<div class="card">
					<h3>{draft ? 'AI speech draft' : 'Your speech, in reading order'}</h3>
					{#if !draft}
						<p class="muted">
							Drag ⠿ or use the arrows to reorder. Type in any box to change the wording.
						</p>
						<SpeechOrder bind:items={speech} on:remove={(e) => removeItem(e.detail)} />
						<div class="row">
							<button type="button" on:click={addLine}>Add a line</button><button
								type="button"
								on:click={resort}>Re-sort by flow</button
							><button type="button" on:click={clearBuilder}>Clear builder</button
							>{#if removed.size}<button type="button" on:click={() => (removed = new Set())}
									>Put back {removed.size} removed</button
								>{/if}
						</div>
						<h3>Full draft</h3>
					{/if}
					<textarea aria-label="Speech draft" rows="10" value={draft || localOutline} readonly />
					<p class="muted">
						About {speechWords.toLocaleString()} words to say. {#if revolution}{clock(speechWords / $wpm)} at
							your {$wpm} a minute.{:else}{clock(speechWords / 150)} at a slow 150 a minute, {clock(
								speechWords / 200
							)} at a quick 200.{/if}
					</p>
					<div class="row">
						<button on:click={() => copy(draft || localOutline)}>Copy draft</button><button
							on:click={() =>
								save(new Blob([draft || localOutline], { type: 'text/plain' }), 'speech-draft.txt')}
							>Download draft</button
						>{#if AI}<button
							disabled={aiBusy || !access || !aiAllowed}
							class="primary"
							on:click={generateSpeech}>Generate AI speech</button
						>{/if}
					</div>
				</div>
			{/if}
			{#if prepError}<p class="error" role="alert">{prepError}</p>{/if}
		{:else if tab === 'analytics'}
			<div class="card">
				<h3>Generate analytics</h3>
				<p class="target">{analyticsTarget}</p>
				<button
					class="primary"
					disabled={aiBusy || !access || !aiAllowed}
					on:click={generateAnalytics}>Generate responses</button
				>
			</div>
			{#if analyticsText}<div class="card">
					<textarea aria-label="Generated analytics" rows="9" bind:value={analyticsText} /><button
						on:click={() => copy(analyticsText)}>Copy responses</button
					>
				</div>{/if}
		{/if}
		{#if AI && tab !== 'partner' && tab !== 'seat'}
			<details class="card" open={tab === 'analytics' && !aiAllowed}>
				<summary>AI setup and privacy</summary>
				<p class="muted">
					Optional. An AI request sends the selected speech or prep text to OpenAI. Only turn this
					on for material you are allowed to share, and check your tournament's AI rules.
				</p>
				<label
					>AI access code from your server admin<input
						type="password"
						autocomplete="off"
						bind:value={access}
					/></label
				>
				<label class="check"
					><input
						type="checkbox"
						bind:checked={aiAllowed}
						on:change={() => {
							if (!aiAllowed) auto = false;
						}}
					/> Allow sending selected material to the AI provider</label
				>
			</details>
			{#if aiStatus}<p class="loading" role="status">
					{#if aiBusy}<TableMark spin size={28} />{/if}
					{aiStatus}
				</p>{/if}
		{/if}
		{#if tab === 'seat'}
			<Seat13
				{blocks}
				{cardInfo}
				{selected}
				{blockName}
				{speech}
				on:file={(e) => readFile(e.detail, 'blocks')}
			/>
			{#if reading}<p role="status">Reading the file.</p>{/if}
			{#if prepError}<p class="error" role="alert">{prepError}</p>{/if}
		{/if}
		{#if copied}<p role="status">Copied.</p>{/if}
		{#if !seated}
			<div class="knock">
				{#if knocking}
					<form on:submit|preventDefault={knock}>
						<input
							aria-label="Secret code"
							placeholder="Who goes there?"
							autocomplete="off"
							autocapitalize="off"
							bind:value={secret}
							on:input={knock}
						/>
					</form>
				{/if}
				<button
					type="button"
					class="spare"
					aria-label="An empty chair"
					on:click={() => (knocking = !knocking)}><Chair /></button
				>
			</div>
		{/if}
	</div>
</dialog>

<style>
	dialog {
		box-sizing: border-box;
		border: 1px solid var(--background-active);
		background: var(--background);
		color: var(--text);
		border-radius: 12px;
		width: min(720px, calc(100vw - 24px));
		max-height: min(88dvh, 880px);
		padding: 0;
		letter-spacing: 0.01em;
	}
	dialog::backdrop {
		background: rgba(15, 18, 34, 0.54);
	}
	header {
		padding: 16px 20px 12px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		background: var(--background);
	}
	header h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 1.2rem;
		font-weight: 700;
	}
	.loading {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		text-align: center;
		padding: 18px 12px;
		margin: 8px 0;
		border: 1px dashed var(--background-active);
		border-radius: 8px;
	}
	.empty span {
		font-size: 0.86rem;
		opacity: 0.75;
		max-width: 36ch;
	}
	.hint {
		flex-basis: 100%;
		margin: 0;
		font-size: 0.86rem;
		opacity: 0.8;
	}
	nav {
		display: flex;
		flex: none;
		margin: 0 20px 10px;
		padding: 3px;
		gap: 3px;
		border-radius: 12px;
		background: var(--background-indent);
	}
	nav button {
		flex: 1;
		white-space: nowrap;
		background: transparent;
		border: 0;
		border-radius: 9px;
	}
	nav button.active {
		background: var(--brand);
		color: white;
		font-weight: 600;
	}
	.body {
		padding: 4px 20px 20px;
		line-height: 1.5;
	}
	.seat {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 12px;
		width: 100%;
		max-width: 360px;
		min-height: 100%;
		margin: 0 auto;
		padding: 8px 0;
		box-sizing: border-box;
	}
	.welcome {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		margin-bottom: 14px;
		text-align: center;
	}
	.welcome h3 {
		margin: 8px 0 0;
		font-size: 2rem;
		line-height: 1.1;
	}
	.seat input,
	.seat .hint {
		margin: 0;
	}
	.seat .hint {
		text-align: center;
	}
	.seat input:not([type='checkbox']),
	.seat button {
		min-height: 54px;
		border-radius: 14px;
		text-align: center;
	}
	.seat .codebox {
		text-transform: none;
	}
	.or {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 6px 0;
		font-size: 1.15rem;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text);
	}
	.or::before,
	.or::after {
		content: '';
		flex: 1;
		height: 2px;
		border-radius: 2px;
		background: var(--brand);
	}
	button.create {
		border: 1px solid var(--brand);
		background: transparent;
	}
	/* the wordmark's weight carries through the panel */
	button,
	h3,
	.seat input {
		font-family: var(--font-family);
		font-weight: 700;
		letter-spacing: -0.005em;
	}
	.knock {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
		margin-top: 14px;
	}
	.knock form {
		flex: 1;
		max-width: 220px;
	}
	.knock input {
		margin: 0;
	}
	button.spare {
		background: transparent;
		border: 0;
		opacity: 0.22;
	}
	button {
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 8px;
		cursor: pointer;
		padding: 6px 10px;
		line-height: 1.5;
	}
	button:hover:not(:disabled) {
		border-color: var(--table-text);
	}
	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	button.active,
	button.primary {
		background: var(--brand);
		color: white;
		font-weight: 700;
	}
	button.quiet {
		background: transparent;
		border-color: var(--background-active);
	}
	input:not([type='checkbox']),
	textarea {
		display: block;
		box-sizing: border-box;
		width: 100%;
		padding: 7px 9px;
		border: 1px solid var(--background-active);
		border-radius: 7px;
		color: var(--text);
		background: var(--background);
		margin: 3px 0 7px;
	}
	textarea {
		resize: vertical;
	}
	label {
		display: block;
		font-size: 0.88rem;
		margin: 6px 0;
	}
	select {
		display: block;
		box-sizing: border-box;
		width: 100%;
		padding: 7px 9px;
		border: 1px solid var(--background-active);
		border-radius: 7px;
		color: var(--text);
		background: var(--background);
		margin: 3px 0 7px;
	}
	.check {
		display: flex;
		align-items: flex-start;
		gap: 7px;
	}
	.check input {
		flex: none;
		margin-top: 4px;
		accent-color: var(--brand);
	}
	.dropzone {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-height: 160px;
		margin: 6px 0 0;
		padding: 18px 14px;
		text-align: center;
		border: 1.5px dashed var(--brand);
		border-radius: 8px;
		background: var(--background);
		cursor: pointer;
		position: relative;
		overflow-wrap: anywhere;
	}
	.dropzone svg {
		color: var(--table-text);
	}
	.dropzone strong {
		font-size: 1.1rem;
	}
	.dropzone span {
		font-size: 0.84rem;
		opacity: 0.75;
	}
	.dropzone:hover,
	.dropzone.dragging {
		background: var(--table-tint);
	}
	.dropzone.dragging,
	.dropzone.loaded {
		border-style: solid;
	}
	.dropzone:focus-within {
		outline: 3px solid var(--table-text);
		outline-offset: 2px;
	}
	.dropzone input[type='file'] {
		position: absolute;
		width: 1px;
		height: 1px;
		min-height: 0;
		margin: 0;
		padding: 0;
		opacity: 0;
		border: 0;
	}
	.attached {
		margin: 6px 0;
		font-size: 0.86rem;
		overflow-wrap: anywhere;
	}
	.attached .swap {
		display: inline-block;
		margin: 0;
	}
	.attached small {
		display: block;
	}
	.swap {
		display: block;
		margin: 4px auto 6px;
		background: transparent;
		font-size: 0.8rem;
		text-decoration: underline;
		color: var(--text);
		opacity: 0.8;
	}
	.card {
		background: var(--background-secondary);
		border: 1px solid var(--background-active);
		border-radius: 8px;
		padding: 10px 12px;
		margin: 10px 0;
	}
	.join,
	.row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}
	.join label {
		flex: 1 1 135px;
	}
	.row + .row {
		margin-top: 6px;
	}
	.leave {
		display: block;
		margin-top: 14px;
	}
	.needs {
		flex-basis: 100%;
		margin: 0 0 6px;
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--table-text);
	}
	h3 {
		margin: 7px 0 4px;
		font-size: 1rem;
	}
	small,
	.muted {
		color: var(--text);
		opacity: 0.75;
	}
	.notice {
		padding: 12px 14px;
		border-radius: 14px;
		border: 1px solid rgba(173, 32, 67, 0.45);
		background: rgba(173, 32, 67, 0.1);
		font-weight: 600;
		line-height: 1.35;
		text-align: center;
	}
	.notice p {
		margin: 0;
	}
	.error {
		color: #ad2043;
		font-weight: 700;
	}
	pre,
	.target,
	.block span {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	pre {
		max-height: 235px;
		overflow: auto;
		padding: 8px;
		border: 1px solid var(--background-active);
	}
	.note {
		overflow-wrap: anywhere;
		border-left: 2px solid var(--background-active);
		padding-left: 8px;
		margin: 7px 0;
	}
	.note strong {
		font-size: 0.75rem;
	}
	.chip {
		font-size: 0.72rem;
		padding: 1px 5px;
		border-radius: 6px;
		border: 1px solid var(--background-active);
	}
	.gap {
		color: #7d440d;
		background: #ffebca;
	}
	.block {
		padding: 6px;
		background: var(--background);
		border-radius: 5px;
	}
	summary {
		cursor: pointer;
	}
	code {
		overflow-wrap: anywhere;
	}
	.invite-list > :global(section + section) { border-top: 1px solid var(--background-active); }
	.codes {
		flex-wrap: nowrap;
		font-size: 0.86rem;
	}
	.codes strong {
		flex: none;
	}
	.codes code {
		flex: 1;
		min-width: 0;
		font-size: 0.8rem;
	}
	.codes button {
		flex: none;
	}
	@media (max-width: 700px) {
		/* Bottom sheet with the tabs under the thumb. */
		dialog {
			width: calc(100vw - 16px);
			max-width: calc(100vw - 16px);
			height: fit-content;
			max-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 16px);
			margin: auto;
			border-radius: 18px;
			border: 1px solid var(--background-active);
		}
		header {
			padding-top: 12px;
		}
		dialog[open] {
			display: flex;
			flex-direction: column;
			animation: rise var(--transition-speed) ease-out;
		}
		header {
			padding: 12px 14px 8px;
		}
		.body {
			order: 2;
			flex: 0 1 auto;
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
			padding: 4px 14px 16px;
		}
		nav {
			order: 3;
			margin: 6px 10px 10px;
		}
		nav button {
			min-height: 40px;
			padding: 6px 4px;
			font-size: 0.86rem;
		}
		button {
			min-height: 46px;
			padding: 10px 14px;
		}
		header button {
			min-height: 44px;
		}
		.primary {
			width: 100%;
		}
		input:not([type='checkbox']),
		textarea {
			font-size: 16px;
			min-height: 46px;
		}
		input[type='checkbox'] {
			width: 22px;
			height: 22px;
		}
		.check {
			min-height: 44px;
			align-items: center;
		}
		summary {
			min-height: 44px;
			display: flex;
			align-items: center;
		}
		.join label {
			flex-basis: 100%;
		}
		.dropzone {
			min-height: 128px;
			padding: 12px;
		}
		.swap {
			min-height: 44px;
			margin-bottom: 0;
		}
	}
	@keyframes rise {
		from {
			transform: translateY(40px);
			opacity: 0;
		}
		to {
			transform: none;
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		dialog[open] {
			animation: none;
		}
	}
	/* holding a block ticks it; it shouldn't select its words */
	@media (pointer: coarse) {
		label.block {
			-webkit-touch-callout: none;
			-webkit-user-select: none;
			user-select: none;
		}
	}
	.empty.chair {
		gap: 8px;
		padding: 20px 16px;
		background: var(--background-secondary);
		border: 1px solid var(--background-active);
		border-radius: 14px;
	}
	button.notes {
		display: block;
		width: 100%;
		min-height: 48px;
		margin: 0 0 4px;
		border: 1px solid var(--background-active);
		border-radius: 14px;
	}
	.head-buttons {
		display: flex;
		gap: 8px;
	}
	button.end.armed {
		background: var(--brand);
		color: white;
	}
	.end-note {
		margin: 0 20px 10px;
		font-size: 0.86rem;
		text-align: right;
	}
	/* the hint clears on tap, so the cursor never cuts through it */
	.seat input:focus::placeholder {
		color: transparent;
	}
	/* the speech builder opens like the join screen: centred, one big button */
	.seat.builder {
		min-height: 0;
	}
	.seat .upload {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 54px;
		margin: 0;
		border-radius: 14px;
		background: var(--brand);
		color: white;
		font-size: 1rem;
		font-weight: 700;
		cursor: pointer;
	}
	.seat .upload.again {
		background: transparent;
		color: var(--text);
		border: 1px solid var(--brand);
	}
	.upload:focus-within {
		outline: 3px solid var(--table-text);
		outline-offset: 2px;
	}
	.upload input[type='file'] {
		position: absolute;
		width: 1px;
		height: 1px;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		opacity: 0;
	}
	.fine {
		margin: 0;
		text-align: center;
		font-size: 0.82rem;
		line-height: 1.45;
		opacity: 0.75;
		overflow-wrap: anywhere;
	}
	.seat .toggle {
		justify-content: center;
		align-items: center;
		margin: 0;
	}
	.builder ~ .card {
		border-radius: 14px;
	}
	:global(html body dialog.docked.docked.docked) {
		position: fixed;
		inset: var(--main-margin) var(--main-margin) var(--main-margin) auto;
		margin: 0;
		width: min(440px, 36vw);
		height: calc(100dvh - var(--main-margin) * 2);
		max-height: none;
		overflow-y: auto;
		z-index: 50;
	}
	:global(html.rt-docked main .grid.grid.grid > .prelude) {
		width: 100%;
	}
	/* notes step aside while the panel is open, there is only room for one */
	:global(html.rt-docked main .grid.grid.grid > .side-doc),
	:global(html.rt-docked main .grid.grid.grid > [role='separator']) {
		display: none;
	}
	:global(html.rt-docked main .grid.grid.grid) {
		padding-right: calc(min(440px, 36vw) + var(--main-margin) * 2);
	}
	/* short computer screens: drop the big table so joining fits without scrolling */
	@media (min-width: 701px) and (max-height: 760px) {
		.welcome > :global(:first-child) {
			display: none;
		}
		.seat.seat.seat {
			gap: 6px;
		}
		.welcome.welcome h3 {
			margin: 0;
		}
	}
</style>
