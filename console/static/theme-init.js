// Runs from <head> before first paint (EPSILON-169). Kept as a file, not an inline script, so the
// Content-Security-Policy needs no inline-script allowance.
//
// - data-js: scripts run. The site header folds its links behind the Menu button only then, so
//   with JavaScript off every link stays in view.
// - data-theme (shared 0114): light for every visitor until they pick Dark or System on the theme
//   switch. It is set to 'light' or 'dark' before the page paints, so the page never flashes the
//   other theme. System is resolved here and follows the device live.
(function () {
	var root = document.documentElement;
	root.setAttribute('data-js', '');

	// The visitor's pick, stored as `ak-theme` only when they choose Dark or System
	// (src/lib/theme.ts writes it; AudioKit decision 0079, shared 0114). Nothing is stored before
	// that, picking Light removes it, and nothing else reads the key.
	function stored() {
		try {
			var value = localStorage.getItem('ak-theme');
			return value === 'dark' || value === 'system' ? value : null;
		} catch (e) {
			return null; // Storage blocked: light.
		}
	}

	var dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
	// The toggle records the pick on <html> as data-theme-choice, so a pick that couldn't be
	// stored still holds for this page.
	function choice() {
		var picked = root.getAttribute('data-theme-choice');
		if (picked === 'light' || picked === 'dark' || picked === 'system') return picked;
		return stored() || 'light';
	}
	function apply() {
		var picked = choice();
		var theme = picked === 'system' ? (dark && dark.matches ? 'dark' : 'light') : picked;
		root.setAttribute('data-theme', theme);
		// The browser's own chrome follows the page's ground.
		var meta = document.querySelector ? document.querySelector('meta[name="theme-color"]') : null;
		if (meta) meta.setAttribute('content', theme === 'dark' ? '#17191d' : '#fff2de');
	}
	apply();
	if (dark && dark.addEventListener) dark.addEventListener('change', apply);
})();
