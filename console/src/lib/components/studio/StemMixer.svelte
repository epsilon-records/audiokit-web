<script lang="ts">
	import { faint } from '#lib/components/console/classes';
	import { describeAudio, downloadName, type AudioFacts } from '#lib/studio/result-view';

	type Props = {
		stems: AudioFacts[];
		/** Where each stem can be played and downloaded from, by stem name. */
		urls?: Record<string, string>;
		fileName: string;
	};

	let { stems, urls = {}, fileName }: Props = $props();

	const ready = $derived(stems.length > 0 && stems.every((stem) => urls[stem.name]));
	let muted: Record<string, boolean> = $state({});
	let soloed: Record<string, boolean> = $state({});
	let players: Record<string, HTMLAudioElement | undefined> = $state({});
	let playing = $state(false);

	const anySolo = $derived(stems.some((stem) => soloed[stem.name]));
	/** With a solo set, only soloed stems sound; otherwise every stem that is not muted. */
	const audible = (name: string) => (anySolo ? !!soloed[name] : !muted[name]);

	$effect(() => {
		for (const stem of stems) {
			const el = players[stem.name];
			if (el) el.muted = !audible(stem.name);
		}
	});

	let failedStem = $state<string | null>(null);

	async function toggle() {
		const entries = stems.flatMap((stem) => {
			const el = players[stem.name];
			return el ? [{ name: stem.name, el }] : [];
		});
		if (playing) {
			for (const { el } of entries) el.pause();
			playing = false;
			return;
		}
		// Line the stems up on the first one's position before they start together.
		const at = entries[0]?.el.currentTime ?? 0;
		for (const { el } of entries) el.currentTime = at;
		const results = await Promise.allSettled(entries.map(({ el }) => el.play()));
		const bad = results.findIndex((result) => result.status === 'rejected');
		if (bad !== -1) {
			// Do not leave an incomplete mix playing: stop the stems that did start.
			for (const { el } of entries) el.pause();
			failedStem = entries[bad].name;
			playing = false;
			return;
		}
		failedStem = null;
		playing = true;
	}

	/** One download per stem; the browser may ask once to allow several. */
	function downloadAll() {
		for (const stem of stems) {
			const url = urls[stem.name];
			if (!url) continue;
			const link = document.createElement('a');
			link.href = url;
			link.download = downloadName(fileName, stem);
			document.body.append(link);
			link.click();
			link.remove();
		}
	}

	function restart() {
		for (const stem of stems) {
			const el = players[stem.name];
			if (el) el.currentTime = 0;
		}
	}
</script>

<div class="flex flex-col gap-3">
	<div class="flex flex-wrap items-center gap-3">
		<button
			type="button"
			disabled={!ready}
			onclick={toggle}
			class="min-h-11 rounded-control border border-input px-4 text-[14px] enabled:hover:border-accent disabled:opacity-60"
		>
			{playing ? 'Pause all' : 'Play all'}
		</button>
		<button
			type="button"
			disabled={!ready}
			onclick={restart}
			class="min-h-11 rounded-control border border-input px-4 text-[14px] enabled:hover:border-accent disabled:opacity-60"
		>
			Restart
		</button>
		<button
			type="button"
			disabled={!ready}
			onclick={downloadAll}
			class="min-h-11 rounded-control border border-input px-4 text-[14px] enabled:hover:border-accent disabled:opacity-60"
		>
			Download all
		</button>
	</div>
	{#if failedStem}
		<p role="alert" class="text-[13px] text-destructive">
			The {failedStem} stem could not play, so nothing was started. Press Play all to try again.
		</p>
	{/if}
	<ul class="flex flex-col gap-2">
		{#each stems as stem (stem.name)}
			{@const url = urls[stem.name]}
			<li
				class="flex flex-wrap items-center gap-3 rounded-control border border-border bg-surface text-foreground px-3.5 py-2"
			>
				<span class="w-20 font-mono text-[14px] font-bold">{stem.name}</span>
				<button
					type="button"
					disabled={!ready}
					aria-pressed={!!soloed[stem.name]}
					aria-label="Solo {stem.name}"
					onclick={() => (soloed[stem.name] = !soloed[stem.name])}
					class="min-h-11 min-w-11 rounded-control border border-input px-3 text-[13px] enabled:hover:border-accent disabled:opacity-60 aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-[var(--on-accent)]"
				>
					Solo
				</button>
				<button
					type="button"
					disabled={!ready}
					aria-pressed={!!muted[stem.name]}
					aria-label="Mute {stem.name}"
					onclick={() => (muted[stem.name] = !muted[stem.name])}
					class="min-h-11 min-w-11 rounded-control border border-input px-3 text-[13px] enabled:hover:border-accent disabled:opacity-60 aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-[var(--on-accent)]"
				>
					Mute
				</button>
				<span class="text-[13px] text-muted">{describeAudio(stem)}</span>
				{#if url}
					<audio
						bind:this={players[stem.name]}
						src={url}
						preload="none"
						onended={() => (playing = false)}
					></audio>
					<a
						href={url}
						download={downloadName(fileName, stem)}
						class="ml-auto inline-flex min-h-11 items-center text-[14px] text-accent underline decoration-accent/40 underline-offset-4"
					>
						Download<span class="sr-only"> {stem.name}</span>
					</a>
				{/if}
			</li>
		{/each}
	</ul>
	{#if ready}
		<p class={faint}>
			Solo plays only the soloed stems; mute silences one. All four start together.
		</p>
	{:else}
		<p class={faint}>
			The mixer and downloads work once the Studio stores results (uploads and storage are not built
			yet).
		</p>
	{/if}
</div>
