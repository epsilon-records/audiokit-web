<script lang="ts">
	import CopyButton from '#lib/components/console/CopyButton.svelte';
	import { faint, section, sectionTitle } from '#lib/components/console/classes';
	import { formatNumber } from '#lib/format';
	import {
		audioOutputsOf,
		dbtp,
		fingerprintOf,
		keyOf,
		loudnessOf,
		lu,
		lufs,
		num,
		numbers,
		percentOf,
		readable,
		rec,
		str,
		tagsOf,
		tempoOf,
		viewFor,
		type LoudnessFacts,
		type Tag
	} from '#lib/studio/result-view';
	import { formatDuration } from '#lib/studio/samples';
	import ABPlayer from './ABPlayer.svelte';
	import AudioOutputs from './AudioOutputs.svelte';
	import FactList from './FactList.svelte';
	import StemMixer from './StemMixer.svelte';
	import Waveform from './Waveform.svelte';

	type Props = {
		operation: string;
		/** The job's `result`, as the API returns it. */
		result: Record<string, unknown>;
		/** The input file's name; it names downloads. */
		fileName: string;
		/** Playable and downloadable URLs of the outputs, by output name. Absent until storage exists. */
		audioUrls?: Record<string, string>;
		/** The input, for the normalize A/B player. */
		originalUrl?: string;
		/** Waveform peaks of the same file, if a waveform run is at hand: the tempo grid is drawn on it. */
		peaks?: number[];
	};

	let { operation, result, fileName, audioUrls = {}, originalUrl, peaks }: Props = $props();

	const kind = $derived(viewFor(operation));
	const outputs = $derived(audioOutputsOf(result));
	const seconds = $derived(num(result.duration_seconds));

	function loudnessFacts(l: LoudnessFacts) {
		return [
			{ label: 'Integrated', value: lufs(l.integrated) },
			{ label: 'Loudness range', value: lu(l.range) },
			{ label: 'True peak', value: dbtp(l.truePeak) }
		];
	}

	const tempo = $derived(tempoOf(kind === 'analyze' ? result.tempo : result));
	const key = $derived(keyOf(kind === 'analyze' ? result.key : result));
	const loud = $derived(loudnessOf(kind === 'analyze' ? result.loudness : result));
	const print = $derived(fingerprintOf(kind === 'analyze' ? result.fingerprint : result));
	const tags = $derived(tagsOf(kind === 'analyze' ? result.tags : result));
	const probe = $derived(kind === 'probe' ? rec(result) : null);
	const waveformPeaks = $derived(kind === 'waveform' ? numbers(result.peaks) : null);
	const before = $derived(loudnessOf(result.before));
	const after = $derived(loudnessOf(result.after));
	const stemList = $derived(kind === 'stems' ? outputs : null);
	const unreadable = $derived(!readable(operation, result));

	const yesNo = (value: unknown) => (value === true ? 'Yes' : value === false ? 'No' : 'Unknown');
	const probeFacts = $derived(
		probe
			? [
					{ label: 'Container', value: str(probe.container) ?? 'Unknown' },
					{ label: 'Codec', value: str(probe.codec) ?? 'Unknown' },
					{
						label: 'Sample rate',
						value:
							num(probe.sample_rate) === null
								? 'Unknown'
								: `${formatNumber(num(probe.sample_rate)!)} Hz`
					},
					{ label: 'Channels', value: String(num(probe.channels) ?? 'Unknown') },
					{ label: 'Duration', value: seconds === null ? 'Unknown' : formatDuration(seconds) },
					{ label: 'Valid', value: yesNo(probe.valid) }
				]
			: []
	);
	const bestKeyConfidence = (confidence: number | null) =>
		confidence === null ? [] : [{ label: 'Confidence', value: percentOf(confidence) }];
</script>

{#snippet tagGroup(title: string, items: Tag[])}
	<div class="flex flex-col gap-1.5">
		<h4 class="text-[14px] font-bold">{title}</h4>
		{#if items.length === 0}
			<p class={faint}>None above the threshold.</p>
		{:else}
			<ul class="flex flex-col gap-1">
				{#each items as item (item.tag)}
					<li class="flex items-center gap-3 text-[14px]">
						<span class="w-32 shrink-0">{item.tag}</span>
						<meter
							class="h-2 min-w-0 flex-1 accent-[var(--accent)]"
							min="0"
							max="1"
							value={item.score}
							aria-label="{item.tag} confidence"
						></meter>
						<span class="w-12 text-right font-mono text-[13px]">{percentOf(item.score)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/snippet}

{#snippet beatsNote(count: number)}
	<p class={faint}>{count} beats marked{peaks ? ' on the waveform' : ''}.</p>
{/snippet}

{#snippet fingerprintBox(value: string, algorithm: string | null)}
	<div class="flex flex-col gap-2">
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<pre
			class="max-h-40 overflow-auto rounded-control border-2 border-border bg-surface p-3 font-mono text-[13px] text-foreground break-all whitespace-pre-wrap"
			tabindex="0">{value}</pre>
		<div class="flex flex-wrap items-center gap-3">
			<CopyButton {value} label="Copy fingerprint" />
			{#if algorithm}<span class={faint}>Algorithm {algorithm}.</span>{/if}
		</div>
	</div>
{/snippet}

{#snippet tempoBlock(t: NonNullable<typeof tempo>)}
	<div class="flex flex-col gap-3">
		<FactList
			facts={[
				{
					label: 'Tempo',
					value: `${t.bpm.toLocaleString('en-GB', { maximumFractionDigits: 1 })} BPM`
				},
				...(t.confidence === null ? [] : [{ label: 'Confidence', value: percentOf(t.confidence) }]),
				...(t.steady === null ? [] : [{ label: 'Steady', value: t.steady ? 'Yes' : 'No' }])
			]}
		/>
		{#if peaks && seconds !== null}
			<Waveform
				{peaks}
				durationSeconds={seconds}
				beats={t.beats}
				label="Beat grid over the waveform"
			/>
		{:else if t.beats.length > 0}
			{@render beatsNote(t.beats.length)}
			<ol class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[13px] text-muted">
				{#each t.beats as beat, index (index)}<li>{beat.toFixed(2)} s</li>{/each}
			</ol>
		{/if}
	</div>
{/snippet}

{#snippet keyBlock(k: NonNullable<typeof key>)}
	<FactList
		facts={[
			{ label: 'Key', value: k.key },
			{ label: 'Camelot', value: k.camelot },
			...(k.tuningCents === null
				? []
				: [
						{
							label: 'Tuning',
							value: `${k.tuningCents > 0 ? '+' : ''}${k.tuningCents} cents`
						}
					]),
			...bestKeyConfidence(k.confidence)
		]}
	/>
{/snippet}

<section class="{section} text-foreground" aria-labelledby="result-view-heading">
	<h3 id="result-view-heading" class={sectionTitle}>
		{#if kind === 'analyze'}Analysis{:else}{operation}{/if}
	</h3>

	{#if unreadable}
		<p class={faint}>This result could not be shown as a view. The raw result is below.</p>
	{:else if kind === 'probe'}
		<FactList facts={probeFacts} />
	{:else if kind === 'loudness' && loud}
		<FactList
			facts={[
				...loudnessFacts(loud),
				...(loud.samplePeak === null
					? []
					: [{ label: 'Sample peak', value: `${loud.samplePeak.toFixed(1)} dBFS` }])
			]}
		/>
	{:else if kind === 'waveform' && waveformPeaks && seconds !== null}
		<Waveform peaks={waveformPeaks} durationSeconds={seconds} />
		<p class={faint}>{formatNumber(waveformPeaks.length)} points.</p>
	{:else if kind === 'tempo' && tempo}
		{@render tempoBlock(tempo)}
	{:else if kind === 'key' && key}
		{@render keyBlock(key)}
	{:else if kind === 'fingerprint' && print}
		{@render fingerprintBox(print.fingerprint, print.algorithm)}
	{:else if kind === 'tags' && tags}
		{@render tagGroup('Genre', tags.genre)}
		{@render tagGroup('Mood', tags.mood)}
		{@render tagGroup('Vocals', tags.vocals)}
	{:else if kind === 'analyze' && loud && tempo && key && print && tags}
		<div class="flex flex-col gap-6 rounded-card border-2 border-border bg-surface px-[18px] py-4">
			<div class="flex flex-col gap-2">
				<h4 class="text-[15px] font-bold">Loudness</h4>
				<FactList facts={loudnessFacts(loud)} />
			</div>
			<div class="flex flex-col gap-2">
				<h4 class="text-[15px] font-bold">Tempo</h4>
				{@render tempoBlock(tempo)}
			</div>
			<div class="flex flex-col gap-2">
				<h4 class="text-[15px] font-bold">Key</h4>
				{@render keyBlock(key)}
			</div>
			<div class="flex flex-col gap-2">
				<h4 class="text-[15px] font-bold">Fingerprint</h4>
				{@render fingerprintBox(print.fingerprint, print.algorithm)}
			</div>
			<div class="flex flex-col gap-3">
				<h4 class="text-[15px] font-bold">Tags</h4>
				{@render tagGroup('Genre', tags.genre)}
				{@render tagGroup('Mood', tags.mood)}
				{@render tagGroup('Vocals', tags.vocals)}
			</div>
		</div>
	{:else if (kind === 'transcode' || kind === 'preview') && outputs}
		<AudioOutputs {outputs} urls={audioUrls} {fileName} />
	{:else if kind === 'normalize' && before && after && outputs}
		<FactList
			facts={[
				{ label: 'Before', value: lufs(before.integrated) },
				{ label: 'After', value: lufs(after.integrated) },
				{ label: 'True peak before', value: dbtp(before.truePeak) },
				{ label: 'True peak after', value: dbtp(after.truePeak) },
				...(num(result.gain_db) === null
					? []
					: [{ label: 'Gain', value: `${num(result.gain_db)!.toFixed(1)} dB` }]),
				...(typeof result.target_reached === 'boolean'
					? [{ label: 'Target reached', value: result.target_reached ? 'Yes' : 'No' }]
					: [])
			]}
		/>
		{#if originalUrl && audioUrls.audio}
			<ABPlayer {originalUrl} resultUrl={audioUrls.audio} {fileName} />
		{:else}
			<p class={faint}>
				The A/B player compares the original with the result once the Studio stores results.
			</p>
		{/if}
		<AudioOutputs {outputs} urls={audioUrls} {fileName} />
	{:else if kind === 'stems' && stemList}
		<StemMixer stems={stemList} urls={audioUrls} {fileName} />
	{/if}
</section>
