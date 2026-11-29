/**
 * What the mock adapter returns for a finished job: one illustrative result per operation, in
 * the shape of the contract's result schemas. The numbers are made up and say so (`mock: true`);
 * the real adapter returns what the API returns. Result views are a separate issue.
 */
import type { SampleFile } from '../types';

const OUTPUT_NAMES = ['vocals', 'drums', 'bass', 'other'];

export function mockResult(
	operation: string,
	file: SampleFile,
	params: Record<string, string | number | boolean> | null | undefined,
	outputs: Record<string, { url: string }> | undefined
): Record<string, unknown> {
	const audio = (format: unknown) => ({
		url: outputs?.audio?.url ?? null,
		format: format ?? 'flac',
		duration_seconds: file.durationSeconds
	});
	const results: Record<string, () => Record<string, unknown>> = {
		probe: () => ({
			container: 'wav',
			codec: 'pcm_s16le',
			sample_rate: 44_100,
			channels: 2,
			duration_seconds: file.durationSeconds
		}),
		loudness: () => ({
			integrated_lufs: -14.2,
			loudness_range_lu: 6.1,
			true_peak_dbtp: -0.8,
			sample_peak_dbfs: -1.1
		}),
		waveform: () => ({ points: params?.points ?? 1000, peaks: [0.12, 0.48, 0.91, 0.67, 0.3] }),
		transcode: () => ({ audio: audio(params?.format) }),
		preview: () => ({ audio: audio(params?.format ?? 'mp3') }),
		normalize: () => ({
			audio: audio(params?.format),
			target_lufs: params?.target_lufs ?? null,
			measured_lufs: -17.6,
			gain_db: 3.4
		}),
		tempo: () => ({ bpm: 128, beats: [0.47, 0.94, 1.41, 1.88] }),
		key: () => ({ key: 'A minor', camelot: '8A', tuning_cents: 2 }),
		fingerprint: () => ({ duration_seconds: file.durationSeconds, fingerprint: 'AQADtEqU…' }),
		analyze: () => ({
			loudness: { integrated_lufs: -14.2 },
			tempo: { bpm: 128 },
			key: { key: 'A minor', camelot: '8A' },
			fingerprint: { fingerprint: 'AQADtEqU…' }
		}),
		tags: () => ({
			tags: [
				{ label: 'electronic', score: 0.81 },
				{ label: 'instrumental', score: 0.66 }
			]
		}),
		stems: () => ({
			model: params?.model ?? 'htdemucs_ft',
			stems: OUTPUT_NAMES.map((name) => ({ name, url: outputs?.[name]?.url ?? null }))
		})
	};
	// A contract operation with no entry here still runs in the mock: it says so.
	return {
		mock: true,
		...(results[operation]?.() ?? { note: `No sample result for ${operation}.` })
	};
}
