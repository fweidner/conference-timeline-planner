export type Toast = { id: number; text: string; kind: 'info' | 'ok' | 'err'; action?: { label: string; run: () => void } };

class Toasts {
	items = $state<Toast[]>([]);
	private n = 0;
	show(text: string, kind: Toast['kind'] = 'info', action?: Toast['action'], ms = 5000): void {
		const id = ++this.n;
		this.items = [...this.items, { id, text, kind, action }];
		setTimeout(() => this.dismiss(id), ms);
	}
	dismiss(id: number): void {
		this.items = this.items.filter((t) => t.id !== id);
	}
}

export const toasts = new Toasts();
