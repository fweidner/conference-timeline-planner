/** Moves an element to <body>, so no scrolling or stacking ancestor can clip or cover it. */
export function portal(node: HTMLElement) {
	document.body.appendChild(node);
	return {
		destroy() {
			node.remove();
		}
	};
}
