<script lang="ts">
	// The tour: six short scenes that act things out on a tiny flow. Every element's
	// plain style is its finished look; the animations only play the way there, so
	// with Reduce Motion on each scene is simply already done.
	import { createEventDispatcher } from 'svelte';
	import { fly } from 'svelte/transition';
	import { base } from '$app/paths';
	import { revolution } from '$lib/beta/track';
	import TableMark from './TableMark.svelte';

	const dispatch = createEventDispatcher<{ done: void }>();
	// each site's tour only says what that site does
	const early = base !== '';
	const scenes = [
		{ id: 'flow', title: 'Flow it', text: 'Type a card. The answer goes in the next column. Bold or highlight the big ones.' },
		{ id: 'table', title: 'Pull up a chair', text: 'The purple table: your name and one code. Drop speeches there for the whole room.' },
		{
			id: 'partner',
			title: 'Flow together',
			text: early
				? 'Your partner types live, one person per card at a time. Team notes are just for you two.'
				: 'Give your partner the partner code. See each other’s flows and fix them.'
		},
		{
			id: 'speech',
			title: 'Build the speech',
			text: revolution
				? 'Press and hold an answer to mark it. Read it in the Speech tab, send cards to your partner. No AI writes it.'
				: 'Mark answers, add your block file (.docx), copy your speech. No AI writes it.'
		},
		{ id: 'saved', title: 'Keep every round', text: early
				? 'Rounds tuck into tournaments, saved on this device. Cloud backup is under File.'
				: 'Rounds tuck into tournaments, saved on this device.'
		},
		{ id: 'offline', title: 'Wifi gave up?', text: 'Keep flowing. A small orange mark lets you know.' }
	];
	let at = 0;
	let way = 1;
	const still =
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const ms = still ? 0 : 280;

	function go(to: number) {
		if (to < 0) return;
		if (to >= scenes.length) return dispatch('done');
		way = to > at ? 1 : -1;
		at = to;
	}
	function keys(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === 'ArrowRight') go(at + 1);
		else if (event.key === 'ArrowLeft') go(at - 1);
		else if (event.key === 'Escape') dispatch('done');
	}
</script>

<svelte:window on:keydown={keys} />

<section class="tour" aria-label="Tutorial">
	<div class="count">
		<span>{at + 1} of {scenes.length}</span>
		<button type="button" class="skip" on:click={() => dispatch('done')}>Skip</button>
	</div>
	<div class="dots" aria-hidden="true">
		{#each scenes as _, i}<i class:on={i <= at} />{/each}
	</div>

	<!-- the picture is a shortcut for Next; the buttons below do the same -->
	<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
	<div class="stage" on:click={() => go(at + 1)}>
		<div class="mock" aria-hidden="true">
			<div class="mock-tools"><i /><i /><i /><i /><TableMark size={16} /><i /><i /><i /></div>
			<span class="mock-tab on">Trade</span>
			<span class="mock-add aff">+ aff</span>
			<span class="mock-add neg">+ neg</span>
			<span class="mock-time aff">3:00</span>
			<span class="mock-time neg">3:00</span>
		</div>
		{#key at}
			<div
				class={`scene ${scenes[at].id}`}
				aria-hidden="true"
				in:fly={{ x: 60 * way, duration: ms, delay: ms / 2 }}
				out:fly={{ x: -60 * way, duration: ms }}
			>
				{#if scenes[at].id === 'flow'}
					<div class="cols">
						<div class="col aff">
							<b>AC</b>
							<p class="card"><span class="type">Trade lowers prices</span></p>
						</div>
						<div class="col neg">
							<b>NC</b>
							<p class="card from-left late"><span class="type later">Tariffs stay anyway</span></p>
						</div>
						<div class="col aff wide-only"><b>AR</b></div>
						<div class="col neg wide-only"><b>NR</b></div>
					</div>
				{:else if scenes[at].id === 'table'}
					<div class="cols wide-only">
						<div class="col aff"><b>AC</b><p class="card">Trade lowers prices</p></div>
						<div class="col neg"><b>NC</b></div>
					</div>
					<div class="form">
						<div class="mark pop"><TableMark size={56} /></div>
						<p class="field"><span class="type soon">Sam</span></p>
						<p class="field"><span class="type later">K7QF2M</span></p>
						<p class="btn light">Join the table</p>
					</div>
				{:else if scenes[at].id === 'partner'}
					<div class="cols">
						<div class="col aff wide-only"><b>AC</b><p class="card">Trade lowers prices</p></div>
						<div class="col neg wide-only"><b>NC</b><p class="card">Tariffs stay anyway</p></div>
						<div class="col aff">
							<b>AR</b>
							<p class="card">Bill cuts them in year one</p>
						</div>
						<div class="col neg">
							<b>NR</b>
							<p class="card theirs rise">
								{#if early}<span class="who">Alex is editing</span>{/if}
								<span class="type later">Too slow to matter</span>
							</p>
						</div>
					</div>
				{:else if scenes[at].id === 'speech'}
					<p class="card answer"><span class="tag pop">Read</span>Turn: imports cost jobs</p>
					<div class="sheet rise late">
						<p class="line in1">Turn: imports cost jobs</p>
						<p class="line quote in2"><mark>Tariffed inputs mean layoffs</mark> <small>blocks.docx</small></p>
						<p class="btn in3">Copy</p>
					</div>
				{:else if scenes[at].id === 'saved'}
					<div class="list">
						<p class="row folder"><strong>Winter Invitational</strong><small class="bump">Tournament</small></p>
						<p class="row tuck"><strong>Round 1</strong><small>aff</small></p>
						<p class="row"><strong>Practice flow</strong><small>neg</small></p>
						<p class="foot"><span>Saved only on this device</span><span>3 KB of 5 MB used</span></p>
					</div>
				{:else}
					<div class="bar">
						<span class="clock">2:41</span>
						<span class="wifi fade"
							><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
								><path d="M2 8.8a15 15 0 0 1 20 0M5 12.6a10.5 10.5 0 0 1 14 0M8.5 16.2a5.5 5.5 0 0 1 7 0M3 3l18 18M12 20h.01" /></svg
							></span
						>
						<TableMark size={28} />
					</div>
					<div class="cols">
						<div class="col aff">
							<b>AC</b>
							<p class="card"><span class="type later">Allies trust us more</span></p>
						</div>
						<div class="col neg"><b>NC</b></div>
						<div class="col aff wide-only"><b>AR</b></div>
						<div class="col neg wide-only"><b>NR</b></div>
					</div>
					<p class="say fade late">keep flowing</p>
				{/if}
			</div>
		{/key}
	</div>

	<div class="words" aria-live="polite">
		<h2>{scenes[at].title}</h2>
		<p>{scenes[at].text}</p>
	</div>
	<div class="moves">
		<button type="button" class="back" disabled={at === 0} on:click={() => go(at - 1)}>Back</button>
		<button type="button" class="next" on:click={() => go(at + 1)}
			>{at === scenes.length - 1 ? 'Done' : 'Next'}</button
		>
	</div>
	{#if at === scenes.length - 1}
		<dl class="keys">
			<div><dt>Enter</dt><dd>new card</dd></div>
			<div><dt>Shift + Enter</dt><dd>answer it</dd></div>
			<div><dt>Arrows</dt><dd>move around</dd></div>
			<div><dt>Ctrl or Cmd + /</dt><dd>every shortcut</dd></div>
		</dl>
	{/if}
</section>

<style>
	.tour {
		width: 100%;
		max-width: 420px;
		margin: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
		color: var(--text);
		text-align: left;
	}
	button {
		font: inherit;
		cursor: pointer;
		border: 0;
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		min-height: 44px;
		padding: 8px 18px;
	}
	button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.count {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 0.8rem;
		color: var(--text-weak);
	}
	.skip {
		background: none;
		color: var(--text-weak);
	}
	.dots {
		display: flex;
		gap: 4px;
	}
	.dots i {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: var(--background-active);
		transition: background 0.3s;
	}
	.dots i.on {
		background: var(--brand);
	}
	.stage {
		display: grid;
		height: 250px;
		overflow: hidden;
		border-radius: 14px;
		background: var(--background-indent);
		cursor: pointer;
		user-select: none;
	}
	.scene {
		grid-area: 1 / 1;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 10px;
		padding: 14px;
		min-width: 0;
		font-size: 0.9rem;
	}
	.scene p {
		margin: 0;
		line-height: 1.35;
	}
	.cols {
		display: flex;
		gap: 6px;
		flex: 1;
		min-height: 0;
	}
	.col {
		flex: 1;
		min-width: 0;
		padding: 8px 6px;
		border-radius: 10px;
		background: var(--background);
		border-top: 2px solid var(--hue);
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.col b {
		align-self: center;
		font-size: 0.75rem;
		letter-spacing: 0.08em;
		color: var(--hue);
	}
	.aff {
		--hue: var(--text-accent);
	}
	.neg {
		--hue: var(--text-accent-secondary);
	}
	.card {
		padding: 8px;
		border-left: 3px solid var(--hue, var(--text-accent));
		border-radius: 4px;
		background: var(--background-indent);
		min-height: 2.7em;
	}
	/* typed out a slice at a time */
	.type {
		display: inline-block;
		animation: type 1.1s 0.35s steps(18, end) backwards;
	}
	.type.soon {
		animation-delay: 0.6s;
		animation-duration: 0.5s;
	}
	.type.later {
		animation-delay: 1.6s;
	}
	@keyframes type {
		from {
			clip-path: inset(0 100% 0 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	.from-left {
		animation: from-left 0.45s 1.3s ease-out backwards;
	}
	@keyframes from-left {
		from {
			opacity: 0;
			transform: translateX(-110%);
		}
	}
	.rise {
		animation: rise 0.45s 0.5s ease-out backwards;
	}
	.rise.late {
		animation-delay: 0.9s;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(24px);
		}
	}
	.pop {
		animation: pop 0.5s 0.2s cubic-bezier(0.3, 1.6, 0.5, 1) backwards;
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: scale(0.4);
		}
	}
	.fade {
		animation: fade 0.5s 0.6s ease-in backwards;
	}
	.fade.late {
		animation-delay: 1.4s;
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 8px;
		width: 100%;
		max-width: 240px;
		margin: 0 auto;
		text-align: center;
	}
	.mark {
		display: flex;
		justify-content: center;
	}
	.field {
		padding: 8px;
		border: 1px solid var(--background-active);
		border-radius: 10px;
		background: var(--background);
		min-height: 1.35em;
	}
	.btn {
		padding: 8px 16px;
		border-radius: 10px;
		background: var(--brand);
		color: white;
		font-weight: 600;
		text-align: center;
	}
	.btn.light {
		animation: light 0.4s 2.8s backwards;
	}
	@keyframes light {
		from {
			filter: saturate(0.3) brightness(0.7);
		}
	}
	.theirs {
		outline: 2px solid var(--brand);
	}
	.who {
		display: block;
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--text-accent);
		animation: fade 0.3s 1.1s backwards;
	}
	.answer {
		--hue: var(--text-accent-secondary);
		background: var(--background) !important;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.tag {
		font-size: 0.7rem;
		font-weight: 700;
		padding: 2px 6px;
		border-radius: 6px;
		background: var(--brand);
		color: white;
	}
	.sheet {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: 10px;
		background: var(--background);
	}
	.sheet .btn {
		align-self: flex-end;
	}
	.line.quote {
		font-size: 0.8rem;
	}
	mark {
		background: rgba(250, 204, 21, 0.38);
		color: inherit;
		border-radius: 3px;
	}
	small {
		color: var(--text-weak);
		font-size: 0.7rem;
	}
	.in1 {
		animation: rise 0.35s 1.4s backwards;
	}
	.in2 {
		animation: rise 0.35s 1.9s backwards;
	}
	.in3 {
		animation: rise 0.35s 2.4s backwards;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 8px;
		height: 100%;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		border-radius: 10px;
		border: 1px solid var(--background-active);
		background: var(--background);
	}
	.folder small {
		color: var(--text-accent);
	}
	.bump {
		animation: pop 0.4s 1.7s backwards;
	}
	/* the round ends up indented inside its tournament, after sliding up into it */
	.scene .tuck {
		margin-left: 24px;
		animation: tuck 0.8s 0.9s ease-in-out backwards;
	}
	@keyframes tuck {
		from {
			margin-left: 0;
			transform: translateY(46px);
		}
	}
	.row:not(.folder):not(.tuck) {
		animation: swap 0.8s 0.9s ease-in-out backwards;
	}
	@keyframes swap {
		from {
			transform: translateY(-46px);
		}
	}
	.foot {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin-top: auto !important;
		font-size: 0.7rem;
		color: var(--text-weak);
	}
	.bar {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 14px;
	}
	.clock {
		margin-right: auto;
		font-variant-numeric: tabular-nums;
	}
	.wifi {
		display: flex;
		color: #f59e0b;
	}
	.say {
		text-align: center;
		color: var(--text-accent);
		font-weight: 600;
	}
	.words {
		min-height: 5.2em;
	}
	h2 {
		margin: 4px 0;
		font-size: 1.2rem;
	}
	.words p {
		margin: 0;
		line-height: 1.4;
		color: var(--text-weak);
	}
	.moves {
		display: flex;
		gap: 8px;
	}
	.moves button {
		flex: 1;
	}
	.moves .next {
		background: var(--brand);
		color: white;
		font-weight: 600;
	}
	.keys {
		display: none;
		margin: 4px 0 0;
		grid-template-columns: 1fr 1fr;
		gap: 4px 16px;
		font-size: 0.8rem;
		color: var(--text-weak);
	}
	.keys div {
		display: flex;
		gap: 6px;
	}
	.keys dt {
		color: var(--text);
		font-weight: 600;
	}
	.keys dd {
		margin: 0;
	}
	@media (hover: hover) and (min-width: 701px) {
		.keys {
			display: grid;
		}
	}
	.mock,
	.col.wide-only,
	.cols.wide-only {
		display: none;
	}
	/* a computer gets its own layout: words on the left, the app on the right */
	@media (min-height: 500px) {
		@container tourbox (min-width: 760px) {
			.tour {
				max-width: 1240px;
				display: grid;
				grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
				grid-template-rows: 1fr repeat(5, auto) 1fr;
				grid-template-areas:
					'. stage'
					'count stage'
					'dots stage'
					'words stage'
					'moves stage'
					'keys stage'
					'. stage';
				column-gap: 32px;
				row-gap: 14px;
				padding: 0 16px;
				box-sizing: border-box;
			}
			.count {
				grid-area: count;
				font-size: 0.9rem;
			}
			.dots {
				grid-area: dots;
			}
			.words {
				grid-area: words;
				min-height: 9em;
			}
			h2 {
				font-size: 1.9rem;
				margin: 8px 0 12px;
			}
			.words p {
				font-size: 1.05rem;
				line-height: 1.5;
			}
			.moves {
				grid-area: moves;
			}
			.keys {
				grid-area: keys;
				display: grid;
				grid-template-columns: 1fr;
				min-height: 6.5em;
			}
			.stage {
				grid-area: stage;
				align-self: center;
				height: min(560px, calc(var(--main-height) - 48px));
				grid-template-columns: 112px minmax(0, 1fr);
				grid-template-rows: minmax(0, 1fr);
				border: 1px solid var(--background-active);
				background: var(--background-secondary);
			}
			.mock {
				display: flex;
				flex-direction: column;
				gap: 8px;
				grid-area: 1 / 1;
				padding: 10px 8px;
				min-height: 0;
				overflow: hidden;
				background: var(--background);
				border-right: 1px solid var(--background-active);
				font-size: 0.8rem;
			}
			.mock-tools {
				display: grid;
				grid-template-columns: repeat(4, 1fr);
				place-items: center;
				gap: 9px 4px;
				padding: 9px 4px;
				border-radius: 8px;
				background: var(--background-indent);
			}
			.mock-tools i {
				width: 10px;
				height: 10px;
				border-radius: 3px;
				background: var(--text-weak);
				opacity: 0.6;
			}
			.mock-tab {
				padding: 5px 8px;
				border-radius: 6px;
				background: var(--background-active);
			}
			.mock-add.aff,
			.mock-time.aff {
				color: var(--text-accent);
			}
			.mock-add.neg,
			.mock-time.neg {
				color: var(--text-accent-secondary);
			}
			.mock-add {
				padding: 0 8px;
			}
			.mock-time {
				text-align: center;
				font-size: 1.1rem;
				font-variant-numeric: tabular-nums;
			}
			.mock-time.aff {
				margin-top: auto;
			}
			.scene {
				grid-area: 1 / 2;
				font-size: 0.95rem;
				min-height: 0;
			}
			.col.wide-only {
				display: flex;
			}
			.cols.wide-only {
				display: flex;
			}
			/* the round window is a side panel on a computer, so draw it as one */
			.scene.table {
				flex-direction: row;
				align-items: stretch;
			}
			.scene.table .form {
				flex: 0 0 min(250px, 46%);
				margin: 0;
				justify-content: center;
				padding: 12px;
				box-sizing: border-box;
				border-radius: 10px;
				background: var(--background);
				border: 1px solid var(--background-active);
			}
			.scene.speech {
				flex-direction: row;
				align-items: stretch;
			}
			.scene.speech .answer {
				flex: 1;
				align-self: flex-start;
			}
			.scene.speech .sheet {
				flex: 1.3;
			}
			.scene.saved {
				padding: 20px;
			}
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.scene :global(*) {
			animation: none !important;
		}
		.scene * {
			animation: none !important;
		}
	}
</style>
