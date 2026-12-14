<script lang="ts">
	import { goto } from '$app/navigation';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { api, ApiError } from '#lib/client/api.ts';
	import { toasts } from '#lib/client/toast.svelte.ts';
	import { convertRows, splitDuplicates, TARGETS, TARGET_LABEL, type Cell, type Mapping } from '#lib/core/importer.ts';
	import { fmtRange, plural } from '#lib/core/format.ts';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';

	let { data } = $props();
	$effect.pre(() => {
		plan.init(data.planData, data.undo);
	});

	type Sheet = { name: string; rows: Cell[][]; headerRow: number; mapping: Mapping };
	let step = $state<1 | 2 | 3>(1);
	let fileName = $state('');
	let sheets = $state<Sheet[]>([]);
	let si = $state(0);
	let busy = $state(false);
	let err = $state('');
	const sheet = $derived(sheets[si]);
	const headers = $derived(sheet ? (sheet.rows[sheet.headerRow] ?? []).map((c, i) => String(c ?? '').trim() || `Column ${i + 1}`) : []);
	const result = $derived(
		sheet && plan.data ? convertRows(sheet.rows, sheet.mapping, { headerRow: sheet.headerRow, roles: plan.data.roles.map((r) => r.code), defaultPhase: 'Imported' }) : null
	);
	/** Rows the plan already has (by exported id, or same phase, title, dates and kind): listed, not imported. */
	const split = $derived(result && plan.data ? splitDuplicates(result.items, plan.data.tasks, plan.data.phases) : null);
	const toImport = $derived(split?.fresh ?? []);
	const newPhases = $derived(
		result && plan.data ? [...new Set(toImport.map((i) => i.phase))].filter((p) => !plan.data!.phases.some((x) => x.name.toLowerCase() === p.toLowerCase())) : []
	);

	async function upload(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!f) return;
		err = '';
		busy = true;
		const fd = new FormData();
		fd.append('file', f);
		const res = await fetch('/api/import/parse', { method: 'POST', body: fd });
		busy = false;
		const j = await res.json().catch(() => ({}));
		if (!res.ok) {
			err = j.message ?? "This file couldn't be read.";
			return;
		}
		fileName = f.name;
		sheets = j.sheets;
		si = Math.max(0, sheets.findIndex((s) => Object.values(s.mapping).filter((v) => v !== null).length >= 3));
		step = 2;
	}
	async function doImport() {
		if (!sheet) return;
		busy = true;
		try {
			const r = await api<{ imported: number; skipped: number; problems: number; phasesCreated: string[] }>('POST', '/api/import/commit', {
				rows: sheet.rows,
				headerRow: sheet.headerRow,
				mapping: sheet.mapping,
				source: fileName
			});
			toasts.show(`Imported ${plural(r.imported, 'item')}${r.skipped ? ` (${r.skipped} already in the plan, skipped)` : ''}. Each carries a review flag; undo removes them all.`, 'ok', { label: 'Undo', run: () => plan.undo() });
			await goto('/tasks');
		} catch (e) {
			err = e instanceof ApiError ? e.message : 'Import failed.';
		} finally {
			busy = false;
		}
	}
	const show = (c: Cell) => (c === null || c === undefined ? '' : String(c));
</script>

<svelte:head><title>Import · Timeline planner</title></svelte:head>

{#if !plan.data}
	<EmptyPlan />
{:else}
	<div class="content wide">
		<h1>Import tasks</h1>
		<p class="sub">From last year's spreadsheet (.xlsx) or a CSV. Items are added to the plan in one step you can undo. Nothing is uploaded anywhere else.</p>
		<ol class="steps" aria-label="Steps">
			<li class:done={step > 1} class:on={step === 1}><i>1</i>File</li>
			<li class:done={step > 2} class:on={step === 2}><i>2</i>Columns</li>
			<li class:on={step === 3}><i>3</i>Review</li>
		</ol>
		{#if err}<div class="notice err" role="alert"><Icon name="alert" /> {err}</div>{/if}

		{#if step === 1}
			<label class="drop card">
				<Icon name="up" size={22} />
				<b>{busy ? 'Reading…' : 'Choose a spreadsheet'}</b>
				<span class="muted">.xlsx or .csv, up to 5 MB. Last year's columns (Task, Tasks, Responsible, Start/End Date, Completed, Comments, PCS, APC) are recognised.</span>
				<input type="file" accept=".xlsx,.csv" onchange={upload} disabled={busy} />
			</label>
		{:else if step === 2 && sheet}
			<div class="row">
				{#if sheets.length > 1}
					<div class="field"><label for="sheet">Sheet</label>
						<select class="input" id="sheet" bind:value={si}>{#each sheets as s, i (i)}<option value={i}>{s.name}</option>{/each}</select></div>
				{/if}
				<div class="field"><label for="hr">Header row</label>
					<input class="input num" id="hr" type="number" min="1" max={sheet.rows.length} value={sheet.headerRow + 1} onchange={(e) => (sheets[si].headerRow = Math.max(0, Number(e.currentTarget.value) - 1))} /></div>
			</div>
			<table class="t map">
				<thead><tr><th>Field in the plan</th><th>Column in “{fileName}”</th><th>First values</th></tr></thead>
				<tbody>
					{#each TARGETS as t (t)}
						<tr>
							<td>{TARGET_LABEL[t]}{#if t === 'title'} <span class="tag">required</span>{/if}</td>
							<td>
								<select class="input sm" value={sheet.mapping[t] ?? ''} onchange={(e) => (sheets[si].mapping[t] = e.currentTarget.value === '' ? null : Number(e.currentTarget.value))} aria-label="Column for {TARGET_LABEL[t]}">
									<option value="">— not imported —</option>
									{#each headers as h, i (i)}<option value={i}>{h}</option>{/each}
								</select>
							</td>
							<td class="muted small">{#if sheet.mapping[t] !== null}{sheet.rows.slice(sheet.headerRow + 1, sheet.headerRow + 4).map((r) => show(r[sheet.mapping[t]!])).filter(Boolean).join(' · ')}{/if}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="hint">Titles starting with “Deadline:” become milestones. A phase cell that is empty takes the phase above (merged cells).</p>
			<div class="row"><button class="btn" onclick={() => (step = 1)}>Back</button><button class="btn primary" disabled={sheet.mapping.title === null} onclick={() => (step = 3)}>Review {result ? plural(result.items.length, 'row') : ''}</button></div>
		{:else if step === 3 && result}
			<div class="summary">
				<span class="tag ok">{plural(toImport.length, 'item')} to import</span>
				{#if split?.duplicates.length}<span class="tag">{plural(split.duplicates.length, 'item')} already in the plan, skipped</span>{/if}
				<span class="tag {result.problems.length ? 'warn' : ''}">{plural(result.problems.length, 'problem')}</span>
				{#if newPhases.length}<span class="tag">new phases: {newPhases.join(', ')}</span>{/if}
			</div>
			{#if result.problems.length}
				<h2>Problems <span class="muted small">(nothing is dropped silently: these rows are imported as described, or listed as skipped)</span></h2>
				<table class="t">
					<thead><tr><th>Row</th><th>Field</th><th>Value</th><th>What happened</th></tr></thead>
					<tbody>{#each result.problems as p, i (i)}<tr><td class="num">{p.row}</td><td>{p.field === 'row' ? '' : TARGET_LABEL[p.field]}</td><td class="mono">{p.value}</td><td>{p.message}</td></tr>{/each}</tbody>
				</table>
			{/if}
			<h2>Items</h2>
			<table class="t">
				<thead><tr><th>Row</th><th>Phase</th><th>Title</th><th>Roles</th><th>Dates</th><th>Done</th></tr></thead>
				<tbody>
					{#each toImport as it (it.row)}
						<tr>
							<td class="num muted">{it.row}</td>
							<td>{it.phase}</td>
							<td>{#if it.kind === 'milestone'}<span class="tag">deadline</span> {/if}{it.title}</td>
							<td>{#each it.roles as r (r)}<RoleChip code={r} />{/each}</td>
							<td class="num">{fmtRange(it.start, it.end, { year: true })}</td>
							<td>{it.done ? '✓' : ''}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if split?.duplicates.length}
				<details class="dups">
					<summary>{plural(split.duplicates.length, 'row')} already in the plan (not imported)</summary>
					<table class="t">
						<thead><tr><th>Row</th><th>Title</th><th>Matches</th></tr></thead>
						<tbody>{#each split.duplicates as d (d.item.row)}<tr><td class="num muted">{d.item.row}</td><td>{d.item.title}</td><td><span class="mono">{d.taskId}</span> <span class="muted">{d.by === 'id' ? 'same id' : 'same phase, title and dates'}</span></td></tr>{/each}</tbody>
					</table>
				</details>
			{/if}
			{#if !toImport.length}<p class="notice">Every row is already in the plan: there is nothing to import.</p>{/if}
			<div class="row sticky"><button class="btn" onclick={() => (step = 2)}>Back</button><button class="btn primary" disabled={busy || !toImport.length} onclick={doImport}>{busy ? 'Importing…' : `Import ${plural(toImport.length, 'item')}`}</button></div>
		{/if}
	</div>
{/if}

<style>
	.wide {
		max-width: 1100px;
	}
	.dups {
		margin: 12px 0;
		font-size: 13px;
	}
	.dups summary {
		cursor: pointer;
		color: var(--ink-2);
	}
	.steps {
		display: flex;
		list-style: none;
		padding: 0;
		margin: 0 0 20px;
		font-size: 12.5px;
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--ink-3);
		padding-right: 28px;
	}
	.steps i {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-style: normal;
		font-size: 11px;
		border: 1px solid var(--line-2);
	}
	.steps .done i {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	.steps .on {
		color: var(--ink);
		font-weight: 550;
	}
	.steps .on i {
		border: 1.5px solid var(--ink);
	}
	.drop {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 40px;
		border-style: dashed;
		cursor: pointer;
		text-align: center;
	}
	.drop:hover {
		background: var(--surface);
	}
	.drop input {
		margin-top: 8px;
	}
	.row {
		display: flex;
		gap: 10px;
		align-items: flex-end;
		margin: 14px 0;
	}
	.row.sticky {
		position: sticky;
		bottom: 0;
		background: var(--bg);
		padding: 12px 0;
		border-top: 1px solid var(--line);
	}
	.map select {
		max-width: 280px;
	}
	.small {
		font-size: 11.5px;
	}
	.summary {
		display: flex;
		gap: 8px;
	}
	.notice {
		margin-bottom: 12px;
	}
</style>
