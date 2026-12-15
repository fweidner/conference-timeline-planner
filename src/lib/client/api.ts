import { BASE } from '#lib/paths.ts';

/** Small JSON client for the app's own API. */
export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly body: Record<string, unknown>
	) {
		super(message);
	}
}

/** `url` is the path inside the app, such as /api/plan. */
export async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
	const res = await fetch(BASE + url, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) throw new ApiError(String(data.error ?? data.message ?? res.statusText), res.status, data);
	return data as T;
}
