/** What the timeline shows: zoom, mode, filters, layers, selection. Saved per user where the brief asks. */
import { NO_FILTERS, type Filters } from '../core/filters.ts';
import type { UserPrefs } from '../server/auth.ts';
import { LABEL_DEFAULT, LABEL_MAX, LABEL_MIN, type Zoom } from './scale.ts';

export type Layers = { weekends: boolean; holidays: boolean; traditionsOff: string[]; conferencesOff: number[]; heatmap: boolean };
const DEFAULT_LAYERS: Layers = { weekends: true, holidays: true, traditionsOff: [], conferencesOff: [], heatmap: false };

class ViewState {
	zoom = $state<Zoom>('month');
	mode = $state<'full' | 'simple'>('full');
	filters = $state<Filters>({ ...NO_FILTERS });
	layers = $state<Layers>({ ...DEFAULT_LAYERS });
	collapsed = $state<number[]>([]);
	/** Width of the item column (drag its right edge). */
	labelWidth = $state(LABEL_DEFAULT);
	selected = $state<string | null>(null);
	hovered = $state<string | null>(null);
	checksOpen = $state(false);
	drawerId = $state<string | null>(null);
	/** Task to scroll to once the chart has rendered. */
	scrollTo = $state<string | null>(null);
	/** Date to scroll to once the chart has rendered (heatmap clicks). */
	focusDate = $state<string | null>(null);
	/** Items and phases added from the timeline this session: shown even when the filters would hide them, so a new item or phase never vanishes on creation. */
	addedTasks = $state<string[]>([]);
	addedPhases = $state<number[]>([]);
	private timer: ReturnType<typeof setTimeout> | undefined;
	private loaded = false;

	load(prefs: UserPrefs, roles: string[]): void {
		if (this.loaded) return;
		this.loaded = true;
		this.zoom = prefs.zoom ?? 'month';
		this.mode = prefs.view ?? 'full';
		this.layers = { ...DEFAULT_LAYERS, ...(prefs.layers ?? {}) } as Layers;
		this.labelWidth = Math.min(LABEL_MAX, Math.max(LABEL_MIN, prefs.labelWidth ?? LABEL_DEFAULT));
		// a user's roles set their default filter
		this.filters = { ...NO_FILTERS, roles: [...roles] };
	}

	/** Persists zoom, mode, layer toggles and the item column width (debounced). */
	save(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			fetch('/api/prefs', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ zoom: this.zoom, view: this.mode, layers: this.layers, labelWidth: this.labelWidth })
			}).catch(() => {});
		}, 600);
	}

	toggleCollapsed(id: number): void {
		this.collapsed = this.collapsed.includes(id) ? this.collapsed.filter((x) => x !== id) : [...this.collapsed, id];
	}

	focusTask(id: string): void {
		this.selected = id;
		this.scrollTo = id;
	}
}

export const view = new ViewState();
