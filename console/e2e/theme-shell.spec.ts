import { test, expect, type Page } from '@playwright/test';

// The theme is set before first paint: light for every visitor until they pick Dark or System on
// the switch (shared 0114). Code panels stay dark, and the fonts come from this origin only.

/** Records data-theme at the moment <body> is created, i.e. before anything can paint. */
async function recordThemeAtBody(page: Page) {
	await page.addInitScript(() => {
		const w = window as unknown as { __themeAtBody?: string | null };
		new MutationObserver((_, observer) => {
			if (document.body) {
				w.__themeAtBody = document.documentElement.getAttribute('data-theme');
				observer.disconnect();
			}
		}).observe(document, { childList: true, subtree: true });
	});
}

const themeAtBody = (page: Page) =>
	page.evaluate(() => (window as unknown as { __themeAtBody?: string | null }).__themeAtBody);

async function signIn(page: Page, email: string) {
	await page.goto('/signup');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a signup link' }).click();
	await page.getByRole('link', { name: 'Open the magic link' }).click();
	await expect(page.getByRole('heading', { name: 'Welcome to AudioKit' })).toBeVisible();
}

for (const system of ['dark', 'light'] as const) {
	test(`is light before first paint on a ${system} system, until the visitor picks`, async ({
		page
	}) => {
		await page.emulateMedia({ colorScheme: system });
		await recordThemeAtBody(page);
		await page.goto('/login');
		expect(await themeAtBody(page)).toBe('light');
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
		const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
		expect(bg).toBe('rgb(255, 242, 222)');
	});
}

test('a stored Dark wins over the system, before first paint', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => localStorage.setItem('ak-theme', 'dark'));
	await recordThemeAtBody(page);
	await page.goto('/login');
	expect(await themeAtBody(page)).toBe('dark');
	const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	expect(bg).toBe('rgb(23, 25, 29)');
});

test('a stored System follows the device, before first paint', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.addInitScript(() => localStorage.setItem('ak-theme', 'system'));
	await recordThemeAtBody(page);
	await page.goto('/login');
	expect(await themeAtBody(page)).toBe('dark');
});

test('fonts are self-hosted: nothing is requested from another host', async ({ page }) => {
	const offsite: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.host !== '127.0.0.1:4173') offsite.push(request.url());
	});
	await page.goto('/login');
	await page.waitForLoadState('networkidle');
	await page.evaluate(() => document.fonts.ready);
	expect(offsite).toEqual([]);
	const loaded = await page.evaluate(() =>
		[...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)
	);
	expect(loaded).toContain('Space Grotesk');
});

test('the console toggle switches the theme, code panels stay dark, and the pick is kept', async ({
	page
}) => {
	// A dark device: the page is light all the same until the visitor picks.
	await page.emulateMedia({ colorScheme: 'dark' });
	await signIn(page, 'theme-e2e@example.test');
	await page.goto('/dashboard');
	await page.waitForLoadState('networkidle');
	const light = page.getByRole('button', { name: 'Theme: Light. Switch to Dark' });
	const dark = page.getByRole('button', { name: 'Theme: Dark. Switch to System' });
	const system = page.getByRole('button', { name: 'Theme: System. Switch to Light' });
	await expect(light).toHaveAttribute('title', 'Theme: Light');
	await expect(light).toHaveCSS('width', '44px');
	await expect(light).toHaveCSS('height', '44px');
	await expect(light.locator('svg')).toHaveAttribute('width', '18');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(await page.evaluate(() => localStorage.getItem('ak-theme'))).toBeNull();

	// The page is the amber-tinted ground; the code panel stays dark.
	const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	expect(bodyBg).toBe('rgb(255, 242, 222)');
	const code = page.locator('main pre').first();
	const codeColor = await code.evaluate((el) => getComputedStyle(el).color);
	expect(codeColor).toBe('rgb(244, 244, 242)');
	const panelBg = await code.evaluate(
		(el) => getComputedStyle(el.closest('.dark-island') as Element).backgroundColor
	);
	expect(panelBg).toBe('rgb(42, 46, 54)');

	// Dark is kept across a reload.
	await light.click();
	await expect(dark).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('html')).toHaveAttribute('data-theme-choice', 'dark');
	expect(await page.evaluate(() => localStorage.getItem('ak-theme'))).toBe('dark');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.waitForLoadState('networkidle');

	// System is kept too and follows the device; Light clears the saved pick.
	await dark.click();
	await expect(system).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-theme-choice', 'system');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(await page.evaluate(() => localStorage.getItem('ak-theme'))).toBe('system');
	await system.click();
	await expect(light).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(await page.evaluate(() => localStorage.getItem('ak-theme'))).toBeNull();
});

test('at 320 px the console menu opens, and Esc closes it and returns focus', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await signIn(page, 'menu-e2e@example.test');
	await page.goto('/dashboard');
	await page.waitForLoadState('networkidle');
	const menu = page.locator('#console-menu-button');
	await expect(menu).toHaveAttribute('aria-expanded', 'false');
	await menu.click();
	await expect(menu).toHaveAttribute('aria-expanded', 'true');
	await expect(
		page.getByRole('navigation', { name: 'Console' }).getByRole('link', { name: 'Usage' })
	).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(menu).toHaveAttribute('aria-expanded', 'false');
	await expect(menu).toBeFocused();
});
