// The "annoying beep" for a timer that runs out. Made with Web Audio, so there
// is no sound file. Phones only allow sound after a tap, hence unlock().
type AudioSession = { type: string };
let context: AudioContext | null = null;
let loop: ReturnType<typeof setInterval> | null = null;
let until = 0;

export function unlock() {
	context ??= new AudioContext();
	if (context.state !== 'running') context.resume().catch(() => {});
}

// Safari keeps web sounds quiet on a silenced iPhone unless the page asks to
// play like a media app. Only ask while the alarm is actually going.
function session(type: string) {
	const audio = (navigator as Navigator & { audioSession?: AudioSession }).audioSession;
	if (audio) audio.type = type;
}

function burst() {
	if (!context) return;
	if (Date.now() >= until) return stopBeeping();
	if (context.state !== 'running') context.resume().catch(() => {});
	const start = context.currentTime;
	for (let i = 0; i < 4; i++) {
		const tone = context.createOscillator();
		const volume = context.createGain();
		tone.type = 'square';
		tone.frequency.value = i % 2 ? 1320 : 990;
		volume.gain.value = 0.25;
		tone.connect(volume).connect(context.destination);
		tone.start(start + i * 0.14);
		tone.stop(start + i * 0.14 + 0.09);
	}
}

export function startBeeping(seconds = 15) {
	unlock();
	stopBeeping();
	session('playback');
	until = Date.now() + seconds * 1000;
	burst();
	loop = setInterval(burst, 800);
}

export function stopBeeping() {
	if (!loop) return;
	clearInterval(loop);
	loop = null;
	session('auto');
}
