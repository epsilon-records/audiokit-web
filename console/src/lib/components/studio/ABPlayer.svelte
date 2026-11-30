<script lang="ts">
	import { faint } from '#lib/components/console/classes';

	type Props = {
		/** The original file. */
		originalUrl: string;
		/** The normalized output. */
		resultUrl: string;
		fileName: string;
	};

	let { originalUrl, resultUrl, fileName }: Props = $props();

	let side: 'a' | 'b' = $state('b');
	let a: HTMLAudioElement | undefined = $state();
	let b: HTMLAudioElement | undefined = $state();
	let playing = $state(false);

	/** Switch side at the same position, so the two can be compared on the same bar. */
	function choose(next: 'a' | 'b') {
		if (next === side) return;
		const from = side === 'a' ? a : b;
		const to = next === 'a' ? a : b;
		if (from && to) {
			to.currentTime = from.currentTime;
			from.pause();
			if (playing) void to.play();
		}
		side = next;
	}

	function toggle() {
		const el = side === 'a' ? a : b;
		if (!el) return;
		if (el.paused) {
			void el.play();
			playing = true;
		} else {
			el.pause();
			playing = false;
		}
	}
</script>

<div
	class="flex flex-col gap-3 rounded-control border border-border bg-surface text-foreground p-3.5"
>
	<p class="text-[14px] font-bold">Compare {fileName}</p>
	<audio bind:this={a} src={originalUrl} preload="none" onended={() => (playing = false)}></audio>
	<audio bind:this={b} src={resultUrl} preload="none" onended={() => (playing = false)}></audio>
	<div class="flex flex-wrap items-center gap-3">
		<button
			type="button"
			onclick={toggle}
			class="min-h-11 rounded-control border border-input px-4 text-[14px] hover:border-accent"
			aria-pressed={playing}
		>
			{playing ? 'Pause' : 'Play'}
		</button>
		<div role="group" aria-label="Which version to hear" class="flex gap-2">
			<button
				type="button"
				onclick={() => choose('a')}
				aria-pressed={side === 'a'}
				class="min-h-11 rounded-control border px-4 text-[14px] aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-[var(--on-accent)] border-input"
			>
				A: original
			</button>
			<button
				type="button"
				onclick={() => choose('b')}
				aria-pressed={side === 'b'}
				class="min-h-11 rounded-control border px-4 text-[14px] aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-[var(--on-accent)] border-input"
			>
				B: normalized
			</button>
		</div>
	</div>
	<p class={faint}>Switching keeps the playing position.</p>
</div>
