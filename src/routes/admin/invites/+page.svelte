<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/ui/Icon.svelte';
	import ConfirmSubmit from '#lib/ui/ConfirmSubmit.svelte';
	import { fmtDate } from '#lib/core/format.ts';

	let { data, form } = $props();
	let copied = $state(false);
	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), 1600);
	}
	const tagClass: Record<string, string> = { open: 'ok', used: '', expired: 'warn', revoked: 'err' };
</script>

<svelte:head><title>Invites · Admin</title></svelte:head>

<div class="content">
	<h1>Invite links</h1>
	<p class="sub">Each link creates one account and works for 7 days. Send it however you like; the tool never sends email.</p>

	<form class="card newinv" method="POST" action="?/create" use:enhance={() => async ({ update }) => update({ reset: true })}>
		<div class="field" style="flex:1">
			<label for="note">Note for yourself <span class="muted">(optional, e.g. "APC 3")</span></label>
			<input class="input" id="note" name="note" maxlength="120" />
		</div>
		<button class="btn primary"><Icon name="plus" /> Create invite link</button>
	</form>

	{#if form?.link}
		<div class="notice ok linkbox" role="status">
			<div>
				<b>New invite link</b> (shown once; copy it now)
				<div class="mono link">{form.link}</div>
			</div>
			<button class="btn sm" onclick={() => copy(form.link)}><Icon name="copy" /> {copied ? 'Copied' : 'Copy'}</button>
		</div>
	{/if}

	<h2>Recent invites</h2>
	{#if data.invites.length}
		<table class="t">
			<thead><tr><th>Note</th><th>Created by</th><th>Created</th><th>Expires</th><th>Status</th><th></th></tr></thead>
			<tbody>
				{#each data.invites as i (i.id)}
					<tr>
						<td>{i.note ?? '—'}</td>
						<td>{i.creator ?? 'deleted user'}</td>
						<td class="tnum">{fmtDate(i.created_at.slice(0, 10))}</td>
						<td class="tnum">{fmtDate(i.expires_at.slice(0, 10))}</td>
						<td><span class="tag {tagClass[i.status]}">{i.status}</span></td>
						<td style="text-align:right">
							{#if i.status === 'open'}
								<form method="POST" action="?/revoke" use:enhance><input type="hidden" name="id" value={i.id} /><ConfirmSubmit label="Revoke" aria="Revoke this invite link" question="Revoke? It cannot be undone." /></form>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="muted">No invites yet.</p>
	{/if}
</div>

<style>
	.newinv {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: flex-end;
	}
	.linkbox {
		margin-top: 12px;
		justify-content: space-between;
		align-items: center;
	}
	.link {
		margin-top: 4px;
		word-break: break-all;
	}
</style>
