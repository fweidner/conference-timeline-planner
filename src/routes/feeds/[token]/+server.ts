import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { renderFeed } from '#lib/server/feeds.ts';

/**
 * The calendar feed, built from the live plan on every request. The token is in the path,
 * never in a query string, and is never logged. Calendar apps that send If-None-Match get a
 * 304 when nothing changed.
 */
export const GET: RequestHandler = ({ params, request }) => {
	const f = renderFeed(params.token.replace(/\.ics$/i, ''));
	if (!f) error(404, 'Not found.');
	const headers = {
		ETag: f.etag,
		'Last-Modified': f.lastModified,
		'Cache-Control': f.isPublic ? 'public, max-age=900' : 'private, max-age=300'
	};
	const match = request.headers.get('if-none-match');
	if (match && match.split(',').some((m) => m.trim().replace(/^W\//, '') === f.etag)) return new Response(null, { status: 304, headers });
	return new Response(f.ics, {
		headers: {
			...headers,
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': `inline; filename="${f.name.replace(/[^\w.-]+/g, '-')}.ics"`
		}
	});
};
