<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import type { Task } from '#lib/core/types.ts';

	let { onpick, exclude = [], placeholder = 'Search tasks and milestones…', autofocus = false }: { onpick: (t: Task) => void; exclude?: string[]; placeholder?: string; autofocus?: boolean } = $props();
	let q = $state('');
	let active = $state(0);
	const results = $derived.by(() => {
		const s = q.trim().toLowerCase();
		if (!s) return [];
		return plan.tasks
			.filter((t) => !exclude.includes(t.id) && (t.title.toLowerCase().includes(s) || t.id.toLowerCase() === s))
			.slice(0, 8);
	});
	function pick(t: Task) {
		onpick(t);
		q = '';
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(results.length - 1, active + 1); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); }
		else if (e.key === 'Enter' && results[active]) { e.preventDefault(); pick(results[active]); }
		else if (e.key === 'Escape') q = '';
	}
</script>

<div class="picker">
	<!-- svelte-ignore a11y_autofocus -->
	<input class="input sm" bind:value={q} {placeholder} {onkeydown} oninput={() => (active = 0)} aria-label={placeholder} role="combobox" aria-expanded={results.length > 0} aria-controls="picker-list" {autofocus} />
	{#if results.length}
		<ul class="pop" id="picker-list" role="listbox">
			{#each results as t, i (t.id)}
				<li role="option" aria-selected={i === active}>
					<button class="opt-l" class:act={i === active} onmousedown={(e) => { e.preventDefault(); pick(t); }}>
						{#if t.kind === 'milestone'}<span class="ms"></span>{/if}
						<span class="t">{t.title}</span>
						<span class="meta mono">{t.id} · {fmtDate(t.start)}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.picker {
		position: relative;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 4px;
		top: 30px;
		left: 0;
		right: 0;
	}
	.opt-l {
		width: 100%;
		border: 0;
		background: none;
		text-align: left;
		font-size: 12.5px;
	}
	.opt-l.act {
		background: var(--sel);
	}
	.t {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ms {
		width: 7px;
		height: 7px;
		transform: rotate(45deg);
		box-shadow: inset 0 0 0 1.5px var(--ink);
		flex: none;
	}
</style>
