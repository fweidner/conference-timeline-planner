import { describe, expect, it } from 'vitest';
import { droppedByMilestone, milestonePatch, milestoneSummary } from '../../src/lib/core/milestone.ts';

const work = { roles: [] as string[], workload: 3 as const, messageTemplate: null };

describe('making an item a milestone', () => {
	it('names what it removes', () => {
		expect(droppedByMilestone(work)).toBeNull();
		expect(droppedByMilestone({ ...work, roles: ['PC'] })).toBe('its role PC');
		expect(droppedByMilestone({ ...work, roles: ['PC', 'APC', 'STC'] })).toBe('its roles PC, APC and STC');
		expect(droppedByMilestone({ roles: ['PC'], workload: 4, messageTemplate: { subject: 's', body: 'b' } })).toBe(
			'its role PC, its workload (4 · High) and its message template'
		);
	});
	it('logs what went', () => {
		expect(milestoneSummary({ ...work, title: 'X' })).toBe('Made “X” a milestone');
		expect(milestoneSummary({ ...work, roles: ['PC'], title: 'X' })).toBe('Made “X” a milestone (removed its role PC)');
	});
	it('clears the work and keeps the visibility', () => {
		expect(milestonePatch({ visibility: 'public' })).toEqual({ kind: 'milestone', visibility: 'public', durationLocked: false, roles: [], workload: 3, messageTemplate: null });
		expect(milestonePatch({ visibility: null }).visibility).toBe('internal');
	});
});
