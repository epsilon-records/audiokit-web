/**
 * The files the Studio runs on until uploads land (AudioKit 0093, 0094): three samples, so a
 * person can try every operation. The URLs and hashes are placeholders the mock accepts; the
 * real adapter's jobs read from short-lived storage once 0094 is built.
 */
import type { SampleFile } from '../types';

export const sampleFiles: SampleFile[] = [
	{
		id: 'sample-master',
		name: 'sample-master.wav',
		durationSeconds: 192,
		sizeBytes: 33_868_844,
		sha256: '837d2e9c0f1a4b5c6d7e8f9012a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5',
		url: 'https://samples.example.com/sample-master.wav'
	},
	{
		id: 'sample-full-mix',
		name: 'sample-full-mix.flac',
		durationSeconds: 245,
		sizeBytes: 31_240_113,
		sha256: '2b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfe',
		url: 'https://samples.example.com/sample-full-mix.flac'
	},
	{
		id: 'sample-voice',
		name: 'sample-voice.mp3',
		durationSeconds: 48,
		sizeBytes: 1_152_000,
		sha256: 'a591a6d40bf420404a011733cfb7b190d62c65bf0bcda32b57b277d9ad9f146e',
		url: 'https://samples.example.com/sample-voice.mp3'
	}
];

export function sampleById(id: string | null | undefined): SampleFile | undefined {
	return sampleFiles.find((file) => file.id === id);
}

/** 3:12 */
export function formatDuration(seconds: number): string {
	const whole = Math.round(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
