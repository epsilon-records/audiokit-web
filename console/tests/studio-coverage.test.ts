// AudioKit 0093: every operation in the API contract can be run from the Studio, including the
// ones added later. This test reads the operation list from `contract/openapi.yaml` and fails
// when an operation has no Studio form or no result view. The failure message names it.
//
// A new operation passes by being in the contract (its form is generated from the schema) and by
// getting a result view: an entry in `RESULT_VIEWS` (src/lib/studio/result-view.ts), a view for it
// in `ResultView.svelte`, a mock result in `mock-results.ts` and a story.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { operationForms } from '../src/lib/studio/contract';
import { buildOperationForms, contractOperations, type OpenApiDoc } from '../src/lib/studio/forms';
import { mockResult } from '../src/lib/studio/mock-results';
import { readable, viewFor } from '../src/lib/studio/result-view';
import { sampleFiles } from '../src/lib/studio/samples';

const contract = YAML.parse(
	readFileSync(new URL('../../contract/openapi.yaml', import.meta.url), 'utf8')
) as OpenApiDoc;

type Gap = { operation: string; missing: string[] };

/** What each operation in `doc` lacks of the Studio's parts; an empty list means none lacks any. */
function studioGaps(doc: OpenApiDoc, forms: { operation: string }[]): Gap[] {
	const formNames = new Set(forms.map((form) => form.operation));
	const gaps: Gap[] = [];
	for (const operation of contractOperations(doc)) {
		const missing: string[] = [];
		if (!formNames.has(operation)) missing.push('a Studio form');
		if (viewFor(operation) === null) missing.push('a result view');
		else if (!readable(operation, mockResult(operation, sampleFiles[0], {}, undefined)))
			missing.push('a mock result its view can read');
		if (missing.length > 0) gaps.push({ operation, missing });
	}
	return gaps;
}

function describeGaps(gaps: Gap[]): string {
	return gaps
		.map((gap) => `Operation "${gap.operation}" lacks ${gap.missing.join(' and ')}.`)
		.join('\n');
}

/** A copy of the contract with one more operation, the way the existing forms test adds one. */
function withOperation(name: string): OpenApiDoc {
	const next = structuredClone(contract);
	next.components.schemas.Operation.enum.push(name);
	return next;
}

describe('every contract operation has a Studio form and a result view', () => {
	it('holds for the operations the contract lists today', () => {
		const operations = contractOperations(contract);
		expect(operations.length).toBe(12);
		// The forms the Studio really renders, and the ones built from the contract here.
		expect(describeGaps(studioGaps(contract, operationForms))).toBe('');
		expect(describeGaps(studioGaps(contract, buildOperationForms(contract)))).toBe('');
	});

	it('fails, naming the operation, when one is added without its result view', () => {
		const next = withOperation('denoise');
		// The form is generated from the contract, so only the view is missing.
		const gaps = studioGaps(next, buildOperationForms(next));
		expect(gaps).toEqual([{ operation: 'denoise', missing: ['a result view'] }]);
		expect(describeGaps(gaps)).toBe('Operation "denoise" lacks a result view.');
	});

	it('fails, naming the operation, when one is added to the contract but not to the Studio’s forms', () => {
		// The forms the Studio uses are built from the contract at build time; these are stale ones.
		const gaps = studioGaps(withOperation('cleanup'), operationForms);
		expect(gaps).toEqual([{ operation: 'cleanup', missing: ['a Studio form', 'a result view'] }]);
		expect(describeGaps(gaps)).toBe('Operation "cleanup" lacks a Studio form and a result view.');
	});

	it('names every operation that lacks a part, not just the first', () => {
		const next = withOperation('cleanup');
		next.components.schemas.Operation.enum.push('dj_edit');
		const names = studioGaps(next, buildOperationForms(next)).map((gap) => gap.operation);
		expect(names).toEqual(['cleanup', 'dj_edit']);
	});
});
