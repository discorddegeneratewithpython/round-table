<script lang="ts">
	let online = true;
	import { lost } from '$lib/models/presence';
	import {
		keepOpenWork,
		restoreOpenWork,
		storageWarning,
		unsetFlowKey,
		saveOpenWork,
		openKey,
		setOpenKey,
		saveNodes,
		refreshSaved,
		importFlow
	} from '$lib/models/autoSave';
	import { openFolder, fileFlow, renameFlow, trashItems, restoreItems, refreshLibrary } from '$lib/models/library';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import Flow from '$lib/components/Flow.svelte';
	import Insights from '$lib/beta/Insights.svelte';
	import { engine } from '$lib/beta/engine';
	import Title from '$lib/components/Title.svelte';
	import BoxControl from '$lib/components/BoxControl.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import ButtonBar from '$lib/components/ButtonBar.svelte';
	import DownloadUpload from '$lib/components/DownloadUpload.svelte';
	import Message from '$lib/components/Message.svelte';
	import Settings from '$lib/components/Settings.svelte';
	import SortableList from '$lib/components/SortableList.svelte';
	import AddTab from '$lib/components/AddTab.svelte';
	import QuickSwitch from '$lib/components/QuickSwitch.svelte';
	import Tab from '$lib/components/Tab.svelte';
	import { dev } from '$app/environment';
	import { base } from '$app/paths';
	import { openPopup, openTopPopup } from '$lib/models/popup';
	import type { FlowId, Nodes } from '$lib/models/node';
	import { onDestroy, onMount, tick } from 'svelte';
	import {
		activeMouse,
		analyticRequest,
		flowsChange,
		newNodes,
		nodes,
		pendingAction,
		sideDocText
	} from '$lib/models/store';
	import { createKeyDownHandler } from '$lib/models/key';
	import Prelude from '$lib/components/Prelude.svelte';
	import { loadNodes, importSettingsJson, downloadJson } from '$lib/models/file';
	import Timers from '$lib/components/Timers.svelte';
	import Help from '$lib/components/Help.svelte';
	import Shortcuts from '$lib/components/Shortcuts.svelte';
	import { settings } from '$lib/models/settings';
	import SideDoc from '$lib/components/SideDoc.svelte';
	import SplitHandle from '$lib/components/SplitHandle.svelte';
	import type RoundDesk from '$lib/components/RoundDesk.svelte';
	import type SpeechView from '$lib/components/SpeechView.svelte';
	import { revolution } from '$lib/beta/track';
	import Button from '$lib/components/Button.svelte';
	import CardInbox from '$lib/components/CardInbox.svelte';
	import PlacePicker from '$lib/components/PlacePicker.svelte';
	import { finishCard } from '$lib/models/cards';
	import VibePicker from '$lib/components/VibePicker.svelte';
	import { history } from '$lib/models/history';
	import { focusId, lastFocusIds, selectedFlowId } from '$lib/models/focus';
	import { isChangelogVersionCurrent } from '$lib/models/version';
	import { addNewFlow, deleteFlow, moveFlow, replaceNodes } from '$lib/models/nodeDecorateAction';
	import { getDebateStyle, getDebateStyleFlow, type DebateStyleFlow } from '$lib/models/debateStyle';

	import PartnerBoard from '$lib/components/PartnerBoard.svelte';
	import { liveText, withLive } from '$lib/models/live';
	import TableMark from '$lib/components/TableMark.svelte';
	import SelectionBar from '$lib/components/SelectionBar.svelte';
	import { clearPicked, picked } from '$lib/models/selection';
	import { presenting, present } from '$lib/models/present';
	import { startBackup, backupStatus, resumeBackup, restoreEverything } from '$lib/models/backup';
	import { startCloud, join as joinBackup, cloudKey, readKey } from '$lib/models/cloud';
	import PartnerSwitch from '$lib/components/PartnerSwitch.svelte';
	import {
		partners,
		viewing,
		partnerKey,
		outbox,
		previewEdits,
		sendEdit,
		type Edit
	} from '$lib/models/partnerView';

	let roundDesk: RoundDesk;
	// The Speech tab. Its speech is the builder's, so the panel's code has to be in first.
	let speaking = false;
	let SpeechPage: typeof SpeechView;
	let speechPage: SpeechView | undefined;
	async function openSpeech() {
		if (!roundDesk && !(await loadDesk()))
			return window.alert("Couldn't load your speech. Reload the page and try again.");
		SpeechPage ??= (await import('$lib/components/SpeechView.svelte')).default;
		// nothing on the flow keeps the keyboard while the speech is up
		(document.activeElement as HTMLElement | null)?.blur();
		$focusId = null;
		speaking = true;
	}
	// The round desk is half of the app's own code. The board paints first and it follows right behind.
	let Desk: typeof RoundDesk;
	const loadDesk = () =>
		import('$lib/components/RoundDesk.svelte').then((m) => (Desk = m.default)).catch(() => null);
	// the QR code on another device's backup panel opens the app with the key after the #
	async function addFromLink() {
		if (!location.hash.startsWith('#backup=')) return;
		const key = readKey(location.hash);
		// off the address bar and out of history before anything else
		window.history.replaceState(window.history.state, '', location.pathname + location.search);
		if (!key || key === cloudKey()) return;
		const ask = cloudKey()
			? 'This device already has a different backup. Switch it to the one you just scanned?'
			: 'Add this device to your cloud backup? Its flows and the backed up ones will be combined.';
		if (!confirm(ask)) return;
		try {
			await joinBackup(key);
		} catch (e) {
			alert((e as Error).message);
		}
	}

	onMount(() => {
		void loadDesk();
	});
	async function openDesk() {
		if (!roundDesk && !(await loadDesk()))
			return window.alert("Couldn't load the Round Table panel. Reload the page and try again.");
		await tick();
		roundDesk.open();
	}
	let partnerTab = 0;
	$: watching = $viewing ? $partners.find((p) => partnerKey(p) === $viewing?.key) : undefined;
	// Their flow as it will look once my waiting changes reach their device.
	$: waiting = [
		...(watching?.edits ?? []),
		...$outbox
			.filter((o) => o.to === watching?.id && !watching?.edits?.some((e) => e.oid === o.edit.oid))
			.map((o) => o.edit)
	] as Edit[];
	$: typed = watching?.id ? $liveText[watching.id] : undefined;
	$: theirs = watching?.boards?.map((b) => previewEdits(withLive(b, typed), waiting)) ?? null;
	$: theirBoard = theirs?.[Math.min(partnerTab, theirs.length - 1)];
	let watched: string | null = null;
	$: if (($viewing?.key ?? null) !== watched) switched($viewing?.key ?? null);
	function switched(key: string | null) {
		watched = key;
		partnerTab = 0;
		// Nothing of mine stays focused while someone else's flow is on screen.
		if (key) $focusId = null;
	}
	$: if (roundDesk && $analyticRequest) {
		roundDesk.generateFor($analyticRequest);
		$analyticRequest = null;
	}
	// A brand new flow starts on the first side and can be switched until something is written.
	// what the clock is showing, for the toolbar's layout
	let timersOpen = false;
	let timersMini = false;
	$: current = $selectedFlowId ? $nodes[$selectedFlowId] : undefined;
	// The tab list measures itself whenever it's handed a list, so hand it a new one only
	// when a tab changes, not on every card.
	let tabIds: typeof $nodes.root.children = [];
	let tabsDrawn = '';
	$: {
		const now = JSON.stringify(
			$nodes.root.children.map((id) => [id, $nodes[id]?.value.content, $nodes[id]?.value.invert])
		);
		if (now !== tabsDrawn) {
			tabsDrawn = now;
			tabIds = [...$nodes.root.children];
		}
	}
	$: flowInvert = current?.value.tag === 'flow' && current.value.invert;
	$: untouched =
		current?.value.tag === 'flow' &&
		$pendingAction?.ownerId !== $selectedFlowId &&
		$nodes.root.children.length === 1 &&
		Object.entries($nodes).every(([id, n]) => id === 'root' || !n.value.content?.trim());
	$: sides = (untouched ? (['primary', 'secondary'] as const) : []).flatMap((which) => {
		const style = getDebateStyleFlow(which);
		return style ? [{ which, name: style.name, invert: style.invert }] : [];
	});
	function pickSide(which: 'primary' | 'secondary') {
		const style = getDebateStyleFlow(which);
		if (!style || style.invert === flowInvert) return;
		// the same flow turned over, so its tab stays put instead of one leaving and one dropping in
		const id = $nodes.root.children[0];
		replaceNodes(newNodes());
		addNewFlow(0, style, false, id);
		saveNodes($nodes, $sideDocText);
		const first = $nodes.root.children[0];
		$selectedFlowId = first;
		$focusId = first;
	}

	$: unsavedChanges = $nodes.root.children.length > 0;

	onMount(() => {
		window.addEventListener(
			'dragover',
			function (e) {
				e.preventDefault();
			},
			false
		);
		window.addEventListener(
			'drop',
			function (e) {
				e.preventDefault();
			},
			false
		);
		if (restoreOpenWork()) $selectedFlowId = $nodes.root.children[0] ?? null;
		recallFirst();
		const keep = () => {
			resolvePendingAction($nodes);
			keepOpenWork();
		};
		window.addEventListener('pagehide', keep);
		void startBackup();
		// cloud backup, in the beta first
		if (engine) {
			startCloud();
			void addFromLink();
		}
		// leaving full screen with Esc or the green button also ends presenting
		document.addEventListener(
			'fullscreenchange',
			() => !document.fullscreenElement && present(false)
		);
		document.addEventListener('visibilitychange', () => document.hidden && keep());

		// changes you made may not be saved
		window.addEventListener('beforeunload', function (e) {
			if (unsavedChanges && !dev) {
				let confirmationMessage = 'Are you sure you want to leave?';
				e.returnValue = confirmationMessage;
				return confirmationMessage;
			}
		});
	});

	let showSideDoc: boolean = settings.data['showSideDoc'].value as boolean;

	onDestroy(
		settings.subscribe(['showSideDoc'], (key: string) => {
			showSideDoc = settings.data[key].value as boolean;
		})
	);

	// Back to the home screen. The flows stay open and are saved first.
	function goHome() {
		resolvePendingAction($nodes);
		keepOpenWork();
		blurFlow();
		$selectedFlowId = null;
		viewing.set(null);
	}
	$: atHome = !$viewing && !($selectedFlowId && $nodes[$selectedFlowId]);

	// Sideways, the names scroll inside a short list: keep the open one in view.
	$: if (barFolded !== null && $selectedFlowId && typeof window !== 'undefined') void showSideways();
	async function showSideways() {
		if (!matchMedia('(max-width: 700px), (min-width: 701px) and (max-height: 500px)').matches) return;
		// after the list has taken in the new tab
		await new Promise((done) => setTimeout(done, 150));
		document.querySelector('.tabScroll button.selected')?.scrollIntoView({ block: 'nearest' });
	}

	// On phones only the flow names scroll. When they don't all fit, give each the same
	// width so the strip shows whole names, never a slice of one.
	let hasSwitch = false;
	let namesStrip: HTMLElement | undefined;
	let fitQueued = false;
	function fitNames(node: HTMLElement) {
		namesStrip = node;
		const sizes = new ResizeObserver(queueFit);
		sizes.observe(node);
		const edits = new MutationObserver(queueFit);
		edits.observe(node, { childList: true, subtree: true, characterData: true });
		queueFit();
		return {
			destroy() {
				sizes.disconnect();
				edits.disconnect();
				namesStrip = undefined;
			}
		};
	}
	function queueFit() {
		if (fitQueued) return;
		fitQueued = true;
		setTimeout(() => {
			fitQueued = false;
			fit();
		}, 60);
	}
	function fit() {
		const strip = namesStrip;
		if (!strip) return;
		strip.classList.remove('paged', 'names-fill');
		const speaker = strip.parentElement?.querySelector<HTMLElement>('.addTab > .switch');
		speaker?.classList.remove('worded');
		if (getComputedStyle(strip).display === 'contents') return;
		const gap = 2;
		let room = strip.clientWidth;
		const names = Array.from(strip.querySelectorAll<HTMLElement>('li'));
		if (!names.length || !room) return;
		// measured unstretched: names normally grow to fill the strip
		strip.classList.add('measuring');
		const widths = names.map((el) => el.querySelector('button')!.getBoundingClientRect().width);
		strip.classList.remove('measuring');
		const total = widths.reduce((sum, w) => sum + w + gap, -gap);
		// "first" is spelled out only while every name still fits beside it
		if (speaker?.offsetWidth) {
			const short = widths.reduce((sum, w) => sum + Math.min(w, 68) + gap, -gap);
			const before = speaker.offsetWidth;
			speaker.classList.add('worded');
			if (short > room - (speaker.offsetWidth - before)) speaker.classList.remove('worded');
			else room = strip.clientWidth;
		}
		if (total > room + 1) {
			// one long name is cut short with dots; it must not make every name page-wide
			const widest = Math.min(room, 68, Math.ceil(Math.max(...widths)));
			const perView = Math.max(1, Math.floor((room + gap) / (widest + gap)));
			const cell = (room - (perView - 1) * gap) / perView;
			strip.style.setProperty('--cell', `${cell}px`);
			strip.classList.add('paged');
		} else if (total > room) {
			strip.classList.add('names-fill');
		}
		showOpenName();
	}
	$: if ($selectedFlowId !== undefined && barFolded !== undefined) queueFit();
	function showOpenName() {
		const name = namesStrip?.querySelector('button.selected')?.closest('li');
		if (!namesStrip || !name) return;
		const strip = namesStrip.getBoundingClientRect();
		const box = name.getBoundingClientRect();
		if (box.left < strip.left - 1) namesStrip.scrollLeft -= strip.left - box.left;
		else if (box.right > strip.right + 1) namesStrip.scrollLeft += box.right - strip.right;
	}
	function clickTab(id: FlowId) {
		blurFlow();
		$selectedFlowId = id;
		focusFlow();
	}
	function focusFlow() {
		if ($selectedFlowId == null) return;
		let lastFocus = $lastFocusIds[$selectedFlowId];
		if (lastFocus == null) {
			lastFocus = $selectedFlowId;
		}
		$focusId = lastFocus;
	}
	function blurFlow() {
		$focusId = null;
	}

	// The very first flow asks which debate it is, so the columns are right from the start.
	const STYLES = settings.data.debateStyle.detail as { options: string[] };
	let styleAsk: HTMLDialogElement;
	let askedFor: 'primary' | 'secondary' = 'primary';
	function firstTime() {
		try {
			return (
				!localStorage.getItem('style-asked') &&
				$nodes.root.children.length === 0 &&
				Object.keys(JSON.parse(localStorage.getItem('savedFlows') || '{}')).length === 0 &&
				settings.data.debateStyle.value === settings.data.debateStyle.auto
			);
		} catch {
			return false;
		}
	}
	function pickStyle(index: number | null) {
		if (!styleAsk.open) return;
		styleAsk.close();
		try {
			localStorage.setItem('style-asked', '1');
		} catch {}
		if (index === null) return;
		settings.setValue('debateStyle', index);
		settings.saveToLocalStorage();
		const style = getDebateStyleFlow(askedFor);
		if (style) addFlow(style);
	}

	function addFlow(style: DebateStyleFlow) {
		if (firstTime()) {
			askedFor = style.invert ? 'secondary' : 'primary';
			styleAsk.showModal();
			return;
		}
		blurFlow();
		let id = addNewFlow($nodes.root.children.length, style, switchSpeakers);
		if (id != null) {
			$selectedFlowId = id;
			focusFlow();
		}
	}

	// The last deleted flow, offered back until the list of flows changes again.
	let deleted: { id: FlowId; after: string; binned: string | null } | null = null;
	$: if (deleted && $nodes.root.children.join() !== deleted.after) deleted = null;
	function undoDelete() {
		if (!deleted) return;
		const { id, binned } = deleted;
		deleted = null;
		blurFlow();
		history.undo('root', $pendingAction);
		if (binned && $nodes[id]) {
			restoreItems([binned]);
			setOpenKey(binned);
		}
		if ($nodes[id]) {
			$selectedFlowId = id;
			focusFlow();
		}
	}

	async function deleteFlowAndFocus() {
		if ($selectedFlowId == null) return;

		resolvePendingAction($nodes);
		const id = $selectedFlowId;
		// An untouched flow goes quietly; anything written in it asks first.
		const written = (at: string): boolean => {
			const node = $nodes[at as FlowId];
			return Boolean(
				node &&
					(('content' in node.value && node.value.content.trim()) || node.children.some(written))
			);
		};
		const hasWork = written(id);
		const title = ($nodes[id]?.value.content ?? '').trim().slice(0, 40);
		if (hasWork && !confirm(`Delete ${title ? `"${title}"` : 'this flow'} and everything in it?`))
			return;

		blurFlow();

		// The last flow leaves nothing to save, so the saved copy would keep it. Bin that copy.
		const last = $nodes.root.children.length === 1;
		if (last && hasWork) saveOpenWork();

		let oldIndex = $nodes.root.children.indexOf($selectedFlowId);
		deleteFlow($selectedFlowId);
		const binned = last ? openKey() : null;
		if (binned) {
			trashItems([binned]);
			unsetFlowKey();
		}
		if (hasWork) deleted = { id, after: $nodes.root.children.join(), binned };

		let nextIndex;
		if (oldIndex == 0) {
			nextIndex = 0;
		} else {
			nextIndex = oldIndex - 1;
		}
		if ($nodes.root.children.length > 0) {
			$selectedFlowId = $nodes.root.children[nextIndex];
			focusFlow();
		} else {
			$selectedFlowId = null;
		}
	}

	function handleSort(e: { detail: { from: number; to: number } }) {
		let { from, to } = e.detail;
		if (from > to) {
			to += 1;
		}
		moveFlow($nodes.root.children[from], to);
	}

	function handleMouseMove(e: MouseEvent) {
		$activeMouse = true;
	}
	const keyDownHandler = createKeyDownHandler({
		control: {
			n: {
				handle: () => {
					const style = getDebateStyleFlow('primary');
					if (style == null) return;
					addFlow(style);
				},
				require: () => getDebateStyleFlow('primary') != null
			}
		},
		'control shift': {
			n: {
				handle: () => {
					const style = getDebateStyleFlow('secondary');
					if (style == null) return;
					addFlow(style);
				},
				require: () => getDebateStyleFlow('secondary') != null
			}
		},
		'commandControl shift': {
			z: {
				handle: () => {
					if ($selectedFlowId == null) return;
					history.redo($selectedFlowId, $pendingAction);
				},
				require: () => {
					if ($selectedFlowId == null) return false;
					return history.canRedo($selectedFlowId, $pendingAction);
				},
				stopRepeat: false,
				preventDefault: 'always'
			}
		},
		commandControl: {
			z: {
				handle: () => {
					if (deleted) return undoDelete();
					if ($selectedFlowId == null) return;
					history.undo($selectedFlowId, $pendingAction);
				},
				require: () => {
					if (deleted) return true;
					if ($selectedFlowId == null) return false;
					return history.canUndo($selectedFlowId, $pendingAction);
				},
				stopRepeat: false,
				preventDefault: 'always'
			}
		},
		'commandControl alt': {
			ArrowUp: {
				handle: () => {
					if ($selectedFlowId == null) return;
					let index =
						($nodes.root.children.indexOf($selectedFlowId) - 1) % $nodes.root.children.length;
					if (index < 0) {
						index = $nodes.root.children.length - 1;
					}
					clickTab($nodes.root.children[index]);
				},
				require: () => $nodes.root.children.length > 0,
				stopRepeat: false
			},
			ArrowDown: {
				handle: () => {
					if ($selectedFlowId == null) return;
					let index =
						($nodes.root.children.indexOf($selectedFlowId) + 1) % $nodes.root.children.length;
					clickTab($nodes.root.children[index]);
				},
				require: () => $nodes.root.children.length > 0,
				stopRepeat: false
			}
		}
	});
	function handleKeydown(e: KeyboardEvent) {
		if (e.target instanceof HTMLElement && e.target.closest('dialog')) return;
		$activeMouse = false;
		if (desktopKeys(e)) return;
		if (e.key === 'Escape') {
			if ($picked.size) return clearPicked();
			if ($presenting) return present(false);
		}
		// Shortcuts edit my flows, so they stay off while a partner's is showing.
		if ($viewing) return;
		keyDownHandler(e);
	}

	let switching = false;

	// What people expect from a desktop app: save, open, help, and jump to a flow.
	function desktopKeys(e: KeyboardEvent): boolean {
		const command = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
		const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
		let run: (() => void) | undefined;
		if (command && e.code === 'KeyS')
			run = () => {
				if (!$nodes.root.children.length) return;
				resolvePendingAction($nodes);
				downloadJson($nodes, $sideDocText);
			};
		else if (command && e.code === 'KeyK') run = () => (switching = !switching);
		else if (command && e.code === 'KeyO') run = () => document.getElementById('uploadId')?.click();
		else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyP')
			run = () => present(!$presenting);
		else if ((command && e.code === 'Slash') || (e.key === '?' && !typing))
			run = () => openPopup(Shortcuts, 'Shortcuts');
		else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
			const id = $nodes.root.children[Number(e.code.slice(5)) - 1];
			if (id && !$viewing) run = () => clickTab(id);
		}
		if (!run) return false;
		e.preventDefault();
		if (!e.repeat) run();
		return true;
	}

	let dropping = false;
	let dropTimer: ReturnType<typeof setTimeout>;
	// A small no-wifi mark by the table. Tapping it says what that means for you.
	let offlineWhy = '';
	$: cutOff = !online || $lost;
	$: if (!cutOff) offlineWhy = '';
	function explainOffline() {
		let partnered = false;
		try {
			partnered = Boolean(JSON.parse(sessionStorage.getItem('flower-round') ?? '{}').team);
		} catch {}
		offlineWhy = offlineWhy
			? ''
			: partnered
			? "your partner can't see your typing. your flow still saves here."
			: "you're offline. your flow still saves here.";
	}
	function fileOver(e: DragEvent) {
		if (!e.dataTransfer?.types.includes('Files')) return;
		if (e.target instanceof Element && e.target.closest('dialog')) return;
		e.preventDefault();
		dropping = true;
		clearTimeout(dropTimer);
		dropTimer = setTimeout(() => (dropping = false), 200);
	}

	function readUploadDragged(e: DragEvent) {
		e.preventDefault();
		dropping = false;
		let file = e?.dataTransfer?.files[0];
		if (file == undefined) {
			return;
		}
		const files = [...(e.dataTransfer?.files ?? [])];
		if (files.length > 1) return void uploadMany(files);

		let reader: FileReader = new FileReader();
		reader.onload = function (fileLoadedEvent) {
			let uploadData = fileLoadedEvent.target?.result;
			if (uploadData == undefined) return;
			handleUpload(uploadData.toString());
		};
		// check if can readAsText
		if (file.type == 'text/plain') {
			reader.readAsText(file, 'UTF-8');
		} else if (file.type == 'application/json') {
			reader.readAsText(file, 'UTF-8');
		} else {
			openPopup(Message, 'File Message', {
				message: 'Invalid file',
				error: true
			});
		}
	}
	function readUpload() {
		const fileInput = document.getElementById('uploadId') as HTMLInputElement;
		if (!fileInput?.files?.length) return;
		if (fileInput.files.length > 1) {
			const files = [...fileInput.files];
			fileInput.value = '';
			return void uploadMany(files);
		}
		const file = fileInput.files[0];

		let reader: FileReader = new FileReader();
		reader.onload = function (fileLoadedEvent) {
			let uploadData = fileLoadedEvent.target?.result;
			if (uploadData == undefined) return;
			handleUpload(uploadData.toString());

			fileInput.value = ''; // allow for the same file to be reuploaded
		};
		reader.readAsText(file, 'UTF-8');
	}

	function preventDefault(e: { preventDefault: () => void }) {
		e.preventDefault();
	}

	async function uploadMany(files: File[]) {
		let added = 0;
		for (const file of files) {
			try {
				const text = await file.text();
				const data = JSON.parse(text);
				if (data?.isBackup) {
					added += restoreEverything(data);
					refreshSaved();
				} else {
					const key = importFlow(text);
					if (!key) continue;
					if ($openFolder) fileFlow(key, $openFolder);
					const name =
						typeof data.name === 'string' ? data.name : file.name.replace(/\.json$/i, '');
					if (name !== 'flow') renameFlow(key, name.slice(0, 80));
					added++;
				}
			} catch {}
		}
		const skipped = files.length - added;
		openTopPopup(Message, 'File Message', {
			message: `Added ${added} flow${added === 1 ? '' : 's'}${
				skipped > 0 ? `, skipped ${skipped} that didn't read as flows` : ''
			}.`
		});
	}

	async function handleUpload(data: string) {
		const reject = () =>
			openPopup(Message, 'File Message', {
				message: "That file isn't a flow. Nothing changed.",
				error: true
			});
		let dataObj;
		try {
			dataObj = JSON.parse(data);
		} catch {
			return reject();
		}
		if (dataObj?.['isBackup']) {
			let added = 0;
			try {
				added = restoreEverything(dataObj);
			} catch {
				return reject();
			}
			refreshSaved();
			openTopPopup(Message, 'File Message', {
				message: `Brought back ${added} saved flow${added === 1 ? '' : 's'}.`
			});
			return;
		}
		if (dataObj?.['isSettings']) {
			importSettingsJson(dataObj);
			return;
		}

		let loaded: { nodes: Nodes; sideDocText: string } | null = null;
		try {
			loaded = loadNodes(dataObj);
		} catch (e) {
			reject();
		}
		if (loaded != null) {
			if (
				!unsavedChanges ||
				confirm('Open this file? What you have open now moves to saved flows.')
			) {
				// save what's open first, so the file gets its own saved flow
				resolvePendingAction($nodes);
				// never swap away from work the browser couldn't save
				if (!saveOpenWork()) return;
				keepOpenWork();
				unsetFlowKey();
				blurFlow();
				$sideDocText = loaded.sideDocText;
				replaceNodes(loaded.nodes);
				$selectedFlowId = $nodes.root.children[0] ?? null;
				flowsChange();
				if (saveOpenWork()) {
					const key = openKey();
					if (key && $openFolder) fileFlow(key, $openFolder);
					if (key && typeof dataObj.name === 'string') renameFlow(key, dataObj.name.slice(0, 80));
				}
			}
		}
	}

	let switchSpeakers = false;
	// Who speaks first is a coin flip, so it's kept with the round that's open: it
	// survives a reload, and the next round starts from off.
	const FIRST_KEY = 'rt-first';
	let firstRound: { on: boolean; ids: string[] } = { on: false, ids: [] };
	let firstReady = false;
	function recallFirst() {
		if (!revolution) return;
		try {
			const kept = JSON.parse(localStorage.getItem(FIRST_KEY) ?? 'null');
			if (Array.isArray(kept?.ids)) firstRound = { on: !!kept.on, ids: kept.ids };
		} catch {}
		switchSpeakers = firstRound.on;
		firstReady = true;
	}
	function keepFirst(on: boolean) {
		firstRound = { on, ids: firstRound.ids };
		try {
			localStorage.setItem(FIRST_KEY, JSON.stringify(firstRound));
		} catch {}
	}
	function followRound(ids: string[]) {
		if (!ids.length) {
			if (firstRound.ids.length) switchSpeakers = false;
		} else if (!ids.some((id) => firstRound.ids.includes(id))) {
			// another round: its own columns say who opened it
			const columns = $nodes[ids[ids.length - 1]]?.value as { columns?: string[] } | undefined;
			switchSpeakers = getDebateStyle().flows.some(
				(flow) => flow.columnsSwitch?.join() === columns?.columns?.join()
			);
		}
		firstRound = { on: firstRound.on, ids: [...ids] };
		keepFirst(switchSpeakers);
	}
	$: if (firstReady) followRound($nodes.root.children);
	$: if (firstReady) keepFirst(switchSpeakers);
	$: $selectedFlowId, $viewing, clearPicked();

	// Custom scrollbar/overflow logic
	onMount(() => {
		document.body.classList.add('app');
	});

	onDestroy(() => {
		document.body.classList.remove('app');
		document.body.classList.remove('customScrollbar');
	});

	$: {
		if (settings.data.customScrollbar.value) {
			document.body.classList.add('customScrollbar');
		} else {
			document.body.classList.remove('customScrollbar');
		}
	}

	// Lock in: mid-round, only what the round needs stays on screen. Survives a reload.
	let lockedIn = typeof sessionStorage != 'undefined' && sessionStorage.getItem('lockedIn') == '1';
	function toggleLock() {
		lockedIn = !lockedIn;
		sessionStorage.setItem('lockedIn', lockedIn ? '1' : '0');
	}
	// laptops and tablets only: a phone never shows the arrow and is never locked
	const phoneQuery =
		typeof matchMedia == 'undefined'
			? null
			: matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)');
	let phone = !!phoneQuery?.matches;
	// sideways the names are a column beside the flow, with no row of tools to fold away
	const rowQuery =
		typeof matchMedia == 'undefined' ? null : matchMedia('(max-width: 700px)');
	let upright = !!rowQuery?.matches;
	onMount(() => {
		const watch = () => (upright = !!rowQuery?.matches);
		watch();
		rowQuery?.addEventListener('change', watch);
		return () => rowQuery?.removeEventListener('change', watch);
	});
	onMount(() => {
		const watch = () => (phone = !!phoneQuery?.matches);
		phoneQuery?.addEventListener('change', watch);
		return () => phoneQuery?.removeEventListener('change', watch);
	});
	$: locked = lockedIn && !phone && (!atHome || !!$viewing);
	// Beta on a phone: an arrow tucks the toolbar away. The table and tabs always stay.
	let barHidden = false;
	onMount(() => {
		barHidden = localStorage.getItem('rt-toolbar-hidden') === '1';
	});
	function toggleBar() {
		barHidden = !barHidden;
		localStorage.setItem('rt-toolbar-hidden', barHidden ? '1' : '');
	}
	$: canFold = engine && phone && upright && (!atHome || !!$viewing);
	$: barFolded = canFold && barHidden;

	function fixScroll(event: Event) {
		const el = event.currentTarget as HTMLDivElement;
		if (el.scrollTop !== 0) {
			el.scrollTop = 0;
		}
	}

	// TODO:
	// add custom background color
	// add command K
	// add command f
	// add capitalization
</script>

<svelte:window
	bind:online
	on:storage={() => {
		refreshSaved();
		refreshLibrary();
	}}
/>

<svelte:body
	on:keydown={handleKeydown}
	on:mousemove={handleMouseMove}
	on:dragenter={preventDefault}
	on:dragover={fileOver}
	on:drop={readUploadDragged}
/>
<dialog class="style-ask" bind:this={styleAsk} aria-labelledby="style-ask-title" on:cancel={() => pickStyle(null)}>
	<h2 id="style-ask-title">What are you debating?</h2>
	<div>
		{#each STYLES.options.slice(0, 11) as option, i}
			<button type="button" on:click={() => pickStyle(i)}>{option}</button>
		{/each}
	</div>
	<p>You can change this later in settings.</p>
	<button type="button" class="later" on:click={() => pickStyle(null)}>Cancel</button>
</dialog>

<main class:activeMouse class:presenting={$presenting} class:locked class="palette-plain">
	<input id="uploadId" type="file" multiple hidden on:change={readUpload} />
	{#if $storageWarning}
		<div class="storage-warning" role="alert">
			<span>{$storageWarning}</span>
			<button type="button" aria-label="Dismiss warning" on:click={() => storageWarning.set('')}
				>&times;</button
			>
		</div>
	{/if}
	{#if $backupStatus.state === 'paused' || $backupStatus.state === 'error'}
		<div class="backup-note" role="status">
			<span>Folder backup {$backupStatus.state === 'paused' ? 'is paused' : 'could not save'}</span>
			<button type="button" on:click={resumeBackup}>Resume</button>
			<button type="button" aria-label="Dismiss" on:click={() => backupStatus.set({ state: 'off' })}
				>&times;</button
			>
		</div>
	{/if}
	{#if $presenting}
		<button type="button" class="stop-presenting" on:click={() => present(false)}
			>Exit presentation (Esc)</button
		>
	{/if}
	{#if $selectedFlowId && !$viewing}<SelectionBar flowId={$selectedFlowId} />{/if}
	{#if dropping}
		<div class="drop-hint">
			<div><strong>Drop to open</strong><span>A saved flow (.json) from Round Table</span></div>
		</div>
	{/if}
	{#if deleted}
		<div class="undo-toast" role="status">
			<span>Flow deleted</span>
			<button type="button" on:click={undoDelete}>Undo</button>
			<button type="button" aria-label="Dismiss" on:click={() => (deleted = null)}>&times;</button>
		</div>
	{/if}
	<div class="grid" class:showPrelude={atHome} class:grid-folded={barFolded}>
		<div
			class="sidebar"
			class:deskbar={!phone}
			class:canFold
			class:barFolded
			class:has-speech={revolution}
			class:timers-open={timersOpen}
			class:timers-mini={timersMini}
		>
			<div class="header">
				<ButtonBar
					resize
					keepAll
					buttons={[
						...(phone
							? []
							: [{ icon: 'home', onclick: goHome, tooltip: 'home', caption: 'home', toggled: atHome }]),
						{
							icon: 'question',
							onclick: () => openPopup(Help, 'Help'),
							tooltip: $isChangelogVersionCurrent ? 'help' : 'new updates',
							caption: revolution || !phone ? 'help' : null,
							tutorialHighlight: 1,
							notification: !$isChangelogVersionCurrent
						},
						{
							icon: 'gear',
							onclick: () => openPopup(Settings, 'Settings'),
							tooltip: 'settings',
							caption: revolution || !phone ? 'settings' : null,
							tutorialHighlight: 2
						},
						{
							icon: 'file',
							onclick: () => openPopup(DownloadUpload, 'File'),
							tooltip: 'file',
							caption: revolution || !phone ? 'file' : null,
							tutorialHighlight: 3
						}
					]}
				/>
			</div>
			<div class="tools">
				{#if cutOff}<button
						type="button"
						class="no-wifi"
						aria-label="Offline"
						title="Offline"
						aria-expanded={Boolean(offlineWhy)}
						on:click={explainOffline}
						><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
							><path d="M2 8.8a15 15 0 0 1 20 0M5 12.6a10.5 10.5 0 0 1 14 0M8.5 16.2a5.5 5.5 0 0 1 7 0M3 3l18 18" /><path d="M12 20h.01" /></svg
						></button
					>{#if offlineWhy}<p class="offline-why" role="status">{offlineWhy}</p>{/if}{/if}
				<button class="round-desk" type="button" on:click={openDesk} aria-label="Round Table"
					><img src="{base}/favicon.png?v=3" alt="" width="34" height="34" />{#if revolution || !phone}<small class="desk-caption">round</small>{/if}</button
				>
				{#if !barFolded}<VibePicker captions={!phone} />{/if}
				{#if !phone && (!atHome || $viewing)}
					<button
						type="button"
						class="lock"
						aria-label="Lock in"
						aria-pressed={lockedIn}
						title={lockedIn ? 'Show everything' : 'Lock in: hide what the round does not need'}
						on:click={toggleLock}><Icon name={lockedIn ? 'arrowUp' : 'arrowDown'} /><small>{lockedIn ? 'unlock' : 'lock in'}</small></button
					>
				{/if}
			</div>
			{#if canFold}
				<button
					type="button"
					class="bar-toggle"
					aria-label={barHidden ? 'Show toolbar' : 'Hide toolbar'}
					aria-expanded={!barHidden}
					on:mousedown|preventDefault
					on:click={toggleBar}><Icon name={barHidden ? 'arrowDown' : 'arrowUp'} /></button
				>
			{/if}
			<button class="home" type="button" aria-label="Home" class:current={atHome} on:click={goHome}
				><Icon name="home" /><span>Home</span></button
			>
			<PartnerSwitch />
			<div
				class="tabs"
				class:has-speech={revolution}
				class:customScrollbar={settings.data.customScrollbar.value}
			>
				<div
					class="tabScroll"
					class:has-speech={revolution}
					class:has-tabs={!$viewing && tabIds.length > 0}
					class:has-theirs={$viewing && !!theirs?.length}
				>
					{#if revolution}
						<button
							class="speech-open"
							type="button"
							on:click={openSpeech}
							aria-label="Speech"
							title="Speech"
							><svg
								viewBox="0 0 17 20"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"><path d="M2 1h9l4 4v14H2zM5 9h7M5 13h7" /></svg
							><span>Speech</span></button
						>
					{/if}
					<div class="names" use:fitNames>
					{#if $viewing}
						{#each theirs ?? [] as board, i}
							<button
								type="button"
								class="their-tab"
								class:invert={board.invert}
								aria-pressed={board === theirBoard}
								on:click={() => (partnerTab = i)}
								>{board.title || (board.invert ? 'Neg' : 'Aff')}</button
							>
						{/each}
					{:else}
						<SortableList list={tabIds} on:sort={handleSort} let:index>
							<Tab
								on:click={() => clickTab($nodes.root.children[index])}
								flowId={$nodes.root.children[index]}
								selected={$selectedFlowId == $nodes.root.children[index]}
							/>
						</SortableList>
					{/if}
					</div>
					{#if !$viewing}
						<AddTab {addFlow} bind:switchSpeakers bind:hasSwitch />
					{/if}
				</div>
			</div>
			<div class="timer">
				<Timers bind:open={timersOpen} bind:mini={timersMini} />
			</div>
		</div>
		{#if $viewing}
			<div class="title their-title">
				<div class="their-name">
					<strong
						>{theirBoard
							? theirBoard.title || (theirBoard.invert ? 'Neg' : 'Aff')
							: 'No flows yet'}</strong
					>
					<span
						>{#if waiting.length}<TableMark spin size={14} />{/if}
						{$viewing.name}'s flow{waiting.length
							? `, ${waiting.length} change${waiting.length === 1 ? '' : 's'} sending`
							: ', you can edit'}</span
					>
				</div>
			</div>
			<div class="flow" class:customScrollbar={settings.data.customScrollbar.value}>
				{#if theirBoard && watching?.id}{#key `${watching.id}/${theirBoard.id}`}<PartnerBoard
							board={theirBoard}
							to={watching.id}
						/>{/key}{/if}
			</div>
		{:else if !atHome}
			{#if $selectedFlowId != null && $nodes[$selectedFlowId]}
				{#key $selectedFlowId}
					<div class="title" class:picking={untouched}>
						<Title
							flowId={$selectedFlowId}
							deleteSelf={() => deleteFlowAndFocus()}
						/>
						{#if untouched}
							<div class="side-pick" role="group" aria-label="Side">
								{#each sides as s}
									<button
										type="button"
										aria-pressed={s.invert === flowInvert}
										on:click={() => pickSide(s.which)}>{s.name}</button
									>
								{/each}
							</div>
						{/if}
					</div>
					<div class="box-control">
						<BoxControl flowId={$selectedFlowId} />
					</div>
					<div
						class="flow"
						class:customScrollbar={settings.data.customScrollbar.value}
						on:scroll={fixScroll}
					>
						<Flow on:focusFlow={focusFlow} flowId={$selectedFlowId} />
					</div>
					{#if engine && !$presenting}<Insights flowId={$selectedFlowId} />{/if}
				{/key}
			{/if}
			{#if showSideDoc}
				<div class="side-doc">
					<SideDoc />
				</div>
				<SplitHandle />
			{/if}
		{:else}
			<div class="prelude">
				<Prelude />
			</div>
		{/if}
	</div>
</main>
{#if switching}<QuickSwitch close={() => (switching = false)} />{/if}

{#if speaking && SpeechPage}
	<svelte:component
		this={SpeechPage}
		bind:this={speechPage}
		on:edit={(e) => roundDesk.speechEdit(e.detail.key, e.detail.text)}
		on:reset={(e) => roundDesk.speechReset(e.detail)}
		on:line={(e) => speechPage?.write(roundDesk.speechLineAfter(e.detail))}
		on:marks={(e) => roundDesk.speechMarks(e.detail.key, e.detail.body)}
		on:close={() => (speaking = false)}
		on:build={() => roundDesk.showBuilder()}
		on:move={(e) => roundDesk.speechMove(e.detail.key, e.detail.step)}
		on:remove={(e) => speechPage?.offerUndo(roundDesk.speechRemove(e.detail))}
		on:send={(e) => roundDesk.speechSend(e.detail.to, e.detail.keys)}
	/>
{/if}
{#if revolution}<CardInbox
		on:add={(e) => roundDesk.speechReceive(e.detail)}
		on:dismiss={(e) => finishCard(e.detail.cid, false)}
	/><PlacePicker />{/if}

{#if Desk}<svelte:component this={Desk} bind:this={roundDesk} />{/if}

<style>
	.style-ask {
		width: min(22rem, calc(100vw - 32px));
		max-height: calc(100vh - 32px);
		box-sizing: border-box;
		padding: 18px;
		border: 1px solid var(--background-active);
		border-radius: calc(var(--border-radius) * 2);
		background: var(--background);
		color: var(--text);
		text-align: center;
	}
	.style-ask::backdrop {
		background: rgb(0 0 0 / 0.55);
	}
	.style-ask h2 {
		margin: 0 0 12px;
		font-size: 1.15rem;
	}
	.style-ask div {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.style-ask button {
		font: inherit;
		min-height: 44px;
		padding: 6px 8px;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: var(--background-secondary);
		color: inherit;
		cursor: pointer;
	}
	.style-ask p {
		font-size: 0.85rem;
		opacity: 0.7;
	}
	.style-ask .later {
		border: 0;
		background: none;
		min-height: 36px;
	}
	.speech-open {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-height: 30px;
		margin: 0 0 6px;
		padding: 4px 10px;
		border: 0;
		border-radius: var(--border-radius);
		background: var(--background-active);
		color: var(--text);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		cursor: pointer;
	}
	.names {
		display: contents;
	}
	.speech-open svg {
		width: 0.95rem;
		height: 1.1rem;
		margin: 0;
	}
	@media (max-width: 700px) {
		/* in the tab row it is just the icon, boxed like Home */
		.speech-open {
			justify-content: center;
			width: 44px;
			height: 44px;
			padding: 0;
			margin: 0;
			background: var(--background-indent);
		}
		.speech-open span {
			display: none;
		}
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: 2px 0 8px;
	}
	.home {
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 30px;
		margin: 0 0 8px;
		padding: 4px 10px;
		font-size: 0.85rem;
		font-weight: 600;
		background: var(--background-indent);
		color: var(--text);
		border: 1px solid transparent;
		border-radius: var(--border-radius);
		cursor: pointer;
	}
	.home:hover,
	.home:focus-visible,
	.home.current {
		border-color: var(--table-text);
	}
	.home :global(svg) {
		flex: none;
		margin: 0;
	}
	/* the Round Table button is the table itself, on every screen */
	.round-desk {
		flex: none;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		background: transparent;
		border: 0;
		border-radius: 50%;
		cursor: pointer;
	}
	.round-desk:hover,
	.round-desk:focus-visible {
		background: var(--background-indent);
	}
	.round-desk img {
		display: block;
		width: 22px;
		height: 22px;
	}
	:global(body.app) {
		overflow-x: auto;
		overflow-y: clip;
	}
	.grid {
		display: grid;
		gap: var(--gap);
		grid-template-areas:
			'sidebar title box-control'
			'sidebar flow flow';
		grid-template-columns: var(--sidebar-width) minmax(0, 1fr) auto;
		padding: max(var(--main-margin), var(--safe-top)) max(var(--main-margin), var(--safe-right))
			max(var(--main-margin), var(--safe-bottom)) max(var(--main-margin), var(--safe-left));
		width: 100%;
		height: 100dvh;
		box-sizing: border-box;
		position: relative;
	}
	.grid:has(.side-doc) {
		grid-template-areas:
			'sidebar title box-control side-doc'
			'sidebar flow flow side-doc';
	}
	.grid.showPrelude {
		grid-template-areas: 'sidebar prelude';
		grid-template-columns: var(--sidebar-width) auto;
	}

	.sidebar {
		position: relative;
		background: var(--background);
		width: 100%;
		height: var(--main-height);
		border-radius: var(--border-radius);
		padding: var(--padding);
		grid-area: sidebar;
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
	}
	.header {
		height: auto;
		padding-bottom: var(--padding);
	}
	.lock:hover,
	.lock[aria-pressed='true'] {
		color: var(--text-accent);
		background: var(--background-indent);
	}
	/* locked in: clocks, flows, the board and Round Table stay; everything else steps out */
	.locked .header :global(.top),
	.locked .home,
	.locked .tools > :global(:not(.round-desk):not(.lock):not(.no-wifi):not(.offline-why)),
	.locked .tabs :global(.addTab .switch),
	.locked .title :global(.button) {
		display: none;
	}
	.locked .header {
		min-height: var(--button-size);
	}
	.tabs {
		overflow-y: auto;
		height: var(--main-height);
		box-sizing: border-box;
		position: relative;
	}
	.tabScroll {
		padding: 0;
		margin: 0;
		padding-top: 0;
		padding-bottom: calc(var(--view-height) * 0.6);
	}
	/* on computers the list only scrolls once the names really don't fit */
	.sidebar.deskbar .tabScroll {
		padding-bottom: 0;
	}

	.their-title {
		grid-column: 2 / -1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		box-sizing: border-box;
		padding: 0 var(--padding);
		min-width: 0;
	}
	.their-name {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.their-name span {
		font-size: 0.75rem;
		opacity: 0.7;
	}
	.their-tab {
		min-height: 34px;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		cursor: pointer;
		padding: 5px 10px;
		white-space: nowrap;
	}
	.their-tab {
		display: block;
		width: 100%;
		text-align: left;
		margin-bottom: 4px;
		color: var(--text-accent);
		background: transparent;
		border-color: transparent;
	}
	.their-tab.invert {
		color: var(--text-accent-secondary);
	}
	.their-tab[aria-pressed='true'] {
		background: var(--background-accent-indent);
	}
	.their-tab.invert[aria-pressed='true'] {
		background: var(--background-accent-secondary-indent);
	}
	.title {
		background: var(--background);
		border-radius: var(--border-radius);
		width: 100%;
		grid-area: title;
		height: var(--title-height);
	}
	.box-control {
		background: var(--background);
		border-radius: var(--border-radius);
		width: 100%;
		grid-area: box-control;
		height: var(--title-height);
	}
	.flow {
		width: 100%;
		overflow-x: auto;
		overflow-y: clip;
		background: var(--background);
		z-index: 0;
		border-radius: var(--border-radius);
		grid-area: flow;
		height: var(--view-height);
	}
	.prelude {
		position: relative;
		width: calc(100vw - var(--sidebar-width) - var(--gap) * 3);
		height: var(--main-height);
		grid-area: prelude;
	}
	@media (max-width: 700px) {
		.grid,
		.grid:has(.side-doc) {
			grid-template-areas: 'sidebar' 'title' 'box-control' 'flow';
			grid-template-columns: minmax(0, 1fr);
			/* The screen is the app: the board takes what the bars leave over. */
			grid-template-rows: auto auto auto minmax(0, 1fr);
		}
		.grid.showPrelude {
			grid-template-areas: 'sidebar' 'prelude';
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto minmax(0, 1fr);
		}
		.grid:has(.side-doc) {
			grid-template-areas: 'sidebar' 'title' 'box-control' 'flow' 'side-doc';
			grid-template-rows:
				auto auto auto minmax(0, 1fr)
				clamp(96px, var(--notes-height, 35dvh), calc(100dvh - 360px));
		}
		.flow,
		.prelude {
			min-height: 0;
		}
		.sidebar {
			height: auto;
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: 4px 8px;
			align-items: center;
		}
		.home {
			grid-column: 1;
			grid-row: 2;
			justify-content: center;
			width: 34px;
			min-height: 34px;
			margin: 0;
			padding: 0;
		}
		.home span {
			display: none;
		}
		.header {
			grid-column: 1 / 3;
			grid-row: 1;
			padding: 0;
			min-width: 0;
		}
		.tools {
			grid-column: 3;
			grid-row: 1;
			margin: 0;
			flex-wrap: nowrap;
		}
		/* on phones the table sits in the top right corner */
		.round-desk {
			order: 1;
			min-width: 0;
			min-height: 0;
			margin-left: -4px;
		}
		.round-desk img {
			width: 18px;
			height: 18px;
		}
		.tabs {
			grid-column: 2 / -1;
			grid-row: 2;
			height: auto;
			overflow-x: auto;
			overflow-y: hidden;
		}
		.tabScroll {
			display: flex;
			align-items: center;
			gap: 8px;
			padding: 0;
			width: max-content;
		}
		.tabScroll :global(ul) {
			display: flex;
			gap: 6px;
			height: auto !important;
		}
		/* with Speech in the row, stop the tabs short of the fold arrow instead of sliding under it */
		.canFold .tabs.has-speech {
			padding-right: 0;
			margin-right: 36px;
		}
		/* the room under a name is for the upright list; in a row it lifts the name above Home */
		.tabScroll :global(.top) {
			padding-bottom: 0;
		}
		.tabScroll :global(.addTab),
		.tabScroll :global(.buttons) {
			display: flex;
			flex-direction: row;
			flex-wrap: nowrap;
		}
		/* the clock sits up top, so the tabs get a whole row and the board gets the rest */
		.sidebar {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
		}
		.header {
			grid-column: 1 / 3;
			grid-row: 1;
		}
		.timer {
			grid-column: 3;
			grid-row: 1;
			min-width: 0;
		}
		.tools {
			grid-column: 4;
			grid-row: 1;
		}
		.tabs {
			grid-column: 2 / -1;
		}
		.bar-toggle {
			position: relative;
			z-index: 1;
			grid-column: 4;
			grid-row: 2;
			justify-self: end;
			display: grid;
			place-items: center;
			width: 34px;
			height: 34px;
			padding: 0;
			border: 0;
			border-radius: var(--border-radius);
			background: none;
			color: var(--text-weak);
			cursor: pointer;
		}
		.bar-toggle :global(svg) {
			margin: 0;
		}
		/* the arrow sits at the end of the tab row */
		.canFold .tabs {
			padding-right: 36px;
		}
		:global(.grid .sidebar.barFolded > .header),
		:global(.grid .sidebar.barFolded:not(.timers-open):not(.timers-mini) > .timer) {
			display: none;
		}
		/* the board takes over the row the toolbar left (overhaul.css allows 252px for it) */
		:global(.grid.grid-folded.grid-folded > .flow) {
			--view-height: calc(100dvh - 196px - env(safe-area-inset-bottom));
		}
		:global(.grid .sidebar.barFolded > .tools) {
			grid-column: 3;
			grid-row: 2;
		}
		:global(.grid .sidebar.barFolded > .tabs) {
			grid-column: 2;
			padding-right: 0;
		}
		/* whole selectors are global: the style compiler mangles :has() otherwise */
		/* tighter buttons, so the menu, clock and theme all fit on one line */
		:global(.grid .sidebar > .header .showButtons) {
			gap: 2px;
		}
		:global(.grid .sidebar > .header button),
		:global(.grid .sidebar:not(.timers-open) > .timer .buttons > button) {
			width: 40px;
			min-width: 40px;
			padding-left: 0;
			padding-right: 0;
			justify-content: center;
		}
		/* an open or running clock needs a row of its own */
		:global(.grid .sidebar.timers-open > .timer),
		:global(.grid .sidebar.timers-mini > .timer) {
			grid-column: 1 / -1;
			grid-row: 3;
		}
		/* the flow library has its own buttons: no tabs there */
		:global(.grid.showPrelude:has(.library) .sidebar > :is(.home, .tabs, .sides)) {
			display: none;
		}
		.their-tab {
			width: auto;
			margin: 0;
		}
		.their-title {
			grid-column: auto;
			min-height: var(--title-height);
		}
		.box-control {
			min-width: 0;
			overflow-x: auto;
			overflow-y: hidden;
		}
		.box-control :global(.top) {
			width: max-content;
		}
		.title,
		.flow {
			min-width: 0;
		}
		.flow {
			height: 100%;
		}
		.prelude {
			width: 100%;
			height: 100%;
			overflow: auto;
		}
		.side-doc {
			width: 100%;
			height: 100%;
		}
		/* The tab row as before, plus the Speech icon and the fold arrow at the right end.
		   Only the flow names scroll; + aff and + neg stay put. */
		:global(.grid .sidebar:not(.barFolded) > .tabs.has-speech) {
			padding-left: 0;
		}
		:global(.grid .sidebar.barFolded.has-speech) {
			column-gap: 6px;
		}
		:global(.grid .sidebar.barFolded > .tabs .tabScroll.has-speech) {
			gap: 4px;
		}
		:global(.grid .sidebar.canFold:not(.barFolded) > .tabs.has-speech) {
			margin-right: 30px;
			padding-right: 0;
		}
		:global(.grid .sidebar.barFolded > .tabs.has-speech) {
			margin: 0;
			padding: 0;
		}
		:global(.grid .sidebar.has-speech > .bar-toggle) {
			width: 28px !important;
			min-width: 0 !important;
			justify-self: end !important;
			margin: 0;
		}
		:global(.grid .sidebar .tabScroll.has-speech) {
			width: 100%;
			min-width: 0;
			gap: 4px;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names) {
			display: flex;
			flex: 1 1 0;
			min-width: 0;
			align-items: center;
			gap: 2px;
			overflow-x: auto;
			overflow-y: hidden;
			overscroll-behavior-x: contain;
			scroll-snap-type: x mandatory;
			scrollbar-width: none;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names::-webkit-scrollbar) {
			display: none;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names > ul) {
			flex: 1 0 auto;
			gap: 2px;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names > ul > li),
		:global(.grid .sidebar .tabScroll.has-speech > .names > .their-tab) {
			flex: 1 0 auto;
			scroll-snap-align: start;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names > ul > li button) {
			box-sizing: border-box;
			min-width: 36px !important;
			height: 44px;
			padding-left: 4px;
			padding-right: 4px;
			text-align: center;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			display: block;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names.names-fill > ul) {
			flex: 1 0 100%;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names.measuring > ul),
		:global(.grid .sidebar .tabScroll.has-speech > .names.measuring > ul > li) {
			flex: 0 0 auto;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names.paged > ul) {
			flex: 0 0 auto;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .names.paged > ul > li) {
			flex: 0 0 auto;
			width: var(--cell);
		}
		:global(.grid .sidebar .tabScroll.has-speech > .addTab) {
			flex: 0 0 auto;
			gap: 2px;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .addTab .buttons) {
			gap: 2px;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .addTab button) {
			padding-left: 3px;
			padding-right: 3px;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .addTab button svg) {
			margin-left: 0;
			margin-right: 0;
		}
		/* "first" stays put left of + aff and + neg, pointing at them, lit while it's on.
		   fit() spells the word out when there is room for it. */
		:global(.grid .sidebar .tabScroll.has-speech > .addTab > .switch) {
			order: -1;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .addTab > .switch button) {
			flex-direction: row-reverse;
		}
		:global(.grid .sidebar .tabScroll.has-speech > .addTab > .switch button svg) {
			transform: rotate(180deg);
			/* the chevron fills its box, so it is drawn smaller than the plus signs' */
			width: 12px !important;
			height: 12px !important;
		}
		:global(.grid .sidebar .tabScroll.has-speech.has-tabs.has-tabs > .addTab > .switch) {
			display: flex;
		}
		:global(.grid .sidebar .tabScroll.has-speech.has-tabs.has-tabs > .addTab > .switch button) {
			justify-content: center;
			min-width: 26px !important;
			width: 26px;
			height: 36px;
			padding: 0 !important;
			font-size: 0;
		}
		:global(.grid .sidebar .tabScroll.has-speech.has-tabs.has-tabs > .addTab > .switch.worded button) {
			display: flex;
			flex-direction: row-reverse;
			align-items: center;
			width: auto;
			padding: 0 4px !important;
			font-size: inherit;
		}
		:global(.grid .sidebar .tabScroll.has-speech.has-tabs.has-tabs > .addTab > .switch button svg) {
			width: 18px;
			height: 18px;
		}
		:global(.grid .sidebar .tabScroll.has-speech.has-tabs.has-tabs > .addTab.switch > .switch button) {
			background: var(--brand, #7340bf);
			color: #fff;
		}
		/* no flows yet: spread + aff, + neg and first evenly over the row */
		:global(.grid .sidebar .tabScroll.has-speech:not(.has-tabs):not(.has-theirs) > .names) {
			display: none;
		}
		:global(.grid .sidebar .tabScroll.has-speech:not(.has-tabs) > .addTab) {
			flex: 1 1 0;
			justify-content: space-evenly;
		}
		:global(.grid .sidebar .tabScroll.has-speech:not(.has-tabs) > .addTab .buttons) {
			flex: 2 1 0;
			justify-content: space-evenly;
		}
		:global(.grid .sidebar .tabScroll.has-speech:not(.has-tabs) > .addTab > .switch) {
			flex: 1 1 0;
			display: flex;
			justify-content: center;
		}
	}
	.title.picking {
		display: flex;
		gap: var(--gap);
		min-width: 0;
	}
	.title.picking > :global(:first-child) {
		flex: 1;
		min-width: 0;
	}
	.side-pick {
		display: flex;
		gap: 2px;
		flex: none;
		align-items: stretch;
	}
	.side-pick button {
		font: inherit;
		font-weight: 600;
		font-size: 0.85rem;
		min-width: 46px;
		padding: 0 10px;
		cursor: pointer;
		color: var(--text);
		background: var(--background);
		border: 1px solid transparent;
		border-radius: var(--border-radius);
	}
	.side-pick button[aria-pressed='true'] {
		border-color: var(--table-text);
		color: var(--table-text);
	}
	/* the drive has its own new-flow buttons, so the sidebar's pair steps back on home */
	@media (min-width: 701px) {
		:global(.grid.showPrelude:has(.library) .sidebar .addTab:not(:has(.buttons > :nth-child(3)))) {
			display: none;
		}
	}
	/* A phone on its side: the toolbar gets its own row under the title. */
	@media (min-width: 701px) and (max-height: 500px) {
		.grid,
		.grid:has(.side-doc) {
			grid-template-areas: 'sidebar title' 'sidebar box-control' 'sidebar flow';
			grid-template-columns: 208px minmax(0, 1fr);
			grid-template-rows: auto auto minmax(0, 1fr);
		}
		.grid.showPrelude {
			grid-template-areas: 'sidebar prelude';
			grid-template-rows: minmax(0, 1fr);
		}
		.sidebar {
			height: 100%;
			min-height: 0;
			overflow-y: auto;
			grid-row: 1 / -1;
		}
		/* shorter rows of buttons, so there is room for a few flow names */
		.sidebar :global(.header button),
		.sidebar :global(.tools button),
		.sidebar :global(.timer button),
		.sidebar .home,
		.tabScroll .speech-open {
			height: 34px !important;
			min-height: 34px !important;
		}
		.sidebar > .header,
		.sidebar > .tools,
		.sidebar > .home,
		.sidebar > .timer {
			flex: 0 0 auto;
			height: auto;
			min-height: 0;
			margin-top: 0;
			margin-bottom: 0;
			padding-top: 0;
			padding-bottom: 0;
		}
		.tabScroll :global(.addTab button) {
			height: 40px !important;
			min-height: 40px !important;
		}
		.tabScroll :global(ul .top) {
			padding-bottom: 2px;
		}
		.tabScroll :global(ul .top button) {
			min-height: 34px !important;
			height: 34px !important;
		}
		/* the fold arrow is for upright phones */
		.sidebar > :global(.bar-toggle) {
			display: none !important;
		}
		/* + aff and + neg stay on screen side by side; only the flow names scroll */
		.tabs {
			height: auto;
			min-height: 88px;
			flex: 1;
			overflow: hidden;
			display: flex;
			flex-direction: column;
		}
		.tabScroll {
			flex: 1;
			min-height: 0;
			display: flex;
			flex-direction: column;
			padding: 0;
		}
		.tabScroll > :global(*) {
			flex: 0 0 auto;
		}
		.tabScroll > :global(div:not(.addTab)) {
			display: block;
			flex: 0 1 auto;
			min-height: 0;
			overflow-y: auto;
		}
		.tabScroll :global(.addTab .buttons) {
			flex-direction: row;
			gap: 2px;
		}
		.tabScroll :global(.addTab button) {
			padding-left: 3px;
			padding-right: 3px;
		}
		.title,
		.box-control,
		.flow {
			min-width: 0;
		}
		.box-control {
			overflow-x: auto;
		}
		.flow {
			height: 100%;
			min-height: 0;
		}
		.prelude {
			width: 100%;
			height: 100%;
			overflow: auto;
		}
	}
	.side-doc {
		position: relative;
		width: var(--side-doc-width);
		height: var(--main-height);
		grid-area: side-doc;
	}
	/* the width setting is for wide screens; a phone's notes get the whole row */
	@media (max-width: 700px) {
		.side-doc {
			width: 100%;
			height: 100%;
		}
	}
	/* phones: the screen stays put like an app. Only the flow and the notes scroll, each in its own box */
	@media (max-width: 700px) {
		:global(html:has(.grid:not(.showPrelude) > .flow)),
		:global(html:has(.grid:not(.showPrelude) > .flow) body) {
			overflow: hidden;
			overscroll-behavior: none;
		}
		.side-doc {
			min-height: 0;
			overflow: hidden;
		}
		:global(.grid > .side-doc .document .text) {
			padding-bottom: 48px !important;
			overscroll-behavior: contain;
		}
		/* with notes open the flow is shorter, so size its scroller to the box it really has */
		:global(body.app .grid:has(> .side-doc) > .flow) {
			container-type: size;
		}
		:global(body.app .grid:has(> .side-doc) > .flow > *) {
			height: 100% !important;
			--view-height: 100cqh;
		}
		:global(.grid > .flow *) {
			overscroll-behavior: contain;
		}
	}
	.backup-note {
		position: fixed;
		right: 16px;
		bottom: 16px;
		z-index: 29;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 8px 8px 14px;
		background: var(--background);
		color: var(--text);
		border: 1px solid var(--background-active);
		border-radius: 10px;
		font-size: 0.85rem;
	}
	.backup-note button {
		min-height: 32px;
		min-width: 32px;
		border: 0;
		border-radius: 8px;
		background: var(--background-indent);
		color: var(--text);
		cursor: pointer;
	}
	.stop-presenting {
		position: fixed;
		right: 12px;
		bottom: 12px;
		z-index: 29;
		padding: 6px 12px;
		border: 1px solid var(--background-active);
		border-radius: 8px;
		background: var(--background);
		color: var(--text);
		opacity: 0.5;
		cursor: pointer;
	}
	.stop-presenting:hover,
	.stop-presenting:focus-visible {
		opacity: 1;
	}
	/* Just the flow, big enough to read across a room. */
	.presenting .grid {
		grid-template-areas: 'title' 'flow';
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr);
	}
	.presenting .sidebar,
	.presenting .box-control,
	.presenting :global(.split),
	.presenting .side-doc {
		display: none;
	}
	.presenting .title,
	.presenting .their-title {
		grid-column: 1;
	}
	.presenting .flow {
		zoom: 1.35;
		--view-height: calc(
			(100dvh - var(--title-height) - var(--gap) - var(--main-margin) * 2) / 1.35
		);
	}
	.drop-hint {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 16px;
		background: rgba(10, 10, 16, 0.6);
		pointer-events: none;
	}
	.drop-hint div {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 100%;
		height: 100%;
		border: 3px dashed var(--brand);
		border-radius: 16px;
		color: white;
	}
	.drop-hint strong {
		font-size: 1.6rem;
	}
	.undo-toast {
		position: fixed;
		left: 50%;
		bottom: calc(16px + env(safe-area-inset-bottom));
		transform: translateX(-50%);
		z-index: 30;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 8px 8px 14px;
		background: var(--background);
		color: var(--text);
		border: 1px solid var(--background-active);
		border-radius: 10px;
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.3);
		white-space: nowrap;
	}
	.undo-toast button {
		min-height: 44px;
		min-width: 44px;
		border: 0;
		border-radius: 8px;
		background: var(--background-indent);
		color: var(--text);
		font-weight: 700;
		cursor: pointer;
	}
	.no-wifi {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: none;
		border: 0;
		padding: 6px;
		color: #f59e0b;
	}
	.offline-why {
		position: fixed;
		z-index: 30;
		right: 8px;
		top: calc(var(--button-size) + var(--padding) * 6 + env(safe-area-inset-top));
		max-width: 240px;
		margin: 0;
		padding: 8px 12px;
		border-radius: 10px;
		background: var(--background-indent);
		border: 1px solid var(--background-active);
		color: var(--text);
		font-size: 0.8rem;
	}
	.storage-warning {
		position: fixed;
		left: 12px;
		right: 12px;
		top: calc(12px + env(safe-area-inset-top));
		margin: 0 auto;
		max-width: 520px;
		z-index: 31;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 8px 8px 14px;
		background: var(--background);
		color: var(--text);
		border: 2px solid #c2571a;
		border-radius: 10px;
	}
	.storage-warning button {
		min-height: 44px;
		min-width: 44px;
		border: 0;
		background: none;
		color: var(--text);
		font-size: 1.3rem;
		cursor: pointer;
	}
	/* phone top row: every icon gets the same slot, with one more slot while the no-wifi mark shows */
	@media (max-width: 700px) and (min-height: 521px) {
		:global(.grid .sidebar:not(.barFolded)) {
			--slots: 7;
			grid-template-columns: repeat(var(--slots), minmax(0, 1fr));
			column-gap: 0;
		}
		:global(.grid .sidebar:not(.barFolded):has(> .tools > .no-wifi)) {
			--slots: 8;
		}
		:global(.grid .sidebar:not(.barFolded) > .header) {
			grid-column: 1 / 4;
		}
		:global(.grid .sidebar:not(.barFolded) > .header .buttons),
		:global(.grid .sidebar:not(.barFolded) > .header .showButtons) {
			width: 100%;
			gap: 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .header .showButtons > *) {
			flex: 1 1 0;
			min-width: 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .header .showButtons button) {
			width: 100% !important;
			min-width: 0 !important;
		}
		:global(.grid .sidebar:not(.barFolded) > .timer) {
			grid-column: 4;
		}
		:global(.grid .sidebar:not(.barFolded) > .timer .buttons) {
			width: 100%;
			justify-content: center;
			gap: 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .timer .buttons > button) {
			flex: 1 !important;
			width: 100% !important;
			justify-content: center;
		}
		:global(.grid .sidebar:not(.barFolded) > .timer .mini:not(:has(button))) {
			display: none;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools) {
			grid-column: 5 / -1;
			position: relative;
			gap: 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe) {
			display: contents;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools > button),
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button) {
			flex: 1 1 0;
			width: auto;
			min-width: 0;
			margin: 0;
			padding-left: 0;
			padding-right: 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .home) {
			grid-column: 1;
			justify-self: center;
		}
		:global(.grid .sidebar:not(.barFolded) > .tabs) {
			grid-column: 2 / -1;
			padding-left: 4px;
		}
		/* the hide arrow keeps the end of the tab row */
		:global(.grid .sidebar:not(.barFolded) > .bar-toggle) {
			grid-column: -2 / -1;
			justify-self: center;
		}
		/* an open clock takes its own row, so the top row has one slot fewer */
		:global(.grid .sidebar:not(.barFolded).timers-open.timers-open),
		:global(.grid .sidebar:not(.barFolded).timers-mini.timers-mini) {
			--slots: 6;
		}
		:global(.grid .sidebar:not(.barFolded).timers-open.timers-open:has(> .tools > .no-wifi)),
		:global(.grid .sidebar:not(.barFolded).timers-mini.timers-mini:has(> .tools > .no-wifi)) {
			--slots: 7;
		}
		:global(.grid .sidebar.timers-open:not(.barFolded) > .timer),
		:global(.grid .sidebar.timers-mini:not(.barFolded) > .timer) {
			grid-column: 1 / -1;
		}
		:global(.grid .sidebar:not(.barFolded).timers-open.timers-open > .tools),
		:global(.grid .sidebar:not(.barFolded).timers-mini.timers-mini > .tools) {
			grid-column: 4 / -1;
		}
	}
	/* toolbar hidden: one evenly spaced row */
	@media (max-width: 700px) and (min-height: 521px) {
		:global(.grid .sidebar.barFolded) {
			display: flex;
			flex-direction: row;
			align-items: center;
			column-gap: 0;
			row-gap: 4px;
			flex-wrap: wrap;
		}
		:global(.grid .sidebar.barFolded > .home) {
			order: 1;
			flex: none;
		}
		:global(.grid .sidebar.barFolded > .tabs) {
			order: 2;
			flex: 1 1 0;
			min-width: 0;
			padding: 0;
		}
		:global(.grid .sidebar.barFolded > .tabs .tabScroll) {
			min-width: 100%;
			justify-content: space-evenly;
			gap: 0;
		}
		:global(.grid .sidebar.barFolded > .tabs .addTab .switch) {
			display: none;
		}
		:global(.grid .sidebar.barFolded > .tabs .addTab),
		:global(.grid .sidebar.barFolded > .tabs .addTab .buttons) {
			display: contents !important;
		}
		:global(.grid .sidebar.barFolded > .tools) {
			order: 3;
			flex: none;
			margin: 0;
		}
		:global(.grid .sidebar.barFolded > .tools .round-desk) {
			width: 30px;
			min-width: 30px;
			margin: 0;
			padding: 0;
		}
		:global(.grid .sidebar.barFolded > .bar-toggle) {
			order: 4;
			flex: none;
			margin-left: 0;
		}
		:global(.grid .sidebar.barFolded.timers-open > .timer),
		:global(.grid .sidebar.barFolded.timers-mini > .timer) {
			order: 5;
			flex: 1 0 100%;
		}
	}
	.desk-caption {
		display: none;
	}
	@media (max-width: 700px) {
		.desk-caption {
			display: block;
			font-size: 10px;
			line-height: 11px;
			opacity: 0.75;
			color: var(--text);
		}
		.tools .round-desk {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
		}
		.tools .round-desk img {
			width: 22px;
			height: 22px;
		}
	}
	/* sideways phones put + aff, + neg and "first" on one row too */
	@media (min-width: 701px) and (max-height: 500px) {
		.tabScroll :global(.addTab > .switch) {
			order: -1;
		}
		.tabScroll :global(.addTab > .switch button) {
			flex-direction: row-reverse;
		}
		.tabScroll :global(.addTab > .switch button svg) {
			transform: rotate(180deg);
			width: 14px;
			height: 14px;
		}
	}
	/* the top row on a phone: theme, colors and the table sit level with the other four */
	@media (max-width: 700px) and (min-height: 521px) {
		:global(.grid .sidebar:not(.barFolded) > .tools > .round-desk),
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button) {
			display: flex !important;
			flex-direction: column !important;
			justify-content: flex-start !important;
			align-items: center !important;
			gap: 0 !important;
			padding: 6px 0 0 !important;
			height: 44px !important;
			min-height: 44px !important;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button svg) {
			flex: none;
			width: 20px !important;
			height: 20px !important;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button .dot) {
			flex: none;
			margin: 2px 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools > .round-desk img) {
			flex: none;
			width: 22px !important;
			height: 22px !important;
			margin: -1px 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .caption),
		:global(.grid .sidebar:not(.barFolded) > .tools .desk-caption) {
			margin-top: 7px;
		}
	}
	@media (max-width: 700px), (min-width: 701px) and (max-height: 500px) {
	:global(.grid .sidebar .tabScroll > .addTab > .switch button) {
		width: 44px !important;
		min-width: 44px !important;
		height: 44px !important;
		min-height: 44px !important;
		padding: 0 !important;
		display: flex;
		flex-direction: row !important;
		align-items: center;
		justify-content: center !important;
		gap: 6px;
		font-size: 0 !important;
		font-weight: 700;
		background: color-mix(in srgb, currentColor 13%, transparent) !important;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .switch button svg) {
		display: none;
	}
	/* two arrows drawn as a shape, so they sit dead centre on every phone */
	:global(.grid .sidebar .tabScroll > .addTab > .switch button::after) {
		content: '' !important;
		flex: none;
		width: 20px;
		height: 20px;
		background: currentColor;
		-webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16'/%3E%3C/svg%3E") center / contain no-repeat;
		mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16'/%3E%3C/svg%3E") center / contain no-repeat;
	}
	}
	/* upright phone: "first" stays just before + aff and is only as big as it needs; spare room goes to the flow names */
	@media (max-width: 700px) and (min-height: 521px) {
	:global(.grid .sidebar .tabScroll) {
		min-width: 100%;
		align-items: center;
	}
	:global(.grid .sidebar .tabScroll > .addTab) {
		display: contents !important;
	}
	:global(.grid .sidebar .tabScroll > ul) {
		display: flex;
		flex: 1 1 auto;
	}
	:global(.grid .sidebar .tabScroll > ul > li) {
		flex: 1 0 auto;
		display: flex;
	}
	:global(.grid .sidebar .tabScroll > ul > li .top button) {
		min-width: 100% !important;
		text-align: center;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .buttons) {
		order: 2;
		flex: 0 0 auto;
	}
	/* one box height along the row: home, names, first, + aff, + neg */
	:global(.grid .sidebar .tabScroll > .addTab > .buttons button) {
		box-sizing: border-box !important;
		height: 44px !important;
		min-height: 44px !important;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .switch) {
		order: 1;
		flex: 100 0 44px !important;
		width: 44px;
		max-width: 72px;
		/* the + buttons have their own inner space, so this evens out the gap on both sides */
		margin: 0 -4px 0 5px !important;
		container-type: inline-size;
	}
	:global(.grid .sidebar .tabScroll:not(:has(> ul > li)) > .addTab > .switch) {
		margin-left: auto !important;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .switch > *) {
		width: 100%;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .switch button) {
		width: 100% !important;
		gap: 0 !important;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .buttons button) {
		padding-top: 0 !important;
		padding-bottom: 0 !important;
		margin: 0 !important;
		align-items: center !important;
	}
	:global(.grid .sidebar .tabScroll > .addTab > .buttons button svg) {
		margin-top: 0 !important;
		margin-bottom: 0 !important;
	}
	@container (min-width: 66px) {
		:global(.grid .sidebar .tabScroll > .addTab > .switch button::before) {
			content: 'first';
			margin-right: 6px;
			font-size: 13.6px;
			line-height: 1;
		}
	}
	}
	/* collapsed: one calm row, everything on the same centre line */
	@media (max-width: 700px) and (min-height: 521px) {
	:global(.grid .sidebar.barFolded > .home) { margin-right: 8px !important; }
	:global(.grid .sidebar.barFolded > .tabs .tabScroll) { gap: 2px !important; }
	:global(.grid .sidebar.barFolded > .tabs .addTab .buttons button) { padding-left: 3px !important; padding-right: 3px !important; min-width: 0 !important; }
	:global(.grid .sidebar.barFolded > .tabs .addTab .buttons button svg) { width: 16px !important; height: 16px !important; margin-left: 0 !important; margin-right: 0 !important; }
	:global(.grid .sidebar.barFolded > .tools) { margin: 0 !important; padding: 0 !important; display: flex; align-items: center; }
	:global(.grid .sidebar.barFolded > .tools .desk-caption) { display: none !important; }
	:global(.grid .sidebar.barFolded > .tools .round-desk) { width: 34px !important; min-width: 34px !important; height: 44px !important; justify-content: center; }
	:global(.grid .sidebar.barFolded > .bar-toggle) { width: 34px !important; height: 44px !important; margin: 0 !important; align-self: center; }
	}
	@media (max-width: 700px) and (min-height: 521px) {
	:global(.grid .sidebar.barFolded > .tabs .addTab .buttons button) { padding-top: 0 !important; padding-bottom: 0 !important; margin: 0 !important; align-items: center !important; }
	:global(.grid .sidebar.barFolded > .tabs .addTab .buttons button svg) { margin-top: 0 !important; margin-bottom: 0 !important; }
	/* whole names only: two share the space (one on a narrow phone) and swiping lands on a name */
	:global(.grid .sidebar.barFolded > .tabs .tabScroll > ul) { flex: 1 1 0 !important; min-width: 0; gap: 6px; scroll-snap-type: x mandatory; }
	:global(.grid .sidebar.barFolded > .tabs .tabScroll > ul > li) { flex: 1 0 calc(50% - 3px) !important; min-width: 0; max-width: 100%; scroll-snap-align: start; }
	:global(.grid .sidebar.barFolded > .tabs .tabScroll > ul > li .top) { min-width: 0; width: 100%; }
	:global(.grid .sidebar.barFolded > .tabs .tabScroll > ul > li .top button) { width: 100% !important; min-width: 0 !important; max-width: none !important; padding-left: 6px !important; padding-right: 6px !important; }
	}
	@media (max-width: 400px) and (min-height: 521px) {
	:global(.grid .sidebar.barFolded > .tabs .tabScroll > ul > li) { flex-basis: 100% !important; }
	}
	/* the top row on a phone: theme, colors and the table sit level with the other four */
	@media (max-width: 700px) and (min-height: 521px) {
		:global(.grid .sidebar:not(.barFolded) > .tools > .round-desk),
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button) {
			display: flex !important;
			flex-direction: column !important;
			justify-content: flex-start !important;
			align-items: center !important;
			gap: 0 !important;
			padding: 6px 0 0 !important;
			height: 44px !important;
			min-height: 44px !important;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button svg) {
			flex: none;
			width: 20px !important;
			height: 20px !important;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .vibe > button .dot) {
			flex: none;
			margin: 2px 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools > .round-desk img) {
			flex: none;
			width: 22px !important;
			height: 22px !important;
			margin: -1px 0;
		}
		:global(.grid .sidebar:not(.barFolded) > .tools .caption),
		:global(.grid .sidebar:not(.barFolded) > .tools .desk-caption) {
			margin-top: 7px;
		}
	}
	/* computers and tablets: the top of the sidebar is one panel of labelled buttons, home included */
	:global(.grid .sidebar.deskbar > .home) {
		display: none;
	}
	:global(.grid .sidebar.deskbar > .header),
	:global(.grid .sidebar.deskbar > .tools) {
		background: var(--background-indent);
		border-radius: var(--border-radius);
		margin: 0;
		padding: 4px 4px 0;
	}
	:global(.grid .sidebar.deskbar > .header) {
		border-radius: var(--border-radius) var(--border-radius) 0 0;
	}
	:global(.grid .sidebar.deskbar > .tools) {
		position: relative;
		gap: 2px;
		margin-bottom: 8px;
		padding: 2px 4px 4px;
		border-radius: 0 0 var(--border-radius) var(--border-radius);
	}
	:global(.grid .sidebar.deskbar > .header .buttons),
	:global(.grid .sidebar.deskbar > .header .showButtons) {
		width: 100%;
		gap: 2px;
	}
	:global(.grid .sidebar.deskbar > .header .showButtons > *) {
		flex: 1 1 0;
		min-width: 0;
	}
	:global(.grid .sidebar.deskbar > .tools .vibe) {
		display: contents;
	}
	:global(.grid .sidebar.deskbar > .header button),
	:global(.grid .sidebar.deskbar > .tools > button),
	:global(.grid .sidebar.deskbar > .tools .vibe > button) {
		box-sizing: border-box;
		/* icon over word, both on the same two lines in every slot */
		display: grid;
		grid-template-rows: 24px 11px;
		place-items: center;
		justify-content: center;
		align-content: center;
		gap: 3px;
		border: 0;
		background-color: transparent;
		font-family: inherit;
		cursor: pointer;
		width: 100% !important;
		min-width: 0 !important;
		height: 48px !important;
		margin: 0;
		padding: 0 !important;
		border-radius: var(--border-radius);
		color: var(--text);
	}
	:global(.grid .sidebar.deskbar > .tools > button),
	:global(.grid .sidebar.deskbar > .tools .vibe > button) {
		flex: 1 1 0;
	}
	:global(.grid .sidebar.deskbar > .header button .dot) {
		position: absolute;
	}
	:global(.grid .sidebar.deskbar > .header button:hover),
	:global(.grid .sidebar.deskbar > .header button.toggled),
	:global(.grid .sidebar.deskbar > .tools > button:hover),
	:global(.grid .sidebar.deskbar > .tools > button[aria-pressed='true']),
	:global(.grid .sidebar.deskbar > .tools .vibe > button:hover),
	:global(.grid .sidebar.deskbar > .tools .vibe > button[aria-expanded='true']) {
		background: var(--background-active);
	}
	:global(.grid .sidebar.deskbar > .header .caption),
	:global(.grid .sidebar.deskbar > .tools .caption),
	:global(.grid .sidebar.deskbar > .tools .desk-caption),
	:global(.grid .sidebar.deskbar > .tools small) {
		display: block;
		font-size: 10px;
		line-height: 11px;
		opacity: 0.75;
		white-space: nowrap;
	}
	:global(.grid .sidebar.deskbar > .tools .vibe .panel) {
		top: 56px;
	}
	:global(.locked .grid .sidebar.deskbar > .header) {
		display: none;
	}
	:global(.locked .grid .sidebar.deskbar > .tools) {
		border-radius: var(--border-radius);
	}
</style>
