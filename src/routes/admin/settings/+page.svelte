<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>Access & privacy · Admin</title></svelte:head>

<div class="content">
	<h1>Access & privacy</h1>
	<p class="sub">How people join, and who they contact about their data.</p>
	<form class="card f" method="POST" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<label class="check"><input type="checkbox" name="allowRequests" checked={data.settings.allowRequests} /> Show a "Request access" form on the sign-in page</label>
		<p class="hint">Requests create pending accounts that can't see anything until an admin approves them.</p>
		<div class="field">
			<label for="pc">Privacy contact (shown on the privacy notice)</label>
			<textarea class="input" id="pc" name="privacyContact" rows="3" placeholder="e.g. the Technical Program Chairs, via the committee's shared mailbox">{data.settings.privacyContact}</textarea>
			<span class="hint">Who people contact about their data. A role or a shared address is better than a personal one.</span>
		</div>
		<div><button class="btn primary">Save</button> {#if form?.saved}<span class="tag ok">Saved</span>{/if}</div>
	</form>
</div>

<style>
	.f {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
</style>
