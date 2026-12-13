<script lang="ts">
	import { page } from '$app/state';
	let { children } = $props();
	const links = [
		{ href: '/admin', label: 'People' },
		{ href: '/admin/invites', label: 'Invites' },
		{ href: '/admin/plan', label: 'Plan settings' },
		{ href: '/admin/export', label: 'Export' },
		{ href: '/admin/settings', label: 'Access & privacy' }
	];
</script>

<div class="pagewrap">
	<nav class="sidenav" aria-label="Admin">
		<div class="grp">Admin</div>
		{#each links as l (l.href)}
			<a href={l.href} aria-current={page.url.pathname === l.href ? 'page' : undefined}>{l.label}</a>
		{/each}
	</nav>
	{@render children()}
</div>
