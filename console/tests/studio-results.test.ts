// AudioKit 0093: each operation has a result view, fed by the job result. The mock's results are
// in the contract's shapes, so a view that reads them reads the API's. The views themselves are
// exercised by the Storybook tests (one story per operation) and `npm run check`.
import { describe, expect, it } from 'vitest';
import { operationForms } from '../src/lib/studio/contract';
import { mockResult } from '../src/lib/studio/mock-results';
import {
	RESULT_VIEWS,
	audioOutputsOf,
	describeAudio,
	downloadName,
	fingerprintOf,
	keyOf,
	loudnessOf,
	readable,
	tagsOf,
	tempoOf,
	viewFor
} from '../src/lib/studio/result-view';
import { sampleFiles } from '../src/lib/studio/samples';

const file = sampleFiles[0];
const resultOf = (operation: string, params = {}) => mockResult(operation, file, params, undefined);

describe('every operation has a result view', () => {
	for (const form of operationForms) {
		it(`${form.operation} has a view that reads the mock's result`, () => {
			expect(viewFor(form.operation), `no result view for ${form.operation}`).not.toBeNull();
			expect(readable(form.operation, resultOf(form.operation))).toBe(true);
		});
	}

	it('lists no view for an operation the contract does not have', () => {
		const known = new Set(operationForms.map((form) => form.operation));
		for (const name of Object.keys(RESULT_VIEWS)) expect(known.has(name), name).toBe(true);
		expect(viewFor('constructor')).toBeNull();
		expect(viewFor('denoise')).toBeNull();
		expect(readable('denoise', {})).toBe(false);
	});
});

describe('what the views read', () => {
	it('loudness, tempo, key, fingerprint and tags', () => {
		expect(loudnessOf(resultOf('loudness'))).toMatchObject({ integrated: -14.2, truePeak: -0.8 });
		expect(tempoOf(resultOf('tempo'))).toMatchObject({ bpm: 128, steady: true });
		expect(tempoOf(resultOf('tempo'))?.beats).toHaveLength(4);
		expect(keyOf(resultOf('key'))).toMatchObject({ key: 'A minor', camelot: '8A', tuningCents: 2 });
		expect(fingerprintOf(resultOf('fingerprint'))?.fingerprint).toBe('AQADtEqUaEmSJEmSJEmSJA');
		expect(tagsOf(resultOf('tags'))?.genre[0]).toEqual({ tag: 'techno', score: 0.81 });
	});

	it('analyze carries all five results in one object', () => {
		const result = resultOf('analyze');
		expect(loudnessOf(result.loudness)).not.toBeNull();
		expect(tempoOf(result.tempo)).not.toBeNull();
		expect(keyOf(result.key)).not.toBeNull();
		expect(fingerprintOf(result.fingerprint)).not.toBeNull();
		expect(tagsOf(result.tags)).not.toBeNull();
	});

	it('stems yields the four tracks by name', () => {
		expect(audioOutputsOf(resultOf('stems'))?.map((stem) => stem.name)).toEqual([
			'vocals',
			'drums',
			'bass',
			'other'
		]);
	});

	it('describes an output the way the API does: depth for WAV and FLAC, bitrate for MP3 and AAC', () => {
		const wav = audioOutputsOf(resultOf('transcode', { format: 'wav' }));
		expect(describeAudio(wav![0])).toBe('WAV, 44.1 kHz, 2 channels, 24-bit, 3:12, 48.4 MB');
		const mp3 = audioOutputsOf(resultOf('transcode', { format: 'mp3', bitrate_kbps: 192 }));
		expect(describeAudio(mp3![0])).toContain('192 kbit/s');
		expect(downloadName('sample-master.wav', mp3![0])).toBe('sample-master-audio.mp3');
	});
});

describe('a result the view cannot read whole', () => {
	it('is not drawn from guesses', () => {
		expect(readable('loudness', { integrated_lufs: -9 })).toBe(false);
		expect(readable('stems', { outputs: { vocals: { format: 'wav' } } })).toBe(false);
		expect(readable('normalize', { outputs: {} })).toBe(false);
		expect(readable('probe', {})).toBe(false);
		expect(audioOutputsOf({})).toBeNull();
	});
});

describe('a mock preview stays inside the file', () => {
	const startOf = (params: Record<string, number>) =>
		(resultOf('preview', params) as { outputs: { audio: { start_seconds: number } } }).outputs.audio
			.start_seconds;

	it('moves a start that would run past the end earlier', () => {
		expect(file.durationSeconds).toBe(192);
		expect(startOf({ start_seconds: 190, duration_seconds: 120 })).toBe(72);
		expect(startOf({ start_seconds: 190, duration_seconds: 500 })).toBe(0);
	});

	it('keeps a start that already fits', () => {
		expect(startOf({ start_seconds: 40, duration_seconds: 120 })).toBe(40);
		expect(startOf({ start_seconds: 162, duration_seconds: 30 })).toBe(162);
	});
});
