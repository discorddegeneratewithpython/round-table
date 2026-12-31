import { base } from '$app/paths';
import { betaStorage } from '$lib/beta/storage';
import { early, revolution } from '$lib/beta/track';

// Runs before any screen's code, so an early track never touches the main site's saves.
export async function init() {
	if (early) await betaStorage(revolution ? 'rev' : 'beta');
}
