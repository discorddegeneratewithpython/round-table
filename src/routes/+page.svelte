<script lang="ts">
	import Benefit from '$lib/components/Benefit.svelte';
	import Icon from '$lib/components/Icon.svelte';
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

	import RoundTable from '$lib/components/scenes/RoundTable.svelte';

	let hover = false;
	let hoverBottom = false;
</script>

<main>
	<article>
		<section class="title">
			<div class="words">
				<h1>Round Table</h1>
				<p>An easier way to flow.</p>
				<p>A better way to debate.</p>
			</div>
			<a href="./app" class="flowerholder" data-sveltekit-reload>
				<RoundTable {hover} />
				<button
					on:mouseenter={() => (hover = true)}
					on:mouseover={() => (hover = true)}
					on:focus={() => (hover = true)}
					on:mouseleave={() => (hover = false)}
					on:mouseout={() => (hover = false)}
					on:blur={() => (hover = false)}
					class="tryit">Try it</button
				>
			</a>
		</section>
		<div class="why">
			<Icon name="arrowDown" size="3rem" />
		</div>
		<section class="benefits">
			<Benefit
				title="Flow Drive"
				detail="Your flows live in folders, like a drive. Search, sort, move and rename them, tap one and you're at the table. Home takes you back without losing anything."
				component={DriveScene}
			/>
			<Benefit
				title="Speech Builder"
				detail="Upload your block file, tick the cards, and get one speech in the order of your flow, with a read time. No AI, just your own words."
				component={BuilderScene}
			/>
			<Benefit
				title="Speech Drop"
				detail="Start a round, send the code, and drop a PDF or Word file. Everyone in the room can read it and download the real thing."
				component={DropScene}
			/>
			<Benefit
				title="Super Spacing"
				detail="Stop guessing how many responses your opponent will make—arguments will automatically move out of the way."
				component={SpacingScene}
			/>
			<Benefit
				title="Optimal Organization"
				detail="Organize and rearrange your flow sheets quickly with color-coded and renamable tabs. "
				component={TabScene}
			/>
			<Benefit
				title="Partner Flow and Sharing"
				detail="Give your partner the round's partner code to see and edit each other's flows. Opponents can't. You can also share a flow live. No sign-in."
				component={SharingScene}
			/>
			<Benefit
				title="Fabulous Files"
				detail="Download your flow as an Excel file, or as a JSON file you can open again later."
				component={ConvertScene}
			/>
			<Benefit
				title="Minimal Mousing"
				detail="Use the arrow keys and keyboard shortcuts to edit your flow, and leave your mouse alone."
				component={KeyboardScene}
			/>
			<Benefit
				title="Precise Personalization"
				detail="Change the color theme, font, accent colors, spacing, and more to customize your flow."
				component={SettingsScene}
			/>
			<Benefit
				title="No Signal, No Problem"
				detail="Open it once and flowing, timers, saved flows and the speech builder keep working offline. Rounds and sharing still need a connection. Flows are saved in your browser, so download the ones that matter."
				component={OfflineScene}
			/>
		</section>
		<a
			href="./app"
			data-sveltekit-reload
			on:mouseenter={() => (hoverBottom = true)}
			on:mouseleave={() => (hoverBottom = false)}
			on:focus={() => (hoverBottom = true)}
			on:blur={() => (hoverBottom = false)}
		>
			<section class="tryagain">
				<span class="minitable">
					<RoundTable hover={hoverBottom} size="var(--mini)" />
					<span class="disc"><Icon name="arrowRight" size="3.5rem" /></span>
				</span>
				<span>Take a seat</span>
			</section>
		</a>
		<section class="footer">
			<a href="https://github.com/discorddegeneratewithpython/round-table" target="_blank"
				>Source code on GitHub</a
			>
			&nbsp;·&nbsp;
			<a href="https://github.com/Ashwagandhae/debate-flow" target="_blank">Built on Flower</a>
		</section>
	</article>
</main>

<svelte:head>
	<!-- hovering "Try it" fetches the app, so the click is instant on a laptop -->
	{@html `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["/app"],"eagerness":"moderate"}]}</scr` +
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
		display: flex;
		flex-direction: column;
		align-items: center;

		height: auto;
		box-sizing: border-box;
		position: relative;
		overflow-x: hidden;
	}
	article {
		display: flex;
		flex-direction: column;

		width: 80vw;
		height: auto;
		padding: var(--padding);
		box-sizing: border-box;
		padding: 10rem 0 0 0;
		gap: var(--padding);
	}

	section.title {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		padding: 3rem;
		width: 100%;
		min-height: 30rem;
		border-radius: var(--border-radius);
		box-sizing: border-box;
	}
	div.why {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: auto;
		padding: 4rem 0;
		color: var(--text-weak);
	}

	div.words {
		z-index: 1000;
		width: 100%;
		height: auto;
		font-size: 2rem;

		/* padding: 0 3rem; */
	}
	.words p {
		margin: 0;
		line-height: 3.5rem;
	}
	.words h1 {
		padding-bottom: 2rem;
	}

	h1 {
		font-size: 5rem;
		font-weight: var(--font-weight-bold);
		white-space: nowrap;
	}

	a {
		display: block;
		color: inherit;
		text-decoration: none;
	}
	.flowerholder {
		position: relative;
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: auto;
	}
	button.tryit {
		font-size: 3rem;
		font-weight: var(--font-weight-bold);
		padding: 3rem;

		color: inherit;
		display: flex;
		flex-direction: row;
		align-items: center;
		border: none;
		border-radius: calc(var(--border-radius));
		background: transparent;
		gap: 1rem;
	}
	/* the gray "Try it" disc in the middle of the table */
	.flowerholder button.tryit {
		position: relative;
		width: 13rem;
		height: 13rem;
		padding: 0;
		justify-content: center;
		white-space: nowrap;
		border-radius: 50%;
		background: hsl(220, 8%, 84%);
		cursor: pointer;
	}
	:global(body.dark) .disc,
	:global(body.dark) .flowerholder button.tryit {
		background: hsl(220, 7%, 30%);
	}

	section.benefits {
		display: flex;
		flex-direction: column;
		width: 100%;
		gap: var(--padding);
		height: auto;
	}
	section.tryagain {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;

		width: 100%;
		height: auto;
		border-radius: var(--border-radius);
		box-sizing: border-box;
		background: var(--background);
		transition: background var(--transition-speed) ease-in-out;
	}
	section.tryagain {
		flex-direction: column;
		gap: 1.25rem;
		padding: 2rem 1rem;
		--mini: 14rem;
		font-size: 3rem;
		line-height: 1.1;
		letter-spacing: -0.02em;
		font-weight: var(--font-weight-bold);
	}
	.minitable {
		position: relative;
		width: var(--mini);
		height: var(--mini);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.disc {
		position: relative;
		width: calc(var(--mini) / 2);
		height: calc(var(--mini) / 2);
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background: hsl(220, 8%, 84%);
	}
	.tryagain:hover {
		background: var(--table-tint);
	}
	section.footer {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;
		padding: 20rem 1rem 1rem 1rem;
		width: 100%;
		height: auto;
		border-radius: var(--border-radius);
		box-sizing: border-box;
	}
	@media (max-width: 700px) {
		h1 {
			font-size: 3rem;
		}
		.words {
			display: flex;
			flex-direction: column;
			align-items: center;
		}
		.words p {
			font-size: 1.5rem;
		}

		.tryit {
			font-size: 2rem;
		}
		article {
			padding-top: 2rem;
			width: calc(100vw - 2rem);
		}
		.words h1 {
			padding-bottom: 1rem;
		}
		.words p {
			line-height: 2.25rem;
		}

		.flowerholder {
			margin: 7rem 0 3rem;
		}

		section.title {
			flex-direction: column;
			padding: 1rem;
			gap: 2rem;
		}

		section.tryagain {
			--mini: 13rem;
			font-size: 2.75rem;
		}
	}
</style>
