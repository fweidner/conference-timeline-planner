<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/ui/Icon.svelte';
	import { fmtRange, plural } from '#lib/core/format.ts';
	import { PHASE_COLORS } from '#lib/core/types.ts';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';

	let { data, form } = $props();
	const d = $derived(data.planData);
	const milestones = $derived(d ? d.tasks.filter((t) => t.kind === 'milestone' && t.start) : []);
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	let colorFor = $state<number | null>(null);
	const typeLabel = { submission: 'Submission deadline', notification: 'Notification', conference: 'Conference dates' };
</script>

<svelte:head><title>Plan settings · Admin</title></svelte:head>

<div class="content">
	<h1>Plan settings</h1>
	{#if !d}
		<EmptyPlan />
	{:else}
		<p class="sub">The plan's name, its anchor, the conference dates, the phases, and the calendar layers everyone sees.</p>
		{#if form?.message}<div class="notice err" role="alert">{form.message}</div>{/if}

		<h2>Plan</h2>
		<form class="card grid4" method="POST" action="?/settings" use:enhance={keep}>
			<div class="field"><label for="name">Name</label><input class="input" id="name" name="name" value={d.plan.name} required /></div>
			<div class="field">
				<label for="anchor">Anchor milestone</label>
				<select class="input" id="anchor" name="anchor" value={d.plan.anchorTaskId}>
					{#each milestones as m (m.id)}<option value={m.id}>{m.title}</option>{/each}
				</select>
			</div>
			<div class="field"><label for="cs">Conference starts</label><input class="input" id="cs" name="confStart" type="date" value={d.plan.confStart ?? ''} /></div>
			<div class="field"><label for="ce">Conference ends</label><input class="input" id="ce" name="confEnd" type="date" value={d.plan.confEnd ?? ''} /></div>
			<div class="actions"><button class="btn primary">Save</button></div>
		</form>
		<p class="hint">Everything is planned relative to the anchor. To move it, edit its date on the timeline: you'll be offered to shift the whole plan.</p>

		<h2>Phases</h2>
		<div class="card phases">
			{#each d.phases as p, i (p.id)}
				<div class="ph" style="--pc:var(--p{p.color});--ps:var(--p{p.color}s)">
					<button class="sw" aria-label="Colour of {p.name}" onclick={() => (colorFor = colorFor === p.id ? null : p.id)}></button>
					{#if colorFor === p.id}
						<form class="palette" method="POST" action="?/updatePhase" use:enhance={() => async ({ update }) => { colorFor = null; await update(); }}>
							<input type="hidden" name="id" value={p.id} />
							{#each Array(PHASE_COLORS) as _, c (c)}
								<button name="color" value={c} style="background:var(--p{c})" aria-label="Colour {c + 1}" class:on={c === p.color}></button>
							{/each}
						</form>
					{/if}
					<form class="nm" method="POST" action="?/updatePhase" use:enhance={keep}>
						<input type="hidden" name="id" value={p.id} />
						<input class="input sm" name="name" value={p.name} aria-label="Phase name" onchange={(e) => e.currentTarget.form?.requestSubmit()} disabled={p.isHandoff} />
					</form>
					<span class="muted num small">{plural(d.tasks.filter((t) => t.phaseId === p.id).length, 'item')}</span>
					{#if p.isHandoff}
						<span class="tag">always last</span>
					{:else}
						<form method="POST" action="?/movePhase" use:enhance class="mv">
							<input type="hidden" name="id" value={p.id} />
							<button class="btn sm ghost" name="dir" value="up" disabled={i === 0} aria-label="Move {p.name} up">↑</button>
							<button class="btn sm ghost" name="dir" value="down" disabled={i >= d.phases.filter((x) => !x.isHandoff).length - 1} aria-label="Move {p.name} down">↓</button>
						</form>
						<form method="POST" action="?/deletePhase" use:enhance>
							<input type="hidden" name="id" value={p.id} />
							<button class="btn sm ghost danger" aria-label="Delete {p.name}"><Icon name="trash" /></button>
						</form>
					{/if}
				</div>
			{/each}
			<form class="ph add" method="POST" action="?/addPhase" use:enhance>
				<Icon name="plus" /><input class="input sm" name="name" placeholder="New phase" aria-label="New phase name" required />
				<button class="btn sm">Add</button>
			</form>
		</div>

		<h2>Other conferences</h2>
		<p class="hint">Entered by hand: nothing is fetched automatically. Public deadlines within 3 days of another conference's submission deadline show up in Checks.</p>
		<table class="t">
			<thead><tr><th>Name</th><th>Type</th><th>Dates</th><th>Link</th><th></th></tr></thead>
			<tbody>
				{#each d.conferences as c (c.id)}
					<tr>
						<td>{c.name}{#if c.note}<div class="muted small">{c.note}</div>{/if}</td>
						<td>{typeLabel[c.type]}</td>
						<td class="num">{fmtRange(c.start, c.end, { year: true })}</td>
						<td>{#if c.url}<a href={c.url} rel="noopener noreferrer" target="_blank">link</a>{/if}</td>
						<td class="r"><form method="POST" action="?/deleteConference" use:enhance><input type="hidden" name="id" value={c.id} /><button class="btn sm ghost danger" aria-label="Remove {c.name}"><Icon name="trash" /></button></form></td>
					</tr>
				{:else}
					<tr><td colspan="5" class="muted">None yet.</td></tr>
				{/each}
			</tbody>
		</table>
		<form class="card addrow" method="POST" action="?/saveConference" use:enhance>
			<div class="field"><label for="cn">Name</label><input class="input" id="cn" name="name" required placeholder="e.g. Other conference A" /></div>
			<div class="field"><label for="ct">Type</label><select class="input" id="ct" name="type"><option value="submission">Submission deadline</option><option value="notification">Notification</option><option value="conference">Conference dates</option></select></div>
			<div class="field"><label for="cst">Start</label><input class="input" id="cst" name="start" type="date" required /></div>
			<div class="field"><label for="cen">End</label><input class="input" id="cen" name="end" type="date" /></div>
			<div class="field"><label for="cu">URL (optional)</label><input class="input" id="cu" name="url" type="url" /></div>
			<div class="field"><label for="cno">Note (optional)</label><input class="input" id="cno" name="note" /></div>
			<div class="actions"><button class="btn">Add</button></div>
		</form>

		<h2>After the conference: archive and purge</h2>
		<p class="hint">Removes the change log and snapshots from before a date you choose (privacy: keep personal data only as long as needed). Download a <a href="/export/plan.json">JSON backup</a> of the plan first. Tasks are kept.</p>
		{#if form?.purged}<div class="notice ok" role="status">{form.purged}</div>{/if}
		<form class="card addrow purge" method="POST" action="?/purge" use:enhance>
			<div class="field"><label for="pb">Remove everything before</label><input class="input" id="pb" name="before" type="date" required /></div>
			<div class="field"><label for="pc">Type “{d.plan.name}” to confirm</label><input class="input" id="pc" name="confirm" autocomplete="off" required /></div>
			<div class="actions"><button class="btn danger">Archive and purge</button></div>
		</form>

		<h2>Holidays</h2>
		<p class="hint">Shown as soft bands on the timeline; each tradition can be switched off in the layer panel.</p>
		<table class="t">
			<thead><tr><th>Name</th><th>Tradition</th><th>Dates</th><th>Kind</th><th></th></tr></thead>
			<tbody>
				{#each d.holidays as h (h.id)}
					<tr>
						<td>{h.name}{#if h.approximate} <span class="tag warn" title={h.note ?? ''}>approx.</span>{/if}</td>
						<td>{h.tradition}</td>
						<td class="num">{fmtRange(h.start, h.end, { year: true })}</td>
						<td>{h.kind}</td>
						<td class="r"><form method="POST" action="?/deleteHoliday" use:enhance><input type="hidden" name="id" value={h.id} /><button class="btn sm ghost danger" aria-label="Remove {h.name}"><Icon name="trash" /></button></form></td>
					</tr>
				{/each}
			</tbody>
		</table>
		<form class="card addrow" method="POST" action="?/saveHoliday" use:enhance>
			<div class="field"><label for="hn">Name</label><input class="input" id="hn" name="name" required /></div>
			<div class="field"><label for="ht">Tradition</label><input class="input" id="ht" name="tradition" required list="traditions" /></div>
			<div class="field"><label for="hs">Start</label><input class="input" id="hs" name="start" type="date" required /></div>
			<div class="field"><label for="he">End</label><input class="input" id="he" name="end" type="date" /></div>
			<div class="field"><label for="hk">Kind</label><select class="input" id="hk" name="kind"><option value="holiday">Holiday</option><option value="observance">Observance</option></select></div>
			<label class="check"><input type="checkbox" name="approximate" /> Approximate</label>
			<div class="actions"><button class="btn">Add</button></div>
			<datalist id="traditions">{#each [...new Set(d.holidays.map((h) => h.tradition))] as t (t)}<option value={t}></option>{/each}</datalist>
		</form>
	{/if}
</div>

<style>
	.content {
		max-width: 1040px;
	}
	.grid4 {
		display: grid;
		grid-template-columns: 2fr 2fr 1fr 1fr auto;
		gap: 12px;
		align-items: end;
	}
	.phases {
		padding: 6px 10px;
	}
	.ph {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 5px 0;
		border-bottom: 1px solid var(--line);
		position: relative;
	}
	.ph:last-child {
		border-bottom: 0;
	}
	.sw {
		width: 18px;
		height: 18px;
		border-radius: 5px;
		background: var(--pc);
		border: 1px solid var(--ps);
		cursor: pointer;
		flex: none;
	}
	.palette {
		position: absolute;
		left: 0;
		top: 32px;
		z-index: 10;
		display: flex;
		gap: 4px;
		padding: 6px;
		background: var(--bg);
		border-radius: 8px;
		box-shadow: var(--shadow);
	}
	.palette button {
		width: 20px;
		height: 20px;
		border-radius: 5px;
		border: 1px solid var(--line-2);
		cursor: pointer;
	}
	.palette button.on {
		outline: 2px solid var(--ink);
		outline-offset: 1px;
	}
	.nm {
		flex: 1;
	}
	.mv {
		display: flex;
	}
	.add {
		color: var(--ink-3);
	}
	.add input {
		max-width: 280px;
	}
	.addrow {
		display: grid;
		grid-template-columns: 2fr 1.4fr 1fr 1fr 1.4fr 1.4fr auto;
		gap: 10px;
		align-items: end;
		margin-top: 10px;
	}
	.small {
		font-size: 11.5px;
	}
	.purge {
		grid-template-columns: 1fr 1.6fr auto;
		margin-bottom: 8px;
	}
	.r {
		text-align: right;
	}
	.notice {
		margin-bottom: 14px;
	}
</style>
