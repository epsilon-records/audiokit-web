/**
 * The theme toggle's state: Light, Dark or System. static/theme-init.js applies the same choice
 * before first paint; this module changes it afterwards.
 *
 * Light is what every visitor gets until they choose (shared 0114). The pick is kept in this
 * browser's localStorage as `ak-theme`, written only when the visitor chooses Dark or System and
 * removed when they choose Light (AudioKit decision 0079). Before a choice nothing is stored. The
 * privacy notice says so (src/lib/site/pages/privacy.html), and nothing else reads or writes the
 * key.
 */

export type ThemeChoice = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'ak-theme';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * This browser's localStorage, or undefined. Reading `window.localStorage` itself throws a
 * SecurityError when the browser blocks storage, so it is read here inside a try.
 */
export function browserStorage(): Storage | undefined {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
}

/** The stored pick, or 'light' when there is none or storage is blocked. */
export function readStored(storage: Storage | undefined): ThemeChoice {
	try {
		const value = storage?.getItem(THEME_STORAGE_KEY);
		return value === 'dark' || value === 'system' ? value : 'light';
	} catch {
		return 'light';
	}
}

/** Keeps the pick. 'light' removes it: light is what the page shows with nothing stored. */
export function store(storage: Storage | undefined, choice: ThemeChoice): void {
	try {
		if (choice === 'light') storage?.removeItem(THEME_STORAGE_KEY);
		else storage?.setItem(THEME_STORAGE_KEY, choice);
	} catch {
		// Storage blocked: the pick lasts for this page only.
	}
}

/** The theme a choice paints: 'system' resolves to the system's preference. */
export function resolve(choice: ThemeChoice, systemPrefersDark: boolean): 'light' | 'dark' {
	if (choice !== 'system') return choice;
	return systemPrefersDark ? 'dark' : 'light';
}
