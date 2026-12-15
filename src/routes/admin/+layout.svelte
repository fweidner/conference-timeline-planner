<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	let { children } = $props();
	const links = [
		{ href: '/admin', label: 'People' },
		{ href: '/admin/invites', label: 'Invites' },
		{ href: '/admin/plan', label: 'Plan settings' },
		{ href: '/admin/export', label: 'Export' },
		{ href: '/admin/settings', label: 'Access & privacy' }
	] as const;
</script>

<div class="pagewrap">
	<nav class="sidenav" aria-label="Admin">
		<div class="grp">Admin</div>
		{#each links as l (l.href)}
			<a href={resolve(l.href)} aria-current={page.route.id === l.href ? 'page' : undefined}>{l.label}</a>
		{/each}
	</nav>
	{@render children()}
</div>
