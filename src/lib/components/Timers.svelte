<script lang="ts">
	import Timer from './Timer.svelte';
	import SpeechTimer from './SpeechTimer.svelte';
	import Button from './Button.svelte';
	import type { TimerState, SpeechTimerState, TimerSpeech } from '$lib/models/timer';
	import { timer } from '$lib/models/transition';
	import { settings } from '$lib/models/settings';
	import { onDestroy, onMount } from 'svelte';
	import { startBeeping, stopBeeping, unlock } from '$lib/models/beep';
	import { debateStyles, debateStyleMap, type DebateStyle } from '$lib/models/debateStyle';

	let states: {
		prep?: TimerState;
		prepSecondary?: TimerState;
		speech: SpeechTimerState;
	};

	let showTimers = false;

	let update = false;

	let debateStyleIndex = settings.data['debateStyle'].value as number;
	let debateStyle: DebateStyle = debateStyles[debateStyleMap[debateStyleIndex]];
	onDestroy(
		settings.subscribe(['debateStyle'], (key: string) => {
			let newDebateStyleIndex = settings.data[key].value as number;
			if (newDebateStyleIndex === debateStyleIndex) return;
			debateStyleIndex = newDebateStyleIndex;
			debateStyle = debateStyles[debateStyleMap[debateStyleIndex]];
			resetStates();
			update = !update;
		})
	);

	function resetStates() {
		let newStates: typeof states = {
			speech: {
				resetTimeIndex: 0,
				time: debateStyle?.timerSpeeches[0].time,
				state: { name: 'paused' }
			}
		};
		if (debateStyle?.prepTime != null) {
			newStates.prep = {
				resetTime: debateStyle.prepTime,
				time: debateStyle.prepTime,
				state: { name: 'paused' }
			};
			newStates.prepSecondary = {
				resetTime: debateStyle.prepTime,
				time: debateStyle.prepTime,
				state: { name: 'paused' }
			};
		}
		states = newStates;
	}

	resetStates();

	// The clocks on screen only tick while the menu is open, so the small
	// countdown and the beep are worked out here, from when each one started.
	type Ticking = { label: string; palette: string; left: number };
	let ticking: Ticking[] = [];
	const rung = new WeakSet<object>();
	let ringing: object | null = null;
	let beep = false;

	function check() {
		const clocks = [
			states.prep && { label: 'Prep', palette: 'accent', state: states.prep.state },
			states.prepSecondary && {
				label: 'Prep',
				palette: 'accent-secondary',
				state: states.prepSecondary.state
			},
			{
				label: debateStyle.timerSpeeches[states.speech.resetTimeIndex]?.name ?? '',
				palette: debateStyle.timerSpeeches[states.speech.resetTimeIndex]?.secondary
					? 'accent-secondary'
					: 'accent',
				state: states.speech.state
			}
		];
		const next: Ticking[] = [];
		let stillRinging = false;
		for (const clock of clocks) {
			if (!clock || clock.state.name !== 'running') continue;
			const { ogTime, startTime } = clock.state;
			const left = Math.max(0, ogTime - (Date.now() - startTime));
			next.push({ label: clock.label, palette: clock.palette, left });
			if (left === 0 && ogTime > 0 && !rung.has(clock.state)) {
				rung.add(clock.state);
				if (beep) {
					ringing = clock.state;
					startBeeping();
				}
			}
			if (clock.state === ringing) stillRinging = true;
		}
		// pausing or resetting the finished clock shuts it up
		if (ringing && !stillRinging) {
			ringing = null;
			stopBeeping();
		}
		ticking = next;
		// a running clock also shows on the browser tab
		const soonest = next[next.length - 1];
		if (soonest) {
			document.title = `${show(soonest.left)} ${soonest.label} - Round Table`;
		} else if (titled) {
			document.title = titled;
		}
	}
	let titled = '';

	function startOrPause(clock: TimerState | SpeechTimerState, full: number) {
		if (clock.state.name === 'running') {
			const left = clock.state.ogTime - (Date.now() - clock.state.startTime);
			clock.time = Math.max(0, left);
			clock.state = { name: 'paused' };
		} else {
			if (clock.time <= 0) clock.time = full;
			clock.state = { name: 'running', startTime: Date.now(), ogTime: clock.time };
		}
		states = states;
		check();
	}

	// Alt + a letter runs the clocks without the mouse. e.code, because a Mac
	// types symbols when Option is held.
	function shortcut(e: KeyboardEvent) {
		if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		if (e.target instanceof HTMLElement && e.target.closest('dialog')) return;
		const speeches = debateStyle.timerSpeeches;
		const at = states.speech.resetTimeIndex;
		let run: (() => void) | undefined;
		if (e.code === 'KeyS') run = () => startOrPause(states.speech, speeches[at].time);
		const { prep, prepSecondary } = states;
		if (e.code === 'KeyA' && prep) run = () => startOrPause(prep, prep.resetTime);
		if (e.code === 'KeyN' && prepSecondary)
			run = () => startOrPause(prepSecondary, prepSecondary.resetTime);
		if (e.code === 'KeyX' && speeches.length > 1)
			run = () => {
				const next = (at + 1) % speeches.length;
				states.speech = {
					resetTimeIndex: next,
					time: speeches[next].time,
					state: { name: 'paused' }
				};
				check();
			};
		if (!run) return;
		e.preventDefault();
		if (e.repeat) return;
		if (beep) unlock();
		run();
	}

	const BEEP = 'rt-beep';
	onMount(() => {
		try {
			beep = localStorage.getItem(BEEP) === 'on';
		} catch {}
		titled = document.title;
		const every = setInterval(check, 200);
		return () => {
			clearInterval(every);
			stopBeeping();
			document.title = titled;
		};
	});

	function toggleBeep() {
		beep = !beep;
		try {
			localStorage.setItem(BEEP, beep ? 'on' : 'off');
		} catch {}
		if (beep) {
			unlock();
		} else {
			ringing = null;
			stopBeeping();
		}
	}

	const show = (left: number) => {
		const seconds = Math.floor(left / 1000);
		const two = (n: number) => String(n).padStart(2, '0');
		return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
	};
</script>

<svelte:window on:keydown={shortcut} />

<!-- any tap here (play, usually) lets the phone make sound later -->
<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="top" on:pointerdown={() => beep && unlock()}>
	{#key update}
		{#if showTimers}
			<div class="timer" transition:timer>
				{#if states.prep}
					<Timer
						resetTime={states.prep.resetTime}
						bind:time={states.prep.time}
						bind:state={states.prep.state}
						palette={'accent'}
					/>
				{/if}
				{#if states.prepSecondary}
					<Timer
						resetTime={states.prepSecondary.resetTime}
						bind:time={states.prepSecondary.time}
						bind:state={states.prepSecondary.state}
						palette={'accent-secondary'}
					/>
				{/if}
				<SpeechTimer
					speeches={debateStyle.timerSpeeches}
					bind:resetTimeIndex={states.speech.resetTimeIndex}
					bind:time={states.speech.time}
					bind:state={states.speech.state}
				/>
			</div>
		{/if}
	{/key}
	<div class="buttons">
		<Button icon={showTimers ? 'delete' : 'clock'} on:click={() => (showTimers = !showTimers)} />
		{#if showTimers}
			<button type="button" class="beep" aria-pressed={beep} on:click={toggleBeep}>
				Annoying beep <span class="switch" aria-hidden="true" />
			</button>
		{:else}
			<div class="mini">
				{#each ticking as clock}
					<button
						type="button"
						class="palette-{clock.palette}"
						class:done={clock.left === 0}
						aria-label="{clock.label} timer, {show(clock.left)} left. Open timers"
						on:click={() => (showTimers = true)}
					>
						<small>{clock.label}</small>
						{show(clock.left)}
					</button>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	div.top {
		display: flex;
		flex-direction: column;
		gap: var(--padding);
	}
	.timer {
		display: flex;
		flex-direction: column;
		gap: var(--padding);
		width: 100%;
		height: auto;
	}
	.buttons {
		display: flex;
		flex-direction: row;
		justify-content: space-between;
		align-items: center;
		width: 100%;
		gap: var(--padding);
	}
	.mini {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 12px;
		min-width: 0;
	}
	.mini button,
	.beep {
		border: none;
		background: none;
		cursor: pointer;
		border-radius: var(--border-radius);
	}
	.mini button {
		display: flex;
		align-items: baseline;
		gap: 4px;
		padding: 4px 2px;
		color: var(--this-text);
		font-size: 1rem;
		font-variant-numeric: tabular-nums;
	}
	.mini small {
		font-size: 0.7rem;
		opacity: 0.7;
	}
	.mini .done {
		animation: blink 1s infinite;
		font-weight: 700;
	}
	@keyframes blink {
		50% {
			opacity: 0.25;
		}
	}
	.beep {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		min-height: 34px;
		padding: 4px 2px;
		color: var(--text);
		font-size: 0.85rem;
	}
	.switch {
		position: relative;
		flex: none;
		width: 32px;
		height: 18px;
		border-radius: 9px;
		background: var(--background-active);
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: white;
		transition: left var(--transition-speed);
	}
	.beep[aria-pressed='true'] .switch {
		background: var(--brand);
	}
	.beep[aria-pressed='true'] .switch::after {
		left: 16px;
	}
</style>
