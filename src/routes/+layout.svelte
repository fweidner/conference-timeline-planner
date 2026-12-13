<script lang="ts">
	import '@fontsource-variable/inter';
	import '../app.css';
	import TopBar from '#lib/ui/TopBar.svelte';
	import { page } from '$app/state';

	let { data, children } = $props();
</script>

{#if data.user && !page.url.pathname.startsWith('/invite')}
	<TopBar user={data.user} />
{/if}
<main id="main">
	{@render children()}
</main>
