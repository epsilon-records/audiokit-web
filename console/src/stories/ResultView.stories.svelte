<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import ResultView from '#lib/components/studio/ResultView.svelte';
	import { mockResult } from '#lib/studio/mock-results';
	import { sampleFiles } from '#lib/studio/samples';
	import { toneUrl } from './tone';

	// Every story shows the mock adapter's own result for the operation, so what a story shows is
	// what the Studio shows.
	const file = sampleFiles[0];
	const resultOf = (operation: string, params: Record<string, string | number | boolean> = {}) =>
		mockResult(operation, file, params, undefined);
	const args = (operation: string, params?: Record<string, string | number | boolean>) => ({
		operation,
		result: resultOf(operation, params),
		fileName: file.name
	});

	const { Story } = defineMeta({
		title: 'Studio/ResultView',
		component: ResultView,
		tags: ['autodocs'],
		args: args('probe')
	});

	// A smooth made-up waveform and a beat grid that fits it; the contract's `peaks` are 0 to 1.
	const peaks = Array.from({ length: 400 }, (_, i) =>
		Math.min(1, 0.15 + 0.7 * Math.abs(Math.sin(i / 9)) * (0.5 + 0.5 * Math.sin(i / 53) ** 2))
	);
	const beatGrid = Array.from({ length: 24 }, (_, i) => 0.47 + i * 0.469 * 4);

	const stems = ['vocals', 'drums', 'bass', 'other'];
	const stemUrls = Object.fromEntries(stems.map((name, i) => [name, toneUrl(220 * (i + 1))]));
</script>

<Story name="probe" args={args('probe')} />
<Story name="loudness" args={args('loudness')} />
<Story
	name="waveform"
	args={{
		...args('waveform'),
		result: { ...resultOf('waveform'), points: peaks.length, peaks }
	}}
/>
<Story
	name="tempo"
	args={{
		...args('tempo'),
		result: { ...resultOf('tempo'), beats: beatGrid, beat_count: beatGrid.length }
	}}
/>
<Story
	name="tempo over the waveform"
	args={{
		...args('tempo'),
		result: { ...resultOf('tempo'), beats: beatGrid, beat_count: beatGrid.length },
		peaks
	}}
/>
<Story name="key" args={args('key')} />
<Story name="fingerprint" args={args('fingerprint')} />
<Story name="tags" args={args('tags')} />
<Story name="analyze" args={args('analyze')} />
<Story name="transcode" args={args('transcode')} />
<Story
	name="transcode with audio"
	args={{ ...args('transcode'), audioUrls: { audio: toneUrl(440) } }}
/>
<Story name="preview" args={args('preview')} />
<Story
	name="preview with audio"
	args={{ ...args('preview'), audioUrls: { audio: toneUrl(523) } }}
/>
<Story name="normalize" args={args('normalize')} />
<Story
	name="normalize with A/B player"
	args={{
		...args('normalize'),
		audioUrls: { audio: toneUrl(440) },
		originalUrl: toneUrl(330)
	}}
/>
<Story name="stems" args={args('stems')} />
<Story name="stems with mixer" args={{ ...args('stems'), audioUrls: stemUrls }} />
<Story name="unreadable result" args={{ operation: 'probe', result: {}, fileName: file.name }} />
