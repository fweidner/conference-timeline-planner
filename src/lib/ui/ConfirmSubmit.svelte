<script lang="ts">
	import { tick } from 'svelte';
	import type { Snippet } from 'svelte';

	/**
	 * A submit button for a destructive action that asks first. Put it inside the form: the first click shows
	 * "label? · Yes · No" in its place, Yes submits the form. Escape or No goes back.
	 */
	let {
		label,
		aria,
		question,
		children,
		cls = 'btn sm ghost danger'
	}: { label: string; aria: string; question: string; children?: Snippet; cls?: string } = $props();
	let asking = $state(false);
	let yes = $state<HTMLButtonElement>();
	let trigger = $state<HTMLButtonElement>();
	async function ask() {
		asking = true;
		await tick();
		yes?.focus();
	}
	async function cancel() {
		asking = false;
		await tick();
		trigger?.focus();
	}
</script>

{#if asking}
	<span class="confirm" role="group" aria-label={question} onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), cancel())}>
		<span class="q">{question}</span>
		<button class="btn sm danger" bind:this={yes}>Yes</button>
		<button type="button" class="btn sm ghost" onclick={cancel}>No</button>
	</span>
{:else}
	<button type="button" class={cls} aria-label={aria} bind:this={trigger} onclick={ask}>{#if children}{@render children()}{/if}{label}</button>
{/if}

<style>
	.confirm {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}
	.q {
		font-size: 12px;
		color: var(--ink-2);
	}
</style>
