<script lang="ts">
	import Icon from '#lib/ui/Icon.svelte';
</script>

<svelte:head><title>Timeline planner</title></svelte:head>

<div class="state">
	<div class="glyph"><Icon name="cal" /></div>
	<h2>No plan loaded yet</h2>
	<p>An admin loads the conference plan with <span class="mono">npm run seed</span>. It then shows up here.</p>
</div>
