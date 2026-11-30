/**
 * The mock adapter for the typed console client.
 *
 * It is the default adapter: `api-client.ts` picks it whenever
 * `PUBLIC_BILLING_API_URL` is unset, so local dev, tests and the build keep
 * working with no service. Every method returns fixtures or a small in-memory
 * mutation, and no method touches the network. The real adapter lives in
 * `http-adapter.ts` and implements the same `ConsoleApi` shape.
 *
 * Mutations live in module memory: they survive navigation in `vite dev` and in
 * a single long-lived server, but reset on a cold start. That is enough for the
 * scaffold and is documented in README.md.
 */

import * as fixtures from './fixtures';
import { ApiError } from './errors';
import { mockResult } from './studio/mock-results';
import { FALLBACK_RATES, priceOf } from './studio/pricing';
import { sampleFiles } from './studio/samples';
import type { ConsoleApi } from './api-client';
import type {
	Account,
	ApiKey,
	BillingSummary,
	CreatedApiKey,
	MagicLinkExchange,
	MagicLinkRequest,
	NotificationPreferences,
	SampleFile,
	Session,
	StudioJobRequest,
	StudioRun
} from './types';
import type { SignupSource } from './signup-source';

/** A typed failure the screens can branch on, rather than a bare Error. */
export type MockApiErrorCode =
	| 'invalid-email'
	| 'invalid-request'
	| 'not-found'
	| 'enterprise-contact'
	| 'already-revoked'
	| 'not-supported'
	| 'insufficient-credits';

export class MockApiError extends ApiError {
	constructor(code: MockApiErrorCode, message: string) {
		super(code, message);
		this.name = 'MockApiError';
	}
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_PREFIX = 'mock.';
const MAGIC_LINK_TTL_MS = 10 * 60 * 1000;

/** Shaped like billing's (`whsec_` + 48 hex) but marked as a mock, and made fresh each time. */
function mockWebhookSecret(): string {
	return `whsec_mock_${crypto.randomUUID().replace(/-/g, '')}`;
}

/** Mock magic-link tokens carry the email so a stateless callback can resolve them. */
function encodeToken(email: string): string {
	return `${TOKEN_PREFIX}${encodeURIComponent(email)}`;
}

export function isMockToken(token: string | null | undefined): boolean {
	return typeof token === 'string' && token.startsWith(TOKEN_PREFIX);
}

export function decodeToken(token: string | null | undefined): string | null {
	if (!isMockToken(token)) return null;
	try {
		const email = decodeURIComponent(token!.slice(TOKEN_PREFIX.length));
		return EMAIL_RE.test(email) ? email : null;
	} catch {
		return null;
	}
}

export type MockAdapterOptions = {
	/** Injectable clock so tests and fixtures are deterministic. */
	now?: () => Date;
};

export function createMockAdapter(options: MockAdapterOptions = {}): ConsoleApi {
	const now = options.now ?? (() => new Date());

	// Mutable copies of the fixtures: the mock is a demo, not a database.
	let account: Account = { ...fixtures.account };
	let keys: ApiKey[] = fixtures.apiKeys.map((key) => ({ ...key }));
	const billing: BillingSummary = {
		...fixtures.billing,
		invoices: fixtures.billing.invoices.map((invoice) => ({ ...invoice }))
	};
	let preferences: NotificationPreferences = { ...fixtures.notificationPreferences };

	function sessionFor(email: string): Session {
		return { email, issuedAt: now().toISOString() };
	}

	return {
		async requestMagicLink(
			email: string,
			// `source` is accepted and dropped: the mock has no account store to keep it on.
			requestOptions: { next?: string; signup?: boolean; source?: SignupSource } = {}
		) {
			const normalised = email.trim().toLowerCase();
			if (!EMAIL_RE.test(normalised)) {
				throw new MockApiError('invalid-email', 'Enter a valid email address.');
			}

			const token = encodeToken(normalised);
			const next = requestOptions.next ? `&next=${encodeURIComponent(requestOptions.next)}` : '';
			const result: MagicLinkRequest = {
				sent: true,
				email: normalised,
				expiresAt: new Date(now().getTime() + MAGIC_LINK_TTL_MS).toISOString(),
				// Mock-only: skip the inbox. Never set by a real adapter.
				devLink: `/auth/callback?token=${encodeURIComponent(token)}${next}`
			};
			return result;
		},

		async exchangeMagicLink(token: string): Promise<MagicLinkExchange> {
			const email = decodeToken(token);
			if (!email) return { ok: false, error: 'invalid-token' };
			const created = email !== fixtures.account.email;
			return {
				ok: true,
				session: sessionFor(email),
				token,
				created,
				apiKey: created ? `ak_mock_${crypto.randomUUID()}` : null,
				webhookSecret: created ? mockWebhookSecret() : null
			};
		},

		parseSessionToken(token: string | null | undefined): Session | null {
			const email = decodeToken(token);
			return email ? sessionFor(email) : null;
		},

		async getAccount() {
			return { ...account };
		},

		async getPlans() {
			return fixtures.plans.map((plan) => ({ ...plan, features: [...plan.features] }));
		},

		async getRecentJobs(limit = 5) {
			return fixtures.recentJobs.slice(0, limit).map((job) => ({ ...job }));
		},

		async getUsage() {
			return structuredClone(fixtures.usage);
		},

		async getApiKeys() {
			return keys.map((key) => ({ ...key }));
		},

		async getSampleFiles(): Promise<SampleFile[]> {
			return sampleFiles.map((file) => ({ ...file }));
		},

		async submitStudioJob(job: StudioJobRequest): Promise<StudioRun> {
			if (!/^[!-~]{1,200}$/.test(job.job_id)) {
				throw new MockApiError('invalid-request', 'The job id is not valid.');
			}
			const file = sampleFiles.find((candidate) => candidate.url === job.input.url);
			if (!file || file.sha256 !== job.input.sha256) {
				throw new MockApiError('invalid-request', 'The mock runs on the sample files only.');
			}
			const price = priceOf(
				fixtures.credits.rates ?? FALLBACK_RATES,
				job.operation,
				file.durationSeconds,
				job.params
			);
			if (!price) {
				throw new MockApiError('invalid-request', 'This operation has no credit rate yet.');
			}
			// The API's 402: the balance must cover the admission cost. The mock does not spend it,
			// so every operation can be tried in turn.
			if (price.held > fixtures.credits.balance) {
				throw new MockApiError(
					'insufficient-credits',
					'Your credits do not cover this job. Free credits renew each calendar month (UTC).'
				);
			}
			return {
				jobId: job.job_id,
				operation: job.operation,
				file: file.name,
				status: 'succeeded',
				credits: price.credits,
				mock: true,
				request: structuredClone(job),
				result: mockResult(job.operation, file, job.params, job.outputs)
			};
		},

		async getBilling() {
			return {
				...billing,
				invoices: billing.invoices.map((invoice) => ({ ...invoice }))
			};
		},

		async getCredits(_signal?: AbortSignal) {
			return structuredClone(fixtures.credits);
		},

		async getNotificationPreferences() {
			return { ...preferences };
		},

		async createBillingPortal(): Promise<string> {
			throw new MockApiError('not-supported', 'Billing portal is unavailable in mock mode.');
		},

		async createApiKey(label: string): Promise<CreatedApiKey> {
			const secret = `ak_live_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`;
			const key: ApiKey = {
				id: `key_${crypto.randomUUID().slice(0, 8)}`,
				label: label.trim() || 'untitled',
				prefix: `ak_live_…${secret.slice(-3)}`,
				createdAt: now().toISOString(),
				lastUsedAt: null,
				revoked: false
			};
			keys = [key, ...keys];
			return { ...key, secret, webhookSecret: mockWebhookSecret() };
		},

		async revokeApiKey(id: string): Promise<ApiKey> {
			const key = keys.find((candidate) => candidate.id === id);
			if (!key) throw new MockApiError('not-found', 'That key no longer exists.');
			if (key.revoked) throw new MockApiError('already-revoked', 'That key is already revoked.');
			key.revoked = true;
			return { ...key };
		},

		async updateProfile(name: string) {
			account = { ...account, name: name.trim() || account.name };
			return { ...account };
		},

		async deleteAccount(confirmEmail: string) {
			if (confirmEmail.trim().toLowerCase() !== account.email.toLowerCase()) {
				throw new MockApiError('invalid-request', 'Type the email address of this account.');
			}
		},

		async signOut() {},

		async updateNotificationPreferences(next: NotificationPreferences) {
			// Merge, as billing does: a field the form left out keeps its stored value (#105).
			preferences = { ...preferences, ...next };
			return { ...preferences };
		}
	};
}
