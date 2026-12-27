// The legacy build also runs on older iPhones.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export async function pdfText(data: ArrayBuffer, maxChars = 100_000) {
	const task = getDocument({ data: new Uint8Array(data), isEvalSupported: false });
	try {
		const pdf = await task.promise;
		let text = '';
		// Far past the share limit is enough to report "too long".
		for (let n = 1; n <= pdf.numPages && text.length < maxChars; n++) {
			const page = await pdf.getPage(n);
			// Read with a reader: Safari can't loop over a stream with for await.
			const reader = page.streamTextContent().getReader();
			let lastY: number | undefined;
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				for (const item of value.items) {
					if (!('str' in item)) continue;
					const y = item.transform[5];
					// A bigger jump than one line starts a new paragraph.
					if (item.str.trim()) {
						if (lastY !== undefined && lastY - y > item.height * 1.7 && !text.endsWith('\n\n'))
							text += '\n';
						lastY = y;
					}
					text += item.str + (item.hasEOL ? '\n' : '');
				}
			}
			text = text.trimEnd() + '\n\n';
		}
		text = text
			.replace(/[ \t]+\n/g, '\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
		if (!text)
			throw new Error(
				"No text in that PDF. Scans and photos don't work, so export it from your doc or paste the text."
			);
		return text;
	} catch (e) {
		if (e instanceof Error && e.message.startsWith('No text')) throw e;
		if (e instanceof Error && e.name === 'PasswordException')
			throw new Error('That PDF has a password. Save a copy without one.');
		throw new Error("Couldn't read that PDF. Save it again, or paste the text instead.");
	} finally {
		await task.destroy();
	}
}
