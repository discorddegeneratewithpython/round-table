import { base } from '$app/paths';
import { betaStorage } from '$lib/beta/storage';

// Runs before any screen's code, so /beta never touches the main site's saves.
export async function init() {
	if (base === '/beta') await betaStorage();
}
