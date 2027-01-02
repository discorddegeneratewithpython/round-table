<script lang="ts">
	import { revolution } from '$lib/beta/track';
	import Timer from './Timer.svelte';
	import SpeechTimer from './SpeechTimer.svelte';
	import Button from './Button.svelte';
	import type { TimerState, SpeechTimerState, TimerSpeech } from '$lib/models/timer';
	import { timer } from '$lib/models/transition';
	import { settings } from '$lib/models/settings';
	import { onDestroy, onMount } from 'svelte';
	import { openTimerWindow, type Clock } from '$lib/models/popout';
	import { startBeeping, stopBeeping, unlock } from '$lib/models/beep';
	import { debateStyles, debateStyleMap, type DebateStyle } from '$lib/models/debateStyle';

	let states: {
		prep?: TimerState;
		prepSecondary?: TimerState;
		speech: SpeechTimerState;
	};

	let showTimers = false;
	/** Whether the clocks are on screen, and whether a running one shows beside the button. */
	export let open = false;
	export let mini = false;
	$: if (showTimers) open = true;
	$: mini = !showTimers && ticking.length > 0;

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
		if (ringing && !stillRinging) {
			ringing = null;
			stopBeeping();
		}
		// this runs five times a second: touch the page only when something changed
		if (next.length || ticking.length) ticking = next;
		popped?.update(snapshot());
		const soonest = next[next.length - 1];
		if (soonest) {
			document.title = `${show(soonest.left)} ${soonest.label} - Round Table`;
		} else if (titled && document.title !== titled) {
			document.title = titled;
		}
	}
	let titled = '';

	let popped: Awaited<ReturnType<typeof openTimerWindow>> = null;
	let canPop = false;
	function snapshot(): Clock[] {
		const speech = debateStyle.timerSpeeches[states.speech.resetTimeIndex];
		return [
			{ key: 'speech', label: speech?.name ?? 'Speech', clock: states.speech },
			{ key: 'prep', label: 'Prep 1', clock: states.prep },
			{ key: 'prep2', label: 'Prep 2', clock: states.prepSecondary }
		].flatMap(({ key, label, clock }) => {
			if (!clock) return [];
			const running = clock.state.name === 'running';
			const left =
				clock.state.name === 'running'
					? Math.max(0, clock.state.ogTime - (Date.now() - clock.state.startTime))
					: clock.time;
			return [{ key, label, running, time: show(left) }];
		});
	}
	const codes: { [key: string]: string } = {
		speech: 'KeyS',
		prep: 'KeyA',
		prep2: 'KeyN',
		next: 'KeyX'
	};
	async function popOut() {
		popped?.close();
		popped = await openTimerWindow(
			(key) => {
				if (beep) unlock();
				runKey(codes[key]);
				popped?.update(snapshot());
			},
			() => (popped = null)
		);
		popped?.update(snapshot());
		showTimers = false;
	}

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
		if (!Object.values(codes).includes(e.code)) return;
		e.preventDefault();
		if (e.repeat) return;
		if (beep) unlock();
		runKey(e.code);
	}

	function runKey(code: string) {
		const speeches = debateStyle.timerSpeeches;
		const at = states.speech.resetTimeIndex;
		let run: (() => void) | undefined;
		if (code === 'KeyS') run = () => startOrPause(states.speech, speeches[at].time);
		const { prep, prepSecondary } = states;
		if (code === 'KeyA' && prep) run = () => startOrPause(prep, prep.resetTime);
		if (code === 'KeyN' && prepSecondary)
			run = () => startOrPause(prepSecondary, prepSecondary.resetTime);
		if (code === 'KeyX' && speeches.length > 1)
			run = () => {
				const next = (at + 1) % speeches.length;
				states.speech = {
					resetTimeIndex: next,
					time: speeches[next].time,
					state: { name: 'paused' }
				};
				check();
			};
		run?.();
	}

	const BEEP = 'rt-beep';
	onMount(() => {
		try {
			beep = localStorage.getItem(BEEP) === 'on';
		} catch {}
		titled = document.title;
		// computers have the room, so the clocks start out showing
		try {
			if (matchMedia('(min-width: 1000px) and (min-height: 640px) and (pointer: fine)').matches && localStorage.getItem('rt-timers') !== 'closed')
				showTimers = true;
		} catch {}
		canPop = matchMedia('(hover: hover) and (pointer: fine)').matches;
		const every = setInterval(check, 200);
		return () => {
			clearInterval(every);
			stopBeeping();
			popped?.close();
			document.title = titled;
		};
	});

	function toggleTimers() {
		showTimers = !showTimers;
		try {
			localStorage.setItem('rt-timers', showTimers ? 'open' : 'closed');
		} catch {}
	}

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
			<div
				class="timer"
				class:compact={revolution}
				transition:timer
				on:outroend={() => (open = showTimers)}
			>
				<div class="preps" class:side={revolution}>
				{#if states.prep}
					<div class="clock">
						{#if revolution}<small>{debateStyle.flows[0]?.name ?? ''} prep</small>{/if}
					<Timer
						resetTime={states.prep.resetTime}
						bind:time={states.prep.time}
						bind:state={states.prep.state}
						palette={'accent'}
					/>
					</div>
				{/if}
				{#if states.prepSecondary}
					<div class="clock">
						{#if revolution}<small>{debateStyle.flows[1]?.name ?? ''} prep</small>{/if}
					<Timer
						resetTime={states.prepSecondary.resetTime}
						bind:time={states.prepSecondary.time}
						bind:state={states.prepSecondary.state}
						palette={'accent-secondary'}
					/>
					</div>
				{/if}
				</div>
				<SpeechTimer
					speeches={debateStyle.timerSpeeches}
					bind:resetTimeIndex={states.speech.resetTimeIndex}
					bind:time={states.speech.time}
					bind:state={states.speech.state}
				/>
			</div>
		{/if}
	{/key}
	{#if showTimers && canPop}
		<button type="button" class="popout" on:click={popOut}>Pop out timer</button>
	{/if}
	<div class="buttons" class:short={revolution && showTimers}>
		<Button caption={revolution && !showTimers ? 'timer' : null} icon={showTimers ? 'delete' : 'clock'} on:click={toggleTimers} />
		{#if showTimers}
			<button type="button" class="beep" class:short={revolution} aria-pressed={beep} on:click={toggleBeep}>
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
	.preps {
		display: flex;
		flex-direction: column;
		gap: var(--padding);
	}
	.clock {
		min-width: 0;
		width: 100%;
	}
	.clock small {
		display: block;
		font-size: 11px;
		line-height: 13px;
		opacity: 0.7;
		text-align: center;
	}
	@media (max-width: 700px) {
		.preps.side {
			flex-direction: row;
		}
		.compact {
			gap: 2px;
		}
		/* short rows, so the flow stays on screen with the clocks open */
		.compact :global(button.top) {
			height: 34px !important;
			min-height: 34px !important;
			padding-top: 0;
			padding-bottom: 0;
		}
		.compact :global(button.speech) {
			height: 32px !important;
			min-height: 32px !important;
			padding: 0 6px;
		}
		.beep.short {
			min-height: 26px;
			padding-top: 0;
			padding-bottom: 0;
		}
		.buttons.short :global(button.top) {
			height: 30px !important;
			min-height: 30px !important;
			padding-top: 0;
			padding-bottom: 0;
		}
		.side :global(button.top) {
			padding-left: 4px;
			padding-right: 4px;
		}
	}
	.buttons {
		display: flex;
		flex-direction: row;
		justify-content: space-between;
		align-items: center;
		width: 100%;
		gap: var(--padding);
	}
	.popout {
		align-self: flex-end;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: none;
		color: var(--text);
		font-size: 0.85rem;
		padding: 5px 10px;
		cursor: pointer;
	}
	.popout:hover {
		background: var(--background-indent);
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
