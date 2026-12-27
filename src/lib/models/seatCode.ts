// The word that opens the 13th chair, kept as a SHA-256 so it isn't sitting in the
// source. Not a lock: nothing behind it is private. To change it, replace the hash:
//   printf 'newword' | sha256sum
// (lowercase, no spaces)
const SEAT_HASH = 'b7d582aab6233c1b1ee8a8e49e7b2e0b8af23557abeb1b16401cd703a5fd636d';

export async function opensTheChair(typed: string) {
	const word = new TextEncoder().encode(typed.toLowerCase().replace(/\s/g, ''));
	const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', word));
	return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') === SEAT_HASH;
}
