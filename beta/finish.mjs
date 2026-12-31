// The home-screen install of /beta has to be its own app, not the main one.
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../.svelte-kit-beta/cloudflare/beta/manifest.webmanifest', import.meta.url);
const manifest = JSON.parse(readFileSync(file, 'utf8'));
Object.assign(manifest, { id: '/beta/app', start_url: '/beta/app', scope: '/beta/', name: 'Round Table early beta', short_name: 'RT early' });
for (const icon of manifest.icons ?? []) icon.src = `/beta${icon.src}`;
writeFileSync(file, JSON.stringify(manifest));
