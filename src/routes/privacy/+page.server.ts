import type { PageServerLoad } from './$types';
import { getSettings } from '#lib/server/settings.ts';

export const load: PageServerLoad = () => ({ contact: getSettings().privacyContact });
