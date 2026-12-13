/**
 * In-memory sliding-window limiter. Keys (IP addresses, usernames) live only in
 * this process's memory and are never written to disk or logs.
 */
export class RateLimiter {
	private hits = new Map<string, number[]>();
	constructor(
		private readonly max: number,
		private readonly windowMs: number
	) {}

	private recent(key: string, at: number): number[] {
		const list = (this.hits.get(key) ?? []).filter((t) => at - t < this.windowMs);
		if (list.length) this.hits.set(key, list);
		else this.hits.delete(key);
		return list;
	}

	/** True when the key has used up its attempts. */
	blocked(key: string, at = Date.now()): boolean {
		return this.recent(key, at).length >= this.max;
	}

	/** Seconds until the oldest attempt leaves the window. */
	retryAfter(key: string, at = Date.now()): number {
		const list = this.recent(key, at);
		if (list.length < this.max) return 0;
		return Math.ceil((this.windowMs - (at - list[0])) / 1000);
	}

	hit(key: string, at = Date.now()): void {
		const list = this.recent(key, at);
		list.push(at);
		this.hits.set(key, list);
	}

	reset(key: string): void {
		this.hits.delete(key);
	}

	/** Drop expired entries (called periodically). */
	sweep(at = Date.now()): void {
		for (const key of [...this.hits.keys()]) this.recent(key, at);
	}
}

/** 10 failed logins per username and 30 per address in 15 minutes. */
export const loginByUser = new RateLimiter(10, 15 * 60_000);
export const loginByAddress = new RateLimiter(30, 15 * 60_000);
/** Access requests and invite redemptions: 10 per address per hour. */
export const signupByAddress = new RateLimiter(10, 60 * 60_000);
