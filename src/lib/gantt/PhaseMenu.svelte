<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { PHASE_COLORS, type Phase } from '#lib/core/types.ts';
	import { plural } from '#lib/core/format.ts';
	import { portal } from '#lib/ui/portal.ts';
	import Icon from '#lib/ui/Icon.svelte';

	/** Phase actions for admins, from the phase's header row on the timeline. `shown`: the phase ids on the timeline, in order. */
	let { phase, shown, onrename }: { phase: Phase; shown: number[]; onrename: () => void } = $props();

	let open = $state(false);
	let btn: HTMLButtonElement;
	let popEl = $state<HTMLElement>();
	let pos = $state('');

	// move past the neighbour on screen, not one the filters hide (else nothing seems to move)
	const ordered = $derived(shown.filter((id) => plan.data?.phases.some((p) => p.id === id && !p.isHandoff)));
	const idx = $derived(ordered.indexOf(phase.id));
	const count = $derived(plan.data?.tasks.filter((t) => t.phaseId === phase.id).length ?? 0);

	function show() {
		const r = btn.getBoundingClientRect();
		const width = 232;
		const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
		const below = window.innerHeight - r.bottom;
		pos = below < 260 && r.top > below ? `left:${left}px;bottom:${window.innerHeight - r.top + 4}px` : `left:${left}px;top:${r.bottom + 4}px`;
		open = true;
	}
	const inside = (n: EventTarget | null) => !!n && (btn.contains(n as Node) || !!popEl?.contains(n as Node));
	async function act(fn: () => Promise<unknown>) {
		open = false;
		await fn();
	}
</script>

<svelte:window
	onclick={(e) => open && !inside(e.target) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (e.preventDefault(), (open = false))}
	onresize={() => (open = false)}
	onscrollcapture={(e) => open && !inside(e.target) && (open = false)}
/>

<button
	type="button"
	class="addbtn"
	bind:this={btn}
	aria-haspopup="true"
	aria-expanded={open}
	aria-label="Phase options for {phase.name}"
	title="Phase options"
	onclick={() => (open ? (open = false) : show())}
>
	<Icon name="more" size={12} />
</button>

{#if open}
	<div class="pop pmenu" use:portal bind:this={popEl} style={pos} role="menu" aria-label="{phase.name} options">
		<h3>Colour</h3>
		<div class="sws">
			{#each Array(PHASE_COLORS) as _, c (c)}
				<button
					type="button"
					role="menuitemradio"
					aria-checked={c === phase.color}
					aria-label="Colour {c + 1}"
					class:on={c === phase.color}
					style="background:var(--p{c});border-color:var(--p{c}s)"
					onclick={() => act(() => plan.updatePhase(phase.id, { color: c }))}
				></button>
			{/each}
		</div>
		{#if phase.isHandoff}
			<p class="hint">The Hand-offs lane keeps its name and always stays last.</p>
		{:else}
			<div class="sep"></div>
			<button type="button" role="menuitem" class="mi" onclick={() => act(async () => onrename())}><Icon name="edit" size={12} /> Rename</button>
			<button type="button" role="menuitem" class="mi" disabled={idx <= 0} onclick={() => act(() => plan.updatePhase(phase.id, { move: 'up', past: ordered[idx - 1] }))}>
				<span class="ar">↑</span> Move up
			</button>
			<button type="button" role="menuitem" class="mi" disabled={idx < 0 || idx >= ordered.length - 1} onclick={() => act(() => plan.updatePhase(phase.id, { move: 'down', past: ordered[idx + 1] }))}>
				<span class="ar">↓</span> Move down
			</button>
			<div class="sep"></div>
			<button type="button" role="menuitem" class="mi danger" disabled={count > 0} onclick={() => act(() => plan.deletePhase(phase.id))}>
				<Icon name="trash" size={12} /> Delete phase
			</button>
			{#if count > 0}<p class="hint">Holds {plural(count, 'item')}. Move or delete them first.</p>{/if}
		{/if}
	</div>
{/if}

<style>
	.pmenu {
		position: fixed;
		width: 232px;
		z-index: 60;
		font-weight: 450;
	}
	.sws {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
		padding: 0 4px 4px;
	}
	.sws button {
		width: 20px;
		height: 20px;
		border-radius: 5px;
		border: 1px solid;
		cursor: pointer;
		padding: 0;
	}
	.sws button.on {
		outline: 2px solid var(--ink);
		outline-offset: 1px;
	}
	.sep {
		height: 1px;
		background: var(--line);
		margin: 6px 0;
	}
	.mi {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		border: 0;
		background: none;
		text-align: left;
		padding: 5px 6px;
		border-radius: 5px;
		font: inherit;
		color: var(--ink);
		cursor: pointer;
	}
	.mi:hover:not(:disabled),
	.mi:focus-visible {
		background: var(--surface);
	}
	.mi:disabled {
		color: var(--ink-3);
		cursor: default;
	}
	.mi.danger:not(:disabled) {
		color: var(--err);
	}
	.ar {
		width: 12px;
		text-align: center;
	}
	.hint {
		margin: 4px 6px 2px;
		color: var(--ink-3);
		font-size: 11.5px;
	}
	.addbtn {
		border: 1px solid transparent;
		background: none;
		color: var(--ink-3);
		border-radius: 5px;
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
		cursor: pointer;
		flex: none;
	}
	.addbtn:hover,
	.addbtn:focus-visible,
	.addbtn[aria-expanded='true'] {
		border-color: var(--line-2);
		color: var(--ink);
		background: var(--bg);
	}
</style>
