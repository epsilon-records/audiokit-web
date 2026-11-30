/**
 * Whether the signed-in site shows the Studio. New operations ship switched off in production
 * until Nate sets their credit rates (AudioKit 0096), and the Studio's runs need the managed run
 * key (0078 Q1, epsilon-billing#84). So: on with the mock adapter (no billing service URL), and
 * on against a real billing service only when `PUBLIC_STUDIO_ENABLED=true` is set.
 */
export function studioEnabled(env: {
	billingUrl: string | undefined;
	flag: string | undefined;
}): boolean {
	if (!env.billingUrl) return true;
	return env.flag === 'true';
}

/** The same, read from the environment as `billingApiUrl()` reads its own. */
export function studioEnabledFromEnv(): boolean {
	const read = (name: string): string | undefined => {
		const viaVite = (import.meta.env as Record<string, string | undefined> | undefined)?.[name];
		if (typeof viaVite === 'string' && viaVite.length > 0) return viaVite;
		const viaProcess = (globalThis as { process?: { env?: Record<string, string | undefined> } })
			.process?.env?.[name];
		return typeof viaProcess === 'string' && viaProcess.length > 0 ? viaProcess : undefined;
	};
	return studioEnabled({
		billingUrl: read('PUBLIC_BILLING_API_URL'),
		flag: read('PUBLIC_STUDIO_ENABLED')
	});
}
