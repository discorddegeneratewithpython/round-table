import type { Config } from '@netlify/functions';
import { sweepRooms } from '../../src/lib/server/rounds';

// Deletes expired rooms that nobody has asked for again.
export default async () => {
	await sweepRooms();
};

export const config: Config = { schedule: '@hourly' };
