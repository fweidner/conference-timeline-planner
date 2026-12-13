/**
 * Message-template placeholders (brief §3a): {{date:t063}}, {{date:t063|long}},
 * {{title:t063}}, {{aoe:t063}}, {{start:t063}}, {{end:t063}}, {{range:t063}}.
 */
export const PLACEHOLDER_RE = /\{\{\s*(date|start|end|range|title|aoe)\s*:\s*([A-Za-z0-9_-]+)\s*(?:\|\s*(long|short|iso))?\s*\}\}/g;

export type PlaceholderRef = { raw: string; kind: string; id: string; format: string | null };

export function findPlaceholders(text: string): PlaceholderRef[] {
	const out: PlaceholderRef[] = [];
	for (const m of text.matchAll(PLACEHOLDER_RE)) out.push({ raw: m[0], kind: m[1], id: m[2], format: m[3] ?? null });
	return out;
}

import { fmtDate, fmtRange } from './format.ts';
import { renderMarkdown, markdownToText } from './markdown.ts';
import type { Task } from './types.ts';

type Lookup = (id: string) => Pick<Task, 'id' | 'title' | 'start' | 'end' | 'aoe' | 'kind'> | undefined;

/** The rendered value of one placeholder, or null when it points to a missing (or unscheduled) item. */
export function placeholderValue(p: PlaceholderRef, find: Lookup): string | null {
	const t = find(p.id);
	if (!t) return null;
	if (p.kind === 'title') return t.title;
	const date = p.kind === 'end' ? t.end : t.start;
	if (!date) return null;
	const fmt = (d: string) => (p.format === 'long' ? fmtDate(d, { long: true }) : p.format === 'iso' ? d : fmtDate(d, { year: true }));
	switch (p.kind) {
		case 'aoe':
			return `${fmtDate(date, { long: true })}, 23:59 AoE`;
		case 'range':
			return p.format === 'iso' ? `${t.start} – ${t.end}` : fmtRange(t.start, t.end, { year: true });
		default:
			return fmt(date);
	}
}

export type Rendered = {
	/** placeholder text → current value (null: missing) */
	values: Record<string, string | null>;
	/** placeholders whose value differs from the one recorded at the last copy */
	changed: string[];
	missing: string[];
};

export function resolvePlaceholders(text: string, find: Lookup, copied?: Record<string, string> | null): Rendered {
	const values: Record<string, string | null> = {};
	for (const p of findPlaceholders(text)) values[p.raw] = placeholderValue(p, find);
	const changed = copied ? Object.keys(values).filter((k) => k in copied && copied[k] !== values[k]) : [];
	const missing = Object.keys(values).filter((k) => values[k] === null);
	return { values, changed, missing };
}

const MARK = '\u0001';

/** Markdown → HTML with placeholders filled in; changed values are wrapped in <mark>, missing ones flagged. */
export function renderTemplateHTML(text: string, r: Rendered): string {
	const raws: string[] = [];
	const tokenised = text.replace(PLACEHOLDER_RE, (m) => {
		raws.push(m);
		return `${MARK}${raws.length - 1}${MARK}`;
	});
	const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
	return renderMarkdown(tokenised).replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, i) => {
		const raw = raws[Number(i)];
		const v = r.values[raw];
		if (v === null || v === undefined) return `<span class="ph missing" title="${esc(raw)}">missing: ${esc(raw.slice(2, -2))}</span>`;
		return r.changed.includes(raw) ? `<mark class="ph changed" title="Changed since last copy">${esc(v)}</mark>` : `<span class="ph" title="${esc(raw)}">${esc(v)}</span>`;
	});
}

/** Plain text with placeholders filled in (for copying as plain text). */
export function renderTemplateText(text: string, r: Rendered): string {
	return markdownToText(text.replace(PLACEHOLDER_RE, (m) => r.values[m] ?? m));
}
