import type { Actions, PageServerLoad } from './$types';
import { getSettings, setSetting } from '#lib/server/settings.ts';
import { str } from '#lib/server/request.ts';

// Whether the web proxy forwards the client address (yes/no only; the address itself is not shown or stored).
export const load: PageServerLoad = ({ request }) => ({
	settings: getSettings(),
	proxy: {
		forwardedFor: request.headers.has('x-forwarded-for'),
		realIp: request.headers.has('x-real-ip'),
		configured: process.env.ADDRESS_HEADER ?? null
	}
});

export const actions: Actions = {
	default: async ({ request }) => {
		const fd = await request.formData();
		setSetting('allowRequests', str(fd, 'allowRequests') === 'on');
		setSetting('privacyContact', str(fd, 'privacyContact').slice(0, 500));
		return { saved: true };
	}
};
