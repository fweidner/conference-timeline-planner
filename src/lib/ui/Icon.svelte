<script lang="ts" module>
	const P: Record<string, string> = {
		lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
		unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7"/>',
		chev: '<path d="M4 6l4 4 4-4"/>',
		chevr: '<path d="M6 4l4 4-4 4"/>',
		cal: '<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>',
		layers: '<path d="M8 2l6 3.2-6 3.2-6-3.2z"/><path d="M2 8.2l6 3.2 6-3.2"/><path d="M2 11l6 3.2 6-3.2" opacity=".5"/>',
		filter: '<path d="M2.5 3.5h11l-4.2 5v4l-2.6 1v-5z"/>',
		check: '<path d="M3 8.5l3 3 7-7"/>',
		alert: '<path d="M8 2l6.5 11.5h-13z"/><path d="M8 6.5v3M8 11.5v.2"/>',
		undo: '<path d="M5 4L2 7l3 3"/><path d="M2.5 7H10a3.5 3.5 0 0 1 0 7H8"/>',
		dl: '<path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/>',
		up: '<path d="M8 13.5v-8M4.5 8.5L8 5l3.5 3.5M3 2.5h10"/>',
		x: '<path d="M4 4l8 8M12 4l-8 8"/>',
		search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>',
		copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5"/>',
		plus: '<path d="M8 3v10M3 8h10"/>',
		shield: '<path d="M8 1.8l5 2v4c0 3.2-2.2 5.3-5 6.4-2.8-1.1-5-3.2-5-6.4v-4z"/>',
		info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.3v3.7M8 5v.2"/>',
		sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>',
		moon: '<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z"/>',
		user: '<circle cx="8" cy="5.5" r="2.8"/><path d="M2.8 14c.6-2.8 2.7-4.2 5.2-4.2s4.6 1.4 5.2 4.2"/>',
		key: '<circle cx="5.5" cy="10.5" r="3"/><path d="M7.7 8.3L13.5 2.5M11 5l2 2"/>',
		trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/>',
		link: '<path d="M6.8 9.2a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8"/><path d="M9.2 6.8a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8"/>',
		clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
		list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.2M2.5 8h.2M2.5 12h.2"/>',
		gantt: '<path d="M2.5 3.5h6M5 8h7M3.5 12.5h5"/>',
		grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
		history: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.5 2.5v2.5H5"/><path d="M8 5v3.2l2 1.3"/>',
		feed: '<path d="M3 3a10 10 0 0 1 10 10M3 7a6 6 0 0 1 6 6"/><circle cx="3.8" cy="12.2" r=".9"/>',
		mail: '<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="M2.5 4.5L8 9l5.5-4.5"/>',
		flame: '<path d="M8 1.8c.6 2.6-2.4 3.8-3.3 6.1-.9 2.3.3 5 3.3 5.9 3-.9 4.2-3.6 3.3-5.9-.4 1-1 1.5-1.6 1.7.6-3-1-6.2-1.7-7.8z"/>',
		pin: '<path d="M9.8 1.5l4.7 4.7-1.6.4-2.4 2.4.3 3-1.4 1.4-2.6-2.6-3.3 3.3-.7-.7 3.3-3.3L3.5 7.5l1.4-1.4 3 .3 2.4-2.4z"/>',
		grip: '<circle cx="6" cy="4" r=".6"/><circle cx="10" cy="4" r=".6"/><circle cx="6" cy="8" r=".6"/><circle cx="10" cy="8" r=".6"/><circle cx="6" cy="12" r=".6"/><circle cx="10" cy="12" r=".6"/>',
		camera: '<rect x="2" y="4.5" width="12" height="9" rx="1.5"/><circle cx="8" cy="9" r="2.4"/><path d="M5.5 4.5l1-2h3l1 2"/>',
		print: '<path d="M4.5 6V2.5h7V6M4.5 11.5h-2v-5.5h11v5.5h-2"/><rect x="4.5" y="9.5" width="7" height="4"/>',
		more: '<circle cx="3.5" cy="8" r=".7"/><circle cx="8" cy="8" r=".7"/><circle cx="12.5" cy="8" r=".7"/>',
		eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
		arrowr: '<path d="M2.5 8h10M9 4.5L12.5 8 9 11.5"/>',
		arrowl: '<path d="M13.5 8h-10M7 4.5L3.5 8 7 11.5"/>',
		code: '<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5"/>',
		edit: '<path d="M10.5 2.5l3 3-8 8h-3v-3z"/>'
	};
	export const iconNames = Object.keys(P);
</script>

<script lang="ts">
	let { name, size = 14, label, class: cls = '' }: { name: string; size?: number; label?: string; class?: string } = $props();
</script>

<svg
	class="ic {cls}"
	viewBox="0 0 16 16"
	width={size}
	height={size}
	style:width="{size}px"
	style:height="{size}px"
	aria-hidden={label ? undefined : 'true'}
	role={label ? 'img' : undefined}
	aria-label={label}
>
	{@html P[name] ?? ''}
</svg>
