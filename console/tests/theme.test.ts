import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { browserStorage, readStored, resolve, store, THEME_STORAGE_KEY } from '../src/lib/theme';

// The pre-paint script and the toggle agree on one key and one rule (EPSILON-169; shared 0114:
// light until the visitor picks Dark or System).

function memoryStorage(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k),
		data
	};
}

const blocked = {
	getItem: () => {
		throw new Error('blocked');
	},
	setItem: () => {
		throw new Error('blocked');
	},
	removeItem: () => {
		throw new Error('blocked');
	}
};

/** Runs static/theme-init.js against a fake document; returns the attributes it set. */
function runInit({ stored, systemDark }: { stored?: string; systemDark: boolean }) {
	const attributes = new Map<string, string>();
	const listeners: (() => void)[] = [];
	const media = {
		matches: systemDark,
		addEventListener: (_: string, fn: () => void) => listeners.push(fn)
	};
	const storage = memoryStorage(stored === undefined ? {} : { 'ak-theme': stored });
	runInNewContext(readFileSync(new URL('../static/theme-init.js', import.meta.url), 'utf8'), {
		document: {
			documentElement: {
				setAttribute: (k: string, v: string) => attributes.set(k, v),
				getAttribute: (k: string) => attributes.get(k) ?? null
			}
		},
		window: { matchMedia: () => media },
		localStorage: storage
	});
	return { attributes, media, listeners, storage };
}

describe('static/theme-init.js', () => {
	it('marks that scripts run', () => {
		expect(runInit({ systemDark: false }).attributes.has('data-js')).toBe(true);
	});

	it('is light when nothing is stored, whatever the system prefers', () => {
		expect(runInit({ systemDark: false }).attributes.get('data-theme')).toBe('light');
		expect(runInit({ systemDark: true }).attributes.get('data-theme')).toBe('light');
	});

	it('uses a stored Dark over the system', () => {
		expect(runInit({ stored: 'dark', systemDark: false }).attributes.get('data-theme')).toBe(
			'dark'
		);
	});

	it('follows the system when System is stored', () => {
		expect(runInit({ stored: 'system', systemDark: true }).attributes.get('data-theme')).toBe(
			'dark'
		);
		expect(runInit({ stored: 'system', systemDark: false }).attributes.get('data-theme')).toBe(
			'light'
		);
	});

	it('ignores a value it did not write', () => {
		expect(runInit({ stored: 'sepia', systemDark: true }).attributes.get('data-theme')).toBe(
			'light'
		);
	});

	it('stays light when the system changes and nothing is stored', () => {
		const run = runInit({ systemDark: false });
		run.media.matches = true;
		run.listeners.forEach((fn) => fn());
		expect(run.attributes.get('data-theme')).toBe('light');
	});

	it('follows a system change live while System is stored', () => {
		const run = runInit({ stored: 'system', systemDark: false });
		run.media.matches = true;
		run.listeners.forEach((fn) => fn());
		expect(run.attributes.get('data-theme')).toBe('dark');
	});

	it("keeps the page's pick when the system changes, even if it couldn't be stored", () => {
		const run = runInit({ systemDark: false });
		// The toggle picked System but storage refused it: only the page records the pick.
		run.attributes.set('data-theme-choice', 'system');
		run.media.matches = true;
		run.listeners.forEach((fn) => fn());
		expect(run.attributes.get('data-theme')).toBe('dark');
	});

	it('is light again once the page picks Light', () => {
		const run = runInit({ stored: 'dark', systemDark: true });
		run.attributes.set('data-theme-choice', 'light');
		run.listeners.forEach((fn) => fn());
		expect(run.attributes.get('data-theme')).toBe('light');
	});

	it('reads the key the toggle writes', () => {
		const script = readFileSync(new URL('../static/theme-init.js', import.meta.url), 'utf8');
		expect(script).toContain(`'${THEME_STORAGE_KEY}'`);
		expect(THEME_STORAGE_KEY).toBe('ak-theme');
	});
});

describe('#lib/theme', () => {
	it('stores successive Dark and System picks and clears them for Light', () => {
		const storage = memoryStorage();
		store(storage, 'dark');
		expect(storage.data.get('ak-theme')).toBe('dark');
		expect(readStored(storage)).toBe('dark');
		store(storage, 'system');
		expect(readStored(storage)).toBe('system');
		store(storage, 'light');
		expect(storage.data.has('ak-theme')).toBe(false);
		expect(readStored(storage)).toBe('light');
	});

	it('reads a stored Light as no pick: light is never written', () => {
		expect(readStored(memoryStorage({ 'ak-theme': 'light' }))).toBe('light');
	});

	it('survives blocked storage', () => {
		expect(() => store(blocked, 'dark')).not.toThrow();
		expect(readStored(blocked)).toBe('light');
		expect(readStored(undefined)).toBe('light');
	});

	it('resolves System from the system preference', () => {
		expect(resolve('system', true)).toBe('dark');
		expect(resolve('system', false)).toBe('light');
		expect(resolve('light', true)).toBe('light');
		expect(resolve('dark', false)).toBe('dark');
	});

	it('returns undefined when reading localStorage itself throws', () => {
		const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
		Object.defineProperty(globalThis, 'window', {
			configurable: true,
			value: Object.defineProperty({}, 'localStorage', {
				get() {
					throw new Error('SecurityError');
				}
			})
		});
		try {
			expect(browserStorage()).toBeUndefined();
			expect(readStored(browserStorage())).toBe('light');
			expect(() => store(browserStorage(), 'dark')).not.toThrow();
		} finally {
			if (original) Object.defineProperty(globalThis, 'window', original);
			else delete (globalThis as { window?: unknown }).window;
		}
	});
});
