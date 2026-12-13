<script lang="ts">
	import type { Snippet } from 'svelte';
	let { label, active = false, children, button, width = 260, align = 'left' }: { label: string; active?: boolean; children: Snippet; button: Snippet; width?: number; align?: 'left' | 'right' } = $props();
	let open = $state(false);
	let root: HTMLElement;
</script>

<svelte:window
	onclick={(e) => open && !root.contains(e.target as Node) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (e.preventDefault(), (open = false))}
/>

<div class="pw" bind:this={root}>
	<button type="button" class="chip" class:set={active} aria-haspopup="true" aria-expanded={open} aria-label={label} onclick={() => (open = !open)}>
		{@render button()}
	</button>
	{#if open}
		<div class="pop" style:width="{width}px" style:right={align === 'right' ? '0' : undefined} style:left={align === 'left' ? '0' : undefined}>
			{@render children()}
		</div>
	{/if}
</div>

<style>
	.pw {
		position: relative;
	}
	.pop {
		top: 32px;
		max-height: 70vh;
		overflow: auto;
	}
</style>
