// The Studio's run action requires a signed-in session of its own: form actions do not run the
// (app) layout's load, so the layout's redirect does not cover them.
import { isRedirect } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actions } from '../src/routes/(app)/studio/+page.server';

function event(session: { email: string; issuedAt: string } | null) {
	const body = new URLSearchParams({ file: 'sample-master', operation: 'probe' });
	return {
		request: new Request('http://localhost/studio?/run', { method: 'POST', body }),
		locals: { session, sessionToken: session ? 'mock.you%40example.com' : null },
		url: new URL('http://localhost/studio?/run&file=sample-master&operation=probe')
	} as unknown as Parameters<typeof actions.run>[0];
}

describe('the Studio run action', () => {
	beforeEach(() => {
		// An empty value counts as unset, so the action always uses the mock adapter.
		vi.stubEnv('PUBLIC_BILLING_API_URL', '');
	});
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('redirects to sign-in, with the way back, when there is no session', async () => {
		let outcome: unknown;
		try {
			outcome = await actions.run(event(null));
		} catch (error) {
			outcome = error;
		}
		expect(isRedirect(outcome)).toBe(true);
		const redirected = outcome as { status: number; location: string };
		expect(redirected.status).toBe(303);
		expect(redirected.location).toBe(
			`/login?next=${encodeURIComponent('/studio?/run&file=sample-master&operation=probe')}`
		);
	});

	it('runs the job for a signed-in session', async () => {
		const result = (await actions.run(
			event({ email: 'you@example.com', issuedAt: '2026-11-29T00:00:00.000Z' })
		)) as { run: { operation: string; status: string } };
		expect(result.run).toMatchObject({ operation: 'probe', status: 'succeeded' });
	});
});
