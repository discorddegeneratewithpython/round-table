// The little timer window. Chrome and Edge can float it above every other app
// (Document Picture-in-Picture). Elsewhere it is an ordinary small window.
type Pip = { requestWindow(o: { width: number; height: number }): Promise<Window> };
export type Clock = { key: string; label: string; time: string; running: boolean };

export const floats = () =>
	Boolean((window as unknown as { documentPictureInPicture?: Pip }).documentPictureInPicture);

export async function openTimerWindow(press: (key: string) => void, onClose: () => void) {
	let win: Window | null = null;
	if (floats()) {
		const pip = (window as unknown as { documentPictureInPicture: Pip }).documentPictureInPicture;
		win = await pip.requestWindow({ width: 280, height: 220 }).catch(() => null);
	}
	win ??= window.open('', 'rt-timer', 'popup,width=300,height=240');
	if (!win) return null;
	const doc = win.document;
	doc.title = 'Round Table timer';
	doc.body.innerHTML = '';
	const style = doc.createElement('style');
	style.textContent = `body{margin:0;padding:10px;background:#0e1016;color:#e8e8f0;font:14px system-ui,sans-serif}
button{font:inherit;color:inherit;background:#1c1e29;border:1px solid #33354a;border-radius:8px;cursor:pointer}
.row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;margin-bottom:6px;text-align:left}
.row span:nth-child(2){flex:1;text-align:right;font-size:26px;font-variant-numeric:tabular-nums}
.row.running{border-color:#9a6ae0;background:#2b1f45}.next{width:100%;padding:6px}`;
	doc.head.append(style);
	const list = doc.createElement('div');
	const next = doc.createElement('button');
	next.className = 'next';
	next.textContent = 'Next speech';
	next.onclick = () => press('next');
	doc.body.append(list, next);
	win.addEventListener('pagehide', onClose);

	const rows = new Map<string, HTMLButtonElement>();
	return {
		update(clocks: Clock[]) {
			for (const clock of clocks) {
				let row = rows.get(clock.key);
				if (!row) {
					row = doc.createElement('button');
					row.append(doc.createElement('span'), doc.createElement('span'));
					row.onclick = () => press(clock.key);
					list.append(row);
					rows.set(clock.key, row);
				}
				row.className = clock.running ? 'row running' : 'row';
				row.children[0].textContent = `${clock.running ? '❚❚' : '▶'} ${clock.label}`;
				row.children[1].textContent = clock.time;
			}
		},
		close: () => win?.close()
	};
}
