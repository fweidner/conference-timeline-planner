<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/ui/AuthShell.svelte';
	import AccountFields from '#lib/ui/AccountFields.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>Join · Timeline planner</title></svelte:head>

{#if data.valid}
	<AuthShell title="Create your account" lead="You were invited to the committee's timeline. Pick a username; a pseudonym is fine.">
		<form method="POST" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<AccountFields username={form && 'username' in form ? form.username : ''} displayName={form && 'displayName' in form ? form.displayName : ''} />
			{#if form?.message}<p class="err-text" role="alert">{form.message}</p>{/if}
			<button class="btn primary">Create account</button>
		</form>
		{#snippet foot()}No email address needed. Read the <a href={resolve('/privacy')}>privacy notice</a>.{/snippet}
	</AuthShell>
{:else}
	<AuthShell title="This link has expired" lead="Invite links work once and for 7 days. Ask an admin for a new one.">
		<a class="btn primary" href={resolve('/login')}>Go to sign in</a>
	</AuthShell>
{/if}
