import type { Actions, PageServerLoad } from './$types';
import { getSettings, setSetting } from '#lib/server/settings.ts';
import { str } from '#lib/server/request.ts';

export const load: PageServerLoad = () => ({ settings: getSettings() });

export const actions: Actions = {
	default: async ({ request }) => {
		const fd = await request.formData();
		setSetting('allowRequests', str(fd, 'allowRequests') === 'on');
		setSetting('privacyContact', str(fd, 'privacyContact').slice(0, 500));
		return { saved: true };
	}
};
