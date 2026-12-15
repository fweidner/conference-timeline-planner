<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';
	import ConfirmSubmit from '#lib/ui/ConfirmSubmit.svelte';
	import { fmtDate } from '#lib/core/format.ts';
	import type { Feed } from '#lib/server/feeds.ts';

	let { data, form } = $props();
	let copied = $state(false);
	let picked = $state<string[]>(untrack(() => [...data.myRoles]));
	async function copy(t: string) {
		await navigator.clipboard.writeText(t);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
	const describe = (f: Feed) =>
		f.isPublic
			? 'Public milestones only, no roles, no notes'
			: [
					f.filter.roles.length ? f.filter.roles.join(', ') : 'all roles',
					f.filter.visibility === 'both' ? 'public + internal' : f.filter.visibility,
					f.filter.scope === 'milestones' ? 'milestones only' : 'milestones and tasks'
				].join(' · ');
</script>

<svelte:head><title>Calendar feeds · Timeline planner</title></svelte:head>

{#snippet feedRow(f: Feed)}
	<tr class:revoked={f.revoked}>
		<td><b>{f.name}</b><div class="muted small">{describe(f)}</div></td>
		<td class="num">{fmtDate(f.createdAt.slice(0, 10), { year: true })}</td>
		<td>{#if f.revoked}<span class="tag err">revoked</span>{:else}<span class="tag ok">active</span>{/if}</td>
		<td class="r actions">
			{#if !f.revoked}
				<form method="POST" action="?/regenerate" use:enhance><input type="hidden" name="id" value={f.id} /><button class="btn sm" title="New URL; the old one stops working">New URL</button></form>
				<form method="POST" action="?/revoke" use:enhance><input type="hidden" name="id" value={f.id} /><ConfirmSubmit label="Revoke" aria="Revoke {f.name}" question="Revoke? Calendars using it stop updating." /></form>
			{:else}
				<form method="POST" action="?/delete" use:enhance><input type="hidden" name="id" value={f.id} /><ConfirmSubmit label="" aria="Remove {f.name}" question="Remove it?" cls="btn sm ghost"><Icon name="trash" /></ConfirmSubmit></form>
			{/if}
		</td>
	</tr>
{/snippet}

<div class="content">
	<h1>Calendar feeds</h1>
	<p class="sub">Subscribe to the plan in your calendar app (Outlook, Apple, Google, Thunderbird). Each feed has its own secret address; anyone with it can read the feed, so treat it like a password. Revoke it if it leaks.</p>

	{#if form?.link}
		<div class="notice ok linkbox" role="status">
			<div>
				<b>{form.public ? 'Public feed address' : 'Your feed address'}</b> (shown once; copy it now)
				<div class="mono link">{form.link}</div>
				<span class="small">Subscribe to it; don't download and import it. An imported file is a one-time copy that never updates.</span>
			</div>
			<div class="lbtns">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- already a full URL -->
				<a class="btn sm primary" href={form.link.replace(/^https?:/, 'webcal:')}><Icon name="feed" /> Subscribe</a>
				<button class="btn sm" onclick={() => copy(form.link)}><Icon name="copy" /> {copied ? 'Copied' : 'Copy'}</button>
			</div>
		</div>
	{/if}

	<form class="card new" method="POST" action="?/create" use:enhance>
		<div class="field"><label for="fname">Name</label><input class="input" id="fname" name="name" placeholder="e.g. My APC dates" required maxlength="80" /></div>
		<fieldset>
			<legend class="flabel">Roles (none ticked: all roles)</legend>
			<div class="roles">
				{#each data.roles as r (r.code)}
					<label class="check"><input type="checkbox" name="roles" value={r.code} checked={picked.includes(r.code)} onchange={(e) => (picked = e.currentTarget.checked ? [...picked, r.code] : picked.filter((x) => x !== r.code))} /> <RoleChip code={r.code} /></label>
				{/each}
			</div>
		</fieldset>
		<div class="grid2">
			<div class="field"><label for="fvis">Visibility</label>
				<select class="input" id="fvis" name="visibility"><option value="both">Public and internal</option><option value="public">Public only</option><option value="internal">Internal only</option></select></div>
			<div class="field"><label for="fscope">Items</label>
				<select class="input" id="fscope" name="scope"><option value="all">Milestones and tasks</option><option value="milestones">Milestones only</option></select></div>
		</div>
		<div><button class="btn primary"><Icon name="feed" /> Create feed</button></div>
	</form>

	<h2>Your feeds</h2>
	{#if data.feeds.length}
		<table class="t"><thead><tr><th>Feed</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>{#each data.feeds as f (f.id)}{@render feedRow(f)}{/each}</tbody></table>
	{:else}
		<p class="muted">No feeds yet.</p>
	{/if}

	{#if data.isAdmin}
		<h2>Public feed <span class="tag">admins</span></h2>
		<p class="hint">Public, author-facing deadlines only, without roles or notes. For the conference website.</p>
		{#if data.publicFeeds.length}
			<table class="t"><thead><tr><th>Feed</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>{#each data.publicFeeds as f (f.id)}{@render feedRow(f)}{/each}</tbody></table>
		{/if}
		<form method="POST" action="?/createPublic" use:enhance><button class="btn" style="margin-top:10px"><Icon name="plus" /> Create a public feed</button></form>
	{/if}
	<h2>Keeping your calendar up to date</h2>
	<p class="sub">Feeds are built from the live plan each time your calendar app checks them, so moved, renamed, added and deleted items all come through. When they show up depends on your app:</p>
	<ul class="apps">
		<li><b>Apple Calendar</b> (Mac, iPhone): <em>Subscribe</em> above opens it. On a Mac, set Auto-refresh to every 15 minutes or every hour in the calendar's info.</li>
		<li><b>Outlook</b>: <em>Add calendar → Subscribe from web</em> and paste the address. Outlook refreshes every few hours.</li>
		<li><b>Google Calendar</b>: <em>Other calendars → + → From URL</em>. Google refreshes on its own schedule, often only every 8 to 24 hours, and it cannot be made faster.</li>
		<li><b>Thunderbird</b>: <em>New calendar → On the network</em>, then paste the address.</li>
	</ul>
	<p class="hint" style="margin-top:28px"><Icon name="shield" size={12} /> Single-day items are all-day events; longer tasks are all-day spans. AoE deadlines say “AoE” in the title. Feed addresses never appear in logs.</p>
</div>

<style>
	.new {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
	}
	.roles {
		display: flex;
		gap: 14px;
		margin-top: 6px;
		flex-wrap: wrap;
	}
	.lbtns {
		display: flex;
		gap: 6px;
		flex: none;
	}
	.apps {
		margin: 0 0 8px;
		padding-left: 18px;
		font-size: 13px;
		color: var(--ink-2);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.linkbox {
		margin-bottom: 16px;
		justify-content: space-between;
		align-items: center;
	}
	.link {
		margin: 4px 0;
		word-break: break-all;
	}
	.small {
		font-size: 11.5px;
	}
	.r {
		text-align: right;
	}
	.actions {
		display: flex;
		gap: 6px;
		justify-content: flex-end;
	}
	tr.revoked td {
		color: var(--ink-3);
	}
</style>
