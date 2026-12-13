import type { RequestHandler } from './$types';
import { subscribe, sweepPresence, type LiveEvent } from '#lib/server/events.ts';

let sweeper: ReturnType<typeof setInterval> | undefined;

/** Server-sent events stream. Nothing about it is logged. */
export const GET: RequestHandler = ({ locals, request }) => {
	const userId = locals.user!.id;
	sweeper ??= setInterval(sweepPresence, 20_000);
	sweeper.unref?.();
	let unsubscribe = () => {};
	let ping: ReturnType<typeof setInterval>;
	const enc = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const write = (s: string) => {
				try {
					controller.enqueue(enc.encode(s));
				} catch {
					close();
				}
			};
			const close = () => {
				clearInterval(ping);
				unsubscribe();
				try {
					controller.close();
				} catch {
					/* already closed */
				}
			};
			write('retry: 5000\n\n');
			unsubscribe = subscribe(userId, (ev: LiveEvent) => write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`));
			ping = setInterval(() => write(': ping\n\n'), 25_000);
			request.signal.addEventListener('abort', close);
		},
		cancel() {
			clearInterval(ping);
			unsubscribe();
		}
	});
	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream; charset=utf-8',
			'Cache-Control': 'no-store, no-transform',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no'
		}
	});
};
