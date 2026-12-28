// Runs on every page: takes away the habits that give a web page away.
(() => {
  if (window.top !== window) return;
  // tells the site it may use the disk instead of a browser's limits
  window.__ROUND_TABLE_DESKTOP__ = true;
  const editable = (el) => el instanceof Element && el.closest('input, textarea, [contenteditable="true"]');

  const style = () => {
    const css = document.createElement('style');
    css.textContent = `
      html, body { overscroll-behavior: none; }
      button, label, h1, h2, h3, nav, summary, .sidebar, .library, .box-control, .speech-header {
        user-select: none; -webkit-user-select: none; cursor: default;
      }
      input, textarea, [contenteditable="true"] { user-select: text; -webkit-user-select: text; cursor: text; }
      img, a, svg { -webkit-user-drag: none; }
    `;
    document.head.appendChild(css);
  };
  if (document.head) style();
  else document.addEventListener('DOMContentLoaded', style);

  // The browser's right-click menu only makes sense inside a text box.
  window.addEventListener('contextmenu', (e) => { if (!editable(e.target)) e.preventDefault(); });

  // No reload, print, find bar or back navigation.
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    // On a Mac, Ctrl+F and Ctrl+P move the cursor in a text box, so only the Command key counts there.
    const mod = navigator.platform.startsWith('Mac') ? e.metaKey : e.ctrlKey;
    if (k === 'f5' || k === 'f3' || k === 'f7' || (mod && ['r', 'p', 'f', 'g', 'j', 'u'].includes(k)) ||
        (e.altKey && (k === 'arrowleft' || k === 'arrowright'))) e.preventDefault();
  });

  // Downloads ask where to save with the Windows Save dialog.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.hasAttribute('download') || !window.showSaveFilePicker || !/^(blob|data):/.test(this.href))
      return click.call(this);
    const href = this.href;
    const name = this.download || 'round-table.txt';
    const data = fetch(href).then((r) => r.blob());
    const fallback = async () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await data);
      a.download = name;
      click.call(a);
    };
    window.showSaveFilePicker({ suggestedName: name }).then(
      async (file) => {
        const out = await file.createWritable();
        await out.write(await data);
        await out.close();
      },
      (err) => { if (err.name !== 'AbortError') fallback(); }
    ).catch(fallback);
  };
})();
