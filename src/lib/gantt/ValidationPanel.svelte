<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { view } from './view.svelte.ts';
	import { RULES, type Issue } from '#lib/core/validate.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import Icon from '#lib/ui/Icon.svelte';

	let { issues }: { issues: Issue[] } = $props();
	let expanded = $state<Record<string, boolean>>({});
	const groups = $derived(RULES.map((r) => ({ ...r, items: issues.filter((i) => i.rule === r.rule) })).filter((g) => g.items.length));
	const SHOW = 5;
</script>

<aside class="side" aria-label="Checks">
	<div class="side-h">
		<Icon name="alert" /> Checks <span class="muted num">{issues.length}</span>
		<button class="x btn sm ghost" aria-label="Close checks" onclick={() => (view.checksOpen = false)}><Icon name="x" /></button>
	</div>
	<div class="scroll">
		{#each groups as g (g.rule)}
			<div class="vgroup">
				<h3><span class="dot {g.severity}"></span>{g.label}<span class="n num">{g.items.length}</span></h3>
				{#each expanded[g.rule] ? g.items : g.items.slice(0, SHOW) as i, k (k)}
					{@const t = plan.task(i.taskId)}
					<button class="vitem" onclick={() => { view.mode = 'full'; view.focusTask(i.taskId); }}>
						<span class="d num">{t?.start ? fmtDate(i.date ?? t.start) : '—'}</span>
						<span class="w"><span class="tt">{t?.title ?? i.taskId}</span> <span class="muted">{i.message}</span></span>
					</button>
				{/each}
				{#if g.items.length > SHOW}
					<button class="more" onclick={() => (expanded = { ...expanded, [g.rule]: !expanded[g.rule] })}>{expanded[g.rule] ? 'Show fewer' : `+ ${g.items.length - SHOW} more`}</button>
				{/if}
			</div>
		{:else}
			<div class="state"><div class="glyph"><Icon name="check" /></div><h2>All clear</h2><p>No problems found with the current layers.</p></div>
		{/each}
	</div>
</aside>

<style>
	.side {
		width: 320px;
		flex: none;
		border-left: 1px solid var(--line);
		background: var(--bg);
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.side-h {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 42px;
		padding: 0 8px 0 14px;
		border-bottom: 1px solid var(--line);
		font-weight: 600;
		font-size: 13px;
	}
	.side-h .x {
		margin-left: auto;
	}
	.scroll {
		overflow: auto;
		flex: 1;
	}
	.vgroup {
		border-bottom: 1px solid var(--line);
		padding: 10px 14px;
	}
	.vgroup h3 {
		margin: 0 0 6px;
		font-size: 12px;
		font-weight: 600;
		display: flex;
		align-items: center;
		gap: 7px;
	}
	.vgroup .n {
		margin-left: auto;
		color: var(--ink-3);
		font-weight: 450;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--warn);
	}
	.dot.error {
		background: var(--err);
	}
	.dot.info {
		background: var(--ink-3);
	}
	.vitem {
		display: flex;
		gap: 8px;
		font-size: 12px;
		padding: 4px 6px;
		margin: 0 -6px;
		border-radius: 5px;
		color: var(--ink-2);
		cursor: pointer;
		width: calc(100% + 12px);
		background: none;
		border: 0;
		text-align: left;
	}
	.vitem:hover {
		background: var(--surface);
		color: var(--ink);
	}
	.vitem .d {
		color: var(--ink-3);
		flex: none;
		width: 50px;
	}
	.vitem .w {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.vitem .tt {
		color: var(--ink);
	}
	.more {
		font-size: 11.5px;
		color: var(--focus);
		background: none;
		border: 0;
		padding: 4px 0 0;
		cursor: pointer;
	}
	.state {
		min-height: 200px;
	}
</style>
