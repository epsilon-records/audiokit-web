/**
 * What a job costs in credits, shown before it runs (AudioKit 0052, 0078 Q3, 0093). The rates
 * are billing's `credits.rates` from `GET /v1/credits`. Until billing sends them the Studio uses
 * `FALLBACK_RATES`, a copy of billing's table (epsilon-billing `src/services/credits.ts`), as
 * 0078 Q3 says. The arithmetic is billing's `creditsFor` and `admissionCost`. An operation that is
 * in neither table has no price here: nothing is priced that billing does not list (0096).
 */
import type { CreditRates } from '../types';

export const FALLBACK_RATES: CreditRates = {
	per_track: {
		probe: 1,
		loudness: 1,
		waveform: 1,
		tempo: 1,
		key: 1,
		fingerprint: 1,
		tags: 1,
		analyze: 3
	},
	per_minute: {
		stems: { credits_per_minute: 3, minimum_credits: 10 },
		transcode: { credits_per_minute: 1, minimum_credits: 1 },
		preview: { credits_per_minute: 1, minimum_credits: 1 },
		normalize: { credits_per_minute: 1, minimum_credits: 1 }
	},
	default_per_track: 1
};

/** The length a job is charged on: its result's `duration_seconds`, else the input's. */
export function billedSeconds(
	operation: string,
	inputSeconds: number,
	params?: Record<string, string | number | boolean> | null
): number {
	if (operation === 'preview') {
		// The excerpt, at most the file (the API moves its start earlier so it fits).
		const asked = Number(params?.duration_seconds ?? 30);
		return Math.min(Number.isFinite(asked) && asked > 0 ? asked : 30, inputSeconds);
	}
	return inputSeconds;
}

export type Price = {
	/** Credits the job costs for this file. */
	credits: number;
	/** Credits held when the job starts: the flat cost, or the minimum of a per-minute operation. */
	held: number;
	/**
	 * Credits held again once the worker has measured the input, before the work starts: the full
	 * cost on the input's whole length. Not the charge for an operation that bills a shorter result.
	 */
	reserved: number;
	/** The rate in words, e.g. "3 credits per minute, at least 10". */
	rate: string;
	metered: boolean;
};

function plural(n: number): string {
	return `${n.toLocaleString('en-GB')} ${n === 1 ? 'credit' : 'credits'}`;
}

/**
 * The price of `operation` for a file of `durationSeconds`, or null when billing lists no rate for
 * it (billing would charge `default_per_track`, but that is not a price anyone has set for it).
 */
export function priceOf(
	rates: CreditRates,
	operation: string,
	inputSeconds: number,
	params?: Record<string, string | number | boolean> | null
): Price | null {
	const metered = Object.hasOwn(rates.per_minute, operation) ? rates.per_minute[operation] : null;
	if (metered) {
		const cost = (seconds: number) => {
			// Thousandths of a credit, so a 0.1 s step does not drift in floating point.
			const milli = Math.ceil((seconds * metered.credits_per_minute * 1000) / 60);
			return Math.max(metered.minimum_credits, Math.ceil(milli / 1000));
		};
		const credits = cost(billedSeconds(operation, inputSeconds, params));
		return {
			credits,
			held: metered.minimum_credits,
			reserved: cost(inputSeconds),
			rate: `${plural(metered.credits_per_minute)} per minute, at least ${metered.minimum_credits.toLocaleString('en-GB')}`,
			metered: true
		};
	}
	if (!Object.hasOwn(rates.per_track, operation)) return null;
	const flat = rates.per_track[operation];
	return {
		credits: flat,
		held: flat,
		reserved: flat,
		rate: `${plural(flat)} per track`,
		metered: false
	};
}
