<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/ui/Icon.svelte';
	import RoleChip from '#lib/ui/RoleChip.svelte';

	let { data, form } = $props();
	const me = $derived(data.me);
	let confirmDelete = $state(false);
</script>

<svelte:head><title>Account · Timeline planner</title></svelte:head>

<div class="content">
	{#if data.welcome}
		<div class="notice ok" style="margin-bottom:20px"><Icon name="check" /> Welcome, your account is ready. Tell us which roles you hold, and Upcoming tasks opens with the items of those roles.</div>
	{/if}
	<h1>Account</h1>
	<p class="sub">Signed in as <b>{me.username}</b>{me.isAdmin ? ' · admin' : me.readOnly ? ' · read-only: you can see the plan but not change it' : ''}. We store only what's on this page, plus the changes you make to the plan.</p>

	<section class="card sec">
		<h2>Profile</h2>
		<form method="POST" action="?/profile" use:enhance={() => async ({ update }) => { await update({ reset: false }); await invalidateAll(); }}>
			<div class="field">
				<label for="display_name">Display name <span class="muted">(optional)</span></label>
				<input class="input" id="display_name" name="display_name" maxlength="60" value={me.displayName ?? ''} />
				<span class="hint">Shown next to your changes. A pseudonym is fine.</span>
			</div>
			{#if data.roles.length}
				<fieldset class="roles">
					<legend class="flabel">My roles (default filter for Upcoming tasks and new calendar feeds)</legend>
					{#each data.roles as r (r.code)}
						<label class="check"><input type="checkbox" name="roles" value={r.code} checked={me.roles.includes(r.code)} /> <RoleChip code={r.code} /> {r.name}{#if r.description}<span class="muted"> · {r.description}</span>{/if}</label>
					{/each}
				</fieldset>
			{/if}
			<div class="row"><button class="btn primary">Save profile</button>{#if form?.saved === 'profile'}<span class="tag ok">Saved</span>{/if}</div>
		</form>
	</section>

	<section class="card sec">
		<h2>Display</h2>
		<form method="POST" action="?/prefs" use:enhance={() => async ({ update }) => { await update({ reset: false }); location.reload(); }}>
			<div class="grid2">
				<div class="field">
					<label for="theme">Theme</label>
					<select class="input" id="theme" name="theme" value={me.prefs.theme ?? 'system'}>
						<option value="system">Follow the system</option>
						<option value="light">Light</option>
						<option value="dark">Dark</option>
					</select>
				</div>
				<div class="field">
					<label for="view">Timeline view</label>
					<select class="input" id="view" name="view" value={me.prefs.view ?? 'full'}>
						<option value="full">Full</option>
						<option value="simple">Simple</option>
					</select>
				</div>
			</div>
			<input type="hidden" name="alwaysShift" value="off" />
			<label class="check" style="margin-top:12px"><input type="checkbox" name="alwaysShift" checked={!!me.prefs.alwaysShift} /> Always shift downstream tasks without asking (power users)</label>
			<div class="row"><button class="btn primary">Save display settings</button>{#if form?.saved === 'prefs'}<span class="tag ok">Saved</span>{/if}</div>
		</form>
	</section>

	<section class="card sec">
		<h2>Password</h2>
		<form method="POST" action="?/password" use:enhance>
			<div class="grid3">
				<div class="field"><label for="current">Current password</label><input class="input" id="current" name="current" type="password" autocomplete="current-password" required /></div>
				<div class="field"><label for="password">New password</label><input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="10" required /></div>
				<div class="field"><label for="password2">Repeat</label><input class="input" id="password2" name="password2" type="password" autocomplete="new-password" minlength="10" required /></div>
			</div>
			{#if form?.pwError}<p class="err-text" role="alert">{form.pwError}</p>{/if}
			<div class="row"><button class="btn">Change password</button>{#if form?.saved === 'password'}<span class="tag ok">Changed · other sessions signed out</span>{/if}</div>
		</form>
	</section>

	<section class="card sec">
		<h2>Your data</h2>
		<p class="muted small">A JSON file with your account, preferences, the changes you made, and your calendar feeds. No password hash is included.</p>
		<a class="btn" style="align-self:flex-start" href={resolve('/account/export')} download><Icon name="dl" /> Download my data</a>
	</section>

	<section class="card sec danger">
		<h2>Delete account</h2>
		<p class="muted small">Removes your account, sessions and feeds right away. Your past edits stay in the change log as "deleted user".</p>
		{#if !confirmDelete}
			<button class="btn danger" style="align-self:flex-start" onclick={() => (confirmDelete = true)}><Icon name="trash" /> Delete my account…</button>
		{:else}
			<form method="POST" action="?/delete" use:enhance>
				<div class="grid2">
					<div class="field"><label for="confirm">Type your username</label><input class="input" id="confirm" name="confirm" autocomplete="off" required /></div>
					<div class="field"><label for="delpw">Password</label><input class="input" id="delpw" name="current" type="password" autocomplete="current-password" required /></div>
				</div>
				{#if form?.delError}<p class="err-text" role="alert">{form.delError}</p>{/if}
				<div class="row"><button class="btn danger">Delete permanently</button><button type="button" class="btn ghost" onclick={() => (confirmDelete = false)}>Cancel</button></div>
			</form>
		{/if}
	</section>
</div>

<style>
	.sec {
		margin-bottom: 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.sec h2 {
		margin: 0;
	}
	.sec form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.row {
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.grid3 {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 10px;
	}
	.roles {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.roles legend {
		margin-bottom: 6px;
	}
	.small {
		margin: 0;
		font-size: 12.5px;
	}
	.danger {
		border-color: color-mix(in srgb, var(--err) 25%, var(--line));
	}
</style>
