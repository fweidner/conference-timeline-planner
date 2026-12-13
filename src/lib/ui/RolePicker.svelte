<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import RoleChip from './RoleChip.svelte';

	let { value, onchange, label = 'Roles' }: { value: string[]; onchange: (v: string[]) => void; label?: string } = $props();
	let open = $state(false);
	let root: HTMLElement;
	const toggle = (code: string) => onchange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
</script>

<svelte:window onclick={(e) => open && !root.contains(e.target as Node) && (open = false)} />

<div class="rp" bind:this={root}>
	<button type="button" class="rbtn" aria-haspopup="true" aria-expanded={open} aria-label="{label}: {value.join(', ') || 'none'}" onclick={() => (open = !open)}>
		{#each value as r (r)}<RoleChip code={r} />{:else}<span class="none">no role</span>{/each}
	</button>
	{#if open}
		<div class="pop">
			{#each plan.data?.roles ?? [] as r (r.code)}
				<label class="opt-l"><input type="checkbox" checked={value.includes(r.code)} onchange={() => toggle(r.code)} /> <RoleChip code={r.code} /> <span class="meta">{r.name}</span></label>
			{/each}
		</div>
	{/if}
</div>

<style>
	.rp {
		position: relative;
	}
	.rbtn {
		display: flex;
		gap: 3px;
		flex-wrap: wrap;
		border: 1px solid transparent;
		background: none;
		border-radius: 5px;
		padding: 2px 4px;
		cursor: pointer;
		min-height: 24px;
		align-items: center;
	}
	.rbtn:hover {
		border-color: var(--line-2);
	}
	.none {
		font-size: 11px;
		color: var(--warn);
	}
	.pop {
		top: 28px;
		left: 0;
		min-width: 300px;
	}
	.meta {
		white-space: nowrap;
	}
</style>
