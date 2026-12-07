<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { expect, waitFor } from 'storybook/test';
	import ABPlayer from '#lib/components/studio/ABPlayer.svelte';
	import { toneUrl } from './tone';

	// The Studio's A/B player: the original (A) against the normalized output (B).
	const { Story } = defineMeta({
		title: 'Studio/ABPlayer',
		component: ABPlayer,
		tags: ['autodocs'],
		args: { originalUrl: toneUrl(330), resultUrl: toneUrl(440), fileName: 'demo.wav' }
	});
</script>

<Story name="Default" />

<Story
	name="An ended event from the side just left is ignored"
	play={async ({ canvas, canvasElement, userEvent }) => {
		// A browser refuses to start audio without a real user gesture, which a story test cannot
		// make, so playback is stubbed to start at once. The logic under test is which `ended`
		// events the player believes.
		const original = HTMLMediaElement.prototype.play;
		HTMLMediaElement.prototype.play = () => Promise.resolve();
		try {
			const [a, b] = Array.from(canvasElement.querySelectorAll('audio'));
			await userEvent.click(canvas.getByRole('button', { name: 'Play' }));
			await waitFor(() => expect(canvas.getByRole('button', { name: 'Pause' })).toBeVisible());

			// Switch to A while B plays; B's `ended` was already queued and lands after the switch.
			await userEvent.click(canvas.getByRole('button', { name: 'A: original' }));
			b.dispatchEvent(new Event('ended'));
			await expect(canvas.getByRole('button', { name: 'Pause' })).toBeVisible();

			// Switching back keeps playing: the stale event did not clear the listener's request.
			await userEvent.click(canvas.getByRole('button', { name: 'B: normalized' }));
			await expect(canvas.getByRole('button', { name: 'Pause' })).toBeVisible();

			// The side being heard does end playback.
			b.dispatchEvent(new Event('ended'));
			await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeVisible());
			a.dispatchEvent(new Event('ended'));
			await expect(canvas.getByRole('button', { name: 'Play' })).toBeVisible();
		} finally {
			HTMLMediaElement.prototype.play = original;
		}
	}}
/>
