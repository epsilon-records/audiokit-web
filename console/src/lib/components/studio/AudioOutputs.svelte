<script lang="ts">
	import { faint } from '#lib/components/console/classes';
	import { describeAudio, downloadName, type AudioFacts } from '#lib/studio/result-view';

	type Props = {
		outputs: AudioFacts[];
		/** Where each output can be played and downloaded from, by output name. */
		urls?: Record<string, string>;
		/** The input's file name, which names the downloads. */
		fileName: string;
	};

	let { outputs, urls = {}, fileName }: Props = $props();
	const id = $props.id();
</script>

<ul class="flex flex-col gap-4">
	{#each outputs as audio (audio.name)}
		{@const url = urls[audio.name]}
		<li
			class="flex flex-col gap-2 rounded-control border-2 border-border bg-surface text-foreground p-3.5"
		>
			<p class="flex flex-wrap items-baseline gap-x-3">
				<span class="font-mono text-[14px] font-bold">{audio.name}</span>
				<span class="text-[14px] text-muted">{describeAudio(audio)}</span>
			</p>
			{#if audio.startSeconds !== null}
				<p class={faint}>
					Excerpt starts at {audio.startSeconds.toFixed(1)} s, fades {audio.fadeSeconds ?? 0} s at each
					end.
				</p>
			{/if}
			{#if url}
				<!-- svelte-ignore a11y_media_has_caption -->
				<audio controls preload="none" src={url} aria-label="{audio.name}, play" class="w-full"
				></audio>
				<a
					href={url}
					download={downloadName(fileName, audio)}
					class="inline-flex min-h-11 items-center text-[14px] text-foreground underline decoration-foreground underline-offset-4"
				>
					Download {audio.name} ({audio.format.toUpperCase()})
				</a>
			{:else}
				<p class={faint} id="{id}-{audio.name}-note">
					No player or download yet: the Studio stores results once uploads and storage are built.
				</p>
			{/if}
		</li>
	{/each}
</ul>
