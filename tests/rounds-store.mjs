// Checks the room store's retry and expiry logic. Netlify's local Blobs emulator
// does not make conditional writes atomic (the hosted service documents that it
// does), so this wraps the emulator to handle one write at a time.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { createRoom, readRoom, sweepRooms, updateRoom } from '../src/lib/server/rounds.ts';

const directory = await mkdtemp(join(tmpdir(), 'rounds-'));
const put = BlobsServer.prototype.put;
let queue = Promise.resolve();
BlobsServer.prototype.put = function (req) {
	const next = queue.then(() => put.call(this, req));
	queue = next.catch(() => {});
	return next;
};
const server = new BlobsServer({ directory, token: 'test' });
const { port } = await server.start();
const url = `http://localhost:${port}`;
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(
	JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: 'test', token: 'test' })
).toString('base64');
try {
	const key = 'A'.repeat(20);
	const room = { expires: Date.now() + 60_000, teamCode: 't', docs: [], members: {} };
	assert.ok(await createRoom(key, room));
	assert.equal(await createRoom(key, room), null);
	await Promise.all(
		Array.from({ length: 16 }, (_, i) =>
			updateRoom(key, (r) => r.docs.push({ id: String(i), author: 'a', name: 'n', text: 'x' }))
		)
	);
	assert.equal(new Set((await readRoom(key)).room.docs.map((d) => d.id)).size, 16);
	await createRoom('B'.repeat(20), { ...room, expires: Date.now() - 1 });
	assert.equal(await sweepRooms(), 1);
	assert.equal(await readRoom('B'.repeat(20)), null);
	await assert.rejects(updateRoom('B'.repeat(20), () => {}), /not found/);
	console.log('room store: ok');
} finally {
	await server.stop();
	await rm(directory, { recursive: true, force: true });
}
