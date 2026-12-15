/** What the timeline shows: zoom, mode, filters, layers, selection. Saved per user where the brief asks. */
import { resolve } from '$app/paths';
import { NO_FILTERS, type Filters } from '../core/filters.ts';
import { isISODate, weekStart } from '../core/dates.ts';
import { plan } from '../client/plan.svelte.ts';
import type { UserPrefs } from '../server/auth.ts';
import { LABEL_DEFAULT, LABEL_MAX, LABEL_MIN, type Zoom } from './scale.ts';

export type Layers = { weekends: boolean; holidays: boolean; traditionsOff: string[]; conferencesOff: number[]; heatmap: boolean };
const DEFAULT_LAYERS: Layers = { weekends: true, holidays: true, traditionsOff: [], conferencesOff: [], heatmap: false };

class ViewState {
	zoom = $state<Zoom>('month');
	#mode = $state<'full' | 'simple'>('full');
	/** Set before the timeline first loaded (a heatmap cell): load() keeps it instead of the user's defaults. */
	#modeSet = false;
	#filtersSet = false;
	get mode(): 'full' | 'simple' {
		return this.#mode;
	}
	set mode(m: 'full' | 'simple') {
		this.#mode = m;
		this.#modeSet = true;
	}
	#filters = $state<Filters>({ ...NO_FILTERS });
	/** Setting the filters applies them to everything again, including items and phases kept visible since the last change. */
	get filters(): Filters {
		return this.#filters;
	}
	set filters(f: Filters) {
		this.#filters = f;
		this.#filtersSet = true;
		plan.mine = [];
		this.addedPhases = [];
	}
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
	/** Phases added since the filters last changed: shown even when empty under a filter (items: see plan.mine). */
	addedPhases = $state<number[]>([]);
	private timer: ReturnType<typeof setTimeout> | undefined;
	private loaded = false;

	load(prefs: UserPrefs, roles: string[]): void {
		if (this.loaded) return;
		this.loaded = true;
		this.zoom = prefs.zoom ?? 'month';
		if (!this.#modeSet) this.#mode = prefs.view ?? 'full';
		this.layers = { ...DEFAULT_LAYERS, ...(prefs.layers ?? {}) } as Layers;
		this.labelWidth = Math.min(LABEL_MAX, Math.max(LABEL_MIN, prefs.labelWidth ?? LABEL_DEFAULT));
		// a user's roles set their default filter
		if (!this.#filtersSet) this.#filters = { ...NO_FILTERS, roles: [...roles] };
	}

	/**
	 * Filters from a bookmarked link (/timeline?week=2027-03-01&role=PC,APC), as a heatmap cell makes them.
	 * Unknown roles are ignored; a link without a valid week changes nothing.
	 */
	applyUrl(params: { get(name: string): string | null }, knownRoles: string[]): void {
		const week = params.get('week');
		if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(week) || !isISODate(week)) return;
		const roles = (params.get('role') ?? '').split(',').filter((r) => knownRoles.includes(r));
		this.mode = 'full';
		this.filters = { ...NO_FILTERS, roles, week: weekStart(week) };
		this.focusDate = week;
	}

	/** Persists zoom, mode, layer toggles and the item column width (debounced). */
	save(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			fetch(resolve('/api/prefs'), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ zoom: this.zoom, view: this.mode, layers: this.layers, labelWidth: this.labelWidth })
			}).catch(() => {});
		}, 600);
	}

	toggleCollapsed(id: number): void {
		this.collapsed = this.collapsed.includes(id) ? this.collapsed.filter((x) => x !== id) : [...this.collapsed, id];
	}

	/** Selects an item. An open drawer follows; a closed one stays closed (also when its item was deleted). */
	select(id: string): void {
		this.selected = id;
		this.follow(id);
	}

	/** Shows the item in the drawer if the drawer is open. */
	follow(id: string): void {
		if (this.drawerId && plan.task(this.drawerId)) this.drawerId = id;
	}

	focusTask(id: string): void {
		this.select(id);
		this.scrollTo = id;
	}
}

export const view = new ViewState();
