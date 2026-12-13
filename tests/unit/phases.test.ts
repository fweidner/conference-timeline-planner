import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { addPhase, movePhase } from '../../src/lib/server/planadmin.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;

const phases = () => loadPlanData()!.phases.filter((p) => !p.isHandoff);
/** The order of the five test phases A–E, added after the seed's phases. */
const order = () => phases().map((p) => p.name).filter((n) => /^[A-E]$/.test(n));
const idOf = (name: string) => phases().find((p) => p.name === name)!.id;

let u: number;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	u = await createUser({ username: 'alice', password: 'longenough1', isAdmin: true });
	for (const n of ['A', 'B', 'C', 'D', 'E']) addPhase(u, n);
});

describe('movePhase', () => {
	it('swaps with the neighbour', () => {
		movePhase(u, idOf('C'), -1);
		expect(order()).toEqual(['A', 'C', 'B', 'D', 'E']);
		movePhase(u, idOf('C'), 1);
		expect(order()).toEqual(['A', 'B', 'C', 'D', 'E']);
	});
	it('does nothing past either end', () => {
		const first = phases()[0].id;
		movePhase(u, first, -1);
		movePhase(u, idOf('E'), 1);
		expect(phases()[0].id).toBe(first);
		expect(phases().at(-1)!.name).toBe('E');
	});
	it('moves past a given phase, keeping the ones in between in order', () => {
		movePhase(u, idOf('E'), -1, idOf('B'));
		expect(order()).toEqual(['A', 'E', 'B', 'C', 'D']);
		movePhase(u, idOf('A'), 1, idOf('C'));
		expect(order()).toEqual(['E', 'B', 'C', 'A', 'D']);
	});
	it('refuses to move past a phase in the other direction', () => {
		expect(() => movePhase(u, idOf('B'), -1, idOf('D'))).toThrow();
		expect(order()).toEqual(['A', 'B', 'C', 'D', 'E']);
	});
});
