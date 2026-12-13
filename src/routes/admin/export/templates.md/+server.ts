import type { RequestHandler } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { resolvePlaceholders, renderTemplateText } from '#lib/core/placeholders.ts';
import { fmtRange } from '#lib/core/format.ts';

/** All message templates as one markdown file, placeholders filled in with today's plan dates. */
export const GET: RequestHandler = () => {
	const d = loadPlanData();
	const tasks = d?.tasks ?? [];
	const find = (id: string) => tasks.find((t) => t.id === id);
	const parts = [`# ${d?.plan.name ?? 'Plan'}: message templates`, '', `Exported ${new Date().toISOString().slice(0, 10)}. Dates are filled in from the current plan.`, ''];
	for (const t of tasks.filter((x) => x.messageTemplate)) {
		const m = t.messageTemplate!;
		const r = resolvePlaceholders(`${m.subject}\n${m.body}`, find);
		parts.push(`## ${t.title}`, '', `*${t.id} · ${fmtRange(t.start, t.end, { year: true })}*`, '');
		parts.push(`**Subject:** ${renderTemplateText(m.subject, r)}`, '', m.body.replace(/\{\{[^}]+\}\}/g, (raw) => r.values[raw] ?? raw), '');
		if (r.missing.length) parts.push(`> Missing items: ${r.missing.join(', ')}`, '');
		parts.push('---', '');
	}
	if (!tasks.some((x) => x.messageTemplate)) parts.push('_No templates yet._', '');
	return new Response(parts.join('\n'), {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			'Content-Disposition': `attachment; filename="message-templates-${new Date().toISOString().slice(0, 10)}.md"`
		}
	});
};
