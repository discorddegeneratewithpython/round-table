// The home-screen install of /revolution has to be its own app, not the main one.
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../.svelte-kit-revolution/cloudflare/revolution/manifest.webmanifest', import.meta.url);
const manifest = JSON.parse(readFileSync(file, 'utf8'));
Object.assign(manifest, { id: '/revolution/app', start_url: '/revolution/app', scope: '/revolution/', name: 'Round Table Revolution', short_name: 'Revolution' });
for (const icon of manifest.icons ?? []) icon.src = `/revolution${icon.src}`;
writeFileSync(file, JSON.stringify(manifest));
