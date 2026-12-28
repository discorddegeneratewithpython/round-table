import { writable } from 'svelte/store';

// The notes page a team shares in a round. `base` is the last copy the room confirmed.
// It stays on this device after the round closes, until another round replaces it.
export type TeamNotes = { code: string; text: string; base: string; live: boolean };
export const MAX_TEAM_NOTES = 20_000;
const KEY = 'team-notes';

function saved(): TeamNotes {
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) || 'null');
		if (typeof kept?.text === 'string') return { ...kept, live: false };
	} catch {
		/* none yet, or no storage */
	}
	return { code: '', text: '', base: '', live: false };
}

export const teamNotes = writable<TeamNotes>(saved());

teamNotes.subscribe(({ code, text, base }) => {
	try {
		if (code) localStorage.setItem(KEY, JSON.stringify({ code, text, base }));
	} catch {
		/* a full browser keeps the copy on screen */
	}
});
