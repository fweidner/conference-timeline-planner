<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import ConfirmSubmit from '#lib/ui/ConfirmSubmit.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { fmtRange } from '#lib/core/format.ts';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';
	import { ROLE_PALETTE, WORKLOAD_LABEL, WORKLOADS } from '#lib/core/types.ts';

	let { data, form } = $props();
	const d = $derived(data.planData);
	const milestones = $derived(d ? d.tasks.filter((t) => t.kind === 'milestone' && t.start) : []);
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const inPalette = (color: string) => ROLE_PALETTE.some((p) => p.color === color.toUpperCase());
	/** Other roles with the same colour: allowed, but worth pointing out. */
	const sameColor = (code: string, color: string) => d?.roles.filter((r) => r.code !== code && r.color.toUpperCase() === color.toUpperCase()).map((r) => r.code) ?? [];
	const typeLabel = { submission: 'Submission deadline', notification: 'Notification', conference: 'Conference dates' };
</script>

<svelte:head><title>Plan settings · Admin</title></svelte:head>

<div class="content">
	<h1>Plan settings</h1>
	{#if !d}
		<EmptyPlan />
	{:else}
		<p class="sub">The plan's name, its anchor, the conference dates, the role colours, the workload key, and the calendar layers everyone sees. Phases are managed on the timeline: use + Phase, or the ⋯ on a phase's row.</p>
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

		<h2>Role colours</h2>
		<p class="hint">Saved at once, for everyone. The swatches stay apart for colour-blind people; with + you can pick any other colour, which may not.</p>
		<ul class="rolecolors">
			{#each d.roles as r (r.code)}
				{@const same = sameColor(r.code, r.color)}
				{@const custom = !inPalette(r.color)}
				<li>
					<span class="rc"><RoleChip code={r.code} /></span>
					<span class="rn">{r.name}</span>
					<div class="sws" role="group" aria-label="Colour of {r.code}">
						<form method="POST" action="?/roleColor" use:enhance={keep}>
							<input type="hidden" name="code" value={r.code} />
							{#each ROLE_PALETTE as p (p.color)}
								{@const on = p.color === r.color.toUpperCase()}
								<button class="rsw" class:on name="color" value={p.color} aria-pressed={on} aria-label="{r.code}: {p.name}" title={p.name} style="background:{p.color}"></button>
							{/each}
						</form>
						<form method="POST" action="?/roleColor" use:enhance={keep}>
							<input type="hidden" name="code" value={r.code} />
							<label class="rsw own" class:on={custom} style={custom ? `background:${r.color}` : ''} title="Another colour{custom ? ` (now ${r.color})` : ''}">
								{#if !custom}<Icon name="plus" size={11} />{/if}
								<input type="color" name="color" value={r.color.toLowerCase()} aria-label="{r.code}: another colour" onchange={(e) => e.currentTarget.form?.requestSubmit()} />
							</label>
						</form>
					</div>
					{#if same.length}<span class="same">Same colour as {same.join(', ')}</span>{/if}
				</li>
			{/each}
		</ul>

		<h2>Workload key</h2>
		<p class="hint">Hours of work a task takes on each day it runs, per workload level. The Workload view adds them up per role.</p>
		<form class="card workkey" method="POST" action="?/workload" use:enhance={keep}>
			{#each WORKLOADS as w (w)}
				<div class="field"><label for="wh{w}">{WORKLOAD_LABEL[w]} (h/day)</label><input class="input num" id="wh{w}" name="h{w}" type="number" min="0" max="24" step="0.5" value={d.workloadHours[w]} required /></div>
			{/each}
			<div class="actions"><button class="btn primary">Save</button></div>
		</form>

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
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- external link -->
						<td>{#if c.url}<a href={c.url} rel="noopener noreferrer" target="_blank">link</a>{/if}</td>
						<td class="r"><form method="POST" action="?/deleteConference" use:enhance><input type="hidden" name="id" value={c.id} /><ConfirmSubmit label="" aria="Remove {c.name}" question="Remove it?"><Icon name="trash" /></ConfirmSubmit></form></td>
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

		<h2>After the conference: purge old history</h2>
		<p class="hint">Removes the change log and snapshots from before a date you choose (privacy: keep personal data only as long as needed). Nothing is kept: download a <a href={resolve('/admin/export')}>JSON backup</a> of the plan first if you need one. Tasks are kept. The purge itself is logged.</p>
		{#if form?.purgeError}<div class="notice err" role="alert">{form.purgeError}</div>{/if}
		{#if form?.purged}<div class="notice ok" role="status">{form.purged}</div>{/if}
		<form class="card addrow purge" method="POST" action="?/purge" use:enhance>
			<div class="field"><label for="pb">Remove everything before</label><input class="input" id="pb" name="before" type="date" required /></div>
			<div class="field"><label for="pc">Type “{d.plan.name}” to confirm</label><input class="input" id="pc" name="confirm" autocomplete="off" required /></div>
			<div class="actions"><button class="btn danger">Purge</button></div>
		</form>

		<h2>Holidays</h2>
		<p class="hint">Shown as soft bands on the timeline; each tradition can be switched off in the layer panel. Removed one by mistake? “Restore default holidays” adds back the ones from the starting list that are missing.</p>
		<form method="POST" action="?/restoreHolidays" use:enhance class="restore"><button class="btn sm">Restore default holidays</button></form>
		<table class="t">
			<thead><tr><th>Name</th><th>Tradition</th><th>Dates</th><th>Kind</th><th></th></tr></thead>
			<tbody>
				{#each d.holidays as h (h.id)}
					<tr>
						<td>{h.name}{#if h.approximate} <span class="tag warn" title={h.note ?? ''}>approx.</span>{/if}</td>
						<td>{h.tradition}</td>
						<td class="num">{fmtRange(h.start, h.end, { year: true })}</td>
						<td>{h.kind}</td>
						<td class="r"><form method="POST" action="?/deleteHoliday" use:enhance><input type="hidden" name="id" value={h.id} /><ConfirmSubmit label="" aria="Remove {h.name}" question="Remove it?"><Icon name="trash" /></ConfirmSubmit></form></td>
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
	.workkey {
		display: grid;
		grid-template-columns: repeat(5, 1fr) auto;
		gap: 12px;
		align-items: end;
		margin-top: 10px;
	}
	.addrow {
		display: grid;
		grid-template-columns: 2fr 1.4fr 1fr 1fr 1.4fr 1.4fr auto;
		gap: 10px;
		align-items: end;
		margin-top: 10px;
	}
	/* narrower windows: the form fields wrap into as many columns as fit */
	@media (max-width: 1023px) {
		.grid4,
		.workkey,
		.addrow {
			grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		}
	}
	.rolecolors {
		list-style: none;
		margin: 10px 0 0;
		padding: 0;
		font-size: 13px;
	}
	.rolecolors li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 14px;
		padding: 7px 0;
		border-bottom: 1px solid var(--line);
	}
	.rc {
		width: 52px;
	}
	.rn {
		width: 230px;
	}
	.sws,
	.sws form {
		display: flex;
		gap: 6px;
	}
	.rsw {
		position: relative;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--ink) 18%, transparent);
		border-radius: 6px;
		color: var(--ink-2);
		cursor: pointer;
	}
	.rsw.own:not(.on) {
		border-style: dashed;
		border-color: var(--ink-3);
	}
	.rsw.on {
		outline: 2px solid var(--ink);
		outline-offset: 1px;
	}
	.rsw:focus-visible,
	.rsw.own:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	/* the browser's own colour field covers the swatch, unseen: a click anywhere on it opens the picker */
	.own input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		opacity: 0;
		cursor: pointer;
	}
	.same {
		font-size: 11.5px;
		color: var(--warn);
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
