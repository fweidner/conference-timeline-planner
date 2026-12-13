<script lang="ts">
	import { enhance } from '$app/forms';
	import { fmtDate } from '#lib/core/format.ts';

	let { data, form } = $props();
	const pending = $derived(data.users.filter((u) => u.status === 'pending'));
	const active = $derived(data.users.filter((u) => u.status === 'active'));
	let confirmId = $state<number | null>(null);
</script>

<svelte:head><title>People · Admin</title></svelte:head>

<div class="content">
	<h1>People</h1>
	<p class="sub">Everyone with an active account can edit the plan. Admins also manage invites, approvals and plan settings.</p>
	{#if form?.message}<div class="notice err" role="alert">{form.message}</div>{/if}
	{#if form?.ok}<div class="notice ok" role="status">{form.ok}</div>{/if}

	<h2>Access requests {#if pending.length}<span class="tag warn">{pending.length}</span>{/if}</h2>
	{#if pending.length}
		<table class="t">
			<thead><tr><th>Username</th><th>Display name</th><th>Note</th><th>Requested</th><th></th></tr></thead>
			<tbody>
				{#each pending as u (u.id)}
					<tr>
						<td><b>{u.username}</b></td>
						<td>{u.displayName ?? '—'}</td>
						<td class="muted">{u.note ?? '—'}</td>
						<td class="tnum">{fmtDate(u.createdAt.slice(0, 10), { year: true })}</td>
						<td><div class="actions">
							<form method="POST" action="?/approve" use:enhance><input type="hidden" name="id" value={u.id} /><button class="btn sm primary">Approve</button></form>
							<form method="POST" action="?/reject" use:enhance><input type="hidden" name="id" value={u.id} /><button class="btn sm">Reject</button></form></div>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="hint">Pending requests are deleted after 30 days.</p>
	{:else}
		<p class="muted">No open requests.</p>
	{/if}

	<h2>Accounts</h2>
	<table class="t">
		<thead><tr><th>Username</th><th>Display name</th><th>Roles</th><th>Since</th><th>Admin</th><th></th></tr></thead>
		<tbody>
			{#each active as u (u.id)}
				<tr>
					<td><b>{u.username}</b>{#if u.id === data.me} <span class="tag">you</span>{/if}</td>
					<td>{u.displayName ?? '—'}</td>
					<td>{#each u.roles as r (r)}<span class="role" style="--r:var(--r{r});margin-right:3px"><i></i>{r}</span>{/each}</td>
					<td class="tnum">{fmtDate(u.createdAt.slice(0, 10), { year: true })}</td>
					<td>
						<form method="POST" action="?/toggleAdmin" use:enhance>
							<input type="hidden" name="id" value={u.id} />
							<button class="btn sm ghost" disabled={u.id === data.me} aria-label="{u.isAdmin ? 'Remove admin from' : 'Make admin'} {u.username}">{u.isAdmin ? 'Admin ✓' : 'Make admin'}</button>
						</form>
					</td>
					<td><div class="actions">
						{#if u.id !== data.me}
							{#if confirmId === u.id}
								<form method="POST" action="?/delete" use:enhance={() => async ({ update }) => { confirmId = null; await update(); }}>
									<input type="hidden" name="id" value={u.id} /><button class="btn sm danger">Delete {u.username}</button>
								</form>
								<button class="btn sm ghost" onclick={() => (confirmId = null)}>Cancel</button>
							{:else}
								<button class="btn sm ghost danger" onclick={() => (confirmId = u.id)}>Delete…</button>
							{/if}
						{/if}
					</div></td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.actions {
		display: flex;
		gap: 6px;
		justify-content: flex-end;
	}
	.notice {
		margin-bottom: 12px;
	}
</style>
