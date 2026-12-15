<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import Icon from './Icon.svelte';
	import { SOURCE_URL } from '#lib/paths.ts';
	import type { SessionUser } from '#lib/server/auth.ts';

	let { user }: { user: SessionUser } = $props();

	const nav = [
		{ href: '/', label: 'Upcoming tasks' },
		{ href: '/timeline', label: 'Timeline' },
		{ href: '/tasks', label: 'Tasks' },
		{ href: '/heatmap', label: 'Workload' },
		{ href: '/log', label: 'Changes' }
	] as const;
	const current = (href: string) =>
		href === '/' ? page.route.id === '/' : !!page.route.id?.startsWith(href);

	let menuOpen = $state(false);
	const THEMES = ['system', 'light', 'dark'] as const;
	let theme = $state<(typeof THEMES)[number]>(untrack(() => user.prefs.theme ?? 'system'));
	function cycleTheme() {
		theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
		document.documentElement.dataset.theme = theme;
		fetch(resolve('/api/prefs'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ theme }) });
	}
	const initials = $derived((user.displayName || user.username).slice(0, 2).toUpperCase());
</script>

<header class="topbar no-print">
	<a class="skip sr-only" href="#main">Skip to content</a>
	<a class="brand" href={resolve('/')} aria-label="Timeline planner">
		<img src={asset('favicon.svg')} alt="" width="20" height="20" />
		<span>Timeline <small>planner</small></span>
	</a>
	<nav class="nav" aria-label="Main">
		{#each nav as n (n.href)}
			<a href={resolve(n.href)} aria-current={current(n.href) ? 'page' : undefined}>{n.label}</a>
		{/each}
		{#if user.isAdmin}
			<a href={resolve('/admin')} aria-current={current('/admin') ? 'page' : undefined}>Admin</a>
		{/if}
	</nav>
	<div class="spacer"></div>
	{#if user.readOnly}<span class="tag" title="You can see the whole plan but not change it. Ask an admin if you need to edit it.">Read-only</span>{/if}
	<div class="who">
		<button
			class="whobtn"
			aria-haspopup="menu"
			aria-expanded={menuOpen}
			onclick={() => (menuOpen = !menuOpen)}
		>
			<span class="avatar" aria-hidden="true">{initials}</span>
			<span>{user.displayName || user.username}</span>
			<Icon name="chev" size={12} />
		</button>
		{#if menuOpen}
			<div class="pop menu" role="menu" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (menuOpen = false)}>
				<a class="opt-l" role="menuitem" href={resolve('/account')} onclick={() => (menuOpen = false)}><Icon name="user" /> Account</a>
				<a class="opt-l" role="menuitem" href={resolve('/feeds')} onclick={() => (menuOpen = false)}><Icon name="feed" /> Calendar feeds</a>
				<a class="opt-l" role="menuitem" href={resolve('/snapshots')} onclick={() => (menuOpen = false)}><Icon name="camera" /> Snapshots</a>
				<button class="opt-l" role="menuitem" onclick={cycleTheme}><Icon name={theme === 'dark' ? 'moon' : 'sun'} /> Theme: {theme === 'system' ? 'follow system' : theme}</button>
				<a class="opt-l" role="menuitem" href={resolve('/privacy')} onclick={() => (menuOpen = false)}><Icon name="shield" /> Privacy</a>
				<a class="opt-l" role="menuitem" href={SOURCE_URL} target="_blank" rel="external noopener noreferrer" onclick={() => (menuOpen = false)}><Icon name="code" /> Source on GitHub</a>
				<form method="POST" action={resolve('/logout')} use:enhance>
					<button class="opt-l" role="menuitem" type="submit"><Icon name="arrowl" /> Sign out</button>
				</form>
			</div>
		{/if}
	</div>
</header>

<svelte:window onclick={(e) => { if (menuOpen && !(e.target as HTMLElement).closest('.who')) menuOpen = false; }} />

<style>
	.topbar {
		display: flex;
		align-items: center;
		height: 48px;
		padding: 0 16px;
		border-bottom: 1px solid var(--line);
		gap: 20px;
		background: var(--bg);
		position: sticky;
		top: 0;
		z-index: 30;
	}
	.skip:focus {
		position: static;
		width: auto;
		height: auto;
		clip: auto;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 620;
		letter-spacing: -0.01em;
		text-decoration: none;
	}
	.brand small {
		font-weight: 450;
		color: var(--ink-3);
		font-size: inherit;
	}
	.nav {
		display: flex;
		gap: 2px;
	}
	.nav a {
		padding: 6px 10px;
		border-radius: 6px;
		color: var(--ink-2);
		text-decoration: none;
		font-size: 13.5px;
		transition: background 0.15s ease;
	}
	.nav a:hover {
		color: var(--ink);
	}
	.nav a[aria-current='page'] {
		color: var(--ink);
		background: var(--sunk);
		font-weight: 550;
	}
	.who {
		position: relative;
	}
	.whobtn {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		color: var(--ink-2);
		background: none;
		border: 0;
		cursor: pointer;
		padding: 4px 6px;
		border-radius: 6px;
	}
	.whobtn:hover {
		background: var(--surface);
	}
	.avatar {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--sunk);
		display: grid;
		place-items: center;
		font-size: 10.5px;
		font-weight: 600;
		color: var(--ink-2);
		box-shadow: inset 0 0 0 1px var(--line-2);
	}
	.menu {
		right: 0;
		top: 38px;
		min-width: 190px;
		display: flex;
		flex-direction: column;
	}
	.menu a,
	.menu button {
		text-decoration: none;
		color: var(--ink);
		background: none;
		border: 0;
		width: 100%;
		text-align: left;
		font-size: 13px;
	}
	@media (max-width: 1023px) {
		.topbar {
			gap: 10px;
		}
		.nav {
			overflow-x: auto;
			scrollbar-width: none;
			min-width: 0;
			flex: 1;
		}
		.nav a {
			white-space: nowrap;
		}
		.brand > span,
		.whobtn > span:not(.avatar) {
			display: none;
		}
		.spacer {
			display: none;
		}
	}
</style>
