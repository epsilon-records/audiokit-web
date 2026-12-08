<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { expect } from 'storybook/test';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';

	// Light / Dark / System (shared 0114). The pick sets data-theme on <html>, as static/theme-init.js does
	// before first paint.
	const { Story } = defineMeta({
		title: 'Site/ThemeToggle',
		component: ThemeToggle,
		tags: ['autodocs']
	});

	const root = () => document.documentElement;
</script>

<Story name="Default" />

<Story
	name="Cycling through themes"
	play={async ({ canvas, userEvent, globals }) => {
		const before = root().dataset.theme;
		const lightName = 'Theme: Light. Switch to Dark';
		const button = await canvas.findByRole('button');
		// The preview may have a saved choice. Reach Light through the control before testing.
		for (let step = 0; step < 2 && button.getAttribute('aria-label') !== lightName; step++) {
			await userEvent.click(button);
		}
		const light = await canvas.findByRole('button', { name: lightName });
		await expect(localStorage.getItem('ak-theme')).toBeNull();

		await userEvent.click(light);
		const dark = await canvas.findByRole('button', { name: 'Theme: Dark. Switch to System' });
		await expect(root().dataset.theme).toBe('dark');
		await expect(localStorage.getItem('ak-theme')).toBe('dark');

		await userEvent.click(dark);
		const system = await canvas.findByRole('button', { name: 'Theme: System. Switch to Light' });
		await expect(localStorage.getItem('ak-theme')).toBe('system');

		await userEvent.click(system);
		await canvas.findByRole('button', { name: lightName });
		await expect(root().dataset.theme).toBe('light');
		await expect(localStorage.getItem('ak-theme')).toBeNull();

		// Leave the page in the theme this run checks.
		root().dataset.theme = globals.theme === 'dark' ? 'dark' : (before ?? 'light');
	}}
/>
