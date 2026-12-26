// Round storage on Netlify Blobs. One blob per room, so every change to a room
// is a single conditional write that cannot silently overwrite another one.
import { getStore } from '@netlify/blobs';

export type Doc = { id: string; author: string; name: string; text: string };
export type Member = { name: string; team: boolean; flow: unknown; updated: number };
export type Room = {
	expires: number;
	teamCode: string;
	docs: Doc[];
	members: Record<string, Member>;
};

export const rounds = () => getStore({ name: 'rounds', consistency: 'strong' });

export async function readRoom(key: string) {
	if (!/^[0-9A-F]{20}$/.test(key)) return null;
	const entry = await rounds().getWithMetadata(key, { type: 'json' });
	if (!entry?.etag) return null;
	const room = entry.data as Room;
	if (room.expires <= Date.now()) {
		await rounds().delete(key);
		return null;
	}
	return { room, etag: entry.etag };
}

export async function createRoom(key: string, room: Room) {
	const result = await rounds().setJSON(key, room, { onlyIfNew: true });
	return result.modified ? result.etag ?? '' : null;
}

export class RoomError extends Error {
	status: number;
	constructor(message: string, status = 400) {
		super(message);
		this.status = status;
	}
}

// `change` edits the room in place and may throw RoomError. It runs again on a
// fresh copy whenever someone else wrote first.
export async function updateRoom(key: string, change: (room: Room) => void) {
	for (let attempt = 0; attempt < 25; attempt++) {
		const found = await readRoom(key);
		if (!found) throw new RoomError('Room not found or expired.', 410);
		change(found.room);
		const result = await rounds().setJSON(key, found.room, { onlyIfMatch: found.etag });
		if (result.modified) return { room: found.room, etag: result.etag ?? '' };
		const wait = Math.random() * Math.min(40 * (attempt + 1), 400);
		await new Promise((resolve) => setTimeout(resolve, wait));
	}
	throw new RoomError('The room is busy. Try again.', 503);
}

export async function sweepRooms() {
	const { blobs } = await rounds().list();
	let remaining = 0;
	for (const { key } of blobs) if (await readRoom(key)) remaining++;
	return remaining;
}
