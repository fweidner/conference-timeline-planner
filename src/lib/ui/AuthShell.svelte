<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	let { title, lead, children, foot }: { title: string; lead?: string; children: Snippet; foot?: Snippet } = $props();
</script>

<div class="authwrap">
	<div class="auth card">
		<div class="brand"><span class="mark" aria-hidden="true"></span> Timeline planner</div>
		<h1>{title}</h1>
		{#if lead}<p class="lead">{lead}</p>{/if}
		{@render children()}
		{#if foot}<div class="foot">{@render foot()}</div>{/if}
	</div>
	<p class="legal"><a href={resolve('/privacy')}>Privacy</a> · One cookie, for your session. Nothing else.</p>
</div>

<style>
	.authwrap {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		padding: 24px;
		background: var(--surface);
	}
	.auth {
		width: 380px;
		max-width: 100%;
		padding: 30px 32px 26px;
		border-radius: 10px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 9px;
		font-weight: 600;
		font-size: 13px;
		color: var(--ink-2);
	}
	.mark {
		width: 16px;
		height: 16px;
		border-radius: 4px;
		background: linear-gradient(135deg, hsl(265 45% 80%) 0 50%, hsl(150 30% 74%) 50%);
	}
	h1 {
		margin: 18px 0 4px;
		font-size: 19px;
		letter-spacing: -0.01em;
		font-weight: 640;
	}
	.lead {
		margin: 0 0 18px;
		color: var(--ink-2);
		font-size: 13px;
	}
	.foot {
		margin-top: 18px;
		font-size: 12px;
		color: var(--ink-2);
		text-align: center;
	}
	.legal {
		font-size: 12px;
		color: var(--ink-2);
		margin: 0;
	}
	.auth :global(.field) {
		margin-bottom: 12px;
	}
	.auth :global(.btn.primary) {
		width: 100%;
		justify-content: center;
		padding: 8px;
		margin-top: 4px;
	}
</style>
