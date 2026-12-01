/**
 * What the mock adapter returns for a finished job: one illustrative `result` per operation, in
 * the shape of the contract's result schemas (required fields included, nothing extra), so the
 * Studio never shows an API example that the API would not return. The numbers are made up. That
 * the result is the mock's is said beside it (`StudioRun.mock`), never inside it. Result views
 * are a separate issue.
 */
import { billedSeconds } from './pricing';
import type { SampleFile } from '../types';

type Params = Record<string, string | number | boolean> | null | undefined;

const STEM_NAMES = ['vocals', 'drums', 'bass', 'other'];
const CONTENT_TYPES: Record<string, string> = {
	wav: 'audio/wav',
	flac: 'audio/flac',
	mp3: 'audio/mpeg',
	aac: 'audio/mp4'
};

/** A stable 64-hex digest-shaped string for a name; the mock stores nothing to hash. */
function fakeSha256(seed: string): string {
	let hash = 2166136261;
	let out = '';
	for (let round = 0; out.length < 64; round++) {
		for (const char of `${seed}:${round}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
		out += (hash >>> 0).toString(16).padStart(8, '0');
	}
	return out.slice(0, 64);
}

function stream(file: SampleFile, seconds = file.durationSeconds) {
	return { sample_rate: 44_100, channels: 2, duration_seconds: seconds };
}

const loudness = {
	integrated_lufs: -14.2,
	loudness_range_lu: 6.1,
	true_peak_dbtp: -0.8,
	sample_peak_dbfs: -1.1
};
const tempo = {
	bpm: 128,
	confidence: 0.92,
	steady: true,
	beat_count: 4,
	beats: [0.47, 0.94, 1.41, 1.88]
};
const key = {
	key: 'A minor',
	tonic: 'A',
	mode: 'minor',
	camelot: '8A',
	confidence: 0.74,
	tuning_cents: 2,
	candidates: [{ key: 'A minor', camelot: '8A', score: 0.74 }],
	chroma: [0.9, 0.1, 0.3, 0.1, 0.2, 0.4, 0.1, 0.5, 0.1, 0.8, 0.1, 0.2]
};
const fingerprint = {
	fingerprint: 'AQADtEqUaEmSJEmSJEmSJA',
	algorithm: 'chromaprint-2',
	fingerprint_seconds: 120
};
const tagsFields = {
	model: 'mock-tags',
	windows: 19,
	genre: [{ tag: 'techno', score: 0.81 }],
	mood: [{ tag: 'melancholic', score: 0.55 }],
	vocals: [{ tag: 'instrumental', score: 0.66 }]
};

/** The `AudioOutput` of a result: what was uploaded, with the format's own depth or bitrate. */
function audioOutput(
	seed: string,
	params: Params,
	seconds: number,
	fallbackFormat: string,
	fallbackBitrate: Record<string, number>
) {
	const format = String(params?.format ?? fallbackFormat);
	const lossy = format === 'mp3' || format === 'aac';
	const bitrate = Number(params?.bitrate_kbps ?? fallbackBitrate[format] ?? 256);
	const sampleRate = Number(params?.sample_rate ?? 44_100);
	const channels = Number(params?.channels ?? 2);
	const bitDepth = Number(params?.bit_depth ?? 24);
	return {
		format,
		content_type: CONTENT_TYPES[format],
		sample_rate: sampleRate,
		channels,
		duration_seconds: seconds,
		...(lossy ? { bitrate_kbps: bitrate } : { bit_depth: bitDepth }),
		sha256: fakeSha256(seed),
		size_bytes: Math.round(
			lossy ? (seconds * bitrate * 1000) / 8 : (seconds * sampleRate * channels * bitDepth) / 8
		)
	};
}

/** The excerpt's start: the asked one, else a third in, never later than `duration - seconds`. */
export function previewStart(asked: unknown, duration: number, seconds: number): number {
	const latest = Math.max(0, duration - seconds);
	const wanted = Number(asked ?? duration / 3);
	return Math.min(Number.isFinite(wanted) ? Math.max(0, wanted) : 0, latest);
}

export function mockResult(
	operation: string,
	file: SampleFile,
	params: Params,
	_outputs?: Record<string, { url: string }>
): Record<string, unknown> {
	const seed = `${file.id}:${operation}`;
	const results: Record<string, () => Record<string, unknown>> = {
		probe: () => ({
			container: 'wave',
			codec: 'pcm_s16le',
			sample_rate: 44_100,
			channels: 2,
			bits_per_sample: 16,
			frames: Math.round(file.durationSeconds * 44_100),
			duration_seconds: file.durationSeconds,
			size_bytes: file.sizeBytes,
			decode_errors: 0,
			valid: true
		}),
		loudness: () => ({ ...loudness, ...stream(file) }),
		waveform: () => ({
			points: Number(params?.points ?? 1000),
			peaks: [0.12, 0.48, 0.91, 0.67, 0.3],
			...stream(file)
		}),
		transcode: () => ({
			outputs: {
				audio: audioOutput(seed, params, file.durationSeconds, 'wav', { mp3: 320, aac: 256 })
			}
		}),
		preview: () => {
			const seconds = billedSeconds('preview', file.durationSeconds, params);
			return {
				outputs: {
					audio: {
						...audioOutput(seed, params, seconds, 'mp3', { mp3: 192, aac: 192 }),
						// The API moves a start that would run past the end earlier; one that fits stays.
						start_seconds: previewStart(params?.start_seconds, file.durationSeconds, seconds),
						fade_seconds: Number(params?.fade_seconds ?? 1)
					}
				}
			};
		},
		normalize: () => ({
			target_lufs: Number(params?.target_lufs ?? -14),
			true_peak_ceiling_dbtp: Number(params?.true_peak_dbtp ?? -1),
			target_reached: true,
			gain_db: 3.4,
			before: { ...loudness, integrated_lufs: -17.4 },
			after: { ...loudness, integrated_lufs: Number(params?.target_lufs ?? -14) },
			outputs: {
				audio: audioOutput(seed, params, file.durationSeconds, 'flac', { mp3: 320, aac: 256 })
			}
		}),
		tempo: () => ({ ...tempo, ...stream(file) }),
		key: () => ({ ...key, ...stream(file) }),
		fingerprint: () => ({ ...fingerprint, ...stream(file) }),
		analyze: () => ({
			...stream(file),
			loudness,
			tempo,
			key,
			fingerprint,
			tags: tagsFields
		}),
		tags: () => ({
			...tagsFields,
			...(params?.embedding ? { embedding: [0.044, 0.041, 0.039] } : {}),
			...stream(file)
		}),
		stems: () => ({
			model: String(params?.model ?? 'htdemucs_ft'),
			outputs: Object.fromEntries(
				STEM_NAMES.map((name) => [
					name,
					{
						sha256: fakeSha256(`${seed}:${name}`),
						size_bytes: Math.round(file.durationSeconds * 44_100 * 2 * 2),
						format: 'wav',
						content_type: 'audio/wav',
						sample_rate: 44_100,
						channels: 2,
						duration_seconds: file.durationSeconds
					}
				])
			)
		})
	};
	// An operation with no entry here still runs in the mock; its result says so.
	return results[operation]?.() ?? {};
}
