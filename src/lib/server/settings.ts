import { db } from './db.ts';

export type AppSettings = {
	allowRequests: boolean;
	privacyContact: string;
	alwaysShiftDefault: boolean;
};

const defaults: AppSettings = { allowRequests: false, privacyContact: '', alwaysShiftDefault: false };

export function getSettings(): AppSettings {
	const rows = db().prepare('SELECT key, value FROM app_settings').all() as { key: string; value: string }[];
	const out: AppSettings = { ...defaults };
	for (const r of rows) {
		if (r.key in out) (out as Record<string, unknown>)[r.key] = JSON.parse(r.value);
	}
	return out;
}

export function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
	db()
		.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
		.run(key, JSON.stringify(value));
}
