// Builds docs/mockups/screens.html from screens.template.html and the seed files.
// Run from the repo root (PowerShell or Git Bash): node docs/mockups/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const seed = JSON.parse(readFileSync(join(root, 'seed', 'ismar2027.json'), 'utf8'));
const hol = JSON.parse(readFileSync(join(root, 'seed', 'holidays.json'), 'utf8'));

// Mockups may be shared outside the committee: drop the one external person's name (see brief §8).
const redact = (s) => s.replace(/Contact [A-Z][a-z]+ [A-Z][a-z]+ for/, 'Contact the PCS vendor for');

const keep = ['id', 'phase', 'title', 'roles', 'start', 'end', 'done', 'depends_on', 'workload', 'track',
  'review_flags', 'kind', 'pinned', 'duration_locked', 'visibility', 'aoe'];
const data = {
  conference: seed.conference,
  roles: seed.roles,
  phases: seed.phases,
  tasks: seed.tasks.map((t) => {
    const o = {};
    for (const k of keep) if (t[k] !== undefined) o[k] = t[k];
    o.title = redact(o.title);
    return o;
  }),
  holidays: hol.holidays.map(({ name, tradition, start, end, approximate, kind }) => ({ name, tradition, start, end, approximate, kind })),
};

const tpl = readFileSync(join(here, 'screens.template.html'), 'utf8');
const out = tpl.replace('/*__DATA__*/null', JSON.stringify(data));
writeFileSync(join(here, 'screens.html'), out);
console.log(`screens.html written: ${data.tasks.length} tasks, ${data.holidays.length} holidays`);

// Visual directions for milestone 3 (A: editorial, B: ledger, C: soft), same data.
const dirTpl = readFileSync(join(here, 'directions.template.html'), 'utf8');
writeFileSync(join(here, 'directions.html'), dirTpl.replace('/*__DATA__*/null', JSON.stringify(data)));
console.log('directions.html written');
