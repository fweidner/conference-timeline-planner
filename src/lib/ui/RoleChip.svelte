<script lang="ts">
	import { page } from '$app/state';
	import { plan } from '#lib/client/plan.svelte.ts';

	let { code }: { code: string } = $props();
	// the store follows live changes; the page's data is there first, on the server
	const color = $derived((plan.roleColors ?? page.data.roleColors)?.[code] ?? 'var(--ink-3)');
</script>

<span class="role" style="--r:{color}" title={code}><i></i>{code}</span>
