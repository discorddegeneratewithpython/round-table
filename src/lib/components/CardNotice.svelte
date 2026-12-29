<script lang="ts">
	export let name = '';
	export let text = '';
	export let attempted = false;
</script>

<div class="card-edit-notice" class:attempted aria-live="polite"
	aria-label={name ? (attempted ? `Can't edit this card. ${name} is editing.` : `${name} is editing this card.`) : undefined}>
	{text || (attempted ? `${name} is editing` : name)}
</div>

<style>
	.card-edit-notice {
		margin: 1px var(--padding) 3px;
		color: var(--text);
		text-align: right;
		font-size: .68rem;
		line-height: 1.25;
		overflow-wrap: anywhere;
		max-width: 100%;
		opacity: .72;
	}
	.attempted { opacity: 1; font-weight: 600; }
</style>
