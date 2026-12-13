/**
 * A date input that saves a typed date on blur or Enter, a date picked from the calendar at once, and only ever a
 * complete, plausible date.
 *
 * Chrome fires `change` with "" while a date is half-typed or one of its parts is cleared, and with a new value on
 * every typed digit or arrow key (typing a year goes 0002, 0020, 0202, 2027). Saving on `change` therefore moved or
 * unscheduled items by accident. Here nothing is saved while typing; an empty or incomplete date puts the stored
 * one back, and removing the dates is a separate, explicit action (Unschedule).
 */
import type { Action } from 'svelte/action';
import { isISODate } from '#lib/core/dates.ts';
import { toasts } from '#lib/client/toast.svelte.ts';

export type DateFieldOptions = {
	/** The stored date, '' when there is none. */
	value: () => string;
	/** Saves a new, valid date. When it resolves, the field shows the stored date again (new, or unchanged if refused or still waiting in the Resolve dialog). */
	commit: (date: string) => unknown;
	/** Said when someone empties the field of a dated item: how to remove the dates instead. */
	cleared: string;
};

/** A full date with a four-digit year in a sensible range (a half-typed year reads as 0002 or 0202). */
export const plausibleDate = (v: string): boolean => isISODate(v) && +v.slice(0, 4) >= 1900 && +v.slice(0, 4) <= 2999;

export const dateField: Action<HTMLInputElement, DateFieldOptions> = (node, options) => {
	let o = options;
	const restore = () => {
		node.value = o.value();
	};
	let busy = false;
	/** An editing key was pressed since the last save: wait for blur or Enter. */
	let typing = false;
	async function done() {
		typing = false;
		if (busy) return; // Enter saved; the blur that follows while it saves must not save again
		const stored = o.value();
		const v = node.value;
		const incomplete = node.validity.badInput; // some parts typed, not all
		if (v === stored && !incomplete) return;
		if (!plausibleDate(v)) {
			restore();
			if (v || incomplete) toasts.show('That date is incomplete, so nothing changed. Type the day, the month and a four-digit year.', 'err');
			else if (stored) toasts.show(o.cleared, 'info');
			return;
		}
		busy = true;
		try {
			await o.commit(v);
		} finally {
			busy = false;
			restore();
		}
	}
	const onkey = (e: KeyboardEvent) => {
		if (e.key === 'Enter') {
			e.preventDefault();
			done();
		} else if (!e.altKey && !e.ctrlKey && !e.metaKey && (/^[0-9]$/.test(e.key) || ['Backspace', 'Delete', 'ArrowUp', 'ArrowDown'].includes(e.key))) {
			typing = true;
		}
	};
	// no editing key before the change: the date came from the calendar picker, so it is complete
	const onchange = () => {
		if (!typing) done();
	};
	const onfocus = () => {
		typing = false;
	};
	node.addEventListener('blur', done);
	node.addEventListener('keydown', onkey);
	node.addEventListener('change', onchange);
	node.addEventListener('focus', onfocus);
	return {
		update(next: DateFieldOptions) {
			o = next;
		},
		destroy() {
			node.removeEventListener('blur', done);
			node.removeEventListener('keydown', onkey);
			node.removeEventListener('change', onchange);
			node.removeEventListener('focus', onfocus);
		}
	};
};
