<script lang="ts">
	import { untrack } from 'svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import type { Task, TaskPatch } from '#lib/core/types.ts';

	let last = untrack(() => plan.merging!);
	const m = $derived(plan.merging ?? last);
	$effect(() => {
		if (plan.merging) last = plan.merging;
	});
	const LABEL: Record<string, string> = {
		title: 'Title',
		kind: 'Kind',
		phaseId: 'Phase',
		notes: 'Notes',
		pcsNote: 'PCS note',
		workload: 'Workload',
		track: 'Track',
		done: 'Done',
		durationLocked: 'Duration locked',
		pinned: 'Pinned',
		visibility: 'Visibility',
		aoe: 'AoE',
		roles: 'Roles',
		checklist: 'Checklist',
		links: 'Links',
		recurrence: 'Recurrence',
		messageTemplate: 'Message template',
		handoff: 'Hand-off',
		reviewFlags: 'Review flags'
	};
	const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
	const fields = $derived(Object.keys(m.mine) as (keyof TaskPatch)[]);
	// fields they didn't touch default to mine; real conflicts default to theirs (safer)
	let pick = $derived<Record<string, 'mine' | 'theirs'>>(
		Object.fromEntries(fields.map((f) => [f, same(m.theirs[f as keyof Task], m.base[f as keyof Task]) ? 'mine' : 'theirs']))
	);
	const show = (f: string, v: unknown): string => {
		if (v === null || v === undefined || v === '') return '—';
		if (typeof v === 'boolean') return v ? 'yes' : 'no';
		if (f === 'phaseId') return plan.phase(Number(v))?.name ?? String(v);
		if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === 'object' ? (x.text ?? x.label ?? JSON.stringify(x)) : x)).join(', ') : '—';
		if (typeof v === 'object') return JSON.stringify(v);
		if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v, { year: true });
		return String(v);
	};
	const changedAt = $derived(new Date(m.theirs.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));

	async function save() {
		const patch: TaskPatch = {};
		for (const f of fields) if (pick[f] === 'mine') (patch as Record<string, unknown>)[f] = m.mine[f];
		// take their version as the new base
		if (plan.data) plan.data.tasks = plan.data.tasks.map((t) => (t.id === m.theirs.id ? m.theirs : t));
		plan.merging = null;
		if (Object.keys(patch).length) await plan.patch(m.theirs.id, patch);
	}
	const all = (v: 'mine' | 'theirs') => (pick = Object.fromEntries(fields.map((f) => [f, v])));
</script>

<div class="scrim" role="presentation">
	<div class="dialog merge" role="dialog" aria-modal="true" aria-labelledby="mg-title">
		<div class="dialog-h">
			<h2 id="mg-title">Someone else changed this task</h2>
			<p><b>{m.by ?? 'Someone'}</b> saved “{m.theirs.title}” at {changedAt}, after you opened it. Choose what to keep, field by field.</p>
		</div>
		<div class="body">
			<table class="t">
				<thead><tr><th>Field</th><th>Yours</th><th>Theirs ({m.by ?? 'someone'})</th></tr></thead>
				<tbody>
					{#each fields as f (f)}
						<tr>
							<td class="muted">{LABEL[f] ?? f}</td>
							<td><label class="choice" class:on={pick[f] === 'mine'}><input type="radio" name={f} value="mine" checked={pick[f] === 'mine'} onchange={() => (pick = { ...pick, [f]: 'mine' })} /> {show(f, m.mine[f])}</label></td>
							<td><label class="choice" class:on={pick[f] === 'theirs'}><input type="radio" name={f} value="theirs" checked={pick[f] === 'theirs'} onchange={() => (pick = { ...pick, [f]: 'theirs' })} /> {show(f, m.theirs[f as keyof Task])}</label></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="dialog-f">
			<button class="btn sm" onclick={() => all('mine')}>Keep all mine</button>
			<button class="btn sm" onclick={() => all('theirs')}>Take all theirs</button>
			<span class="spacer"></span>
			<button class="btn primary" onclick={save}>Save</button>
		</div>
	</div>
</div>

<style>
	.merge {
		width: 720px;
	}
	.body {
		padding: 12px 22px 18px;
		overflow: auto;
	}
	.choice {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		padding: 4px 6px;
		border-radius: 5px;
		cursor: pointer;
		word-break: break-word;
	}
	.choice.on {
		background: var(--sel);
	}
	.choice input {
		accent-color: var(--ink);
		margin-top: 3px;
	}
</style>
