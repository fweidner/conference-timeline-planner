import { db } from './db.ts';
import { WORKLOAD_HOURS, type WorkloadHours } from '../core/types.ts';

export type AppSettings = {
	allowRequests: boolean;
	privacyContact: string;
	alwaysShiftDefault: boolean;
	workloadHours: WorkloadHours;
};

const defaults: AppSettings = { allowRequests: false, privacyContact: '', alwaysShiftDefault: false, workloadHours: WORKLOAD_HOURS };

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
