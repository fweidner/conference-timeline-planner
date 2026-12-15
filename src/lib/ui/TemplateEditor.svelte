<script lang="ts" module>
	/** Unsaved messages of items whose editor went away (another item, or the drawer closed), by item id. Memory only. */
	const drafts: Record<string, { subject: string; body: string }> = {};
</script>

<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { plan } from '#lib/client/plan.svelte.ts';
	import { toasts } from '#lib/client/toast.svelte.ts';
	import { renderTemplateHTML, renderTemplateText, resolvePlaceholders } from '#lib/core/placeholders.ts';
	import { fmtDate } from '#lib/core/format.ts';
	import type { MessageTemplate, Task } from '#lib/core/types.ts';
	import Icon from './Icon.svelte';

	let { task, editable = true }: { task: Task; editable?: boolean } = $props();
	const tpl = $derived(task.messageTemplate);
	const find = (id: string) => plan.task(id);
	const both = $derived(tpl ? `${tpl.subject}\n${tpl.body}` : '');
	const r = $derived(resolvePlaceholders(both, find, tpl?.copiedValues));
	const subjectR = $derived(tpl ? resolvePlaceholders(tpl.subject, find, tpl.copiedValues) : null);
	const bodyR = $derived(tpl ? resolvePlaceholders(tpl.body, find, tpl.copiedValues) : null);

	// one editor per item (the drawer makes a new one for each), so these are fixed
	const { id: itemId, title: itemTitle } = untrack(() => task);
	const draft = drafts[itemId];
	delete drafts[itemId];
	let editing = $state(!!draft);
	let subject = $state(draft?.subject ?? '');
	let body = $state(draft?.body ?? '');
	/** What the editor started from or last sent; anything else is unsaved. */
	let base = draft ? null : { subject: '', body: '' };
	let gone = false;
	onDestroy(() => {
		gone = true;
		if (!editing || (base && subject === base.subject && body === base.body)) return;
		drafts[itemId] = { subject, body };
		toasts.show(`Your unsaved message for “${itemTitle}” is kept until you reload: open the item to finish it.`, 'info');
	});
	let area = $state<HTMLTextAreaElement>();
	let subjectEl = $state<HTMLInputElement>();
	let active = $state<HTMLTextAreaElement | HTMLInputElement | null>(null);

	// ---- the {{ picker ----
	let picker = $state<{ q: string; from: number; to: number } | null>(null);
	let pickIndex = $state(0);
	let format = $state<'date' | 'long' | 'title' | 'aoe' | 'range'>('date');
	const results = $derived.by(() => {
		if (!picker) return [];
		const q = picker.q.toLowerCase();
		return plan.tasks.filter((t) => !q || t.title.toLowerCase().includes(q) || t.id.toLowerCase().startsWith(q)).slice(0, 8);
	});
	function detect(el: HTMLTextAreaElement | HTMLInputElement) {
		active = el;
		const pos = el.selectionStart ?? 0;
		const m = /\{\{([^{}\s:]*)$/.exec(el.value.slice(0, pos));
		picker = m ? { q: m[1], from: pos - m[0].length, to: pos } : null;
		pickIndex = 0;
	}
	function insert(t: Task) {
		const el = active;
		if (!el || !picker) return;
		const token = format === 'long' ? `{{date:${t.id}|long}}` : `{{${format}:${t.id}}}`;
		const v = el.value.slice(0, picker.from) + token + el.value.slice(picker.to);
		if (el === subjectEl) subject = v;
		else body = v;
		const caret = picker.from + token.length;
		picker = null;
		requestAnimationFrame(() => {
			el.focus();
			el.setSelectionRange(caret, caret);
		});
	}
	function keys(e: KeyboardEvent) {
		if (!picker || !results.length) return;
		if (e.key === 'ArrowDown') { e.preventDefault(); pickIndex = (pickIndex + 1) % results.length; }
		else if (e.key === 'ArrowUp') { e.preventDefault(); pickIndex = (pickIndex - 1 + results.length) % results.length; }
		else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(results[pickIndex]); }
		else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); picker = null; }
	}

	function start() {
		subject = tpl?.subject ?? '';
		body = tpl?.body ?? '';
		base = { subject, body };
		editing = true;
	}
	async function save() {
		const next: MessageTemplate | null = subject.trim() || body.trim() ? { subject, body, copiedValues: tpl?.copiedValues ?? null, copiedAt: tpl?.copiedAt ?? null } : null;
		const before = base;
		const sent = { subject, body };
		base = sent;
		if (await plan.patch(itemId, { messageTemplate: next }, `Edited the message of “${task.title}”`)) editing = false;
		else {
			base = before;
			if (gone) drafts[itemId] = sent; // not saved, and the editor has gone: keep it for next time
		}
	}

	async function copy() {
		if (!tpl || !subjectR || !bodyR) return;
		const html = `<p><strong>${renderTemplateHTML(tpl.subject, { ...subjectR, changed: [] }).replace(/^<p>|<\/p>$/g, '')}</strong></p>${renderTemplateHTML(tpl.body, { ...bodyR, changed: [] })}`.replace(/<span class="ph"[^>]*>(.*?)<\/span>/g, '$1');
		const text = `${renderTemplateText(tpl.subject, subjectR)}\n\n${renderTemplateText(tpl.body, bodyR)}`;
		try {
			if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
				await navigator.clipboard.write([
					new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })
				]);
			} else {
				await navigator.clipboard.writeText(text);
			}
		} catch {
			toasts.show('The browser did not allow copying. Select the preview text and copy it by hand.', 'err');
			return;
		}
		if (!editable) return toasts.show('Copied as rich text and plain text.', 'ok'); // when it was copied is kept with the item, which this account can't change
		const values = Object.fromEntries(Object.entries(r.values).filter(([, v]) => v !== null)) as Record<string, string>;
		await plan.patch(task.id, { messageTemplate: { ...tpl, copiedValues: values, copiedAt: new Date().toISOString() } }, `Copied the message of “${task.title}”`);
		toasts.show('Copied as rich text and plain text. The tool never sends email.', 'ok');
	}
</script>

{#if editable || tpl}
<section class="tpl">
	<h3><Icon name="mail" size={13} /> Message template</h3>
	{#if editing && editable}
		<div class="field">
			<label for="tpl-subject">Subject</label>
			<input class="input" id="tpl-subject" bind:this={subjectEl} bind:value={subject} oninput={(e) => detect(e.currentTarget)} onclick={(e) => detect(e.currentTarget)} onkeydown={keys} placeholder="e.g. ISMAR 2027: rebuttal phase opens {'{{'}date:t062}}" />
		</div>
		<div class="field rel">
			<label for="tpl-body">Body (markdown)</label>
			<textarea class="input" id="tpl-body" rows="9" bind:this={area} bind:value={body} oninput={(e) => detect(e.currentTarget)} onclick={(e) => detect(e.currentTarget)} onkeydown={keys}></textarea>
			{#if picker}
				<div class="pop picker" role="listbox" aria-label="Insert a date or title">
					<div class="fmt seg" role="group" aria-label="Format">
						{#each [['date', 'Date'], ['long', 'Long date'], ['aoe', 'AoE'], ['title', 'Title'], ['range', 'Range']] as [k, l] (k)}
							<button type="button" class:on={format === k} onmousedown={(e) => { e.preventDefault(); format = k as typeof format; }}>{l}</button>
						{/each}
					</div>
					{#each results as t, i (t.id)}
						<button type="button" class="opt-l" class:act={i === pickIndex} role="option" aria-selected={i === pickIndex} onmousedown={(e) => { e.preventDefault(); insert(t); }}>
							<span class="tt">{t.title}</span><span class="meta mono">{t.id} · {fmtDate(t.start)}</span>
						</button>
					{:else}
						<p class="hint">No item matches “{picker.q}”.</p>
					{/each}
				</div>
			{/if}
			<span class="hint">Type <b>{'{{'}</b> to insert another item's date or title. It updates when that item moves.</span>
		</div>
		<div class="row">
			<button class="btn primary sm" onclick={save}>Save</button>
			<button class="btn sm ghost" onclick={() => { editing = false; picker = null; }}>Cancel</button>
		</div>
	{:else if tpl}
		{#if r.changed.length}
			<div class="notice warn"><Icon name="alert" /> Dates changed since last copy ({fmtDate(tpl.copiedAt?.slice(0, 10))}). Changed values are highlighted.</div>
		{/if}
		{#if r.missing.length}
			<div class="notice err"><Icon name="alert" /> {r.missing.length} placeholder{r.missing.length === 1 ? ' points' : 's point'} to a missing or unscheduled item.</div>
		{/if}
		<div class="preview">
			<div class="subj">{@html subjectR ? renderTemplateHTML(tpl.subject, subjectR).replace(/^<p>|<\/p>$/g, '') : ''}</div>
			<div class="md">{@html bodyR ? renderTemplateHTML(tpl.body, bodyR) : ''}</div>
		</div>
		<div class="row">
			<button class="btn sm primary" onclick={copy}><Icon name="copy" /> Copy</button>
			{#if editable}<button class="btn sm" onclick={start}><Icon name="edit" /> Edit</button>{/if}
			{#if tpl.copiedAt}<span class="muted small">last copied {fmtDate(tpl.copiedAt.slice(0, 10))}</span>{/if}
		</div>
	{:else}
		<button class="btn sm" onclick={start}><Icon name="plus" /> Write a message</button>
		<p class="hint">Draft an email or newsletter here. Dates come from the plan, so the text stays right when things move.</p>
	{/if}
</section>
{/if}

<style>
	.tpl {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h3 {
		font-size: 12px;
		font-weight: 600;
		margin: 0;
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.rel {
		position: relative;
	}
	textarea {
		font-family: var(--mono);
		font-size: 12px;
	}
	.picker {
		left: 0;
		right: 0;
		top: 100%;
		margin-top: -38px;
	}
	.fmt {
		margin-bottom: 6px;
	}
	.fmt button {
		font-size: 11.5px;
		padding: 2px 7px;
	}
	.opt-l {
		width: 100%;
		border: 0;
		background: none;
		text-align: left;
		font-size: 12.5px;
	}
	.opt-l.act {
		background: var(--sel);
	}
	.tt {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.small {
		font-size: 11.5px;
	}
	.preview {
		border: 1px solid var(--line-2);
		border-radius: 6px;
		padding: 10px 12px;
		font-size: 12.5px;
		color: var(--ink-2);
		background: var(--surface);
	}
	.subj {
		font-weight: 600;
		color: var(--ink);
		margin-bottom: 8px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line);
	}
	.md :global(p) {
		margin: 0 0 8px;
	}
	.preview :global(.ph) {
		color: var(--ink);
		border-bottom: 1px dotted var(--ink-3);
	}
	.preview :global(mark.changed) {
		background: color-mix(in srgb, var(--warn) 22%, transparent);
		color: var(--ink);
		border-radius: 3px;
		padding: 0 2px;
		border: 0;
	}
	.preview :global(.missing) {
		color: var(--err);
		border-bottom-color: var(--err);
	}
</style>
