<script lang="ts">
	import RoundTable from '$lib/components/scenes/RoundTable.svelte';
	import Icon from '$lib/components/Icon.svelte';

	let hover = false;
	let hoverBottom = false;

	// each part fades up the first time it scrolls into view
	function reveal(node: HTMLElement) {
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		node.classList.add('waiting');
		const watch = new IntersectionObserver(
			([seen]) => {
				if (!seen.isIntersecting) return;
				node.classList.remove('waiting');
				watch.disconnect();
			},
			{ rootMargin: '0px 0px -12% 0px' }
		);
		watch.observe(node);
		return { destroy: () => watch.disconnect() };
	}

	const github = 'https://github.com/discorddegeneratewithpython/round-table';

	const groups = [
		{
			title: 'during the round',
			items: [
				['Speech drop', 'For every "wait, can you send me that?" Share a round code, drop a PDF or Word file.'],
				['Partner flow', "Peek at your partner's flow (and fix it) while they're still writing. Opponents can't."],
				['Speech builder', 'Your flow and your blocks, stacked into a speech you can read, with a read time.'],
				['Notes and prep marks', 'Little reminders to yourself that never get read out loud.'],
				['Timers', 'Speech and prep clocks that keep running when you close them, with an optional beep.'],
				['Lock in', "One tap and everything you don't need is gone."]
			]
		},
		{
			title: 'after the round',
			items: [
				['Tournament workspaces', 'Your whole tournament in one spot, so your RFDs stop living in your camera roll.'],
				['Your drive', 'Folders, search, trash and older versions for every flow.'],
				['Yours to keep', 'Download a flow as Excel or JSON, or back up everything at once.']
			]
		},
		{
			title: 'wherever you are',
			items: [
				['Five formats', 'PF, LD, Policy, Congress and Worlds, so bring whoever.'],
				['Phone and laptop', 'Arrow keys and shortcuts on a laptop. Add it to your home screen on a phone.'],
				['Offline', 'For when the school wifi gives up. Rounds and sharing still need a connection.'],
				['Desktop apps', 'Windows and Mac, if you like it in its own window.'],
				['Make it yours', "Colors, fonts and spacing. It's purple. I don't know why you'd change that."]
			]
		}
	];
</script>

<main>
	<header>
		<div class="art" aria-hidden="true">
			<RoundTable {hover} size="var(--table)" />
		</div>
		<p class="name">Round Table</p>
		<h1>debate flow,<br /><em>upgraded.</em></h1>
		<a
			href="./app"
			class="button try"
			data-sveltekit-reload
			on:mouseenter={() => (hover = true)}
			on:mouseleave={() => (hover = false)}
			on:focus={() => (hover = true)}
			on:blur={() => (hover = false)}>Try it</a
		>
		<a href="#more" class="more" aria-label="Scroll for more"><Icon name="arrowDown" size="2rem" /></a>
	</header>

	<div class="intro" id="more" use:reveal>
		<p class="hello">hey, this is Round Table</p>
		<p class="lead">
			Flow the round, send speeches, work with your partner and keep your whole tournament in one
			place. It's free. No account, no sign up.
		</p>
	</div>

	<img
		use:reveal
		class="shot"
		src="/landing/flow.webp"
		width="1391"
		height="826"
		alt="A round being flowed in Round Table: affirmative arguments in purple, responses in orange"
	/>

	<section class="core" aria-labelledby="core" use:reveal>
		<p class="tag">new · in beta</p>
		<h2 id="core">Core</h2>
		<p class="lead">The new efficient engine. Big flows stay quick.</p>
		<ul>
			<li><b>Only what changed</b> Type in one card and only that card redraws.</li>
			<li><b>Only what you see</b> Cards far off screen wait until you scroll to them.</li>
			<li><b>About twice as fast</b> That's how quickly an 800 argument test flow opened.</li>
		</ul>
		<a href="/beta/app" class="button light" data-sveltekit-reload>Try the Core beta</a>
		<p class="fine">Still being tested, so keep real rounds on the main app.</p>
	</section>

	<div id="features">
		{#each groups as group}
			<section aria-label={group.title} use:reveal>
				<h2>{group.title}</h2>
				<ul class="cards">
					{#each group.items as [title, detail]}
						<li>
							<h3>{title}</h3>
							<p>{detail}</p>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>

	<section class="phones" use:reveal>
		<h2>yes, it works on your phone</h2>
		<img
			class="shot"
			src="/landing/phones.webp"
			width="1435"
			height="801"
			loading="lazy"
			alt="Round Table on three phones: a flow, a tournament round and the table"
		/>
	</section>

	<a
		href="./app"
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
		<a href={github} target="_blank">Source code on GitHub</a>
		<span>·</span>
		<a href="https://github.com/Ashwagandhae/debate-flow" target="_blank">Built on Flower</a>
		<span>·</span>
		<span>GPL-3.0</span>
	</footer>
</main>

<svelte:head>
	<!-- hovering "Try it" fetches the app, so the click is instant on a laptop -->
	{@html `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["/app"],"eagerness":"moderate"}]}</scr` +
		`ipt>`}
</svelte:head>

<style>
	:global(html) {
		scroll-behavior: smooth;
	}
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
	main > :global(*),
	#features > :global(*) {
		transition: opacity 0.6s ease, transform 0.6s ease;
	}
	main :global(.waiting) {
		opacity: 0;
		transform: translateY(40px);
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
	.intro {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		text-align: center;
		scroll-margin-top: 4rem;
		padding-top: 4rem;
	}
	.hello,
	.tag {
		color: var(--purple-text);
		font-weight: var(--font-weight-bold);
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
	.lead {
		font-size: 1.15rem;
		line-height: 1.8;
		max-width: 34rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	.art {
		position: relative;
		width: var(--table);
		height: calc(var(--table) * 1.12);
	}
	.shot {
		display: block;
		width: 100%;
		height: auto;
		border-radius: 16px;
		box-shadow: 0 24px 60px hsl(266 50% 20% / 0.22);
	}
	.core {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1.25rem;
		padding: 3rem;
		border-radius: 24px;
		color: white;
		background: linear-gradient(135deg, hsl(266, 52%, 42%), hsl(266, 55%, 24%));
	}
	.core .tag {
		color: hsl(266, 90%, 88%);
		margin-bottom: -1rem;
	}
	.core h2 {
		font-size: clamp(3rem, 9vw, 5rem);
		letter-spacing: -0.03em;
		line-height: 1.1;
	}
	.core ul {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.75rem;
		width: 100%;
	}
	.core li {
		background: hsl(0 0% 100% / 0.1);
		border-radius: 14px;
		padding: 1rem;
		line-height: 1.6;
	}
	.core li b {
		display: block;
	}
	.button.light {
		background: white;
		color: hsl(266, 55%, 32%);
	}
	.fine {
		font-size: 0.85rem;
		opacity: 0.8;
	}
	#features {
		display: flex;
		flex-direction: column;
		gap: 2.5rem;
		scroll-margin-top: 1rem;
	}
	#features h2,
	.phones h2 {
		font-size: 1.6rem;
		margin-bottom: 1rem;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
		gap: 0.75rem;
	}
	.cards li {
		background: var(--background);
		border-radius: 14px;
		border-left: 3px solid var(--purple);
		padding: 1.1rem 1.25rem;
	}
	.cards h3 {
		font-size: 1.05rem;
		margin-bottom: 0.4rem;
	}
	.cards p {
		line-height: 1.6;
		color: var(--text-weak);
	}
	.seat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.25rem;
		padding: 3rem 1rem;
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
		main {
			gap: 3rem;
		}
		header {
			margin-bottom: -3rem;
		}
		.core {
			padding: 1.75rem 1.25rem;
		}
		.core ul {
			grid-template-columns: 1fr;
		}
	}
</style>
