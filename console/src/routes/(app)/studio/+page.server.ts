import { error, fail, redirect } from '@sveltejs/kit';
import { ApiError, apiFor } from '#lib/api-client';
import { operationForms } from '#lib/studio/contract';
import { studioEnabledFromEnv } from '#lib/studio/enabled';
import { readParams, type FieldValues, type OperationForm } from '#lib/studio/forms';
import { FALLBACK_RATES, priceOf } from '#lib/studio/pricing';
import { sampleById } from '#lib/studio/samples';
import type { CreditRates, StudioJobRequest } from '#lib/types';
import type { Actions, PageServerLoad } from './$types';

/** The form field names carry this prefix so a setting can never collide with `file`/`operation`. */
const PREFIX = 'p_';

function ensureEnabled() {
	if (!studioEnabledFromEnv()) error(404, 'Not found');
}

function formFor(operation: string | null | undefined): OperationForm {
	return operationForms.find((form) => form.operation === operation) ?? operationForms[0];
}

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	ensureEnabled();
	const { credits } = await parent();
	const rates: CreditRates = credits?.rates ?? FALLBACK_RATES;
	const files = await apiFor(locals.sessionToken).getSampleFiles();
	const file = files.find((candidate) => candidate.id === url.searchParams.get('file')) ?? files[0];
	const form = formFor(url.searchParams.get('operation'));

	return {
		files,
		file,
		form,
		// Every operation with its price for the chosen file, so the choice shows what it costs.
		operations: operationForms.map((candidate) => ({
			operation: candidate.operation,
			summary: candidate.summary,
			// Null when billing lists no rate for it: the page then shows no price.
			price: priceOf(rates, candidate.operation, file.durationSeconds)
		})),
		price: priceOf(rates, form.operation, file.durationSeconds),
		rates,
		ratesFromBilling: credits?.rates !== undefined
	};
};

export const actions: Actions = {
	run: async ({ request, locals, url }) => {
		// Form actions do not run the layout's load, so the run action requires sign-in itself.
		if (!locals.session)
			redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
		ensureEnabled();
		const data = await request.formData();
		const file = sampleById(String(data.get('file') ?? ''));
		const form = operationForms.find((candidate) => candidate.operation === data.get('operation'));
		if (!file || !form) return fail(400, { error: 'Choose a file and an operation.' });

		const values: FieldValues = {};
		for (const field of form.fields) {
			const raw = data.get(PREFIX + field.name);
			if (typeof raw === 'string') values[field.name] = raw;
		}

		const read = readParams(form, values);
		if (!read.ok) return fail(400, { values, fieldErrors: read.errors, error: null });

		const jobId = `studio-${crypto.randomUUID()}`;
		const job: StudioJobRequest = {
			job_id: jobId,
			operation: form.operation,
			input: { url: file.url, sha256: file.sha256, filename: file.name },
			...(read.params ? { params: read.params } : {}),
			// Output targets are the Studio's to supply (uploads and result storage are 0094's);
			// these placeholders stand in until that lands.
			...(form.outputs.length > 0
				? {
						outputs: Object.fromEntries(
							form.outputs.map((name) => [
								name,
								{ url: `https://results.example.com/${jobId}/${name}` }
							])
						)
					}
				: {})
		};

		try {
			const run = await apiFor(locals.sessionToken).submitStudioJob(job);
			return { run, values };
		} catch (caught) {
			if (caught instanceof ApiError) {
				return fail(caught.code === 'insufficient-credits' ? 402 : 400, {
					values,
					fieldErrors: {},
					error: caught.message
				});
			}
			throw caught;
		}
	}
};
