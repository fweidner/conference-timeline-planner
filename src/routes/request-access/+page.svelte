<script lang="ts">
	import { resolve } from '$app/paths';
	type F = { done?: boolean; message?: string; username?: string; displayName?: string; note?: string } | null;
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/ui/AuthShell.svelte';
	import AccountFields from '#lib/ui/AccountFields.svelte';

	let { form: f } = $props();
	const form = $derived(f as F);
</script>

<svelte:head><title>Request access · Timeline planner</title></svelte:head>

{#if form?.done}
	<AuthShell title="Request sent" lead="An admin will approve or decline it. Once approved, sign in with the username and password you chose. Requests that aren't approved within 30 days are deleted.">
		<a class="btn primary" href={resolve('/login')}>Back to sign in</a>
	</AuthShell>
{:else}
	<AuthShell title="Request access" lead="Pick a username and password. An admin approves new accounts before they can see anything.">
		<form method="POST" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<AccountFields username={form?.username} displayName={form?.displayName} />
			<div class="field">
				<label for="note">Your role on the committee <span class="muted">(optional)</span></label>
				<input class="input" id="note" name="note" maxlength="300" value={form?.note ?? ''} placeholder="e.g. APC, publicity" />
				<span class="hint">Helps the admin recognise you. Please don't add personal data.</span>
			</div>
			{#if form?.message}<p class="err-text" role="alert">{form.message}</p>{/if}
			<button class="btn primary">Send request</button>
		</form>
		{#snippet foot()}<a href={resolve('/login')}>Back to sign in</a>{/snippet}
	</AuthShell>
{/if}
