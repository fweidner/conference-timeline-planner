<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/ui/Icon.svelte';
	import EmptyPlan from '#lib/ui/EmptyPlan.svelte';

	let { data } = $props();
	const files = [
		{ href: '/admin/export/plan.xlsx', label: 'Excel (.xlsx)', meta: 'The committee’s workbook: how to edit it, the timeline, a Gantt that redraws from it, and the phases. The importer reads it back.' },
		{ href: '/admin/export/plan.csv', label: 'CSV', meta: 'The timeline sheet as plain text, ISO dates.' },
		{ href: '/admin/export/plan.json', label: 'JSON backup', meta: 'Everything in the plan. Accounts, sessions and the change log are not included.' },
		{ href: '/admin/export/templates.md', label: 'Message templates (.md)', meta: 'All templates in one file, placeholders filled in from the current dates.' }
	] as const;
</script>

<svelte:head><title>Export · Admin</title></svelte:head>

<div class="content">
	<h1>Export</h1>
	{#if !data.hasPlan}
		<EmptyPlan />
	{:else}
		<p class="sub">Download the whole plan. Exports ignore the filters on the timeline, and include internal milestones as well as public ones: check before sending a file outside the committee.</p>
		<ul class="files">
			{#each files as f (f.href)}
				<li class="card">
					<a class="btn" href={resolve(f.href)} download><Icon name="dl" /> {f.label}</a>
					<span class="muted">{f.meta}</span>
				</li>
			{/each}
		</ul>
		<p class="hint">To print a view as PDF, use Export on the timeline. Personal data: each person downloads their own from their account page.</p>
	{/if}
</div>

<style>
	.files {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 8px;
	}
	.files li {
		display: grid;
		grid-template-columns: 240px 1fr;
		align-items: center;
		gap: 16px;
	}
	.files .btn {
		justify-self: start;
	}
	@media (max-width: 767px) {
		.files li {
			grid-template-columns: 1fr;
			gap: 6px;
		}
	}
</style>
