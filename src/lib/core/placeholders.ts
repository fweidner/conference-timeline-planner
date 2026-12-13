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
