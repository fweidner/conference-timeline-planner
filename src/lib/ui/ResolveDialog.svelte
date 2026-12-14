<script lang="ts">
	import { untrack } from 'svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { distributeEvenly, resolve, type Resolution, type Take } from '#lib/core/engine.ts';
	import { fmtDate, fmtRange, plural } from '#lib/core/format.ts';
	import Icon from './Icon.svelte';
	import MiniTimeline from './MiniTimeline.svelte';

	// keep the last value while the dialog unmounts (plan.resolving is cleared first)
	let last = untrack(() => plan.resolving!);
	const pending = $derived(plan.resolving ?? last);
	$effect(() => {
		if (plan.resolving) last = plan.resolving;
	});
	const a = $derived(pending.analysis);
	const task = $derived(plan.task(a.taskId) ?? { title: '', pinned: false, visibility: null as 'public' | 'internal' | null });
	/** Moving a pinned or public deadline is rarely meant: say so. */
	const guardedKind = $derived(task.pinned && task.visibility === 'public' ? 'pinned, public deadline' : task.pinned ? 'pinned date' : task.visibility === 'public' ? 'public deadline' : null);

	type Mode = Resolution['mode'];
	function defaultMode(): Mode {
		if (a.isAnchor) return 'shiftAll';
		const last = plan.lastOption;
		if (last === 'absorb' && a.options.absorb.available) return 'absorb';
		if (last === 'take' && a.options.take.available) return 'take';
		if (last === 'only') return 'only';
		return 'shift';
	}
	let mode = $state<Mode>(untrack(defaultMode));
	let takes = $state<Record<string, number>>(untrack(() => Object.fromEntries(a.suggestion.map((s) => [s.taskId, s.days]))));
	let movePinned = $state<Record<string, boolean>>({});
	let busy = $state(false);

	// Re-seed the suggestion whenever the analysis is recomputed (minimums changed, or stale data).
	let lastAnalysis = untrack(() => a);
	$effect(() => {
		if (a !== lastAnalysis) {
			lastAnalysis = a;
			takes = Object.fromEntries(a.suggestion.map((s) => [s.taskId, s.days]));
		}
	});

	const overruns = $derived(a.options.shift.overruns);
	const takeList = $derived((): Take[] => Object.entries(takes).filter(([, d]) => d !== 0).map(([taskId, days]) => ({ taskId, days })));
	const resolution = $derived((): Resolution => {
		switch (mode) {
			case 'shift':
				return { mode: 'shift', takes: overruns.length ? takeList() : [] };
			case 'take':
				return { mode: 'take', takes: takeList() };
			case 'shiftAll':
				return { mode: 'shiftAll', movePinned: Object.entries(movePinned).filter(([, v]) => v).map(([k]) => k) };
			default:
				return { mode } as Resolution;
		}
	});
	const result = $derived(
		resolve({ tasks: plan.tasks, deps: plan.data!.deps, anchorTaskId: plan.data!.plan.anchorTaskId }, pending.edit, resolution(), {
			minLength: pending.minLength
		})
	);
	const assigned = $derived(Object.values(takes).reduce((s, d) => s + d, 0));
	const stretchDays = $derived(overruns.reduce((s, o) => s + o.days, 0));
	const showTakes = $derived(mode === 'take' || (mode === 'shift' && overruns.length > 0));
	const target = $derived(mode === 'take' ? a.delta : stretchDays);
	const candidates = $derived(mode === 'shift' ? a.candidates.filter((c) => c.beforePinned) : a.candidates);
	const title = (id: string) => plan.task(id)?.title ?? id;

	function step(id: string, d: number, cap: number) {
		const sign = Math.sign(target) || 1;
		const cur = takes[id] ?? 0;
		let next = cur + d * sign;
		if (sign > 0) next = Math.max(0, Math.min(cap, next));
		else next = Math.min(0, next);
		takes = { ...takes, [id]: next };
	}
	function evenly() {
		takes = Object.fromEntries(distributeEvenly(candidates, target).takes.map((t) => [t.taskId, t.days]));
	}
	function setMin(id: string, v: number) {
		const m = { ...pending.minLength };
		if (v > 1) m[id] = v;
		else delete m[id];
		plan.reanalyse(m);
	}
	async function apply() {
		busy = true;
		await plan.apply(pending.edit, resolution(), pending.minLength);
		busy = false;
	}
	function cancel() {
		plan.resolving = null;
	}
	const fmtChange = (s: string | null, e: string | null) => (s ? fmtRange(s, e) : 'unscheduled');
	const deltaText = $derived(
		a.delta > 0 ? `${plural(a.delta, 'day')} later` : a.delta < 0 ? `${plural(-a.delta, 'day')} earlier` : 'same end date'
	);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && cancel()} />

<div class="scrim" role="presentation" onpointerdown={(e) => e.target === e.currentTarget && cancel()}>
	<div class="dialog resolve" role="dialog" aria-modal="true" aria-labelledby="rs-title">
		<div class="dialog-h">
			<h2 id="rs-title">{a.isAnchor ? 'Move the anchor' : 'Resolve change'}</h2>
			<p>
				“{task.title}” moves from <b>{fmtChange(a.before.start, a.before.end)}</b> to <b>{fmtChange(a.after.start, a.after.end)}</b>
				({deltaText}).
				{#if a.reason === 'overlap'}{plural(a.violations.length, 'item')} after it would now start too early.{/if}
				{#if a.reason === 'freed'}This frees {plural(-a.delta, 'day')} in front of what follows.{/if}
				{#if a.isAnchor}Everything is planned relative to this date.{/if}
			</p>
			{#if guardedKind}
				<div class="notice warn" style="margin-top:10px"><Icon name="pin" /> “{task.title}” is itself a {guardedKind}{task.visibility === 'public' ? ': authors may already have been told this date' : ': it is not meant to move'}. Check that you want to change it.</div>
			{/if}
			{#if pending.recomputed}
				<div class="notice warn" style="margin-top:10px"><Icon name="info" /> Someone changed affected tasks while you were looking. The preview has been recomputed.</div>
			{/if}
		</div>
		<div class="dialog-b">
			<div class="preview">
				<MiniTimeline changes={result.ok ? result.changes : []} focus={a.taskId} pinned={a.pinnedDownstream} conflicts={result.ok ? result.conflicts : []} />
				{#if a.upstreamViolations.length}
					<div class="warnbox"><Icon name="alert" /> It now starts before {a.upstreamViolations.map((v) => `“${title(v.from)}”`).join(', ')} ends. None of the options below changes that.</div>
				{/if}
			</div>
			{#snippet takeTable()}
				<div class="take" role="group" aria-label="Days per task">
					<div class="take-r head"><span>Task</span><span>Length</span><span>Min</span><span>{target < 0 ? 'Give' : 'Take'}</span></div>
					{#each candidates as c (c.id)}
						<div class="take-r">
							<span class="tn">{#if c.buffer}<span class="tag">buffer</span>{/if} {c.title}</span>
							<span class="num">{c.length} d</span>
							<input class="input sm num" type="number" min="1" max={c.length} value={pending.minLength[c.id] ?? 1} aria-label="Minimum length of {c.title}" onchange={(e) => setMin(c.id, Number(e.currentTarget.value))} />
							<span class="stepper">
								<button type="button" aria-label="Fewer days" onclick={() => step(c.id, -1, c.capacity)}>−</button>
								<b class="num">{Math.abs(takes[c.id] ?? 0)}</b>
								<button type="button" aria-label="More days" onclick={() => step(c.id, 1, c.capacity)} disabled={target > 0 && (takes[c.id] ?? 0) >= c.capacity}>+</button>
							</span>
						</div>
					{:else}
						<div class="take-r"><span class="muted">No unlocked task can give days here.</span></div>
					{/each}
					<div class="take-foot">
						<button type="button" class="btn sm" onclick={evenly} disabled={!candidates.length}>Distribute evenly</button>
						<span class:bad={Math.abs(target) - Math.abs(assigned) !== 0}>
							<b class="num">{Math.abs(target) - Math.abs(assigned)}</b> of {Math.abs(target)} day(s) unassigned
						</span>
					</div>
				</div>
			{/snippet}
			<div class="opts" role="radiogroup" aria-label="How to resolve">
				{#if a.isAnchor}
					<label class="opt" class:on={mode === 'shiftAll'}>
						<input type="radio" name="mode" value="shiftAll" bind:group={mode} />
						<span>
							<span class="ot">Shift the whole plan</span>
							Every scheduled item moves {deltaText}. Pinned dates:
							{#if a.options.shiftAll?.pinned.length}
								<span class="pinlist">
									{#each a.options.shiftAll.pinned as id (id)}
										<span class="pinrow">
											<Icon name="pin" size={11} />
											<span class="pt">{title(id)} <span class="muted">{fmtDate(plan.task(id)?.start)}</span></span>
											<span class="seg sm">
												<button type="button" class:on={!movePinned[id]} onclick={() => (movePinned = { ...movePinned, [id]: false })}>Keep</button>
												<button type="button" class:on={movePinned[id]} onclick={() => (movePinned = { ...movePinned, [id]: true })}>Move too</button>
											</span>
										</span>
									{/each}
								</span>
							{/if}
						</span>
					</label>
				{/if}
				<label class="opt" class:on={mode === 'shift'}>
					<input type="radio" name="mode" value="shift" bind:group={mode} />
					<span>
						<span class="ot">1 · Shift everything after it</span>
						{#if a.downstream.length}
							Moves {plural(a.downstream.length, 'downstream item')} by {plural(Math.abs(a.delta), 'day')}, keeping their lengths. Pinned milestones stay put.
						{:else}
							Nothing after it can move (pinned milestones stay put), so this is the same as “Only this task”.
						{/if}
						{#if mode === 'shift' && overruns.length}
							{#each overruns as o (o.pinnedId)}
								<span class="warnbox"><Icon name="pin" /> This would run {plural(o.days, 'day')} past the pinned “{o.title}”.{candidates.length ? ' Take those days from the tasks before it:' : ' No task before it can give days.'}</span>
							{/each}
						{/if}
					</span>
				</label>
				{#if mode === 'shift' && showTakes && candidates.length}{@render takeTable()}{/if}
				<label class="opt" class:on={mode === 'absorb'} class:off={!a.options.absorb.available}>
					<input type="radio" name="mode" value="absorb" bind:group={mode} disabled={!a.options.absorb.available} />
					<span>
						<span class="ot">2 · Absorb in this task</span>
						{#if a.options.absorb.available}Its end stays on {fmtDate(a.before.end)}; it becomes {plural(Math.max(1, (a.before.end && a.after.start ? (Date.parse(a.before.end) - Date.parse(a.after.start)) / 864e5 + 1 : 1)), 'day')} long.{:else}Not available: {a.options.absorb.reason}{/if}
					</span>
				</label>
				<label class="opt" class:on={mode === 'take'} class:off={!a.options.take.available}>
					<input type="radio" name="mode" value="take" bind:group={mode} disabled={!a.options.take.available} />
					<span>
						<span class="ot">3 · {a.delta < 0 ? 'Give days to' : 'Take days from'} specific tasks</span>
						{#if a.options.take.available}Pick which downstream tasks {a.delta < 0 ? 'get' : 'give'} the {plural(Math.abs(a.delta), 'day')}.{:else}Not available: {a.options.take.reason}{/if}
					</span>
				</label>
				{#if mode === 'take' && showTakes}{@render takeTable()}{/if}
				<label class="opt" class:on={mode === 'only'}>
					<input type="radio" name="mode" value="only" bind:group={mode} />
					<span>
						<span class="ot">4 · Only this task</span>
						Leaves {a.violations.length ? plural(a.violations.length, 'dependency', 'dependencies') + ' broken; they show in Checks' : 'everything else as it is'}.
					</span>
				</label>
				{#if !result.ok}
					<div class="warnbox err" role="alert"><Icon name="alert" /> {result.errors.map((e) => e.message).join(' ')}</div>
				{:else if result.conflicts.length && mode !== 'only'}
					<div class="warnbox" role="status"><Icon name="alert" /> {plural(result.conflicts.length, 'dependency', 'dependencies')} would still be broken.</div>
				{/if}
			</div>
		</div>
		<div class="dialog-f">
			<span>{result.ok ? `${plural(result.changes.length, 'item')} change · one undo step` : 'Fix the issue above to apply'}</span>
			<span class="spacer"></span>
			<button class="btn" onclick={cancel}>Cancel</button>
			<button class="btn primary" onclick={apply} disabled={!result.ok || busy}>{busy ? 'Applying…' : 'Apply'}</button>
		</div>
	</div>
</div>

<style>
	.resolve {
		width: 1060px;
	}
	.dialog-b {
		display: grid;
		grid-template-columns: 1fr 470px;
		min-height: 0;
		overflow: auto;
	}
	.preview {
		padding: 14px 18px;
		border-right: 1px solid var(--line);
		min-width: 0;
	}
	.opts {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.opt {
		border: 1px solid var(--line-2);
		border-radius: 7px;
		padding: 9px 11px;
		display: flex;
		gap: 10px;
		font-size: 12.5px;
		color: var(--ink-2);
		cursor: pointer;
		transition: border-color 0.15s ease;
	}
	.opt input {
		margin-top: 3px;
		accent-color: var(--ink);
	}
	.opt .ot {
		color: var(--ink);
		font-weight: 600;
		display: block;
		font-size: 13px;
	}
	.opt.on {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.opt.off {
		opacity: 0.55;
		cursor: default;
	}
	.warnbox {
		border-radius: 6px;
		background: color-mix(in srgb, var(--warn) 10%, transparent);
		color: var(--ink);
		padding: 7px 10px;
		font-size: 12px;
		margin-top: 6px;
		display: flex;
		gap: 8px;
		align-items: flex-start;
	}
	.warnbox.err {
		background: color-mix(in srgb, var(--err) 9%, transparent);
	}
	.pinlist {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 6px;
	}
	.pinrow {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--ink);
	}
	.pinrow .pt {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.seg.sm button {
		font-size: 11.5px;
		padding: 1px 7px;
	}
	.take {
		border: 1px solid var(--line);
		border-radius: 6px;
		font-size: 12px;
	}
	.take-r {
		display: grid;
		grid-template-columns: 1fr 50px 56px 84px;
		gap: 6px;
		align-items: center;
		padding: 5px 8px;
		border-top: 1px solid var(--line);
	}
	.take-r.head {
		border-top: 0;
		color: var(--ink-3);
		font-size: 11px;
	}
	.tn {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.stepper {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--line-2);
		border-radius: 5px;
	}
	.stepper button {
		border: 0;
		background: none;
		color: var(--ink-2);
		padding: 0 8px;
		cursor: pointer;
		font-size: 13px;
	}
	.stepper button:disabled {
		opacity: 0.35;
	}
	.stepper b {
		min-width: 22px;
		text-align: center;
		font-weight: 600;
	}
	.take-foot {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 6px 8px;
		border-top: 1px solid var(--line);
		background: var(--surface);
		font-size: 11.5px;
	}
	.bad b {
		color: var(--err);
	}
	@media (max-width: 1100px) {
		.dialog-b {
			grid-template-columns: 1fr;
		}
	}
</style>
