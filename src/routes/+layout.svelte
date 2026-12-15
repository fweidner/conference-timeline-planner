<script lang="ts">
	import '@fontsource-variable/inter';
	import '../app.css';
	import TopBar from '#lib/ui/TopBar.svelte';
	import Toasts from '#lib/ui/Toasts.svelte';
	import ResolveDialog from '#lib/ui/ResolveDialog.svelte';
	import MergeDialog from '#lib/ui/MergeDialog.svelte';
	import OccurrenceDialog from '#lib/ui/OccurrenceDialog.svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { canEdit } from '#lib/client/access.ts';
	import { navigating, page } from '$app/state';
	import { live } from '#lib/client/live.svelte.ts';

	let { data, children } = $props();

	// the layout's data changes only when it is loaded again (a derived value ignores other updates of `data`)
	const roleColors = $derived(data.roleColors);
	$effect.pre(() => {
		plan.roleColors = roleColors;
	});

	$effect(() => {
		plan.alwaysShift = !!data.user?.prefs.alwaysShift;
		plan.lastOption = data.user?.prefs.resolveOption ?? null;
		if (data.user) live.connect(data.user.id);
	});

	function onkeydown(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		const typing = el.closest('input, textarea, select, [contenteditable]');
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !typing && canEdit() && plan.data) {
			e.preventDefault();
			plan.undo();
		}
	}
</script>

<svelte:window {onkeydown} />

{#if data.user && !page.route.id?.startsWith('/invite')}
	<TopBar user={data.user} />
{/if}
{#if navigating.to}<div class="loadbar no-print" aria-hidden="true"></div>{/if}
<main id="main">
	{@render children()}
</main>
<Toasts />
{#if plan.resolving}<ResolveDialog />{/if}
{#if plan.merging}<MergeDialog />{/if}
{#if plan.occurrenceEdit}<OccurrenceDialog />{/if}

<style>
	.loadbar {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 2px;
		z-index: 100;
		background: linear-gradient(90deg, transparent, var(--focus), transparent);
		background-size: 50% 100%;
		background-repeat: no-repeat;
		animation: load 1s ease-in-out infinite;
		animation-delay: 0.2s;
		opacity: 0;
		animation-fill-mode: both;
	}
	@keyframes load {
		from {
			background-position: -50% 0;
			opacity: 1;
		}
		to {
			background-position: 150% 0;
			opacity: 1;
		}
	}
</style>
