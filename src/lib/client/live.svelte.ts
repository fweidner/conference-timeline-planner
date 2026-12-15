/** Live updates from the server (SSE): changes by other people, or by this user in another tab, appear within seconds, briefly highlighted. */
import { resolve } from '$app/paths';
import { invalidateAll } from '$app/navigation';
import { plan } from './plan.svelte.ts';

class Live {
	viewers = $state<Record<string, { id: number; name: string }[]>>({});
	connected = $state(false);
	private es: EventSource | null = null;
	private me = 0;
	private reloadTimer: ReturnType<typeof setTimeout> | undefined;
	private pending = new Set<string>();

	connect(me: number): void {
		if (this.es || typeof EventSource === 'undefined') return;
		this.me = me;
		const es = new EventSource(resolve('/api/events'));
		this.es = es;
		es.onopen = () => (this.connected = true);
		es.onerror = () => (this.connected = false);
		es.addEventListener('change', async (e) => {
			const ev = JSON.parse((e as MessageEvent).data) as { by: number | null; actionId: number; tasks: string[]; removed: string[] };
			if (ev.by === this.me && (await plan.made(ev.actionId))) return;
			ev.tasks.forEach((id) => this.pending.add(id));
			this.scheduleReload();
		});
		es.addEventListener('plan', () => this.scheduleReload());
		es.addEventListener('account', () => void invalidateAll()); // an admin changed this user's rights
		es.addEventListener('presence', (e) => {
			this.viewers = (JSON.parse((e as MessageEvent).data) as { viewers: Live['viewers'] }).viewers;
		});
	}

	private scheduleReload(): void {
		clearTimeout(this.reloadTimer);
		this.reloadTimer = setTimeout(async () => {
			if (!plan.data) return;
			const ids = [...this.pending];
			this.pending.clear();
			try {
				await plan.refresh();
			} catch {
				return; // offline or signed out: the next change or page loads the plan again
			}
			const flash = { ...plan.flash };
			const stamp = Date.now();
			ids.forEach((id) => (flash[id] = stamp));
			plan.flash = flash;
			setTimeout(() => {
				const f = { ...plan.flash };
				ids.forEach((id) => f[id] === stamp && delete f[id]);
				plan.flash = f;
			}, 1800);
		}, 250);
	}

	/** Others viewing a task (never me). */
	others(taskId: string): { id: number; name: string }[] {
		return (this.viewers[taskId] ?? []).filter((v) => v.id !== this.me);
	}
}

export const live = new Live();

/** Tells the server which task this user has open (memory only). */
export function announcePresence(taskId: string | null): void {
	fetch(resolve('/api/presence'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ taskId }), keepalive: true }).catch(() => {});
}
