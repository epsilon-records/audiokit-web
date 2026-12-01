// AudioKit 0093: every operation in the API contract can be run from the Studio. These tests
// fail when the contract lists an operation the Studio has no form for, or a form that does not
// follow the contract. The forms are generated, so a new operation passes by being in the contract.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import {
	buildOperationForm,
	buildOperationForms,
	contractOperations,
	operationsNamedByRules,
	readParams,
	type OpenApiDoc
} from '../src/lib/studio/forms';
import { operationForms } from '../src/lib/studio/contract';
import { billedSeconds, FALLBACK_RATES, priceOf } from '../src/lib/studio/pricing';
import { mockResult } from '../src/lib/studio/mock-results';
import { sampleFiles } from '../src/lib/studio/samples';
import { studioEnabled } from '../src/lib/studio/enabled';
import { createMockAdapter } from '../src/lib/mock-adapter';
import type { StudioJobRequest } from '../src/lib/types';

const doc = YAML.parse(
	readFileSync(new URL('../../contract/openapi.yaml', import.meta.url), 'utf8')
) as OpenApiDoc;
const operations = contractOperations(doc);
const byName = (name: string) => buildOperationForm(doc, name);

describe('the Studio forms follow the contract', () => {
	it('has a form for every operation the contract lists, in its order', () => {
		expect(operations.length).toBe(12);
		expect(buildOperationForms(doc).map((form) => form.operation)).toEqual(operations);
		expect(operationForms.map((form) => form.operation)).toEqual(operations);
	});

	it('leaves no JobRequest rule naming an operation the contract does not list', () => {
		for (const name of operationsNamedByRules(doc)) expect(operations).toContain(name);
	});

	it('gives every operation a summary and a mock price', () => {
		for (const form of operationForms) {
			expect(form.summary).not.toBe(form.operation);
			expect(priceOf(FALLBACK_RATES, form.operation, 60)?.credits).toBeGreaterThan(0);
		}
	});

	it('takes each operation’s settings and outputs from its schema', () => {
		const fields = (name: string) => byName(name).fields.map((f) => f.name);
		for (const name of ['probe', 'loudness', 'key', 'fingerprint']) {
			expect(fields(name)).toEqual([]);
			expect(byName(name).outputs).toEqual([]);
		}
		expect(fields('waveform')).toEqual(['points']);
		expect(fields('tempo')).toEqual(['min_bpm', 'max_bpm']);
		expect(fields('analyze')).toEqual(['min_bpm', 'max_bpm']);
		expect(fields('tags')).toEqual(['embedding']);
		expect(fields('stems')).toEqual(['model']);
		expect(fields('preview')).toEqual([
			'start_seconds',
			'duration_seconds',
			'fade_seconds',
			'format',
			'bitrate_kbps'
		]);
		expect(fields('transcode')).toEqual([
			'format',
			'sample_rate',
			'channels',
			'bit_depth',
			'bitrate_kbps'
		]);
		expect(fields('normalize')[0]).toBe('target_lufs');

		expect(byName('transcode').outputs).toEqual(['audio']);
		expect(byName('stems').outputs).toEqual(['vocals', 'drums', 'bass', 'other']);
		expect(byName('transcode').paramsRequired).toBe(true);
		expect(byName('normalize').paramsRequired).toBe(true);
		expect(byName('preview').paramsRequired).toBe(false);
	});

	it('reads types, ranges, defaults and allowed values from the schemas', () => {
		const points = byName('waveform').fields[0];
		expect(points).toMatchObject({ kind: 'integer', min: 10, max: 10000, default: 1000 });
		const format = byName('transcode').fields.find((f) => f.name === 'format')!;
		expect(format).toMatchObject({
			kind: 'enum',
			required: true,
			options: ['wav', 'flac', 'mp3', 'aac']
		});
		const rate = byName('transcode').fields.find((f) => f.name === 'sample_rate')!;
		expect(rate.options).toContain(44100);
		const target = byName('normalize').fields.find((f) => f.name === 'target_lufs')!;
		expect(target).toMatchObject({ kind: 'number', required: true, min: -70, max: 0 });
		expect(byName('tags').fields[0]).toMatchObject({ kind: 'boolean', default: false });
	});

	it('builds a form for an operation added to the contract with no other change', () => {
		const next = structuredClone(doc);
		next.components.schemas.Operation.enum.push('denoise');
		next.components.schemas.DenoiseParams = {
			type: 'object',
			required: ['strength'],
			properties: { strength: { type: 'number', minimum: 0, maximum: 1 } }
		};
		next.components.schemas.JobRequest.allOf.push({
			if: { properties: { operation: { const: 'denoise' } } },
			then: {
				required: ['params', 'outputs'],
				properties: {
					params: { $ref: '#/components/schemas/DenoiseParams' },
					outputs: { required: ['audio'] }
				}
			}
		});
		const form = buildOperationForms(next).at(-1)!;
		expect(form.operation).toBe('denoise');
		expect(form.fields.map((f) => f.name)).toEqual(['strength']);
		expect(form.outputs).toEqual(['audio']);
	});
});

describe('reading a submitted form', () => {
	it('leaves blank settings out, so the API default applies', () => {
		expect(readParams(byName('preview'), {})).toEqual({ ok: true, params: null });
		expect(readParams(byName('preview'), { duration_seconds: '45', format: 'flac' })).toEqual({
			ok: true,
			params: { duration_seconds: 45, format: 'flac' }
		});
	});

	it('rejects values the schema does not allow', () => {
		const result = readParams(byName('waveform'), { points: '5' });
		expect(result).toEqual({ ok: false, errors: { points: 'At least 10.' } });
		expect(readParams(byName('waveform'), { points: '12.5' })).toMatchObject({ ok: false });
		expect(readParams(byName('transcode'), {})).toEqual({
			ok: false,
			errors: { format: 'Required.' }
		});
		expect(readParams(byName('transcode'), { format: 'ogg' })).toMatchObject({ ok: false });
	});

	it('sends only the settings the person set', () => {
		expect(readParams(byName('tags'), { embedding: 'true' })).toEqual({
			ok: true,
			params: { embedding: true }
		});
		expect(readParams(byName('normalize'), { target_lufs: '-14', format: 'wav' })).toEqual({
			ok: true,
			params: { target_lufs: -14, format: 'wav' }
		});
	});
});

describe('pricing before the run', () => {
	it('is billing’s arithmetic: flat per track, or per minute with a minimum', () => {
		expect(priceOf(FALLBACK_RATES, 'probe', 192)).toMatchObject({ credits: 1, held: 1 });
		expect(priceOf(FALLBACK_RATES, 'analyze', 192)).toMatchObject({ credits: 3, held: 3 });
		// 192 s at 3 credits a minute is 9.6, rounded up to 10, which is also the minimum.
		expect(priceOf(FALLBACK_RATES, 'stems', 192)).toMatchObject({ credits: 10, held: 10 });
		expect(priceOf(FALLBACK_RATES, 'stems', 600)).toMatchObject({ credits: 30, held: 10 });
		expect(priceOf(FALLBACK_RATES, 'transcode', 245)).toMatchObject({ credits: 5, held: 1 });
		expect(priceOf(FALLBACK_RATES, 'transcode', 5)?.credits).toBe(1);
	});

	it('shows no price for an operation billing lists no rate for (0096)', () => {
		// Billing would charge default_per_track, but nobody has set a rate for these.
		for (const name of ['cleanup', 'dj_edit', 'denoise', 'constructor']) {
			expect(priceOf(FALLBACK_RATES, name, 100), name).toBeNull();
		}
	});

	it('uses the rates billing sends over the fallback', () => {
		const rates = { per_track: { probe: 7 }, per_minute: {}, default_per_track: 1 };
		expect(priceOf(rates, 'probe', 10)?.credits).toBe(7);
	});

	it('has the fallback in billing’s shape, one rate for each contract operation', () => {
		expect(Object.keys(FALLBACK_RATES).sort()).toEqual([
			'default_per_track',
			'per_minute',
			'per_track'
		]);
		const priced = [
			...Object.keys(FALLBACK_RATES.per_track),
			...Object.keys(FALLBACK_RATES.per_minute)
		].sort();
		expect(priced).toEqual(operationForms.map((form) => form.operation).sort());
	});
});

describe('every operation can be submitted against the mock', () => {
	const mock = createMockAdapter();
	const file = sampleFiles[0];

	for (const form of operationForms) {
		it(`runs ${form.operation} and charges what was priced`, async () => {
			// A required setting gets its first allowed value or its range's low end.
			const values: Record<string, string> = {};
			for (const field of form.fields.filter((f) => f.required)) {
				values[field.name] = String(field.options[0] ?? field.max ?? field.min ?? 'x');
			}
			const read = readParams(form, values);
			expect(read.ok).toBe(true);
			if (!read.ok) return;
			const job: StudioJobRequest = {
				job_id: `test-${form.operation}`,
				operation: form.operation,
				input: { url: file.url, sha256: file.sha256, filename: file.name },
				...(read.params ? { params: read.params } : {}),
				...(form.outputs.length
					? {
							outputs: Object.fromEntries(
								form.outputs.map((n) => [n, { url: `https://r.example.com/${n}` }])
							)
						}
					: {})
			};
			const run = await mock.submitStudioJob(job);
			expect(run.status).toBe('succeeded');
			expect(run.credits).toBe(
				priceOf(FALLBACK_RATES, form.operation, file.durationSeconds)?.credits
			);
			expect(run.mock).toBe(true);
			expect(run.result).not.toHaveProperty('mock');
		});
	}

	it('refuses a file that is not a sample, and a bad job id', async () => {
		const base = {
			operation: 'probe',
			input: { url: file.url, sha256: file.sha256, filename: 'a' }
		};
		await expect(
			mock.submitStudioJob({ ...base, job_id: 'has space', input: base.input })
		).rejects.toMatchObject({ code: 'invalid-request' });
		await expect(
			mock.submitStudioJob({
				...base,
				job_id: 'ok',
				input: { url: 'https://elsewhere.example.com/x.wav', sha256: file.sha256, filename: 'x' }
			})
		).rejects.toMatchObject({ code: 'invalid-request' });
	});
});

describe('the Studio is switched off in production until it is ready', () => {
	it('is on with the mock, and with a billing service only when the flag is set', () => {
		expect(studioEnabled({ billingUrl: undefined, flag: undefined })).toBe(true);
		expect(studioEnabled({ billingUrl: 'https://billing.example.com', flag: undefined })).toBe(
			false
		);
		expect(studioEnabled({ billingUrl: 'https://billing.example.com', flag: 'true' })).toBe(true);
	});
});

describe('settings that depend on each other follow the schema', () => {
	const transcode = byName('transcode');

	it('keeps the contract’s conditional rules on the form', () => {
		expect(transcode.rules.length).toBeGreaterThan(0);
	});

	it('rejects MP3 above 48000 Hz and allows it at 44100', () => {
		expect(readParams(transcode, { format: 'mp3', sample_rate: '96000' })).toEqual({
			ok: false,
			errors: { sample_rate: 'At most 48000 with the chosen format.' }
		});
		expect(readParams(transcode, { format: 'mp3', sample_rate: '44100' })).toEqual({
			ok: true,
			params: { format: 'mp3', sample_rate: 44100 }
		});
		expect(readParams(transcode, { format: 'flac', sample_rate: '96000' }).ok).toBe(true);
	});

	it('keeps bit depth for WAV and FLAC and bitrate for MP3 and AAC', () => {
		expect(readParams(transcode, { format: 'mp3', bit_depth: '16' })).toMatchObject({
			ok: false,
			errors: { bit_depth: expect.any(String) }
		});
		expect(readParams(transcode, { format: 'wav', bitrate_kbps: '192' })).toMatchObject({
			ok: false,
			errors: { bitrate_kbps: expect.any(String) }
		});
		expect(readParams(transcode, { format: 'aac', bitrate_kbps: '192' }).ok).toBe(true);
	});

	it('reads an unset format as its default', () => {
		const normalize = byName('normalize');
		// normalize defaults to FLAC, which takes a bit depth and not a bitrate.
		expect(readParams(normalize, { target_lufs: '-14', bit_depth: '16' }).ok).toBe(true);
		expect(readParams(normalize, { target_lufs: '-14', bitrate_kbps: '192' }).ok).toBe(false);
		// ...and says so: the default format is sent, so a validator reads the rule the same way.
		expect(readParams(normalize, { target_lufs: '-14', bit_depth: '16' })).toEqual({
			ok: true,
			params: { target_lufs: -14, bit_depth: 16, format: 'flac' }
		});
		// preview defaults to MP3, which takes a bitrate.
		expect(readParams(byName('preview'), { bitrate_kbps: '128' }).ok).toBe(true);
		expect(readParams(byName('preview'), { format: 'wav', bitrate_kbps: '128' }).ok).toBe(false);
	});
});

describe('a preview is priced on its excerpt', () => {
	const seconds = 192;

	it('charges the default 30 seconds, not the whole file', () => {
		expect(priceOf(FALLBACK_RATES, 'preview', seconds)).toMatchObject({ credits: 1, held: 1 });
		expect(priceOf(FALLBACK_RATES, 'preview', seconds, { duration_seconds: 120 })?.credits).toBe(2);
		expect(priceOf(FALLBACK_RATES, 'preview', seconds, { duration_seconds: 90 })?.credits).toBe(2);
	});

	it('prices from the excerpt while the reservation stays on the whole input', () => {
		expect(priceOf(FALLBACK_RATES, 'preview', seconds)).toMatchObject({
			credits: 1,
			held: 1,
			reserved: 4
		});
		expect(priceOf(FALLBACK_RATES, 'preview', seconds, { duration_seconds: 120 })).toMatchObject({
			credits: 2,
			reserved: 4
		});
	});

	it('never bills more than the file, and keeps the reservation on the input', () => {
		const short = priceOf(FALLBACK_RATES, 'preview', 20, { duration_seconds: 120 });
		expect(short?.credits).toBe(1);
		const price = priceOf(FALLBACK_RATES, 'preview', 600, { duration_seconds: 30 });
		expect(price).toMatchObject({ credits: 1, reserved: 10 });
	});

	it('leaves the other operations on the input’s length', () => {
		expect(billedSeconds('transcode', 245, { duration_seconds: 5 })).toBe(245);
		expect(priceOf(FALLBACK_RATES, 'transcode', 245)?.credits).toBe(5);
	});

	it('charges a mock preview run what the form priced', async () => {
		const mock = createMockAdapter();
		const file = sampleFiles[0];
		const run = await mock.submitStudioJob({
			job_id: 'p1',
			operation: 'preview',
			input: { url: file.url, sha256: file.sha256, filename: file.name },
			params: { duration_seconds: 120 },
			outputs: { audio: { url: 'https://r.example.com/a' } }
		});
		expect(run.credits).toBe(2);
		const audio = (run.result.outputs as { audio: { duration_seconds: number } }).audio;
		expect(audio.duration_seconds).toBe(120);
	});
});

describe('mock results have the contract’s result shapes', () => {
	const file = sampleFiles[0];
	const audioRequired = [
		'format',
		'content_type',
		'sample_rate',
		'channels',
		'duration_seconds',
		'sha256',
		'size_bytes'
	];

	it('puts transcode, preview and normalize audio under outputs.audio with its metadata', () => {
		for (const operation of ['transcode', 'preview', 'normalize']) {
			const result = mockResult(
				operation,
				file,
				{ format: 'mp3', target_lufs: -14 },
				undefined
			) as any;
			expect(result).not.toHaveProperty('mock');
			for (const key of audioRequired) expect(result.outputs.audio).toHaveProperty(key);
			// Exactly one of bit depth and bitrate, by format.
			expect('bit_depth' in result.outputs.audio).toBe(false);
			expect(result.outputs.audio.bitrate_kbps).toBeTypeOf('number');
		}
		const wav = mockResult('transcode', file, { format: 'wav' }, undefined) as any;
		expect(wav.outputs.audio.bit_depth).toBe(24);
		expect(wav.outputs.audio).not.toHaveProperty('bitrate_kbps');
	});

	it('puts the four stems under an outputs object', () => {
		const result = mockResult('stems', file, null, undefined) as any;
		expect(Object.keys(result).sort()).toEqual(['model', 'outputs']);
		expect(Object.keys(result.outputs)).toEqual(['vocals', 'drums', 'bass', 'other']);
		for (const stem of Object.values<any>(result.outputs)) {
			expect(stem.sha256).toMatch(/^[0-9a-f]{64}$/);
			expect(stem.size_bytes).toBeGreaterThan(0);
		}
	});

	it('gives every operation a result with no mock marker inside it', () => {
		for (const form of operationForms) {
			const result = mockResult(form.operation, file, null, undefined);
			expect(Object.keys(result).length).toBeGreaterThan(0);
			expect(result).not.toHaveProperty('mock');
		}
	});
});
