import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
	root: at('./app'),
	base: '/beta/',
	publicDir: at('./public'),
	build: { outDir: at('./dist/beta'), emptyOutDir: true, target: 'es2022' }
});
