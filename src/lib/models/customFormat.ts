// Your own column layout. Kept as the text you typed; the format is worked out from it.
export type CustomFormat = { aff: string; neg: string; times: string; prep: string };

const KEY = 'custom-format';
// 12 columns is inside what a shared room accepts.
const MAX_COLUMNS = 12;
const DEFAULT: CustomFormat = { aff: 'AC, NC, AR, NR', neg: '', times: '', prep: '3' };

export function readFormat(): CustomFormat {
	try {
		return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
	} catch {
		return { ...DEFAULT };
	}
}

export const writeFormat = (format: CustomFormat) =>
	localStorage.setItem(KEY, JSON.stringify(format));

const list = (text: string) =>
	text
		.split(/[,\n]/)
		.map((part) => part.trim())
		.filter(Boolean);

export function columnsOf(format: CustomFormat): { aff: string[]; neg: string[] } {
	const cut = (text: string) =>
		list(text)
			.slice(0, MAX_COLUMNS)
			.map((name) => name.slice(0, 16));
	const typed = cut(format.aff);
	const aff = typed.length ? typed : cut(DEFAULT.aff);
	const own = cut(format.neg);
	// left blank, neg starts one speech later
	return { aff, neg: own.length ? own : aff.length > 1 ? aff.slice(1) : aff };
}

// "1AC 6, CX 3" or, left blank, four minutes for every column
export function speechesOf(format: CustomFormat) {
	const typed = list(format.times).slice(0, 30);
	const speeches = typed.length ? typed : columnsOf(format).aff;
	return speeches.map((entry, i) => {
		const match = entry.match(/^(.*?)\s+(\d+(?:\.\d+)?)\s*(?:m|min)?$/i);
		const minutes = match ? Math.min(Number(match[2]), 60) : 4;
		return {
			name: (match ? match[1] : entry).slice(0, 16),
			time: (minutes || 4) * 60_000,
			secondary: i % 2 === 1
		};
	});
}
