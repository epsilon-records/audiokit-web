/**
 * Reading a job result for its Studio view (AudioKit 0093). One view per operation, fed by the
 * job's `result`. The API's result schemas are strict, so a result the view cannot read whole is
 * shown as raw JSON only; nothing is guessed. `RESULT_VIEWS` is the list of operations that have
 * a view, and the contract test fails when an operation is missing from it (audiokit-web#128).
 */
import { formatDuration } from './samples';

export type ResultViewKind =
	| 'probe'
	| 'loudness'
	| 'waveform'
	| 'tempo'
	| 'key'
	| 'fingerprint'
	| 'tags'
	| 'analyze'
	| 'transcode'
	| 'preview'
	| 'normalize'
	| 'stems';

/** The operations that have a result view. The key is the contract's operation name. */
export const RESULT_VIEWS: Readonly<Record<string, ResultViewKind>> = {
	probe: 'probe',
	loudness: 'loudness',
	waveform: 'waveform',
	tempo: 'tempo',
	key: 'key',
	fingerprint: 'fingerprint',
	tags: 'tags',
	analyze: 'analyze',
	transcode: 'transcode',
	preview: 'preview',
	normalize: 'normalize',
	stems: 'stems'
};

export function viewFor(operation: string): ResultViewKind | null {
	return Object.hasOwn(RESULT_VIEWS, operation) ? RESULT_VIEWS[operation] : null;
}

export type Rec = Record<string, unknown>;

export function rec(value: unknown): Rec | null {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null;
}

export function num(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function str(value: unknown): string | null {
	return typeof value === 'string' ? value : null;
}

export function numbers(value: unknown): number[] | null {
	if (!Array.isArray(value)) return null;
	const out = value.map(num);
	return out.every((n): n is number => n !== null) ? out : null;
}

export type Tag = { tag: string; score: number };

export function tagList(value: unknown): Tag[] | null {
	if (!Array.isArray(value)) return null;
	const out: Tag[] = [];
	for (const item of value) {
		const r = rec(item);
		const tag = str(r?.tag);
		const score = num(r?.score);
		if (tag === null || score === null) return null;
		out.push({ tag, score });
	}
	return out;
}

export type LoudnessFacts = {
	integrated: number;
	range: number;
	truePeak: number;
	samplePeak: number | null;
};

export function loudnessOf(value: unknown): LoudnessFacts | null {
	const r = rec(value);
	const integrated = num(r?.integrated_lufs);
	const range = num(r?.loudness_range_lu);
	const truePeak = num(r?.true_peak_dbtp);
	if (integrated === null || range === null || truePeak === null) return null;
	return { integrated, range, truePeak, samplePeak: num(r?.sample_peak_dbfs) };
}

export type TempoFacts = {
	bpm: number;
	confidence: number | null;
	steady: boolean | null;
	beats: number[];
};

export function tempoOf(value: unknown): TempoFacts | null {
	const r = rec(value);
	const bpm = num(r?.bpm);
	if (bpm === null) return null;
	return {
		bpm,
		confidence: num(r?.confidence),
		steady: typeof r?.steady === 'boolean' ? r.steady : null,
		beats: numbers(r?.beats) ?? []
	};
}

export type KeyFacts = {
	key: string;
	camelot: string;
	tuningCents: number | null;
	confidence: number | null;
};

export function keyOf(value: unknown): KeyFacts | null {
	const r = rec(value);
	const key = str(r?.key);
	const camelot = str(r?.camelot);
	if (key === null || camelot === null) return null;
	return { key, camelot, tuningCents: num(r?.tuning_cents), confidence: num(r?.confidence) };
}

export type FingerprintFacts = { fingerprint: string; algorithm: string | null };

export function fingerprintOf(value: unknown): FingerprintFacts | null {
	const r = rec(value);
	const fingerprint = str(r?.fingerprint);
	return fingerprint === null ? null : { fingerprint, algorithm: str(r?.algorithm) };
}

export type TagFacts = { genre: Tag[]; mood: Tag[]; vocals: Tag[] };

export function tagsOf(value: unknown): TagFacts | null {
	const r = rec(value);
	const genre = tagList(r?.genre);
	const mood = tagList(r?.mood);
	const vocals = tagList(r?.vocals);
	return genre && mood && vocals ? { genre, mood, vocals } : null;
}

/** One uploaded audio file in a result's `outputs`. */
export type AudioFacts = {
	name: string;
	format: string;
	sampleRate: number;
	channels: number;
	durationSeconds: number;
	bitDepth: number | null;
	bitrateKbps: number | null;
	sizeBytes: number;
	startSeconds: number | null;
	fadeSeconds: number | null;
};

export function audioOutputsOf(result: Rec): AudioFacts[] | null {
	const outputs = rec(result.outputs);
	if (!outputs) return null;
	const out: AudioFacts[] = [];
	for (const [name, value] of Object.entries(outputs)) {
		const r = rec(value);
		const format = str(r?.format);
		const sampleRate = num(r?.sample_rate);
		const channels = num(r?.channels);
		const durationSeconds = num(r?.duration_seconds);
		const sizeBytes = num(r?.size_bytes);
		if (
			format === null ||
			sampleRate === null ||
			channels === null ||
			durationSeconds === null ||
			sizeBytes === null
		)
			return null;
		out.push({
			name,
			format,
			sampleRate,
			channels,
			durationSeconds,
			bitDepth: num(r?.bit_depth),
			bitrateKbps: num(r?.bitrate_kbps),
			sizeBytes,
			startSeconds: num(r?.start_seconds),
			fadeSeconds: num(r?.fade_seconds)
		});
	}
	return out.length > 0 ? out : null;
}

/** "-14.2 LUFS" */
export const lufs = (value: number) => `${value.toFixed(1)} LUFS`;
export const lu = (value: number) => `${value.toFixed(1)} LU`;
export const dbtp = (value: number) => `${value.toFixed(1)} dBTP`;
export const percentOf = (value: number) => `${Math.round(value * 100)}%`;

export function bytes(size: number): string {
	if (size < 1024) return `${size} B`;
	if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} kB`;
	return `${(size / 1024 ** 2).toFixed(1)} MB`;
}

/** "WAV, 44.1 kHz, 2 channels, 24-bit, 3:12, 33.9 MB" */
export function describeAudio(audio: AudioFacts): string {
	const parts = [
		audio.format.toUpperCase(),
		`${(audio.sampleRate / 1000).toLocaleString('en-GB', { maximumFractionDigits: 1 })} kHz`,
		`${audio.channels} ${audio.channels === 1 ? 'channel' : 'channels'}`
	];
	if (audio.bitDepth !== null) parts.push(`${audio.bitDepth}-bit`);
	if (audio.bitrateKbps !== null) parts.push(`${audio.bitrateKbps} kbit/s`);
	parts.push(formatDuration(audio.durationSeconds), bytes(audio.sizeBytes));
	return parts.join(', ');
}

/** The file name a download of this output gets. */
export function downloadName(base: string, audio: AudioFacts): string {
	const stem = base.replace(/\.[^.]+$/, '');
	return `${stem}-${audio.name}.${audio.format}`;
}

/**
 * Whether the view for `operation` can read `result` whole. The views draw only what the
 * contract's result schema guarantees; a result that lacks it is shown as raw JSON only.
 */
export function readable(operation: string, result: Rec): boolean {
	const kind = viewFor(operation);
	if (kind === null) return false;
	const seconds = num(result.duration_seconds);
	switch (kind) {
		case 'probe':
			return str(result.container) !== null && str(result.codec) !== null;
		case 'loudness':
			return loudnessOf(result) !== null;
		case 'waveform':
			return numbers(result.peaks) !== null && seconds !== null;
		case 'tempo':
			return tempoOf(result) !== null;
		case 'key':
			return keyOf(result) !== null;
		case 'fingerprint':
			return fingerprintOf(result) !== null;
		case 'tags':
			return tagsOf(result) !== null;
		case 'analyze':
			return (
				loudnessOf(result.loudness) !== null &&
				tempoOf(result.tempo) !== null &&
				keyOf(result.key) !== null &&
				fingerprintOf(result.fingerprint) !== null &&
				tagsOf(result.tags) !== null &&
				seconds !== null
			);
		case 'transcode':
		case 'preview':
		case 'stems':
			return audioOutputsOf(result) !== null;
		case 'normalize':
			return (
				loudnessOf(result.before) !== null &&
				loudnessOf(result.after) !== null &&
				audioOutputsOf(result) !== null
			);
	}
}
