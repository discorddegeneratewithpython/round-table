// Where partners are typing right now, and whether the room is reachable.
// The marker is one generated style rule per partner, so no box has to watch anything.
import { writable } from 'svelte/store';

export type Peer = { id: string; name: string; at: string };
export const peers = writable<Peer[]>([]);
export const lost = writable(false);

// The box my cursor is in, mine or a partner's.
export function myPlace() {
	if (document.hidden) return '';
	const box = document.activeElement?.closest<HTMLElement>('[data-box]');
	return box?.dataset.box ?? '';
}

// Every character is written as a CSS escape, so a name can't break out of the string.
const quoted = (s: string) => `"${[...s].map((c) => `\\${c.codePointAt(0)?.toString(16)} `).join('')}"`;

if (typeof document !== 'undefined') {
	let style: HTMLStyleElement | undefined;
	peers.subscribe((list) => {
		const css = list
			.filter((p) => /^[\w-]{1,64}$/.test(p.at))
			.map((p) => {
				const box = `[data-box="${p.at}"]:not([data-edit-locked])`;
				return `${box}{position:relative;outline:2px dashed var(--table-text);outline-offset:-2px}
${box}::after{content:${quoted(p.name.slice(0, 12))};position:absolute;top:-7px;right:4px;z-index:3;padding:0 6px;border-radius:6px;background:var(--brand);color:#fff;font-size:11px;line-height:15px;pointer-events:none}`;
			})
			.join('\n');
		if (!css && !style) return;
		style ??= document.head.appendChild(document.createElement('style'));
		if (style.textContent !== css) style.textContent = css;
	});
}
