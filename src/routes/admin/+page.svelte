<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance, deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { fmtDate } from '#lib/core/format.ts';
	import RolePicker from '#lib/ui/RolePicker.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';
	import { toasts } from '#lib/client/toast.svelte.ts';

	let { data, form } = $props();
	const pending = $derived(data.users.filter((u) => u.status === 'pending'));
	const active = $derived(data.users.filter((u) => u.status === 'active'));
	let confirmId = $state<number | null>(null);

	/** Posts one change to an account. Returns whether it was saved; if not, a toast says why. */
	async function post(action: 'setRoles' | 'setAccess', fd: FormData): Promise<boolean> {
		let problem: string | null = 'Could not reach the server. Check your connection.';
		try {
			const res = await fetch(`?/${action}`, { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
			const result = deserialize(await res.text());
			problem = result.type === 'success' ? null : String((result.type === 'failure' && result.data?.message) || 'Could not save the change.');
		} catch {
			/* offline: the message above */
		}
		if (problem) toasts.show(problem, 'err');
		await invalidateAll();
		return !problem;
	}
	async function setRoles(id: number, roles: string[]) {
		const fd = new FormData();
		fd.set('id', String(id));
		for (const r of roles) fd.append('roles', r);
		await post('setRoles', fd);
	}

	const ACCESS = [
		{ id: 'read', label: 'Read-only' },
		{ id: 'edit', label: 'Editor' },
		{ id: 'admin', label: 'Admin' }
	] as const;
	async function setAccess(u: (typeof data.users)[number], select: HTMLSelectElement) {
		const label = ACCESS.find((a) => a.id === select.value)?.label;
		const fd = new FormData();
		fd.set('id', String(u.id));
		fd.set('access', select.value);
		const before = u.access;
		if (await post('setAccess', fd)) toasts.show(`Access of ${u.username}: ${label}`, 'ok');
		else select.value = before;
	}
</script>

<svelte:head><title>People · Admin</title></svelte:head>

<div class="content">
	<h1>People</h1>
	<p class="sub">Read-only accounts see the whole plan but can’t change it. Editors can change the plan; new accounts start as editors. Admins also manage invites, approvals, roles and plan settings.</p>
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
		<thead><tr><th>Username</th><th>Display name</th><th>Roles</th><th>Since</th><th>Access</th><th></th></tr></thead>
		<tbody>
			{#each active as u (u.id)}
				<tr>
					<td><b>{u.username}</b>{#if u.id === data.me} <span class="tag">you</span>{/if}</td>
					<td>{u.displayName ?? '—'}</td>
					<td><RolePicker value={u.roles} roles={data.roles} label="Roles of {u.username}" onchange={(roles) => setRoles(u.id, roles)} /></td>
					<td class="tnum">{fmtDate(u.createdAt.slice(0, 10), { year: true })}</td>
					<td>
						<select class="input sm access" value={u.access} disabled={u.id === data.me} title={u.id === data.me ? 'You cannot change your own access' : undefined} aria-label="Access of {u.username}" onchange={(e) => setAccess(u, e.currentTarget)}>
							{#each ACCESS as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
						</select>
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

	<h2>Roles</h2>
	<p class="sub">A person's roles are the default filter on Upcoming tasks and for new calendar feeds. The timeline opens with all roles. Their colours are set in <a href={resolve('/admin/plan')}>Plan settings</a>.</p>
	<dl class="roledefs">
		{#each data.roles as r (r.code)}
			<dt><RoleChip code={r.code} /> {r.name}</dt>
			<dd>{r.description ?? '—'}</dd>
		{/each}
	</dl>
</div>

<style>
	.access {
		width: auto;
	}
	.actions {
		display: flex;
		gap: 6px;
		justify-content: flex-end;
	}
	.notice {
		margin-bottom: 12px;
	}
	.roledefs {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 8px 16px;
		align-items: baseline;
		margin: 0 0 8px;
		font-size: 13px;
	}
	.roledefs dt {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 550;
	}
	.roledefs dd {
		margin: 0;
		color: var(--ink-2);
	}
</style>
