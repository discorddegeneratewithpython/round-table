// Press and hold to mark something to be read. A tap, a scroll or a drag is
// none of this: any movement, or the browser taking the finger to scroll, ends it.
type Hold = {
	/** Asked as the press lands: false leaves it alone (a mouse in a box being typed in, say). */
	can: (touch: boolean) => boolean;
	run: () => void;
};

export function hold(node: HTMLElement, options: Hold) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let x = 0;
	let y = 0;
	let touch = false;

	const stop = () => {
		clearTimeout(timer);
		window.removeEventListener('pointermove', moved);
		window.removeEventListener('pointerup', stop);
		window.removeEventListener('pointercancel', stop);
		window.removeEventListener('scroll', stop, true);
	};
	const moved = (e: PointerEvent) => {
		if (Math.hypot(e.clientX - x, e.clientY - y) > 8) stop();
	};
	// letting go after a hold isn't also a tap: no click, no focus, no keyboard
	function swallow() {
		const eat = (e: Event) => {
			e.preventDefault();
			e.stopPropagation();
		};
		const over = () => {
			window.removeEventListener('pointerup', over, true);
			window.removeEventListener('pointercancel', over, true);
			setTimeout(() => {
				window.removeEventListener('click', eat, true);
				window.removeEventListener('touchend', eat, true);
			}, 100);
		};
		window.addEventListener('click', eat, true);
		window.addEventListener('touchend', eat, { capture: true, passive: false });
		window.addEventListener('pointerup', over, true);
		window.addEventListener('pointercancel', over, true);
	}
	function down(e: PointerEvent) {
		touch = e.pointerType !== 'mouse';
		stop();
		if (!e.isPrimary || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
		const button = (e.target as Element).closest('button');
		if ((button && node.contains(button)) || !options.can(touch)) return;
		x = e.clientX;
		y = e.clientY;
		window.addEventListener('pointermove', moved);
		window.addEventListener('pointerup', stop);
		window.addEventListener('pointercancel', stop);
		window.addEventListener('scroll', stop, true);
		timer = setTimeout(() => {
			stop();
			swallow();
			options.run();
			navigator.vibrate?.(10);
			// a mouse focuses on the way down
			if (node.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
		}, 500);
	}
	// some phones offer a menu for a long press; a mouse's right click keeps it
	function menu(e: Event) {
		if (!touch) return;
		e.preventDefault();
		e.stopImmediatePropagation();
	}
	node.addEventListener('pointerdown', down);
	node.addEventListener('contextmenu', menu, true);
	return {
		update: (next: Hold) => (options = next),
		destroy() {
			stop();
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('contextmenu', menu, true);
		}
	};
}

/**
 * On a touch screen a box with words in it doesn't take the finger itself, or a long
 * press brings up the phone's copy bubble. So a tap is passed on here: focus the box
 * and put the cursor where the finger was.
 */
export function tapInto(field: HTMLTextAreaElement, x: number, y: number) {
	const style = getComputedStyle(field);
	const twin = document.createElement('div');
	for (const name of ['font', 'letter-spacing', 'line-height', 'padding', 'text-align', 'overflow-wrap', 'white-space'])
		twin.style.setProperty(name, style.getPropertyValue(name));
	const at = field.getBoundingClientRect();
	Object.assign(twin.style, {
		position: 'fixed',
		left: `${at.left}px`,
		top: `${at.top}px`,
		width: `${at.width}px`,
		height: `${at.height}px`,
		boxSizing: 'border-box',
		whiteSpace: 'pre-wrap',
		color: 'transparent',
		zIndex: '2147483647',
		userSelect: 'text',
		webkitUserSelect: 'text'
	});
	twin.textContent = field.value;
	document.body.appendChild(twin);
	const range = document.caretRangeFromPoint?.(x, y);
	const spot = range && range.startContainer.parentNode === twin ? range.startOffset : field.value.length;
	twin.remove();
	field.focus();
	field.setSelectionRange(spot, spot);
}
