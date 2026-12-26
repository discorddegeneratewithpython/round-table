<script lang="ts">
	import { onDestroy } from 'svelte';
	import { settings } from '$lib/models/settings';

	// Each vibe is a primary and a secondary hue, one per side of the flow.
	const vibes = [
		{ name: 'Lagoon', hue: 192, second: 26 },
		{ name: 'Violet', hue: 262, second: 162 },
		{ name: 'Crimson', hue: 350, second: 215 },
		{ name: 'Forest', hue: 148, second: 318 },
		{ name: 'Gold', hue: 38, second: 232 },
		{ name: 'Bubblegum', hue: 322, second: 188 }
	];
	let open = false;
	let dark = false;
	let hue = settings.data.accentHue.value as number;
	onDestroy(
		settings.subscribe(['accentHue', 'colorTheme'], () => {
			hue = settings.data.accentHue.value as number;
		})
	);
	function refreshDark() {
		dark = document.body.classList.contains('dark');
	}
	function watchTheme(_: HTMLElement) {
		refreshDark();
		const observer = new MutationObserver(refreshDark);
		observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
		return { destroy: () => observer.disconnect() };
	}
	function toggleDark() {
		settings.setValue('colorTheme', document.body.classList.contains('dark') ? 1 : 2);
		settings.saveToLocalStorage();
	}
	function pick(primary: number, secondary: number) {
		settings.setValue('accentHue', primary);
		settings.setValue('accentSecondaryHue', secondary);
		settings.saveToLocalStorage();
	}
</script>

<div class="vibe" use:watchTheme>
	<button type="button" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} on:click={toggleDark}>
		{dark ? '☀' : '☾'}
	</button>
	<button type="button" aria-label="Accent color" aria-expanded={open} on:click={() => (open = !open)}>
		<span class="dot" />
	</button>
	{#if open}
		<div class="panel" role="group" aria-label="Accent color choices">
			<div class="swatches">
				{#each vibes as vibe}
					<button
						type="button"
						class="swatch"
						aria-label={vibe.name}
						title={vibe.name}
						aria-pressed={hue === vibe.hue}
						style={`background: linear-gradient(135deg, hsl(${vibe.hue} 70% 45%) 50%, hsl(${vibe.second} 80% 55%) 50%) border-box`}
						on:click={() => pick(vibe.hue, vibe.second)}
					/>
				{/each}
			</div>
			<label>
				Any color
				<input
					type="range"
					min="0"
					max="360"
					value={hue}
					on:input={(e) => pick(Number(e.currentTarget.value), (Number(e.currentTarget.value) + 180) % 360)}
				/>
			</label>
		</div>
	{/if}
</div>

<style>
	.vibe {
		display: flex;
		gap: 6px;
		position: relative;
	}
	.vibe > button {
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		border: 1px solid var(--background-active);
		border-radius: var(--border-radius);
		background: var(--background-indent);
		color: var(--text);
		cursor: pointer;
		font-size: 1.1rem;
	}
	.dot {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: linear-gradient(135deg, hsl(var(--accent-hue) 70% 48%) 50%, hsl(var(--accent-secondary-hue) 80% 55%) 50%);
	}
	.panel {
		position: absolute;
		top: 46px;
		left: 0;
		z-index: 1200;
		width: 168px;
		padding: 10px;
		border-radius: var(--border-radius);
		background: var(--background);
		border: 1px solid var(--background-active);
		box-shadow: 0 12px 32px hsl(228 40% 5% / 0.35);
		font-size: 0.8rem;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(3, 44px);
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 8px;
	}
	.swatch {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: 2px solid transparent;
		cursor: pointer;
	}
	.swatch[aria-pressed='true'] {
		border-color: var(--text);
	}
	input {
		width: 100%;
		accent-color: var(--brand);
	}
	@media (max-width: 700px) {
		.panel {
			left: auto;
			right: 0;
		}
	}
</style>
