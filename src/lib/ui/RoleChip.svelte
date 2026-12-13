<script lang="ts">
	let { code }: { code: string } = $props();
</script>

<span class="role" style="--r:var(--r{code}, var(--ink-3))" title={code}><i></i>{code}</span>
