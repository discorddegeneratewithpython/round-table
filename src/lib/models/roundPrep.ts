import type { BoxId, Nodes } from './node';

export type Note = { tab: string; speech: string; text: string; prep?: 'extend' | 'read' | 'drop'; gap: boolean; depth: number };
export function summarize(nodes: Nodes): Note[] {
	const notes: Note[] = [];
	for (const id of nodes.root.children) {
		const flow = nodes[id];
		if (!flow) continue;
		const tab = flow.value.content.trim() || (flow.value.invert ? 'Neg' : 'Aff');
		const seen = new Set<BoxId>();
		function visit(id: BoxId) {
			if (seen.has(id) || notes.length >= 800) return;
			seen.add(id);
			const box = nodes[id];
			if (!box) return;
			const text = box.value.content.trim();
			if (text && !box.value.empty && !box.value.isExtension) notes.push({
				tab, speech: flow?.value.columns[box.level - 1] ?? '', text,
				prep: box.value.prep ?? (box.value.crossed ? 'drop' : undefined),
				gap: box.level < (flow?.value.columns.length ?? 0) && !box.children.some((child) => Boolean(nodes[child]?.value.content.trim() || (nodes[child]?.value.isExtension && nodes[child]?.children.some((grandchild) => nodes[grandchild]?.value.content.trim())))),
				depth: box.level
			});
			for (const child of box.children) visit(child);
		}
		for (const child of flow.children) visit(child);
	}
	return notes;
}

export function splitBlocks(input: string) {
	return input.replace(/\r/g, '').trim().split(/\n[ \t]*\n+|\n[ \t]*-{3,}[ \t]*\n/).map(x => x.trim()).filter(Boolean);
}

export function makeOutline(notes: Note[], blocks: string[], selected: Set<number>) {
	const sections = ['SPEECH DRAFT | review before reading'];
	for (const tab of new Set(notes.map(n => n.tab))) {
		const entries = notes.filter(n => n.tab === tab && (n.prep === 'read' || n.prep === 'extend'));
		if (entries.length) sections.push(`${tab.toUpperCase()}\n${entries.map(n => `• ${n.prep === 'extend' ? 'Extend' : 'Read'} (${n.speech}): ${n.text}`).join('\n')}`);
	}
	const chosen = blocks.filter((_, i) => selected.has(i));
	if (chosen.length) sections.push('READ SELECTED BLOCKS\n' + chosen.join('\n\n'));
	return sections.length < 2 ? '' : sections.join('\n\n');
}

export const SPEECH_FILE = /\.(pdf|docx|txt|md)$/i;

// A browser remembers a failed download of code until the page is reloaded.
export class NeedsReload extends Error {}
function noReader(): never {
	throw new NeedsReload("Couldn't load the file reader, probably bad signal. Reload the page and try again. Your flow and seat stay.");
}
// Fetched as soon as someone sits down, while the signal is known to work.
export function warmReaders() {
	void import('./pdfText').catch(() => {});
	void import('mammoth').catch(() => {});
}

// Block files never leave the device, so they can be far bigger than a speech.
export const BLOCK_LIMITS = { bytes: 40_000_000, chars: 2_000_000 };

export async function documentText(file: File, limit = { bytes: 10_000_000, chars: 250_000 }) {
	if (!SPEECH_FILE.test(file.name)) throw new Error('Use a PDF, .docx, .txt or .md file.');
	// Only the text is uploaded, so PDFs and Word files can be large.
	if (/\.(pdf|docx)$/i.test(file.name)) {
		if (file.size > limit.bytes)
			throw new Error(
				`That file is ${(file.size / 1e6).toFixed(1)} MB. The limit here is ${limit.bytes / 1e6} MB.` +
					(limit.bytes < BLOCK_LIMITS.bytes ? ' For a block file, use Upload a block file under Speech builder.' : '')
			);
	} else if (file.size > 1_500_000) throw new Error('Choose a file under 1.5 MB.');
	if (/\.pdf$/i.test(file.name)) {
		const { pdfText } = await import('./pdfText').catch(noReader);
		return pdfText(await file.arrayBuffer(), limit.chars);
	}
	if (/\.docx$/i.test(file.name)) {
		const mammoth = await import('mammoth').catch(noReader);
		const result = await mammoth
			.extractRawText({ arrayBuffer: await file.arrayBuffer() })
			.catch(() => {
				throw new Error("Couldn't read that .docx. Save it again, or paste the text instead.");
			});
		return result.value.trim();
	}
	return (await file.text()).trim();
}

export async function askPrep(task: 'preflow' | 'analytics' | 'speech', text: string, access: string) {
	const res = await fetch('/api/debate-ai', { method: 'POST', headers: { 'content-type': 'application/json', 'x-debate-access': access }, body: JSON.stringify({ task, text }), signal: AbortSignal.timeout(32_000) });
	const data = await res.json();
	if (!res.ok || typeof data.text !== 'string') throw new Error(data.error || 'The AI request failed.');
	return data.text as string;
}
