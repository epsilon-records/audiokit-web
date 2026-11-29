/**
 * What a job costs in credits, shown before it runs (AudioKit 0052, 0078 Q3, 0093). The rates
 * are billing's `credits.rates` from `GET /v1/credits`. Until billing sends them the Studio uses
 * `FALLBACK_RATES`, a copy of billing's table (epsilon-billing `src/services/credits.ts`), as
 * 0078 Q3 says. The arithmetic is billing's `creditsFor` and `admissionCost`.
 */
import type { CreditRates } from '../types';

export const FALLBACK_RATES: CreditRates = {
	perTrack: {
		probe: 1,
		loudness: 1,
		waveform: 1,
		tempo: 1,
		key: 1,
		fingerprint: 1,
		tags: 1,
		analyze: 3
	},
	perMinute: {
		stems: { perMinute: 3, minimum: 10 },
		transcode: { perMinute: 1, minimum: 1 },
		preview: { perMinute: 1, minimum: 1 },
		normalize: { perMinute: 1, minimum: 1 }
	}
};

export type Price = {
	/** Credits the job costs for this file. */
	credits: number;
	/** Credits held when the job starts: the flat cost, or the minimum of a per-minute operation. */
	held: number;
	/** The rate in words, e.g. "3 credits per minute, at least 10". */
	rate: string;
	metered: boolean;
};

function plural(n: number): string {
	return `${n.toLocaleString('en-GB')} ${n === 1 ? 'credit' : 'credits'}`;
}

/** The price of `operation` for a file of `durationSeconds`. An operation with no rate costs 1. */
export function priceOf(rates: CreditRates, operation: string, durationSeconds: number): Price {
	const metered = Object.hasOwn(rates.perMinute, operation) ? rates.perMinute[operation] : null;
	if (metered) {
		// Thousandths of a credit, so a 0.1 s step does not drift in floating point.
		const milli = Math.ceil((durationSeconds * metered.perMinute * 1000) / 60);
		const credits = Math.max(metered.minimum, Math.ceil(milli / 1000));
		return {
			credits,
			held: metered.minimum,
			rate: `${plural(metered.perMinute)} per minute, at least ${metered.minimum.toLocaleString('en-GB')}`,
			metered: true
		};
	}
	const flat = Object.hasOwn(rates.perTrack, operation) ? rates.perTrack[operation] : 1;
	return { credits: flat, held: flat, rate: `${plural(flat)} per track`, metered: false };
}
