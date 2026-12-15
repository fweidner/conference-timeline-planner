<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { canEdit } from '#lib/client/access.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import ConfirmSubmit from '#lib/ui/ConfirmSubmit.svelte';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';
	import { fmtDate } from '#lib/core/format.ts';

	let { data, form } = $props();
	let confirm = $state<number | null>(null);
	const when = (iso: string) => `${fmtDate(iso.slice(0, 10), { year: true })}, ${new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
</script>

<svelte:head><title>Snapshots · Timeline planner</title></svelte:head>

<div class="content">
	<h1>Snapshots</h1>
	{#if !data.hasPlan}
		<EmptyPlan />
	{:else}
		<p class="sub">A named copy of all tasks and dependencies. {canEdit() ? "Compare one with today's plan, or restore it. Restoring saves the current state first." : "Compare one with today's plan."}</p>
		{#if form?.ok}<div class="notice ok" role="status"><Icon name="check" /> {form.ok}</div>{/if}
		{#if form?.message}<div class="notice err" role="alert">{form.message}</div>{/if}
		{#if canEdit()}<form class="card new" method="POST" action="?/create" use:enhance>
			<div class="field" style="flex:1"><label for="sname">Name</label><input class="input" id="sname" name="name" placeholder="e.g. Agreed with the Steering Committee" maxlength="100" required /></div>
			<button class="btn primary"><Icon name="camera" /> Save snapshot</button>
		</form>{/if}
		<h2>Saved</h2>
		{#if data.snapshots.length}
			<table class="t">
				<thead><tr><th>Name</th><th>Saved</th><th>By</th><th class="r">Items</th><th></th></tr></thead>
				<tbody>
					{#each data.snapshots as s (s.id)}
						<tr>
							<td><b>{s.name}</b></td>
							<td class="num">{when(s.createdAt)}</td>
							<td>{s.by}</td>
							<td class="r num">{s.tasks}</td>
							<td class="r">
								<div class="actions">
									<a class="btn sm" href={resolve(`/timeline?compare=${s.id}`)}><Icon name="eye" /> Compare</a>
									{#if canEdit()}{#if confirm === s.id}
										<form method="POST" action="?/restore" use:enhance={() => async ({ update }) => { confirm = null; await update(); }}>
											<input type="hidden" name="id" value={s.id} /><button class="btn sm primary">Restore now</button>
										</form>
										<button class="btn sm ghost" onclick={() => (confirm = null)}>Cancel</button>
									{:else}
										<button class="btn sm" onclick={() => (confirm = s.id)}><Icon name="history" /> Restore…</button>
									{/if}
									<form method="POST" action="?/delete" use:enhance><input type="hidden" name="id" value={s.id} /><ConfirmSubmit label="" aria="Delete {s.name}" question="Delete it? It cannot be undone." cls="btn sm ghost"><Icon name="trash" /></ConfirmSubmit></form>{/if}
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<div class="state"><div class="glyph"><Icon name="camera" /></div><h2>No snapshots yet</h2><p>{canEdit() ? 'Save one before a big change, or when the committee agrees on a version.' : 'Versions of the plan that an editor saves will be listed here.'}</p></div>
		{/if}
	{/if}
</div>

<style>
	.new {
		display: flex;
		gap: 12px;
		align-items: flex-end;
	}
	.r {
		text-align: right;
	}
	.actions {
		display: flex;
		gap: 6px;
		justify-content: flex-end;
	}
	.notice {
		margin-bottom: 14px;
	}
</style>
