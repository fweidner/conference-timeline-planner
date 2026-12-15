<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/ui/Icon.svelte';

	const status = $derived(page.status);
	const copy = $derived(
		status === 404
			? { t: 'Not here', p: 'This page does not exist, or the link is out of date.' }
			: status === 403
				? { t: 'Not for this account', p: 'This part of the planner is for admins.' }
				: status === 401
					? { t: 'Please sign in', p: 'Your session has ended.' }
					: { t: 'Something went wrong', p: 'It has been noted (without any personal data). Try again in a moment; if it keeps happening, tell an admin what you were doing.' }
	);
</script>

<svelte:head><title>{copy.t} · Timeline planner</title></svelte:head>

<div class="state err">
	<div class="glyph"><Icon name={status === 404 ? 'search' : status === 403 || status === 401 ? 'shield' : 'alert'} /></div>
	<span class="code num">{status}</span>
	<h2>{copy.t}</h2>
	<p>{copy.p}</p>
	<div class="row">
		<a class="btn primary" href={resolve(status === 401 ? '/login' : '/')}>{status === 401 ? 'Sign in' : 'Go to the start page'}</a>
		{#if status >= 500}<button class="btn" onclick={() => location.reload()}>Try again</button>{/if}
	</div>
</div>

<style>
	.err {
		min-height: calc(100vh - 120px);
	}
	.code {
		font-size: 12px;
		color: var(--ink-3);
		letter-spacing: 0.1em;
	}
	.row {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}
</style>
