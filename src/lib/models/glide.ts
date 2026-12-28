// Glides argument boxes from their old spot to their new one when the layout
// shifts. Positions come from offsetTop, which ignores running transforms.
import { settings } from './settings';
import { quiet } from '$lib/beta/engine';

export function glide(container: HTMLElement) {
	const last = new WeakMap<HTMLElement, number>();
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

	function top(el: HTMLElement) {
		let y = 0;
		for (
			let e: HTMLElement | null = el;
			e && e !== container;
			e = e.offsetParent as HTMLElement | null
		)
			y += e.offsetTop;
		return y;
	}
	function measure() {
		const duration = settings.data.transitionSpeed.value as number;
		const moved: [HTMLElement, number][] = [];
		for (const el of container.querySelectorAll<HTMLElement>('.box:not(.empty) > .content')) {
			const now = top(el);
			const before = last.get(el);
			last.set(el, now);
			if (before !== undefined && Math.abs(before - now) > 1) moved.push([el, before - now]);
		}
		if (!duration || reduce.matches || performance.now() < quiet.until) return;
		for (const [el, delta] of moved)
			el.animate([{ translate: `0 ${delta}px` }, { translate: '0 0' }], {
				duration,
				easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
			});
	}
	// Once per frame: opening a big flow changes the page thousands of times, and
	// measuring every box after each change froze it.
	let queued = 0;
	const observer = new MutationObserver(() => {
		queued ||= requestAnimationFrame(() => {
			queued = 0;
			measure();
		});
	});
	observer.observe(container, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: ['style', 'class']
	});
	measure();
	return {
		destroy: () => {
			observer.disconnect();
			cancelAnimationFrame(queued);
		}
	};
}
