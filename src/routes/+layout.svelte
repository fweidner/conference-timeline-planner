<script lang="ts">
	import '@fontsource-variable/inter';
	import '../app.css';
	import TopBar from '#lib/ui/TopBar.svelte';
	import Toasts from '#lib/ui/Toasts.svelte';
	import ResolveDialog from '#lib/ui/ResolveDialog.svelte';
	import MergeDialog from '#lib/ui/MergeDialog.svelte';
	import OccurrenceDialog from '#lib/ui/OccurrenceDialog.svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { page } from '$app/state';
	import { live } from '#lib/client/live.svelte.ts';

	let { data, children } = $props();

	$effect(() => {
		plan.alwaysShift = !!data.user?.prefs.alwaysShift;
		plan.lastOption = data.user?.prefs.resolveOption ?? null;
		if (data.user) live.connect(data.user.id);
	});

	function onkeydown(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		const typing = el.closest('input, textarea, select, [contenteditable]');
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !typing && data.user && plan.data) {
			e.preventDefault();
			plan.undo();
		}
	}
</script>

<svelte:window {onkeydown} />

{#if data.user && !page.url.pathname.startsWith('/invite')}
	<TopBar user={data.user} />
{/if}
<main id="main">
	{@render children()}
</main>
<Toasts />
{#if plan.resolving}<ResolveDialog />{/if}
{#if plan.merging}<MergeDialog />{/if}
{#if plan.occurrenceEdit}<OccurrenceDialog />{/if}
