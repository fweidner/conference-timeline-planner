<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import RoleChip from './RoleChip.svelte';
	import { portal } from './portal.ts';

	type RoleInfo = { code: string; name: string; description?: string | null };
	let {
		value,
		onchange,
		label = 'Roles',
		roles,
		disabled = false
	}: {
		value: string[];
		onchange: (v: string[]) => void;
		label?: string;
		/** Roles to offer; defaults to the loaded plan's roles. */
		roles?: RoleInfo[];
		/** Shows the roles as plain chips: nothing to open. */
		disabled?: boolean;
	} = $props();
	const options = $derived(roles ?? plan.data?.roles ?? []);
	let open = $state(false);
	let root: HTMLElement;
	let popEl = $state<HTMLElement>();
	let btn = $state<HTMLButtonElement>();
	let pos = $state('');
	const toggle = (code: string) => onchange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);

	// The list sits on <body> with fixed coordinates: inside a timeline row it would be covered by the rows below.
	function show() {
		if (!btn) return;
		const r = btn.getBoundingClientRect();
		const width = 340;
		const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
		const below = window.innerHeight - r.bottom;
		pos = below < 300 && r.top > below ? `left:${left}px;bottom:${window.innerHeight - r.top + 4}px` : `left:${left}px;top:${r.bottom + 4}px`;
		open = true;
	}
	const inside = (n: EventTarget | null) => !!n && (root.contains(n as Node) || !!popEl?.contains(n as Node));
</script>

<svelte:window
	onclick={(e) => open && !inside(e.target) && (open = false)}
	onkeydown={(e) => open && e.key === 'Escape' && (e.preventDefault(), (open = false))}
	onresize={() => (open = false)}
	onscrollcapture={(e) => open && !inside(e.target) && (open = false)}
/>

<div class="rp" bind:this={root}>
	{#if disabled}
		<span class="rbtn static">{#each value as r (r)}<RoleChip code={r} />{:else}<span class="muted">—</span>{/each}</span>
	{:else}
	<button type="button" class="rbtn" aria-haspopup="true" aria-expanded={open} aria-label="{label}: {value.join(', ') || 'none'}" bind:this={btn} onclick={() => (open ? (open = false) : show())}>
		{#each value as r (r)}<RoleChip code={r} />{:else}<span class="none">no role</span>{/each}
	</button>
	{/if}
	{#if open && !disabled}
		<div class="pop rpop" use:portal bind:this={popEl} style={pos} role="group" aria-label={label}>
			{#each options as r (r.code)}
				<label class="opt-l">
					<input type="checkbox" checked={value.includes(r.code)} onchange={() => toggle(r.code)} />
					<RoleChip code={r.code} />
					<span class="txt"><span class="nm">{r.name}</span>{#if r.description}<span class="desc">{r.description}</span>{/if}</span>
				</label>
			{/each}
		</div>
	{/if}
</div>

<style>
	.rp {
		position: relative;
	}
	.rbtn {
		display: flex;
		gap: 3px;
		flex-wrap: wrap;
		border: 1px solid transparent;
		background: none;
		border-radius: 5px;
		padding: 2px 4px;
		cursor: pointer;
		min-height: 24px;
		align-items: center;
	}
	.rbtn:hover {
		border-color: var(--line-2);
	}
	.none {
		font-size: 11px;
		color: var(--warn);
	}
	.rbtn.static {
		cursor: inherit;
	}
	.rbtn.static:hover {
		border-color: transparent;
	}
	.rpop {
		position: fixed;
		z-index: 60;
		width: 340px;
	}
	.pop .opt-l {
		align-items: flex-start;
	}
	.pop .opt-l :global(.role) {
		margin-top: 1px;
	}
	.txt {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.nm {
		color: var(--ink);
	}
	.desc {
		color: var(--ink-3);
		font-size: 11.5px;
		line-height: 1.35;
		white-space: normal;
	}
</style>
