// The same app is also built to live at /beta and at /revolution.
import { base } from '$app/paths';

/** Where the speech tab and partner card sending are being built. */
export const revolution = base === '/revolution' || !!import.meta.env.VITE_REVOLUTION;
/** Either of the two early tracks. */
export const early = base === '/beta' || base === '/revolution';
