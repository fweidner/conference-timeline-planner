<script lang="ts">
	import Icon from './Icon.svelte';
</script>

<div class="state">
	<div class="glyph"><Icon name="cal" /></div>
	<h2>No plan loaded yet</h2>
	<p>An admin loads the conference plan once, from the server: <span class="mono">npm run seed</span>. It then appears here for everyone.</p>
</div>
