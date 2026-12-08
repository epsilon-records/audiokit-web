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
	/** What the listener asked for: set at Play, kept while a side is still loading, cleared at Pause. */
	let wantPlaying = false;
	let failed = $state(false);
	/** Counts playback attempts, so a late result of an earlier one is ignored. */
	let attempt = 0;

	/** Start `el`; show Pause only if it did start, and say so if it could not. */
	async function start(el: HTMLAudioElement) {
		const mine = ++attempt;
		try {
			await el.play();
			if (mine === attempt) {
				playing = true;
				failed = false;
			}
		} catch {
			if (mine === attempt) {
				playing = false;
				wantPlaying = false;
				failed = true;
			}
		}
	}

	/** Switch side at the same position, so the two can be compared on the same bar. */
	function choose(next: 'a' | 'b') {
		if (next === side) return;
		const from = side === 'a' ? a : b;
		const to = next === 'a' ? a : b;
		if (from && to) {
			to.currentTime = from.currentTime;
			from.pause();
			if (wantPlaying) void start(to);
		}
		side = next;
	}

	/** Only the side being heard ends playback: a queued `ended` from the side just left must not clear what `choose()` started on the other. */
	function ended(which: 'a' | 'b') {
		if (which !== side) return;
		playing = false;
		wantPlaying = false;
	}

	function toggle() {
		const el = side === 'a' ? a : b;
		if (!el) return;
		if (el.paused) {
			wantPlaying = true;
			void start(el);
		} else {
			attempt++;
			wantPlaying = false;
			el.pause();
			playing = false;
		}
	}
</script>

<div
	class="flex flex-col gap-3 rounded-control border-2 border-border bg-surface text-foreground p-3.5"
>
	<p class="text-[14px] font-bold">Compare {fileName}</p>
	<audio bind:this={a} src={originalUrl} preload="none" onended={() => ended('a')}></audio>
	<audio bind:this={b} src={resultUrl} preload="none" onended={() => ended('b')}></audio>
	<div class="flex flex-wrap items-center gap-3">
		<button
			type="button"
			onclick={toggle}
			class="min-h-11 rounded-control border-2 border-input px-4 text-[14px] hover:border-foreground"
			aria-pressed={playing}
		>
			{playing ? 'Pause' : 'Play'}
		</button>
		<div role="group" aria-label="Which version to hear" class="flex gap-2">
			<button
				type="button"
				onclick={() => choose('a')}
				aria-pressed={side === 'a'}
				class="min-h-11 rounded-control border-2 px-4 text-[14px] aria-pressed:border-border-strong aria-pressed:bg-accent aria-pressed:text-[var(--on-accent)] border-input"
			>
				A: original
			</button>
			<button
				type="button"
				onclick={() => choose('b')}
				aria-pressed={side === 'b'}
				class="min-h-11 rounded-control border-2 px-4 text-[14px] aria-pressed:border-border-strong aria-pressed:bg-accent aria-pressed:text-[var(--on-accent)] border-input"
			>
				B: normalized
			</button>
		</div>
	</div>
	{#if failed}
		<p role="alert" class="text-[13px] text-destructive">
			This browser could not play that version. Press Play to try again.
		</p>
	{/if}
	<p class={faint}>Switching keeps the playing position.</p>
</div>
