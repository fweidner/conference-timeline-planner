import { describe, expect, it } from 'vitest';
import { findPlaceholders, renderTemplateHTML, renderTemplateText, resolvePlaceholders } from '../../src/lib/core/placeholders.ts';

const tasks = {
	t063: { id: 't063', title: 'Rebuttal Due', start: '2027-05-30', end: '2027-05-30', aoe: true, kind: 'milestone' as const },
	t062: { id: 't062', title: 'Rebuttal phase', start: '2027-05-24', end: '2027-05-30', aoe: false, kind: 'task' as const }
};
const find = (id: string) => tasks[id as keyof typeof tasks];

describe('placeholders', () => {
	it('finds them', () => {
		expect(findPlaceholders('{{date:t063}} and {{ title : t062 }} and {{date:t063|long}}').map((p) => [p.kind, p.id, p.format])).toEqual([
			['date', 't063', null],
			['title', 't062', null],
			['date', 't063', 'long']
		]);
	});
	it('renders date, long date, title, AoE and range', () => {
		const r = resolvePlaceholders('{{date:t063}}|{{date:t063|long}}|{{title:t063}}|{{aoe:t063}}|{{range:t062}}|{{date:t063|iso}}', find);
		expect(Object.values(r.values)).toEqual([
			'30 May 2027',
			'Sunday 30 May 2027',
			'Rebuttal Due',
			'Sunday 30 May 2027, 23:59 AoE',
			'24–30 May 2027',
			'2027-05-30'
		]);
	});
	it('flags missing items', () => {
		const r = resolvePlaceholders('Due {{date:t999}}', find);
		expect(r.missing).toEqual(['{{date:t999}}']);
		expect(renderTemplateHTML('Due {{date:t999}}', r)).toContain('missing');
	});
	it('detects dates changed since the last copy and highlights them', () => {
		const copied = { '{{date:t063}}': '29 May 2027', '{{title:t063}}': 'Rebuttal Due' };
		const r = resolvePlaceholders('Rebuttals by **{{date:t063}}** ({{title:t063}})', find, copied);
		expect(r.changed).toEqual(['{{date:t063}}']);
		const html = renderTemplateHTML('Rebuttals by **{{date:t063}}** ({{title:t063}})', r);
		expect(html).toContain('<strong><mark class="ph changed"');
		expect(renderTemplateText('Rebuttals by **{{date:t063}}**', r)).toBe('Rebuttals by 30 May 2027');
	});
	it('never injects HTML from titles', () => {
		const r = resolvePlaceholders('{{title:x}}', () => ({ id: 'x', title: '<img src=x onerror=1>', start: null, end: null, aoe: false, kind: 'task' }));
		expect(renderTemplateHTML('{{title:x}}', r)).not.toContain('<img');
	});
});
