<script lang="ts">
	import { plan } from '#lib/client/plan.svelte.ts';
	import { fmtDate, plural } from '#lib/core/format.ts';
	import { addDays } from '#lib/core/dates.ts';

	const o = $derived(plan.occurrenceEdit);
	const t = $derived(o ? plan.task(o.taskId) : undefined);
	const cancel = () => (plan.occurrenceEdit = null);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && cancel()} />

{#if o && t}
	<div class="scrim" role="presentation" onpointerdown={(e) => e.target === e.currentTarget && cancel()}>
		<div class="dialog occ" role="dialog" aria-modal="true" aria-labelledby="occ-title">
			<div class="dialog-h">
				<h2 id="occ-title">Change a repeating item</h2>
				<p>“{t.title}” on {fmtDate(o.occStart, { weekday: true })} moves {plural(Math.abs(o.days), 'day')} {o.days > 0 ? 'later' : 'earlier'}, to {fmtDate(addDays(o.occStart, o.days), { weekday: true })}.</p>
			</div>
			<div class="opts">
				<button class="btn lg" onclick={() => plan.moveOccurrence('one')}><b>This one</b><span>Only this date moves; it becomes a separate item.</span></button>
				<button class="btn lg" onclick={() => plan.moveOccurrence('following')}><b>This and following</b><span>The series splits here; later dates move too.</span></button>
				<button class="btn lg" onclick={() => plan.moveOccurrence('all')}><b>All</b><span>Every date of the series moves.</span></button>
			</div>
			<div class="dialog-f"><span class="spacer"></span><button class="btn" onclick={cancel}>Cancel</button></div>
		</div>
	</div>
{/if}

<style>
	.occ {
		width: 480px;
	}
	.opts {
		padding: 14px 22px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.opts .btn {
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		white-space: normal;
		text-align: left;
	}
	.opts span {
		color: var(--ink-3);
		font-size: 12px;
	}
</style>
