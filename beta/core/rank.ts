// Order keys: a new item gets a string between its neighbours, so inserting never renumbers.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

/** A key that sorts after `a` and before `b`. Empty `a` is the start, undefined `b` the end. */
export function between(a = '', b?: string): string {
	if (b !== undefined && a >= b) throw new Error('rank: a must sort before b');
	let out = '';
	let bounded = b !== undefined;
	for (let i = 0; ; i++) {
		const low = i < a.length ? DIGITS.indexOf(a[i]) : 0;
		const high = bounded && i < b!.length ? DIGITS.indexOf(b![i]) : BASE;
		if (high - low > 1) return out + DIGITS[(low + high) >> 1];
		out += DIGITS[low];
		// once a digit is below b's, nothing after it can reach b
		if (low < high) bounded = false;
	}
}
