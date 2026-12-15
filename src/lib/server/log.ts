/**
 * Logging helpers. Paths that carry secrets (invite and feed tokens) are redacted,
 * and nothing here ever receives passwords or session ids.
 */
/** Matches anywhere in the path: the app may be mounted below a base path such as /gantt. */
export function redactPath(path: string): string {
	return path
		.replace(/\/invite\/[^/?#]+/, '/invite/[redacted]')
		.replace(/\/feeds\/[^/?#]+/, '/feeds/[redacted]');
}

export function logError(context: string, path: string, err: unknown): void {
	const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
	const stack = err instanceof Error && err.stack ? `\n${err.stack.split('\n').slice(1, 6).join('\n')}` : '';
	console.error(`[${new Date().toISOString()}] ${context} ${redactPath(path)} — ${msg}${stack}`);
}
