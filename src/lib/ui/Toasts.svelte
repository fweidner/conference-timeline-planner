<script lang="ts">
	import { toasts } from '#lib/client/toast.svelte.ts';
	import Icon from './Icon.svelte';
</script>

<div class="toasts no-print" role="status" aria-live="polite">
	{#each toasts.items as t (t.id)}
		<div class="toast {t.kind}">
			{#if t.kind === 'ok'}<Icon name="check" />{:else if t.kind === 'err'}<Icon name="alert" />{/if}
			<span>{t.text}</span>
			{#if t.action}
				<button class="act" onclick={() => { t.action!.run(); toasts.dismiss(t.id); }}>{t.action.label}</button>
			{/if}
			<button class="x" aria-label="Dismiss" onclick={() => toasts.dismiss(t.id)}><Icon name="x" size={12} /></button>
		</div>
	{/each}
</div>

<style>
	.toasts {
		position: fixed;
		bottom: 20px;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		gap: 8px;
		z-index: 80;
		align-items: center;
	}
	.toast {
		display: flex;
		align-items: center;
		gap: 10px;
		background: var(--ink);
		color: var(--bg);
		border-radius: 8px;
		padding: 8px 10px 8px 14px;
		font-size: 13px;
		box-shadow: var(--shadow);
		animation: up 0.15s ease;
		max-width: min(640px, 92vw);
	}
	.toast.err :global(svg) {
		color: #ffb4a8;
	}
	.toast.ok :global(svg) {
		color: #9fe0b8;
	}
	.act {
		background: none;
		border: 0;
		color: inherit;
		font-weight: 600;
		text-decoration: underline;
		cursor: pointer;
		padding: 0 4px;
	}
	.x {
		background: none;
		border: 0;
		color: inherit;
		opacity: 0.6;
		cursor: pointer;
		display: grid;
		place-items: center;
		padding: 2px;
	}
	@keyframes up {
		from {
			transform: translateY(6px);
			opacity: 0;
		}
	}
</style>
