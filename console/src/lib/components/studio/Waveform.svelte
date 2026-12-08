<script lang="ts">
	import { formatDuration } from '#lib/studio/samples';

	type Props = {
		/** The largest absolute sample in each slice, 0 to 1 (the contract's `peaks`). */
		peaks: number[];
		durationSeconds: number;
		/** Beat times in seconds; drawn as a grid over the waveform. */
		beats?: number[];
		label?: string;
	};

	let { peaks, durationSeconds, beats = [], label = 'Waveform' }: Props = $props();

	const id = $props.id();
	const HEIGHT = 100;
	let zoom = $state(1);

	const count = $derived(Math.max(peaks.length, 1));
	const bars = $derived(
		peaks.map((peak, index) => {
			const half = Math.max(0.5, Math.min(1, peak) * (HEIGHT / 2));
			return { x: index + 0.5, y1: HEIGHT / 2 - half, y2: HEIGHT / 2 + half };
		})
	);
	const beatLines = $derived(
		durationSeconds > 0
			? beats
					.filter((t) => t >= 0 && t <= durationSeconds)
					.map((t) => (t / durationSeconds) * count)
			: []
	);
	const summary = $derived(
		`${label}, ${formatDuration(durationSeconds)}${beats.length ? `, ${beats.length} beats marked` : ''}.`
	);
</script>

<figure class="flex flex-col gap-2">
	<div class="flex flex-wrap items-center gap-3">
		<label for="{id}-zoom" class="text-[13px] text-muted">Zoom</label>
		<input
			id="{id}-zoom"
			type="range"
			min="1"
			max="8"
			step="1"
			bind:value={zoom}
			class="min-h-11 w-40 accent-[var(--accent)]"
		/>
		<output for="{id}-zoom" class="font-mono text-[13px] text-muted">{zoom}×</output>
	</div>
	<!-- The scroll area is a labelled, focusable region so a keyboard can pan a zoomed waveform. -->
	<!-- A dark island (app.css), like a code panel: the amber waveform reads on the dark ground in
	     both themes. On a light ground the amber is a fill, never a line (shared 0114). -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="dark-island overflow-x-auto rounded-control border-2 border-border bg-surface"
		role="region"
		aria-label="{label}, scrollable"
		tabindex="0"
	>
		<svg
			viewBox="0 0 {count} {HEIGHT}"
			preserveAspectRatio="none"
			role="img"
			aria-label={summary}
			class="block h-28"
			style="width: {zoom * 100}%; min-width: 100%"
		>
			<line
				x1="0"
				x2={count}
				y1={HEIGHT / 2}
				y2={HEIGHT / 2}
				stroke="var(--line-strong)"
				stroke-width="1"
				vector-effect="non-scaling-stroke"
			/>
			{#each bars as bar (bar.x)}
				<line
					x1={bar.x}
					x2={bar.x}
					y1={bar.y1}
					y2={bar.y2}
					stroke="var(--accent)"
					stroke-width="1"
					vector-effect="non-scaling-stroke"
				/>
			{/each}
			{#each beatLines as x, index (index)}
				<line
					x1={x}
					x2={x}
					y1="0"
					y2={HEIGHT}
					stroke="var(--text)"
					stroke-opacity="0.55"
					stroke-width="1"
					stroke-dasharray="3 3"
					vector-effect="non-scaling-stroke"
				/>
			{/each}
		</svg>
	</div>
	<figcaption class="flex justify-between font-mono text-[12px] text-faint">
		<span>0:00</span><span>{formatDuration(durationSeconds)}</span>
	</figcaption>
</figure>
