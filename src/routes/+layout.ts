import { openStorage } from '$lib/models/desktop';
import { refreshLibrary } from '$lib/models/library';
import { refreshSaved } from '$lib/models/autoSave';

export const ssr = false;
export const prerender = true;

// Nothing is drawn until the desktop app has its saved work back.
export async function load() {
	if (typeof window === 'undefined') return;
	await openStorage();
	refreshSaved();
	refreshLibrary();
}
