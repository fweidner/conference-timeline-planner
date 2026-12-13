import type { PageServerLoad } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';

export const load: PageServerLoad = () => ({ hasPlan: loadPlanData() !== null });
