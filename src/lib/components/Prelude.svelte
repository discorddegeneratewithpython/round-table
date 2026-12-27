<script lang="ts">
	import Tutorial from './Tutorial.svelte';
	import Library from './Library.svelte';
	import { library } from '$lib/models/library';
	import { savedNodesDatas } from '$lib/models/autoSave';

	let showTutorial = false;
	$: savedFlowsExist =
		Object.keys($savedNodesDatas).length > 0 || Object.keys($library.folders).length > 0;
</script>

{#if savedFlowsExist && !showTutorial}
	<Library tutorial={() => (showTutorial = true)} />
{:else}
	<Tutorial bind:showTutorial {savedFlowsExist} />
{/if}
