import { chromium } from '@playwright/test';
const BG = '#0e1016';
const chairs = [0,45,90,135,180,225,270,315].map(a=>`<rect x="-15" y="-49" width="30" height="12" rx="6" fill="#a47be0" transform="rotate(${a})"/>`).join('');
const logo = `${chairs}<circle r="32" fill="#8552d1"/><path d="M0 0L0-32A32 32 0 0 1 22.6-22.6ZM0 0L32 0A32 32 0 0 1 22.6 22.6ZM0 0L0 32A32 32 0 0 1-22.6 22.6ZM0 0L-32 0A32 32 0 0 1-22.6-22.6Z" fill="#6c3fb5"/><circle r="32" fill="none" stroke="#a47be0" stroke-width="2"/><circle r="17" fill="#d4d3da"/>`;
const b = await chromium.launch(); const p = await b.newPage();
async function shot(file, w, h, size) {
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(`<body style="margin:0;background:${BG};width:${w}px;height:${h}px;display:grid;place-items:center"><svg width="${size}" height="${size}" viewBox="-52 -52 104 104">${logo}</svg></body>`);
  await p.screenshot({ path: 'static/' + file });
}
await shot('icon-192.png', 192, 192, 160);
await shot('icon-512.png', 512, 512, 430);
await shot('icon-maskable-512.png', 512, 512, 340);
const phones = [[375,667,2],[414,896,2],[375,812,3],[390,844,3],[393,852,3],[402,874,3],[414,896,3],[428,926,3],[430,932,3],[440,956,3]];
const fs = await import('node:fs'); fs.mkdirSync('static/splash', { recursive: true });
let tags = '';
for (const [w,h,r] of phones) {
  const name = `splash/${w*r}x${h*r}.png`;
  await shot(name, w*r, h*r, Math.round(w*r*0.36));
  tags += `\t\t<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" href="%sveltekit.assets%/${name}" />\n`;
}
await b.close();
let s = fs.readFileSync('src/app.html','utf8');
s = s.replace('		<meta name="apple-mobile-web-app-title"', `		<link rel="manifest" href="%sveltekit.assets%/manifest.webmanifest" />
		<meta name="theme-color" content="${BG}" />
		<meta name="apple-mobile-web-app-capable" content="yes" />
		<meta name="mobile-web-app-capable" content="yes" />
		<meta name="apple-mobile-web-app-status-bar-style" content="default" />
		<meta name="format-detection" content="telephone=no" />
${tags}		<meta name="apple-mobile-web-app-title"`);
fs.writeFileSync('src/app.html', s);
fs.writeFileSync('static/manifest.webmanifest', JSON.stringify({ id: '/app', name: 'Round Table', short_name: 'Round Table', description: 'Flow debate rounds with your partner.', start_url: '/app', scope: '/', display: 'standalone', orientation: 'any', background_color: BG, theme_color: BG, icons: [
  { src: '/icon-192.png?v=3', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png?v=3', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable-512.png?v=3', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }, null, '\t') + '\n');
