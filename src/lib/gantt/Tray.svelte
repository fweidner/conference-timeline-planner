<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import Icon from '#lib/ui/Icon.svelte';

	let { ondragstart }: { ondragstart?: (e: PointerEvent, id: string) => void } = $props();
	const items = $derived(plan.tasks.filter((t) => !t.start));
</script>

{#if items.length}
	<div class="tray no-print" role="region" aria-label="Unscheduled items">
		<span class="lbl">Unscheduled <span class="num">{items.length}</span></span>
		{#each items as t (t.id)}
			<button
				class="item"
				class:still={!ondragstart}
				class:sel={view.selected === t.id}
				title="{t.title}{ondragstart ? ' · drag onto the chart to schedule it' : ''}"
				onpointerdown={(e) => ondragstart?.(e, t.id)}
				onclick={() => view.select(t.id)}
				ondblclick={() => (view.drawerId = t.id)}
			>
				{#if ondragstart}<Icon name="grip" size={12} />{/if}
				{#if t.kind === 'buffer'}<span class="tag">buffer</span>{:else if t.handoff}<span class="tag">{t.handoff.direction === 'in' ? '←' : '→'} {t.handoff.counterpart}</span>{:else if t.kind === 'milestone'}<span class="ms"></span>{/if}
				<span class="t">{t.title}</span>
			</button>
		{/each}
	</div>
{/if}

<style>
	.tray {
		border-top: 1px solid var(--line-2);
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 16px;
		font-size: 12px;
		color: var(--ink-3);
		background: var(--surface);
		overflow-x: auto;
		flex: none;
	}
	.lbl {
		white-space: nowrap;
		font-weight: 550;
	}
	.item {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 3px 10px 3px 6px;
		border: 1px solid var(--line-2);
		background: var(--bg);
		border-radius: 6px;
		color: var(--ink);
		cursor: grab;
		font-size: 12px;
		max-width: 340px;
		flex: none;
		touch-action: none;
	}
	.item.still {
		cursor: pointer;
		padding-left: 10px;
	}
	.item.sel {
		border-color: var(--focus);
	}
	.item .t {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ms {
		width: 8px;
		height: 8px;
		transform: rotate(45deg);
		box-shadow: inset 0 0 0 1.5px var(--ink);
		border-radius: 1px;
		flex: none;
	}
</style>
