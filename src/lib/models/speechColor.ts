// One hue per speech column, neighbors far apart so they read at a glance.
const hues = [212, 14, 158, 274, 38, 326, 188, 96];
export const speechHue = (column: number) => hues[Math.max(0, column) % hues.length];
