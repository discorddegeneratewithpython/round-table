<script lang="ts">
	import { revolution } from '$lib/beta/track';
	import { onDestroy } from 'svelte';
	import { settings } from '$lib/models/settings';
	import Icon from './Icon.svelte';

	// Color pairs: the first hue is aff, the second is neg.
	const pairs = [
		{ name: 'Purple / Orange', aff: 266, neg: 26 },
		{ name: 'Green / Red', aff: 140, neg: 355 },
		{ name: 'Blue / Red', aff: 215, neg: 355 },
		{ name: 'Blue / Orange', aff: 215, neg: 26 },
		{ name: 'Blue / Green', aff: 215, neg: 140 },
		{ name: 'Teal / Orange', aff: 192, neg: 26 },
		{ name: 'Violet / Gold', aff: 265, neg: 40 },
		{ name: 'Purple / Green', aff: 266, neg: 140 }
	];
	export let captions = false;
	let open = false;
	let dark = false;
	let aff = settings.data.accentHue.value as number;
	let neg = settings.data.accentSecondaryHue.value as number;
	let pastel = settings.data.pastel.value as number;
	let cardGray = settings.data.cardGray.value as number;
	onDestroy(
		settings.subscribe(['accentHue', 'accentSecondaryHue', 'pastel', 'cardGray'], () => {
			cardGray = settings.data.cardGray.value as number;
			pastel = settings.data.pastel.value as number;
			aff = settings.data.accentHue.value as number;
			neg = settings.data.accentSecondaryHue.value as number;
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
	function setPastel(value: number) {
		settings.setValue('pastel', value);
		settings.saveToLocalStorage();
	}
	function setCardGray(value: number) {
		settings.setValue('cardGray', value);
		settings.saveToLocalStorage();
	}
	function pick(primary: number, secondary: number) {
		settings.setValue('accentHue', primary);
		settings.setValue('accentSecondaryHue', secondary);
		settings.saveToLocalStorage();
	}
</script>

<div class="vibe" use:watchTheme>
	<button
		type="button"
		aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
		on:click={toggleDark}
	>
		<Icon name={dark ? 'sun' : 'moon'} size="1.15rem" />
		{#if revolution || captions}<small class="caption">theme</small>{/if}
	</button>
	<button
		type="button"
		aria-label="Aff and neg colors"
		aria-expanded={open}
		on:click={() => (open = !open)}
	>
		<span class="dot" />
		{#if revolution || captions}<small class="caption">colors</small>{/if}
	</button>
	{#if open}
		<div class="panel" role="group" aria-label="Aff and neg color choices">
			<div class="pairs">
				{#each pairs as pair}
					<button
						type="button"
						class="pair"
						aria-pressed={aff === pair.aff && neg === pair.neg}
						on:click={() => pick(pair.aff, pair.neg)}
					>
						<span
							class="chip"
							style={`background: linear-gradient(90deg, hsl(${pair.aff} 72% 45%) 50%, hsl(${pair.neg} 72% 50%) 50%)`}
						/>
						{pair.name}
					</button>
				{/each}
			</div>
			<label>
				Aff color
				<input
					type="range"
					min="0"
					max="360"
					value={aff}
					on:input={(e) => pick(Number(e.currentTarget.value), neg)}
				/>
			</label>
			<label>
				Neg color
				<input
					type="range"
					min="0"
					max="360"
					value={neg}
					on:input={(e) => pick(aff, Number(e.currentTarget.value))}
				/>
			</label>
			<label>
				Pastel
				<input
					type="range"
					min="0"
					max="100"
					value={pastel}
					on:input={(e) => setPastel(Number(e.currentTarget.value))}
				/>
			</label>
			<label>
				Gray cards
				<input
					type="range"
					min="0"
					max="100"
					value={cardGray}
					on:input={(e) => setCardGray(Number(e.currentTarget.value))}
				/>
			</label>
		</div>
	{/if}
</div>

<style>
	.caption {
		display: none;
	}
	@media (max-width: 700px) {
		.caption {
			display: block;
			font-size: 10px;
			line-height: 11px;
			opacity: 0.75;
		}
		.vibe > button {
			flex-direction: column;
			justify-content: center;
		}
	}
	.vibe {
		display: flex;
		gap: 2px;
		position: relative;
	}
	.vibe > button {
		width: 32px;
		height: 32px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		border-radius: var(--border-radius);
		background: none;
		color: var(--text);
		cursor: pointer;
		font-size: 1.1rem;
	}
	.vibe > button:hover,
	.vibe > button[aria-expanded='true'] {
		background: var(--background-indent);
	}
	.dot {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: linear-gradient(
			135deg,
			hsl(var(--accent-hue) 70% 48%) 50%,
			hsl(var(--accent-secondary-hue) 80% 55%) 50%
		);
	}
	.panel {
		position: absolute;
		top: 38px;
		left: 0;
		z-index: 1200;
		width: 244px;
		box-sizing: border-box;
		padding: 10px;
		border-radius: var(--border-radius);
		background: var(--background);
		border: 1px solid var(--background-active);
		box-shadow: 0 12px 32px hsl(228 40% 5% / 0.35);
		font-size: 0.8rem;
	}
	.pairs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
		margin-bottom: 8px;
	}
	.pair {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		min-height: 52px;
		padding: 6px 2px;
		border: 2px solid var(--background-active);
		border-radius: 8px;
		background: none;
		color: var(--text);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.pair[aria-pressed='true'] {
		border-color: var(--text);
		font-weight: 700;
	}
	.chip {
		width: 100%;
		max-width: 80px;
		height: 18px;
		border-radius: 999px;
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
