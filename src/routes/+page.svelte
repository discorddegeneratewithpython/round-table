<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { early } from '$lib/beta/track';
	import Benefit from '$lib/components/Benefit.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import RoundTable from '$lib/components/scenes/RoundTable.svelte';
	import ListScene from '$lib/components/scenes/ListScene.svelte';
	import SpacingScene from '$lib/components/scenes/SpacingScene.svelte';
	import TabScene from '$lib/components/scenes/TabScene.svelte';
	import ConvertScene from '$lib/components/scenes/ConvertScene.svelte';
	import KeyboardScene from '$lib/components/scenes/KeyboardScene.svelte';
	import SettingsScene from '$lib/components/scenes/SettingsScene.svelte';
	import SharingScene from '$lib/components/scenes/SharingScene.svelte';
	import DriveScene from '$lib/components/scenes/DriveScene.svelte';
	import BuilderScene from '$lib/components/scenes/BuilderScene.svelte';
	import DropScene from '$lib/components/scenes/DropScene.svelte';
	import OfflineScene from '$lib/components/scenes/OfflineScene.svelte';

	// nothing under the first screen shows until you scroll, even where a phone's
	// see-through toolbar leaves room for it to peek
	function reveal(node: HTMLElement) {
		const stop = () => removeEventListener('scroll', check, true);
		function check() {
			const top = document.querySelector('header')?.getBoundingClientRect().top ?? 0;
			if (top > -24 || node.getBoundingClientRect().top > innerHeight * 0.92) return;
			node.classList.remove('waiting');
			stop();
		}
		node.classList.add('waiting');
		addEventListener('scroll', check, { capture: true, passive: true });
		requestAnimationFrame(check);
		return { destroy: stop };
	}

	// iPhone Safari draws the page under its see-through toolbar, past the "screen height",
	// so no height rule can keep the next part out of sight. Instead nothing under the first
	// screen is painted until you have actually scrolled.
	let atTop = true;
	let first: HTMLElement;
	onMount(() => {
		const check = () => (atTop = first.getBoundingClientRect().top > -8);
		addEventListener('scroll', check, { capture: true, passive: true });
		check();
		return () => removeEventListener('scroll', check, true);
	});

	let hover = false;
	let hoverBottom = false;

	// /beta has its own front page: the same table, and only what you get early here
	const beta = early;
	const track = 'early beta';
	const app = `${base}/app`;
	const extras = [
		{
			title: 'only in the beta',
			features: [
				{
					title: 'Quick on Big Flows',
					detail:
						"our faster engine. in our test, a partner's flow with 1,440 arguments opened in about a tenth of a second, five times quicker than before.",
					component: SpacingScene
				},
				{
					title: 'Live Typing',
					detail:
						"in a round, watch your partner's words land as they type. one person holds a card at a time, so nobody types over anybody.",
					component: SharingScene
				},
				{
					title: 'Your Own Format',
					detail: 'type your own columns and speech times, for whatever your league made up.',
					component: TabScene
				},
				{
					title: 'Skips and Numbers',
					detail:
						'answer two columns over when nobody said anything in between. type "1." to start a numbered stack.',
					component: KeyboardScene
				}
			]
		}
	];

	// /revolution lists what's new there
	const newHere = [
		{
			title: 'flow the revolution.',
			features: [
				{
					title: 'The Speech Tab',
					detail:
						'your speech, laid out like the Verbatim file you cut it in. answers in flow order, cards under each, highlights kept.',
					component: BuilderScene
				},
				{
					title: 'Cards to Your Partner',
					detail:
						'tick your cards, drag them into the exact spot in their speech, send. they just accept. opponents never see it.',
					component: SharingScene
				},
				{
					title: 'Ready to Read',
					detail:
						'R2R on is only the words you say. off is the whole card. put in your words per minute and the read time is yours.',
					component: ListScene,
					props: { rows: ['R2R', '175 wpm', 'about 6:40 to read', 'timer 0:00'] }
				},
				{
					title: 'Fix It Where You Read It',
					detail: 'reword an answer, add a line, or tap words on a card to highlight them.',
					component: ListScene,
					props: { rows: ['edit', 'highlight', 'add line', 'undo edit'] }
				}
			]
		}
	];

	const groups = [
		{
			title: 'while you flow',
			features: [
				{
					title: 'Super Spacing',
					detail:
						"stop guessing how many responses they'll make. arguments move out of the way on their own.",
					component: SpacingScene
				},
				{
					title: 'Minimal Mousing',
					detail: 'arrow keys and shortcuts do the work. leave your mouse alone.',
					component: KeyboardScene
				},
				{
					title: 'Optimal Organization',
					detail: 'color-coded tabs you can rename and shuffle. PF, LD, policy, congress and worlds.',
					component: TabScene
				},
				{
					title: 'Bold and Highlight',
					detail: "mark the argument you can't drop, so you find it mid speech.",
					component: ListScene,
					props: { rows: ['bold', 'highlight', 'cross out', 'extend'] }
				}
			]
		},
		{
			title: 'during the round',
			features: [
				{
					title: 'Speech Drop',
					detail:
						'for every "wait, can you send me that?" share the round code, drop a PDF or Word file, and the whole room has the real thing.',
					component: DropScene
				},
				{
					title: 'Partner Flow and Sharing',
					detail:
						"give your partner the partner code and peek at their flow (and fix it) while they're still writing. invite them with a QR code or a ready-to-send text. opponents can't see it.",
					component: SharingScene
				},
				{
					title: 'Team Notes',
					detail: 'one notes page for you and your partner. opponents never see it.',
					component: ListScene,
					props: { rows: ['their weak link', 'ask in cross', 'go for turns', 'save 2 min prep'] }
				},
				{
					title: 'Speech Builder',
					detail:
						'tick the cards in your block file and get one speech in the order of your flow, with a read time. no AI, just your own words.',
					component: BuilderScene
				},
				{
					title: 'The Little Things',
					detail:
						'notes on arguments that never get read out loud, speech and prep timers, and lock in for when you want everything else gone.',
					component: ListScene,
					props: { rows: ['prep 2:41', 'note to self', 'lock in', 'presentation mode'] }
				}
			]
		},
		{
			title: 'after the round',
			features: [
				{
					title: 'Tournament Workspaces',
					detail:
						'your whole tournament in one spot: rounds, flows, files and RFDs, so your ballots stop living in your camera roll.',
					component: ListScene,
					props: { rows: ['Winter Invitational', 'Round 1 flow', 'the RFD', 'judge notes'] }
				},
				{
					title: 'Flow Drive',
					detail:
						"folders, search, sort, trash and older versions. tap a flow and you're back at the table.",
					component: DriveScene
				},
				{
					title: 'Fabulous Files',
					detail: 'take your flow with you as an Excel file, or as a JSON file you can open again later.',
					component: ConvertScene
				},
				{
					title: 'Cloud Backup',
					detail:
						'no account. your flows are locked on your device before they leave, and a recovery key brings them to your other devices.',
					component: DriveScene
				}
			]
		},
		{
			title: 'wherever you are',
			features: [
				{
					title: 'No Signal, No Problem',
					detail:
						'for when the school wifi gives up: flowing, timers and your saved flows keep working, and there are Windows and Mac apps. rounds still need a connection.',
					component: OfflineScene
				},
				{
					title: 'Precise Personalization',
					detail: "colors, fonts, spacing. it's purple. i don't know why you'd change that.",
					component: SettingsScene
				}
			]
		}
	];
</script>

<main class:atTop>
	<header bind:this={first}>
		<div class="art" aria-hidden="true">
			<RoundTable {hover} size="var(--table)" />
		</div>
		<p class="name">Round Table{beta ? ` ${track}` : ''}</p>
		{#if beta}
			<h1>flow the<br /><em>{'revolution.'}</em></h1>
		{:else}
			<h1>debate flow,<br /><em>upgraded.</em></h1>
		{/if}
		<a
			href={beta ? `${base}/welcome` : app}
			class="button try"
			data-sveltekit-reload
			on:mouseenter={() => (hover = true)}
			on:mouseleave={() => (hover = false)}
			on:focus={() => (hover = true)}
			on:blur={() => (hover = false)}>{beta ? `Try the ${track}` : 'Try it'}</a
		>
		<!-- scrolls without putting #features in the address, and only this tap glides, so a reload doesn't replay it -->
		<a
			href="#features"
			class="more"
			aria-label="Scroll for more"
			on:click|preventDefault={() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })}
			><Icon name="arrowDown" size="2rem" /></a>
	</header>

	<div class="benefits" id="features">
		{#if !beta}
			<section class="core">
				<h2>Core, in beta</h2>
				<p>
					our faster engine. in our test, a partner's flow with 1,440 arguments opened in about a tenth
					of a second, five times quicker than before. still beta, so maybe don't debut it in finals.
				</p>
				<a class="button" href="/beta" data-sveltekit-reload>Try the Core beta</a>
			</section>
			<p class="teaser">
				also cooking: Revolution, where your flow turns into your speech.
				<a href="/revolution" data-sveltekit-reload>take a peek</a>
			</p>
		{/if}
		{#each beta ? [...newHere, ...extras.map((g) => ({ ...g, title: 'also in here' }))] : groups as group}
			<h2 use:reveal>{group.title}</h2>
			{#each group.features as feature}
				<Benefit {...feature} />
			{/each}
		{/each}
		{#if !beta}<section class="core" use:reveal>
			<h2>Desktop apps</h2>
			<p>
				for Windows and Mac. they're not paid-signed, so your computer will warn you the first time.
			</p>
			<a class="button" href="https://github.com/discorddegeneratewithpython/round-table/releases/latest">Download the desktop app</a>
		</section>{/if}
		{#if beta}
			<p class="fine" use:reveal>
				it's an early build, so things can break. flows you make here are saved apart from the
				<a href="/" data-sveltekit-reload>regular Round Table</a>, so download anything you care about.
			</p>
		{/if}
	</div>

	<a
		href={app}
		class="seat"
		use:reveal
		data-sveltekit-reload
		on:mouseenter={() => (hoverBottom = true)}
		on:mouseleave={() => (hoverBottom = false)}
		on:focus={() => (hoverBottom = true)}
		on:blur={() => (hoverBottom = false)}
	>
		<span class="minitable"><RoundTable hover={hoverBottom} size="11rem" /></span>
		<span class="big">Pull up a chair</span>
		<span class="button">Take a seat</span>
	</a>

	<footer>
		<a href="https://github.com/discorddegeneratewithpython/round-table" target="_blank"
			>Source code on GitHub</a
		>
		<span>·</span>
		<a href="https://github.com/Ashwagandhae/debate-flow" target="_blank">Built on Flower</a>
	</footer>
</main>

<svelte:head>
	<!-- hovering "Try it" fetches the app, so the click is instant on a laptop -->
	{@html `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["${beta ? base + '/welcome' : app}"],"eagerness":"moderate"}]}</scr` +
		`ipt>`}
</svelte:head>

<style>
	:global(body) {
		width: 100vw;
		height: 100vh;
		margin: 0;
		padding: 0;
		overflow-y: scroll;
		overflow-x: clip;
	}
	main {
		--purple: hsl(266, 52%, 48%);
		--purple-text: hsl(266, 55%, 42%);
		--purple-tint: hsl(266, 70%, 94%);
		width: min(1080px, 100% - 2rem);
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 4rem;
		padding-bottom: 2rem;
	}
	:global(body.dark) main {
		--purple-text: hsl(266, 80%, 78%);
		--purple-tint: hsl(266, 35%, 18%);
	}
	h1,
	h2,
	h3,
	p,
	ul {
		margin: 0;
		padding: 0;
	}
	h2,
	h3 {
		font-weight: var(--font-weight-bold);
	}
	li {
		list-style: none;
	}
	a {
		color: inherit;
		text-decoration: none;
	}
	footer {
		display: flex;
		align-items: center;
	}
	footer a:hover {
		color: var(--purple-text);
	}
	.button {
		display: inline-block;
		background: var(--purple);
		color: white;
		font-weight: var(--font-weight-bold);
		border-radius: 999px;
		padding: 0.85rem 1.6rem;
		transition: transform var(--transition-speed);
	}
	.button:hover {
		transform: translateY(-2px);
	}
	/* the first screen: the table, the line, one button */
	header {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.75rem;
		min-height: 100vh;
		min-height: 100svh;
		margin-bottom: -4rem;
		padding: 2rem 0 5rem;
		box-sizing: border-box;
		position: relative;
		text-align: center;
		--table: min(19rem, 58vw, 34svh);
	}
	.name {
		color: var(--text-weak);
		font-weight: var(--font-weight-bold);
		margin-bottom: -1rem;
	}
	.button.try {
		padding: 1rem 2.75rem;
		font-size: 1.15rem;
	}
	.more {
		position: absolute;
		bottom: 1.25rem;
		color: var(--text-weak);
		padding: 0.5rem;
	}
	h1 {
		font-weight: var(--font-weight-bold);
		font-size: clamp(2.6rem, 7vw, 4.6rem);
		line-height: 1.08;
		letter-spacing: -0.03em;
	}
	h1 em {
		font-style: normal;
		color: var(--purple-text);
	}
	.art {
		position: relative;
		width: var(--table);
		height: calc(var(--table) * 1.12);
	}
	.benefits {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		width: min(100%, 960px);
		margin: 0 auto;
		scroll-margin-top: 1rem;
	}
	.benefits h2 {
		margin: 3.5rem 0 0.25rem;
		text-align: center;
		font-size: clamp(1.6rem, 5vw, 2.25rem);
		letter-spacing: -0.02em;
		font-weight: var(--font-weight-bold);
		transition: opacity 0.6s ease, transform 0.6s ease;
	}
	.seat,
	footer {
		transition: opacity 0.6s ease, transform 0.6s ease;
	}
	main > :global(:not(header)) {
		transition: opacity 0.35s ease;
	}
	main.atTop > :global(:not(header)) {
		opacity: 0;
		pointer-events: none;
		transition: none;
	}
	main :global(.waiting) {
		opacity: 0;
		transform: translateY(30px);
	}
	.fine {
		max-width: 32rem;
		margin: 2rem auto 0;
		text-align: center;
		line-height: 1.7;
		color: var(--text-weak);
		transition: opacity 0.6s ease, transform 0.6s ease;
	}
	.fine a {
		color: var(--purple-text);
		text-decoration: underline;
	}
	.teaser {
		margin: 0;
		text-align: center;
		line-height: 1.7;
		color: var(--text-weak);
	}
	.teaser a {
		color: var(--purple-text);
		text-decoration: underline;
	}
	.core {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		text-align: center;
		padding: 2rem 1.5rem;
		border: 1px solid var(--purple-tint);
		border-radius: 20px;
	}
	.core h2 {
		margin: 0;
		font-size: 1.6rem;
	}
	.core p {
		max-width: 32rem;
		line-height: 1.7;
		color: var(--text-weak);
	}
	.seat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.25rem;
		width: min(100%, 960px);
		margin: 0 auto;
		box-sizing: border-box;
		padding: 3.5rem 1rem;
		border-radius: 24px;
		background: var(--purple-tint);
	}
	.minitable {
		position: relative;
		display: block;
		width: 11rem;
		height: 11rem;
	}
	.big {
		font-size: clamp(2rem, 6vw, 3rem);
		font-weight: var(--font-weight-bold);
		letter-spacing: -0.02em;
		text-align: center;
	}
	footer {
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		font-size: 0.85rem;
		color: var(--text-weak);
	}
	@media (max-width: 760px) {
		header {
			margin-bottom: -3rem;
		}
		main {
			gap: 3rem;
		}
	}
</style>
