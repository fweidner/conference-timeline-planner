<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/ui/AuthShell.svelte';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Sign in · Timeline planner</title></svelte:head>

<AuthShell title="Sign in" lead="The organising committee's shared timeline.">
	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update({ reset: false });
				busy = false;
			};
		}}
	>
		<div class="field">
			<label for="username">Username</label>
			<input class="input" id="username" name="username" autocomplete="username" required value={form?.username ?? ''} />
		</div>
		<div class="field">
			<label for="password">Password</label>
			<input class="input" id="password" name="password" type="password" autocomplete="current-password" required />
		</div>
		{#if form?.message}<p class="err-text" role="alert">{form.message}</p>{/if}
		<button class="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
	</form>
	{#snippet foot()}
		{#if data.allowRequests}
			No account? <a href={resolve('/request-access')}>Request access</a>
		{:else}
			Accounts are by invitation from a committee admin.
		{/if}
	{/snippet}
</AuthShell>
