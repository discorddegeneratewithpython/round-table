import { writable } from 'svelte/store';

export const presenting = writable(false);

// Full screen where the browser allows it; the clean layout works either way.
export function present(on: boolean) {
	presenting.set(on);
	if (on) void document.documentElement.requestFullscreen?.().catch(() => {});
	else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
	setTimeout(() => window.dispatchEvent(new Event('rt-reflow')), 100);
}
