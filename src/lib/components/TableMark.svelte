<script lang="ts">
	import { base } from '$app/paths';
	// The Round Table logo. With `spin` it doubles as the loading indicator.
	export let size = 20;
	export let spin = false;
</script>

<img
	class="table-mark"
	class:spin
	src="{base}/favicon.png?v=3"
	alt=""
	aria-hidden="true"
	width={size}
	height={size}
/>

<style>
	img {
		display: inline-block;
		vertical-align: middle;
		flex: none;
	}
	.spin {
		animation: table-spin 1.6s linear infinite;
	}
	@keyframes table-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}
</style>
