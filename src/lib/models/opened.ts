// When each saved flow was last opened, for sorting the drive.
const KEY = 'rt-opened';

export function readOpened(): Record<string, number> {
	try {
		return JSON.parse(localStorage.getItem(KEY) || '{}');
	} catch {
		return {};
	}
}

export function markOpened(key: string) {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...readOpened(), [key]: Date.now() }));
	} catch {
		// a full browser only forgets the order
	}
}
