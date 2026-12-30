<script lang="ts">
	import { AI } from '$lib/models/ai';
	import { hold, tapInto } from '$lib/models/hold';
	import DraftHint from './DraftHint.svelte';
	import { inTeam, mergeText, myName, partners } from '$lib/models/partnerView';
	import { cardBox, placeCards, standing } from '$lib/models/cards';
	import { revolution } from '$lib/beta/track';
	import { releaseCard, requestCard, watchCard, keepFirstKey, type CardView } from '$lib/models/live';
	import CardNotice from './CardNotice.svelte';
	import Text from './Text.svelte';
	import Icon from './Icon.svelte';
	import { getContext, onDestroy, onMount, tick } from 'svelte';
	import { activeMouse, analyticRequest, nodes, pendingAction } from '$lib/models/store';
	import {
		type BoxId,
		type FlowId,
		type Box,
		type Node,
		type Flow,
		getParentFlowId,
		checkIdBox,
		getAdjacentBox,
		getNode,
		newBoxId
	} from '$lib/models/node';
	import { createKeyDownHandler, type KeyComboOptionsIndex } from '$lib/models/key';

	import { boxIn, boxOut, boxButtonIn, brIn, brOut } from '../models/transition';
	import { history } from '$lib/models/history';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import { doActionBundle } from '$lib/models/nodeAction';
	import { focusId } from '$lib/models/focus';
	import {
		addNewBox,
		addNewExtension,
		deleteBox,
		newUpdateAction,
		toggleBoxFormat,
		toggleBoxMark,
		pickedText
	} from '$lib/models/nodeDecorateAction';
	import { settings } from '$lib/models/settings';
	import { folded } from '$lib/models/fold';
	import Tooltip from './Tooltip.svelte';
	import Fold from './Fold.svelte';
	import Lazy from '$lib/beta/Lazy.svelte';
	import { engine, missed, stamp } from '$lib/beta/engine';
	import { shift } from '$lib/models/marks';
	import { answerTwoOver, points, splitInto, startNumbering } from '$lib/models/answers';
	import { picked, moving, togglePick, movePickedTo, clearPicked } from '$lib/models/selection';

	export let id: BoxId | FlowId;
	export let parentIsEmpty = false;
	// this card's place in a numbered answer, or 0
	export let point = 0;

	let consistentEnterBehaviour: boolean = settings.data['consistentEnterBehaviour']
		.value as boolean;
	let tabReturnsToParent: boolean = settings.data['tabReturnsToParent'].value as boolean;

	let node: Node<Box | Flow>;
	let box: Box | null;
	let extensionIconSize = 10;
	// TODO make updates more percise, don't update all boxes when one changes (do the same for focusId, basically ban stores from box)
	$: $nodes, updateNodeData();
	let drawn: ReturnType<typeof stamp> = null;
	function updateNodeData() {
		if (engine) {
			const now = stamp($nodes, id);
			if (now && drawn && now.value === drawn.value && now.shape === drawn.shape) return;
			drawn = now;
		}
		// hold onto box and index value when it's deleted
		let newNode = $nodes[id];
		if (newNode != null) {
			node = newNode;
			if (node.value.tag == 'flow') {
				box = null;
			} else {
				box = node.value;

				void tick().then(() => updateTextHeight && updateTextHeight());
				// It's likely a good idea to wait until right before the next repaint to call autoheight
				// Also it creates more parity with dev
			}
		}
	}

	let lastValidIndex: number;
	function index() {
		let parentNode = $nodes[node.parent];
		if (parentNode == null) return lastValidIndex;
		let newIndex = (<BoxId[]>parentNode.children).indexOf(<BoxId>id);
		if (newIndex == -1) return lastValidIndex;
		lastValidIndex = newIndex;
		return lastValidIndex;
	}

	export let addSibling: (childIndex: number, direction: number) => boolean = () => false;
	export let deleteSelf: (childIndex: number) => void = () => {};
	export let focusSibling: (
		childIndex: number,
		direction: number,
		defaultToParent?: boolean
	) => void = () => {};
	export let focusSiblingStrict: (childIndex: number, direction: number) => boolean = () => false;
	export let focusParent: () => void = () => {};
	export let dispatchSelfFocus: (childId: BoxId | FlowId, isFocused: boolean) => void = () => {};

	const getInvert: () => boolean = getContext('invert');
	let invert: boolean = getInvert();

	const getColumnCount: () => number = getContext('columnCount');
	let columnCount: number = getColumnCount();

	let textarea: any = undefined;

	const asBox = (at: BoxId | FlowId) => at as BoxId;
	function pick(e: MouseEvent) {
		if (!box || box.empty || box.isExtension) return;
		const extend = e.shiftKey || e.metaKey || e.ctrlKey;
		if (!extend && !$picked.size) return;
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const flowId = box.flowId;
		if ($moving && !extend) movePickedTo(flowId, id as BoxId);
		else if (extend) togglePick(id as BoxId);
		else clearPicked();
	}

	let childFocus: boolean = false;
	let childFocusIds: Set<BoxId | FlowId> = new Set();
	// Keeps the + in the middle of the part of its column you can see.
	function centerInView(node: HTMLElement) {
		const seen = new IntersectionObserver(
			([e]) => {
				if (!e.isIntersecting) return;
				const hidden = e.boundingClientRect.right - e.intersectionRect.right;
				node.style.paddingRight = hidden > 1 ? `${hidden}px` : '';
				node.style.paddingLeft = hidden > 1 ? '0' : '';
			},
			{ threshold: Array.from({ length: 51 }, (_, i) => i / 50) }
		);
		seen.observe(node);
		return { destroy: () => seen.disconnect() };
	}

	function onChildFocus(childId: BoxId | FlowId, childIsFocused: boolean) {
		if (childIsFocused) {
			childFocusIds.add(childId);
		} else {
			childFocusIds.delete(childId);
		}
		childFocus = childFocusIds.size > 0;
	}

	// Declared before the card preview, which compares against it: Svelte can't see
	// the assignment inside the function, so the order here is what keeps it fresh.
	$: box, syncNodesToContent();
	let content: string;
	function syncNodesToContent() {
		if (box == null) return;
		if (content != box.content) {
			content = box.content;
		}
	}

	let cardView: CardView | undefined;
	let blocked = false;
	let blockedTimer: ReturnType<typeof setTimeout>;
	function blockedTap() {
		blocked = true;
		clearTimeout(blockedTimer);
		blockedTimer = setTimeout(() => (blocked = false), 1200);
	}
	onDestroy(() => clearTimeout(blockedTimer));
	let lockNotice = '';
	$: if (!cardView?.until) blocked = false;
	$: locked = !!cardView?.until;
	$: remoteText = cardView?.preview
		? mergeText(content ?? '', cardView.preview.was, cardView.preview.text) : content;
	// the saved copy caught up, so their preview is done and my typing is just mine
	function settle(view: CardView | undefined, caughtUp: boolean) {
		if (view?.preview && !view.until && caughtUp) cardView = { ...view, preview: undefined };
	}
	$: settle(cardView, content === cardView?.preview?.text);
	function tryCard(show = true) {
		if (!engine || !$inTeam || !box || box.isExtension) return true;
		const state = requestCard(id);
		if (typeof state === 'object') {

			return false;
		}
		if (show) lockNotice = state === 'pending' ? 'Getting this card ready. Try again in a moment.' : '';
		return state !== 'pending';
	}
	// their words are on screen until the saved copy lands
	$: showing = locked || !!(cardView?.preview && remoteText !== content);
	function takeInput(event: Event) {
		if (!showing) content = (event.target as HTMLTextAreaElement).value;
	}
	// typed in that gap after they let go: hold it, then put it in
	let held = '';
	// While it shows their words the card isn't "mine": their edit can land right away
	let caretField: HTMLTextAreaElement | undefined;
	$: if (showing && $focusId == id) $focusId = null;
	$: if (!showing) void takeBack();
	async function takeBack() {
		await tick();
		if (!caretField || document.activeElement !== caretField || caretField.readOnly) return;
		if ($focusId != id) handleFocus();
		const text = held;
		held = '';
		if (!text) return;
		const heldField = caretField;
		const options = { inputType: 'insertText', data: text, cancelable: true, bubbles: true };
		const before = new InputEvent('beforeinput', options);
		heldField.dispatchEvent(before);
		if (before.defaultPrevented) return;
		heldField.setRangeText(text, heldField.selectionStart, heldField.selectionEnd, 'end');
		heldField.dispatchEvent(new InputEvent('input', options));
	}
	function guardCardKey(event: KeyboardEvent) {
		if (locked) {
			if (event.key !== 'Tab' && event.key !== 'Escape') {
				if (!((event.ctrlKey || event.metaKey) && ['a', 'c'].includes(event.key.toLowerCase()))) {
					event.preventDefault();
				}
			}
			return;
		}
		// a read-only box ignores Home and End, so move the cursor ourselves
		if (showing && !event.shiftKey && (event.key === 'Home' || event.key === 'End')) {
			const field = event.target as HTMLTextAreaElement;
			const to = event.key === 'End' ? field.value.length : 0;
			field.setSelectionRange(to, to);
		}
		if (showing && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			held += event.key;
			caretField = event.target as HTMLTextAreaElement;
			event.preventDefault();
			return;
		}
		if (event.key === 'Backspace' && !tryCard()) { event.preventDefault(); return; }
		handleKeydown(event);
	}
	let mounted = false;
	let lastFocus = $focusId;
	function focusChange() {
		if ($focusId == id) {
			dispatchSelfFocus(id, true);
			if (node.level >= 1 && mounted) {
				// Only change focus if the element is mounted to avoid double call (one call made pre-mount) lag
				textarea && textarea.focus();
			}
		} else if (lastFocus == id) {
			dispatchSelfFocus(id, false);
		}
		lastFocus = $focusId;
	}
	onMount(() => {
		mounted = true;
		focusChange();
		if (engine && box && !box.isExtension) return watchCard(id, '', (view) => {
			cardView = view;
			if (view?.until) lockNotice = '';
		});
	});
	onDestroy(() => {
		dispatchSelfFocus(id, false);
	});
	$: $focusId, focusChange();

	function handleBlur() {
		held = '';
		if (engine) releaseCard(id);
		lockNotice = '';
		if ($focusId == id) {
			$focusId = null;
		}
	}
	function handleFocus(event?: Event) {
		if (event) caretField = event.target as HTMLTextAreaElement;
		if (showing) return;
		tryCard(false);
		if ($focusId != id) {
			$focusId = id;
		}
	}

	const keyComboOptionsIndex: KeyComboOptionsIndex = {
		'commandControl shift': {
			Enter: {
				handle: () => skipAnswer()
			},
			h: {
				handle: () => {
					const boxId = checkIdBox($nodes, id);
					if (engine && boxId != null && !box?.isExtension) toggleBoxMark(boxId, 'h');
				}
			}
		},
		'control shift': {
			x: {
				handle: () => {
					if (!box?.isExtension) formatSelf('crossed');
				}
			}
		},
		commandControl: {
			Backspace: {
				handle: () => {
					blurSelf();
					deleteSelf(index());
					history.setPrevAfterFocus($focusId);
				}
			},
			b: {
				handle: () => {
					const boxId = checkIdBox($nodes, id);
					if (engine && boxId != null && !box?.isExtension && pickedText())
						toggleBoxMark(boxId, 'b');
					else if (!box?.isExtension) formatSelf('bold');
				}
			},
			e: {
				handle: () => {
					if (!box?.isExtension && addExtentionChild()) focusGrandchildStrict(0, 0);
				}
			}
		},
		'alt shift': {
			Enter: {
				handle: () => {
					// creates a new argument as a child of the current argument's parent's adjacent sibling
					// or in other words, create a new argument at the same level as a response to the next argument
					let node = $nodes[id];
					if (node == null) return;
					let parentId = checkIdBox($nodes, node.parent);
					if (parentId == null) return;

					// let parent = $nodes[parentId];
					// if (parent == null) return;
					// if (parent.parent == 'root') return;
					// let grandparent = $nodes[parent.parent];
					// if (grandparent == null) return;
					// let parentIndex = grandparent.children.findIndex((x) => x === parentId);
					// if (parentIndex == null) return;
					// let parentSiblingId = grandparent.children[parentIndex + 1];
					let parentSiblingId = getAdjacentBox($nodes, parentId, 'down');
					if (parentSiblingId == null) return;
					let parentSibling = $nodes[parentSiblingId];
					if (parentSibling == null) return;
					blurSelf();
					addNewBox(parentSiblingId, 0);
					let newChildId = parentSibling.children[0];
					$focusId = newChildId;
					history.setPrevAfterFocus($focusId);
				}
			}
		},
		alt: {
			Enter: {
				handle: () => {
					if (box?.isExtension) return;
					if (consistentEnterBehaviour) {
						if (addSibling(index(), 0)) {
							focusSibling(index(), 0);
							history.setPrevAfterFocus($focusId);
						}
					} else {
						blurSelf();
						if (focusSiblingStrict(index(), -1)) return;
						if (addSibling(index(), 0)) {
							focusSibling(index(), 0);
							history.setPrevAfterFocus($focusId);
						}
					}
				}
			}
		},
		shift: {
			Enter: {
				handle: () => {
					blurSelf();
					let childIndex = 0; // Add response to position 1 if an extension is in pos 0
					if (node.children[0] && $nodes[node.children[0]]?.value.isExtension) childIndex = 1;
					if (addChild(childIndex, 0)) {
						focusChild(childIndex, 0);
						history.setPrevAfterFocus($focusId);
					}
				}
			},
			Tab: {
				handle: () => {
					blurSelf();
					focusSibling(index(), -1);
				}
			}
		},
		none: {
			Enter: {
				handle: () => {
					if (consistentEnterBehaviour) {
						if (addSibling(index(), 1)) {
							focusSibling(index(), 1);
							history.setPrevAfterFocus($focusId);
						}
					} else {
						blurSelf();
						if (focusSiblingStrict(index(), 1)) return;
						if (addSibling(index(), 1)) {
							focusSibling(index(), 1);
							history.setPrevAfterFocus($focusId);
						}
					}
				}
			},
			Backspace: {
				handle: () => {
					blurSelf();
					deleteSelf(index());
					history.setPrevAfterFocus($focusId);
				},
				// only delete if content is empty or is an extension and there are no children
				require: () =>
					((content?.length ?? 1) == 0 || (box?.isExtension ?? false)) && node.children.length == 0
			},
			ArrowUp: {
				handle: () => {
					blurSelf();
					if (!focusAdjacent('up')) {
						if (node.level == 1) {
							focusParent();
						} else {
							focusSelf();
						}
					}
				}
			},
			ArrowDown: {
				handle: () => {
					blurSelf();
					focusAdjacent('down') || focusSelf();
				}
			},
			Tab: {
				handle: () => {
					blurSelf();
					focusSibling(index(), 1, tabReturnsToParent);
				}
			},
			ArrowLeft: {
				handle: () => {
					blurSelf;
					focusParent();
				}
			},
			ArrowRight: {
				handle: () => {
					blurSelf();
					if (node.children.length > 0) {
						focusChild(0, 0);
					} else {
						focusSelf();
					}
				}
			}
		},
		control: {
			l: {
				handle: () => {
					if (!isFolded && node.children.length == 0) {
						return;
					}
					toggleFold();
				}
			}
		}
	};
	let handleKeydown = createKeyDownHandler(keyComboOptionsIndex);

	function formatSelf(format: Parameters<typeof toggleBoxFormat>[1]) {
		const boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		toggleBoxFormat(boxId, format);
		updateNodeData();
	}

	function addChild(childIndex: number, direction: number): boolean {
		let newChildIndex = childIndex + direction;
		// if not at end of column
		if (node.level < columnCount) {
			addNewBox(id, newChildIndex);
			// node = node;
			return true;
		} else {
			// stay focused
			focusSelf();
			return false;
		}
	}

	function addExtentionChild(): boolean {
		// Dont add extension if there already is one
		if (node.children.length >= 1 && $nodes[node.children[0]]?.value.isExtension) {
			return false;
		}
		// if not at end of column
		if (node.level < columnCount - 1) {
			addNewExtension(id);
			return true;
		} else {
			// stay focused
			focusSelf();
			return false;
		}
	}

	async function deleteChild(childIndex: number) {
		// if target isn't only child of first level
		if (node.children.length > 1 || node.level >= 1) {
			// delete self if empty
			if (box?.empty && node.children.length == 1) {
				deleteSelf(index());
				return;
			}

			let deleteId = node.children[childIndex];

			// unfocus target
			if ($focusId == deleteId) {
				$focusId = null;
			}
			await tick();

			const childIsExtension = $nodes[deleteId] ? $nodes[deleteId].value.isExtension : false;

			deleteBox(deleteId);
			// node = node;

			// Focus on parent when deleting an extension
			if (childIsExtension) {
				focusSelf();
				// focus on previous child of deleted
			} else if (node.children[childIndex - 1]) {
				focusChild(childIndex - 1, 0);
				// focus on parent when empty
			} else if (node.children.length == 0) {
				focusSelf();
				// focus on first child if deleted first child
			} else if (childIndex == 0) {
				focusChild(0, 0);
			}
			return true;
		} else {
			focusChild(0, 0);
			return false;
		}
	}
	function focusChild(childIndex: number, direction: number, defaultToSelf?: boolean) {
		let newChildIndex = childIndex + direction;
		// focus on parent when childIndex is before children
		if (newChildIndex < 0) {
			focusSelf();
			return;
		}
		// if childIndex is beyond children
		if (newChildIndex >= node.children.length) {
			// If we rather focus self rather than a grandchild
			if (defaultToSelf) {
				focusSelf();
				return;
			}
			// if has grandchild
			let lastChild = $nodes[node.children[node.children.length - 1]];
			if (lastChild == null) return;
			if (lastChild.children.length > 0) {
				// focus on first grandchild that isn't empty
				let grandChildId = lastChild.children[0];
				$focusId = grandChildId;
			} else {
				// stay focused
				$focusId = id;
			}
		} else {
			// if is empty, skip
			let child = $nodes[node.children[newChildIndex]];
			if (child == null) return;
			if (child.value.empty && direction != 0) {
				focusChild(newChildIndex, direction, defaultToSelf);
			} else {
				// focus on child
				$focusId = node.children[newChildIndex];
			}
		}
		// node = node;
	}
	// only focus direct child
	function focusChildStrict(childIndex: number, direction: number): boolean {
		let newChildIndex = childIndex + direction;
		if (newChildIndex < 0 || newChildIndex >= node.children.length) {
			return false;
		}
		// if is empty, skip
		let child = $nodes[node.children[newChildIndex]];
		if (child == null) return false;
		if (child.value.empty && direction != 0) {
			return focusChildStrict(newChildIndex, direction);
		} else {
			// focus on child
			$focusId = node.children[newChildIndex];
			// node = node;
			return true;
		}
	}

	function focusGrandchildStrict(childIndex: number, grandchildIndex: number): boolean {
		if (childIndex < 0 || childIndex >= node.children.length) {
			return false;
		}
		// if is empty, skip
		let child = $nodes[node.children[childIndex]];
		if (!child) return false;

		if (grandchildIndex < 0 || grandchildIndex >= child.children.length) {
			return false;
		}

		$focusId = child.children[grandchildIndex];
		return true;
	}

	function focusAdjacent(direction: 'up' | 'down'): boolean {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return false;
		while (true) {
			let adjacentBox = getAdjacentBox($nodes, boxId, direction);
			if (adjacentBox == null) return false;
			if (getNode($nodes, adjacentBox).unwrap().value.empty) {
				// skip if empty
				boxId = adjacentBox;
				continue;
			} else {
				// if not empty, focus on box
				$focusId = adjacentBox;
				return true;
			}
		}
	}
	function focusSelf() {
		if (box?.empty) {
			focusParent();
		} else {
			$focusId = id;
		}
	}
	function blurSelf() {
		if ($focusId == id) {
			$focusId = null;
		}
	}
	let palette: string;
	let outsidePalette: string;
	$: {
		let isEvenLevel = node.level % 2 == 0;
		let invertColor = isEvenLevel !== invert;

		palette = invertColor ? 'accent-secondary' : 'accent';
		outsidePalette = invertColor ? 'accent' : 'accent-secondary';
	}
	function preventBlur(e: Event) {
		e.preventDefault();
	}

	let editAlreadyPending: boolean = false;
	function handleBeforeInput(event: InputEvent) {
		if (!tryCard(false)) {
			if (!keepFirstKey(event, (before) => prepareInput(before, event.target), id)) tryCard();
			event.preventDefault();
			return;
		}
		lockNotice = '';
		prepareInput(event, event.target);
	}
	function prepareInput(event: InputEvent, field: EventTarget | null) {
		if (engine && event.cancelable && !event.isComposing && event.inputType === 'insertText' &&
			field instanceof HTMLTextAreaElement && typeof event.data === 'string' &&
			field.selectionStart === field.selectionEnd && field.selectionEnd === field.value.length &&
			(field.value === '' || field.value === '1.')) {
			const marker = /^1\. (.*)$/.exec(field.value + event.data);
			const boxId = checkIdBox($nodes, id);
			if (marker && boxId && startNumbering(boxId, marker[1])) {
				event.preventDefault();
				return;
			}
		}
		if (editAlreadyPending) return;
		editAlreadyPending = true;
		$pendingAction = {
			beforeFocusId: id,
			afterFocusId: id,
			ownerId: getParentFlowId($nodes, id).unwrap(),
			action: function () {
				if (box == null) return { tag: 'identity' };
				const boxId = checkIdBox($nodes, id);
				if (boxId == null) return { tag: 'identity' };
				editAlreadyPending = false;
				const marks = shift(box.marks, box.content, content);
				return newUpdateAction(boxId, { ...box, content, ...(marks || box.marks ? { marks } : {}) });
			}
		};
	}

	function getIsFolded(folded: Map<BoxId, boolean>): boolean {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return false;
		return folded.get(boxId) ?? false;
	}

	$: isFolded = getIsFolded($folded);

	function toggleFold() {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		let foldState = $folded.get(boxId) ?? false;
		$folded.set(boxId, !foldState);
		$folded = $folded;
	}

	function unfold() {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		$folded.delete(boxId);
		$folded = $folded;
	}

	let prepOpen = false;
	let prepMenu: HTMLDialogElement;
	function openPrep(event: MouseEvent) {
		if (locked) { event.preventDefault(); return; }
		if (!box || box.isExtension || box.empty || !(content?.trim() || box.note)) return;
		event.preventDefault();
		resolvePendingAction($nodes);
		noteDraft = box.note ?? '';
		prepOpen = true;
		void tick().then(() => {
			if (prepMenu && !prepMenu.open) prepMenu.showModal();
		});
	}
	let noteDraft = '';
	let noteArea: HTMLTextAreaElement;
	function openNote(event: MouseEvent) {
		openPrep(event);
		void tick().then(() => noteArea?.focus());
	}
	function closePrep() {
		prepOpen = false;
		const boxId = checkIdBox($nodes, id);
		if (!boxId) return;
		const current = $nodes[boxId]?.value;
		const note = noteDraft.trim() || undefined;
		if (!current || note === current.note) return;
		doActionBundle(newUpdateAction(boxId, { ...current, note }), current.flowId);
	}
	// press and hold marks an argument to be read; holding again takes it off
	const readable = () =>
		!locked && !!box && !box.isExtension && !box.empty && !!content?.trim();
	function tapBox(event: MouseEvent) {
		const text = event.currentTarget as HTMLElement;
		const field = text.querySelector('textarea');
		if (!field || !text.classList.contains('holdable') || (event.target as Element).closest('button'))
			return;
		if (matchMedia('(pointer: coarse)').matches) tapInto(field, event.clientX, event.clientY);
	}
	// tapping the box already being typed in mustn't drop the keyboard on the way
	function keepCursor(event: MouseEvent) {
		const text = event.currentTarget as HTMLElement;
		if (text.classList.contains('holdable') && text.contains(document.activeElement) && matchMedia('(pointer: coarse)').matches && !(event.target as Element).closest('textarea, button'))
			event.preventDefault();
	}
	function holdRead() {
		const boxId = checkIdBox($nodes, id);
		if (!boxId || !readable()) return;
		resolvePendingAction($nodes);
		const current = $nodes[boxId]?.value;
		if (!current) return;
		doActionBundle(
			newUpdateAction(boxId, { ...current, prep: current.prep === 'read' ? undefined : 'read' }),
			current.flowId
		);
	}
	function markPrep(value: NonNullable<Box['prep']>) {
		const boxId = checkIdBox($nodes, id);
		if (!boxId) return;
		resolvePendingAction($nodes);
		const current = $nodes[boxId]?.value;
		if (!current) return;
		doActionBundle(
			newUpdateAction(boxId, { ...current, prep: current.prep === value ? undefined : value }),
			current.flowId
		);
		prepMenu.close();
	}
	// a plain argument off the flow, sent into my partner's speech
	async function sendBox(to: string) {
		const boxId = checkIdBox($nodes, id);
		const text = content?.trim();
		if (!boxId || !text) return;
		const above = node.parent && $nodes[node.parent]?.value;
		const under = above && above.tag === 'box' ? above.content.trim() : '';
		prepMenu.close();
		const who = $partners.find((p) => p.id === to)?.name ?? 'your partner';
		await placeCards(to, who, $myName || 'Your partner', [
			{ key: `a:${String(boxId)}`, text, under, ready: false }
		]);
	}
	function requestResponses() {
		const text = content?.trim();
		prepMenu.close();
		if (text) analyticRequest.set(text);
	}
	function skipAnswer() {
		const boxId = checkIdBox($nodes, id);
		prepMenu?.close();
		if (!engine || boxId == null || !box || box.empty || box.isExtension) return;
		if (node.level + 2 > columnCount) return;
		if ($folded.get(boxId)) unfold();
		const answer = answerTwoOver(boxId);
		void tick().then(() => ($focusId = answer));
	}
	function numberAnswers() {
		const boxId = checkIdBox($nodes, id);
		if (!boxId) return;
		resolvePendingAction($nodes);
		const current = $nodes[boxId]?.value as Box | undefined;
		if (!current) return;
		doActionBundle(newUpdateAction(boxId, { ...current, numbered: !current.numbered }), current.flowId);
		prepMenu.close();
	}
	function handlePaste(event: ClipboardEvent) {
		if (showing) { event.preventDefault(); return; }
		if (!tryCard()) { event.preventDefault(); return; }
		const boxId = checkIdBox($nodes, id);
		if (!engine || boxId == null || box?.isExtension || content?.trim()) return;
		const found = points(event.clipboardData?.getData('text/plain') ?? '');
		if (!found) return;
		event.preventDefault();
		splitInto(boxId, found.parts, found.numbered);
	}
	// spacers hold a column, they are not points
	$: ranks = box?.numbered
		? node.children.reduce<number[]>((all, child) => {
				const skip = $nodes[child]?.value;
				const real = skip?.tag === 'box' && !skip.empty && !skip.isExtension;
				all.push(real ? Math.max(0, ...all) + 1 : 0);
				return all;
		  }, [])
		: [];
	let updateTextHeight: (() => void) | undefined = undefined;
</script>

<div
	style={`--speech-hue:var(--${palette}-hue); --column-width: var(--w${
		node.level - 1
	}, var(--base-width)); --next-width: var(--w${node.level}, var(--base-width)); --skip-width: var(--w${node.level + 1}, var(--base-width))`}
	class={`box top palette-${palette}`}
	class:childless={node.children.length == 0}
	class:empty={box?.empty}
	class:focus={$focusId == id}
	class:childFocus
	class:activeMouse={$activeMouse}
	class:highlight={childFocus || $focusId == id}
	in:boxIn={{ skip: box == null }}
	out:boxOut={{ skip: box == null }}
>
	{#if box?.empty}
		<div class="content" />
	{:else}
		<!-- svelte-ignore a11y-no-static-element-interactions -->
		<div
			class="content"
			class:root={box == null}
			data-box={box == null ? undefined : id}
			data-edit-locked={locked ? '' : undefined}
			on:click={() => { if (locked) blockedTap(); }}
			style={`--this-background: none`}
			class:picked={$picked.has(asBox(id))}
			class:missed={engine && $missed.has(id)}
			on:mousedown|capture={pick}
			class:left={node.children.length > 0}
			class:right={index() == 0 && node.level > 1 && !parentIsEmpty}
		>
			<div class="barcontainer">
				<!-- svelte-ignore a11y-click-events-have-key-events -->
				<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
				<!-- we can ignore accesibility because you can use keyboard inside the cell for same function -->
				<div
					class="line above"
					class:left={node.children.length > 0}
					class:right={index() == 0 && node.level > 1 && !parentIsEmpty}
					in:brIn
					out:brOut
					on:click={() => {
						if (box?.isExtension) {
							// ignore if this is an extension box
							return;
						}
						let couldAdd = addSibling(index(), 0);
						if (couldAdd) {
							focusSibling(index(), 0);
							history.setPrevAfterFocus($focusId);
						}
					}}
					on:mousedown={preventBlur}
					role="separator"
				/>

				<!-- svelte-ignore a11y-no-static-element-interactions -->
				<div
					class="text"
					class:hasPrep={box && !box.isExtension && !!content?.trim()}
					class:crossed={box?.crossed}
					class:bold={box?.bold}
					class:pointed={point}
					class:toRead={box && !box.isExtension && box.prep === 'read' && !!content?.trim()}
					class:holdable={!locked && !!box && !box.isExtension && !!content?.trim()}
					use:hold={{
						// a finger marks any box with words; a mouse in the box being typed in is selecting
						can: (touch) => readable() && (touch || $focusId != id),
						run: holdRead
					}}
					on:click={tapBox}
					on:mousedown={keepCursor}
					on:contextmenu={openPrep}
				>
					{#if point}<span class="point" aria-label={`Point ${point}`}>{point}</span>{/if}
					{#if box != null}
						<!-- one textarea whether it shows their words or takes mine, so the cursor stays put -->
						<Text
							value={showing ? remoteText : content}
							liveRead={showing}
							on:input={takeInput}
							on:keydown={guardCardKey}
							on:blur={handleBlur}
							on:focus={handleFocus}
							bold={box.bold ? true : false}
							marks={shift(box.marks, box.content, (showing ? remoteText : content) ?? '')}
							bind:this={textarea}
							on:paste={handlePaste}
							on:beforeinput={handleBeforeInput}
							bind:autoHeightSoon={updateTextHeight}
							bind:textHeight={extensionIconSize}
							placeholder={box.placeholder ?? (node.level == 1 && index() == 0 ? 'type here' : '')}
							readonly={showing || (box?.isExtension ?? false)}
						/>
						{#if !locked && !box.isExtension && content?.trim()}
							<button
								type="button"
								class="prep-button"
								class:marked={box.prep}
								data-prep={box.prep}
								aria-label="Speech prep options"
								title={box.prep ? `Speech prep: ${box.prep}` : 'Speech prep options'}
								on:click={openPrep}>{box.prep ? box.prep[0].toUpperCase() : '⋯'}</button
							>
						{/if}
					{/if}
				</div>
				{#if locked && cardView}<CardNotice name={cardView.name} attempted={blocked} />
				{:else if cardView?.preview && remoteText !== content}<CardNotice text="Saving the last edit…" />
				{:else if showing}<CardNotice text="Saving the last edit…" />
				{:else if lockNotice}<CardNotice text={lockNotice} attempted={true} />
				{:else if engine && !cardView?.preview && box && !box.empty && !box.isExtension && $inTeam}<DraftHint box={id} />{/if}
				{#if box?.note && !box.empty}
					<button type="button" class="note" title="Edit note" on:click={openNote}
						>{box.note}</button
					>
				{/if}
				{#if box?.isExtension}
					<div class="extensionIcon">
						<Icon name="arrowRightThroughCircle" size={extensionIconSize + 'px'} />
					</div>
				{/if}
				<!-- svelte-ignore a11y-click-events-have-key-events -->
				<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
				<!-- we can ignore accesibility because you can use keyboard inside the cell for same function -->
				<div
					class="line below"
					in:brIn
					out:brOut
					on:click={() => {
						let couldAdd = addSibling(index(), 1);
						if (couldAdd) {
							focusSibling(index(), 1);
							history.setPrevAfterFocus($focusId);
						}
					}}
					on:mousedown={preventBlur}
					role="separator"
				/>
			</div>
			{#if !isFolded && node.children.length == 0 && node.level < columnCount}
				<button
					class={`add palette-${outsidePalette}`}
					on:click={() => {
						addChild(0, 0);
						focusChild(0, 0);
					}}
					on:mousedown={preventBlur}
					in:boxButtonIn
				>
					<Icon name="add" />
				</button>
				{#if engine && box && !box.isExtension && node.level + 2 <= columnCount}
					<button
						type="button"
						class={`add skip-add palette-${palette}`}
						aria-label="Add a skipped answer"
						title="Skip a column"
						on:click={skipAnswer}
						on:mousedown={preventBlur}
						use:centerInView
					>
						<Icon name="add" />
					</button>
				{/if}
			{/if}
			{#if isFolded}
				<button
					class={`unfoldButton foldParent palette-${outsidePalette}`}
					on:click={unfold}
					on:mousedown={preventBlur}
				>
					<Fold />
				</button>
			{/if}
		</div>
	{/if}

	<ul class="children" class:isFolded>
		{#each node.children as childId, at (childId)}
			{#if engine && box == null}
				<Lazy id={asBox(childId)} eager={at < 3}>
					<svelte:self
						id={childId}
						addSibling={addChild}
						deleteSelf={deleteChild}
						focusSibling={focusChild}
						focusSiblingStrict={focusChildStrict}
						focusParent={focusSelf}
						dispatchSelfFocus={onChildFocus}
						parentIsEmpty={box?.empty ?? false}
						on:saveFocus
					/>
				</Lazy>
			{:else}
				<svelte:self
					id={childId}
					addSibling={addChild}
					deleteSelf={deleteChild}
					focusSibling={focusChild}
					focusSiblingStrict={focusChildStrict}
					focusParent={focusSelf}
					dispatchSelfFocus={onChildFocus}
					parentIsEmpty={box?.empty ?? false}
					point={ranks[at] ?? 0}
					on:saveFocus
				/>
			{/if}
		{/each}
	</ul>
</div>

{#if prepOpen}
	<dialog
		class="prep-menu"
		bind:this={prepMenu}
		aria-label="Speech prep options"
		on:close={closePrep}
	>
		<strong>{revolution ? 'This argument' : 'Speech prep'}</strong>
		{#if revolution}<small class="group">In your speech</small>{/if}
		<div class:segment={revolution}>
		<button type="button" aria-pressed={box?.prep === 'extend'} aria-label="Extend in speech" on:click={() => markPrep('extend')}
			>{box?.prep === 'extend' ? '✓ ' : ''}{revolution ? 'Extend' : 'Extend in speech'}</button
		>
		<button type="button" aria-pressed={box?.prep === 'read'} aria-label="Read in speech" on:click={() => markPrep('read')}
			>{box?.prep === 'read' ? '✓ ' : ''}{revolution ? 'Read' : 'Read in speech'}</button
		>
		<button type="button" aria-pressed={box?.prep === 'drop'} aria-label="Drop from speech" on:click={() => markPrep('drop')}
			>{box?.prep === 'drop' ? '✓ ' : ''}{revolution ? 'Drop' : 'Drop from speech'}</button
		>
		</div>
		<label>
			Note
			<textarea
				bind:this={noteArea}
				bind:value={noteDraft}
				rows="3"
				maxlength="1000"
				placeholder="Pinned to this argument. Your partner sees it, it's never read in a speech."
				on:keydown={(e) => e.key !== 'Escape' && e.stopPropagation()}
			/>
		</label>
		{#if engine}
			{#if revolution && (node.level < columnCount || node.level + 2 <= columnCount)}<small
					class="group">Answers</small
				>{/if}
			{#if node.level + 2 <= columnCount}<button type="button" on:click={skipAnswer}
					>Answer two columns over</button
				>{/if}
			{#if node.level < columnCount}<button
					type="button"
					aria-pressed={box?.numbered}
					on:click={numberAnswers}>{box?.numbered ? '✓ ' : ''}Number the answers</button
				>{/if}
		{/if}
		{#if revolution && content?.trim()}
			{#if $partners.some((p) => p.id && $cardBox.here.includes(p.id))}<small class="group">Partner</small>{/if}
			{#each $partners.filter((p) => p.id && $cardBox.here.includes(p.id)) as p (p.id)}
				<button type="button" on:click={() => sendBox(p.id ?? '')}>Send to {p.name}</button>
			{/each}
			{@const where = standing(`a:${String(id)}`, new Map($partners.map((p) => [p.id ?? '', p.name])), $cardBox.sent)}
			{#if where}<small role="status">{where}</small>{/if}
		{/if}
		{#if AI}<button type="button" on:click={requestResponses}>Generate analytics</button>{/if}
		<button type="button" on:click={() => prepMenu.close()}>Done</button>
	</dialog>
{/if}

<style>
	.point {
		position: absolute;
		left: var(--padding-small);
		top: var(--padding);
		line-height: 1.5em;
		font-size: 0.75em;
		font-weight: var(--font-weight-bold);
		color: var(--this-text-weak);
		pointer-events: none;
	}
	.text.pointed {
		padding-left: calc(var(--padding) + 1.4em);
	}
	.text.hasPrep {
		padding-right: 30px;
	}
	.note {
		display: block;
		width: calc(100% - var(--padding) * 2);
		margin: 0 var(--padding) 4px;
		padding: 2px 8px;
		position: relative;
		z-index: 2;
		border: 0;
		border-left: 3px solid var(--text-accent);
		border-radius: 3px;
		background: var(--background-indent);
		color: var(--text-weak);
		font: inherit;
		font-size: 0.85em;
		text-align: left;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.prep-menu label {
		display: block;
		font-size: 0.85rem;
		margin-top: 8px;
	}
	.prep-menu textarea {
		display: block;
		width: 100%;
		max-width: 260px;
		box-sizing: border-box;
		margin-top: 4px;
		padding: 8px;
		border: 1px solid var(--background-active);
		border-radius: 6px;
		background: var(--background-indent);
		color: inherit;
		font: inherit;
		font-size: 16px;
		resize: vertical;
	}
	.prep-button {
		position: absolute;
		top: 1px;
		right: 1px;
		width: 32px;
		height: 32px;
		font-size: 1.35rem;
		line-height: 1;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 5px;
		background: transparent;
		color: var(--this-text);
		cursor: pointer;
	}
	.prep-button:hover,
	.prep-button:focus-visible,
	.prep-button.marked {
		border-color: currentColor;
	}
	/* marked to be read: a solid edge and a filled R */
	.text.toRead {
		box-shadow: inset 4px 0 0 var(--this-text, var(--text));
		background: color-mix(in srgb, var(--this-text, var(--text)) 16%, transparent);
	}
	.toRead .prep-button {
		background: var(--brand, #7340bf);
		border-color: transparent;
		color: #fff;
		font-weight: 800;
	}
	/* on a touch screen, holding a box you aren't typing in selects nothing */
	@media (pointer: coarse) {
		.text:not(:focus-within),
		.text:not(:focus-within) :global(textarea),
		.text.holdable {
			-webkit-touch-callout: none;
			-webkit-user-select: none;
			user-select: none;
		}
		/* the finger never reaches the words' own field, so no copy bubble; taps are passed on */
		.text.holdable :global(textarea) {
			pointer-events: none;
		}
	}
	.prep-menu {
		color: var(--text);
		background: var(--background);
		border: 1px solid var(--background-active);
		border-radius: 12px;
		min-width: 215px;
	}
	.prep-menu .group {
		display: block;
		margin: 8px 0 4px;
		font-size: 0.75rem;
		opacity: 0.7;
	}
	.prep-menu .segment {
		display: flex;
		gap: 4px;
	}
	.prep-menu .segment button {
		flex: 1;
		text-align: center;
		white-space: nowrap;
	}
	.prep-menu::backdrop {
		background: #12132a55;
	}
	.prep-menu strong {
		display: block;
		margin-bottom: 8px;
	}
	.prep-menu button {
		display: block;
		text-align: left;
		width: 100%;
		color: inherit;
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 6px;
		padding: 7px 10px;
		margin: 5px 0;
		cursor: pointer;
	}
	.prep-menu button:hover,
	.prep-menu button[aria-pressed='true'] {
		border-color: var(--text-accent);
	}

	.top {
		display: grid;
		grid-template-areas: 'a b';
		grid-template-rows: min-content;
		width: max-content;
		height: auto;
		overflow: visible;
		align-items: start;
	}

	.content {
		width: var(--column-width);
		height: min-content;
		flex-direction: row;
		display: flex;
		grid-area: a;
		background: var(--this-background);
		transition: background var(--transition-speed);
		position: relative;
		border-radius: var(--border-radius-small);
		color: var(--this-text);
	}

	.empty > .content {
		pointer-events: none;
		height: 10px;
		opacity: 0;
	}
	.text {
		padding: var(--padding);
		position: relative;
		z-index: 2;
	}
	.text.crossed {
		text-decoration: line-through;
		color: var(--this-text-weak);
	}
	.text.bold {
		font-weight: var(--font-weight-bold);
	}

	.extensionIcon {
		transform: translateY(calc(-100% - var(--padding)));
		position: absolute;
		width: 100%;
		z-index: 1;
	}

	.childFocus > .content,
	.activeMouse .content:hover {
		background: var(--this-background-indent);
	}
	:is(.focus, .activeMouse.focus) > .content {
		background: var(--this-background-active);
	}
	.content.left {
		border-radius: var(--border-radius-small) 0 var(--border-radius-small)
			var(--border-radius-small);
	}
	.content.right {
		border-radius: 0 var(--border-radius-small) var(--border-radius-small)
			var(--border-radius-small);
	}
	.content.left.right {
		border-radius: 0 0 var(--border-radius-small) var(--border-radius-small);
	}
	.childless .content {
		width: max-content;
	}
	.root.content {
		display: none;
	}
	.line {
		z-index: -1;
	}
	.line {
		content: '';
		display: block;
		background-color: var(--this-background-indent);
		height: var(--line-width);
		margin-left: var(--padding);
		width: calc(var(--column-width) - var(--padding) * 2);
		border-radius: var(--border-radius-small);
		margin-top: calc(-0.5 * var(--line-width));
		position: absolute;
		transition: width var(--transition-speed), margin var(--transition-speed),
			background var(--transition-speed);
	}
	.line.below {
		margin-top: calc(-0.5 * var(--line-width));
	}
	.line.left {
		width: calc(var(--column-width) - var(--padding));
		border-radius: 3px 0 0 3px;
	}
	.line.right {
		width: calc(var(--column-width) - var(--padding));
		margin-left: 0;
		border-radius: 0 3px 3px 0;
	}
	.line.left.right,
	.activeMouse .line:hover {
		width: calc(var(--column-width));
		border-radius: 0;
		margin-left: 0;
	}
	.childFocus > .content > .barcontainer > .line,
	.activeMouse .content:hover > .barcontainer > .line {
		z-index: 2;

		background-color: var(--this-color-fade);
	}
	:is(.focus, .focus.activeMouse) > .content > .barcontainer > .line {
		z-index: 3;
		background-color: var(--this-color);
	}

	.barcontainer {
		width: var(--column-width);
	}
	.children {
		grid-area: b;
		width: max-content;
		padding: 0;
		margin: 0;
	}
	.children.isFolded {
		height: 0;
		overflow: hidden;
	}
	.add,
	.unfoldButton {
		opacity: 0;
		transition: background var(--transition-speed);
		border: none;
		display: block;
		position: absolute;
		transform: translateX(var(--column-width));
		border-radius: var(--border-radius);
		padding: var(--padding);
		margin: var(--padding-small) var(--padding) 0 var(--padding);
		width: calc(var(--next-width, var(--column-width)) - var(--padding) * 2);
		background-color: var(--this-background);
		box-sizing: border-box;
		height: calc(1em + var(--padding) * 2);
		color: var(--this-text);
	}

	.skip-add {
		transform: translateX(calc(var(--column-width) + var(--next-width)));
		width: calc(var(--skip-width) - var(--padding) * 2);
	}
	.skip-add:focus-visible {
		opacity: 1;
	}
	/* the + always sits in the middle of its slot */
	.add {
		text-align: center;
	}
	.add > :global(svg) {
		display: block;
		margin: 0 auto;
	}
	/* a finger on the sliver of the third column still counts */
	@media (max-width: 700px) {
		.skip-add::after {
			content: '';
			position: absolute;
			inset: -3px 0 -3px -6px;
		}
	}

	.unfoldButton {
		opacity: 1;
		width: calc(var(--button-size) + var(--padding) * 2);
		height: calc(100% - var(--padding));
		margin: 0;
		margin-top: var(--padding-small);
		padding: 0 var(--padding);
		border-radius: 0 var(--border-radius) var(--border-radius) 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
	}
	.focus > .content > .add,
	.focus > .content > .unfoldButton,
	.activeMouse .add:hover,
	.activeMouse .unfoldButton:hover {
		opacity: 1;
	}
	/* with a mouse, pointing at a card shows where its answer goes */
	.activeMouse .content:hover > .add:not(:hover) {
		opacity: 0.6;
	}

	.activeMouse .add:hover,
	.activeMouse .unfoldButton:hover {
		background-color: var(--this-background-indent);
	}
	.add:active,
	.activeMouse .add:active,
	.unfoldButton:active,
	.activeMouse .unfoldButton:active {
		background-color: var(--this-background-active);
	}
	.content.missed {
		box-shadow: inset -3px 0 0 var(--missed, #e5484d);
	}
	.content.picked {
		outline: 2px solid var(--brand);
		outline-offset: -2px;
		background: var(--this-background-active);
	}
</style>
