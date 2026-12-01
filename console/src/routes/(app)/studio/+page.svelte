<script lang="ts">
	import { enhance } from '$app/forms';
	import Alert from '#lib/components/console/Alert.svelte';
	import CodeBlock from '#lib/components/console/CodeBlock.svelte';
	import PageHeader from '#lib/components/console/PageHeader.svelte';
	import Panel from '#lib/components/console/Panel.svelte';
	import StatusBadge from '#lib/components/console/StatusBadge.svelte';
	import { faint, formStack, muted, section, sectionTitle } from '#lib/components/console/classes';
	import ResultView from '#lib/components/studio/ResultView.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.js';
	import { formatNumber } from '#lib/format';
	import { billedSeconds, priceOf } from '#lib/studio/pricing';
	import { formatDuration } from '#lib/studio/samples';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const balance = $derived(data.credits?.balance ?? null);
	const values = $derived((form && 'values' in form ? form.values : {}) as Record<string, string>);
	const fieldErrors = $derived(
		(form && 'fieldErrors' in form ? form.fieldErrors : {}) as Record<string, string>
	);
	const runError = $derived(form && 'error' in form ? form.error : null);
	const run = $derived(form && 'run' in form ? form.run : null);
	const credits = (n: number) => `${formatNumber(n)} ${n === 1 ? 'credit' : 'credits'}`;

	// The price follows the settings: a preview is charged on its excerpt, not on the whole file.
	// `live` is what has been typed since the page loaded; before that, what the server last saw.
	let live: Record<string, string> | null = $state(null);
	$effect.pre(() => {
		void data.form.operation;
		live = null;
	});
	const current = $derived(live ?? values);
	const price = $derived.by(() => {
		const duration = Number(current.duration_seconds);
		const params =
			data.form.operation === 'preview' &&
			current.duration_seconds?.trim() &&
			Number.isFinite(duration)
				? { duration_seconds: duration }
				: null;
		return priceOf(data.rates, data.form.operation, data.file.durationSeconds, params);
	});
	const billedFor = $derived(
		billedSeconds(
			data.form.operation,
			data.file.durationSeconds,
			data.form.operation === 'preview' && Number.isFinite(Number(current.duration_seconds))
				? { duration_seconds: Number(current.duration_seconds) }
				: null
		)
	);
	const tooExpensive = $derived(balance !== null && price !== null && price.held > balance);

	function trackSettings(event: Event) {
		const next: Record<string, string> = {};
		for (const [key, value] of new FormData(event.currentTarget as HTMLFormElement)) {
			if (key.startsWith('p_') && typeof value === 'string') next[key.slice(2)] = value;
		}
		live = next;
	}

	// The run form posts back to this page with the choice in the URL, so the choice survives it.
	const runAction = $derived(
		`?/run&file=${encodeURIComponent(data.file.id)}&operation=${encodeURIComponent(data.form.operation)}`
	);

	// Choosing a file or an operation reloads the page with it in the URL (a plain GET form, so it
	// works without JavaScript; the button below is for that case).
	function submitChoice(event: Event) {
		(event.currentTarget as HTMLInputElement).form?.requestSubmit();
	}
</script>

<svelte:head>
	<title>Studio · AudioKit console</title>
</svelte:head>

<PageHeader
	title="Studio"
	kicker="Run a job"
	description="Choose a file and an operation, check the price in credits, then run it. Every operation in the API is here."
	meta="Sample files for now · uploads come next"
/>

<form method="GET" class="mb-7 grid grid-cols-2 gap-6 max-stack:grid-cols-1" aria-label="Choose">
	<fieldset class={section}>
		<legend class={sectionTitle}>1. File</legend>
		<p class={muted}>Sample files, until you can upload your own.</p>
		<ul class="flex flex-col gap-2">
			{#each data.files as file (file.id)}
				<li>
					<label
						class="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-border px-3.5 py-2 has-[:checked]:border-accent has-[:checked]:bg-surface"
					>
						<input
							type="radio"
							name="file"
							value={file.id}
							checked={file.id === data.file.id}
							onchange={submitChoice}
							class="accent-[var(--accent)]"
						/>
						<span class="font-mono text-[14px]">{file.name}</span>
						<span class="{faint} ml-auto">{formatDuration(file.durationSeconds)}</span>
					</label>
				</li>
			{/each}
		</ul>
	</fieldset>

	<fieldset class={section}>
		<legend class={sectionTitle}>2. Operation</legend>
		<p class={muted}>
			Price for {data.file.name}, {formatDuration(data.file.durationSeconds)}.
		</p>
		<ul class="flex flex-col gap-2">
			{#each data.operations as op (op.operation)}
				<li>
					<label
						class="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-border px-3.5 py-2 has-[:checked]:border-accent has-[:checked]:bg-surface"
					>
						<input
							type="radio"
							name="operation"
							value={op.operation}
							checked={op.operation === data.form.operation}
							onchange={submitChoice}
							class="mt-1 accent-[var(--accent)]"
						/>
						<span class="min-w-0">
							<span class="font-mono text-[14px] font-bold">{op.operation}</span>
							<span class="{faint} block">{op.summary}</span>
						</span>
						<span class="ml-auto text-[14px] whitespace-nowrap">
							{op.price ? credits(op.price.credits) : 'No price yet'}
						</span>
					</label>
				</li>
			{/each}
		</ul>
	</fieldset>

	<div class="col-span-full">
		<Button type="submit">Show settings</Button>
	</div>
</form>

<Panel as="section" label="Run {data.form.operation}" labelId="run-heading">
	<form
		method="POST"
		action={runAction}
		class="{formStack} p-5 max-stack:p-4"
		oninput={trackSettings}
		onchange={trackSettings}
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<input type="hidden" name="file" value={data.file.id} />
		<input type="hidden" name="operation" value={data.form.operation} />

		<p class={muted}>
			<strong class="text-foreground">{data.form.operation}</strong>: {data.form.summary}
		</p>

		{#if data.form.fields.length === 0}
			<p class={muted}>This operation has no settings.</p>
		{/if}

		{#each data.form.fields as field (field.name)}
			{@const id = `p_${field.name}`}
			{@const error = fieldErrors[field.name]}
			{@const hint = field.default === null ? null : `Default ${field.default}`}
			{#if field.kind === 'boolean'}
				<Field.Field orientation="horizontal" class="items-start">
					<Checkbox
						{id}
						name={id}
						value="true"
						checked={values[field.name] === 'true' || values[field.name] === 'on'}
						class="mt-0.5"
					/>
					<div class="flex flex-col gap-0.5">
						<Field.Label for={id} class="font-mono font-bold text-soft">{field.name}</Field.Label>
						{#if field.description}<Field.Description>{field.description}</Field.Description>{/if}
					</div>
				</Field.Field>
			{:else}
				<Field.Field data-invalid={error ? 'true' : undefined}>
					<Field.Label for={id} class="font-mono">
						{field.name}{field.required ? ' (required)' : ''}
					</Field.Label>
					{#if field.kind === 'enum'}
						<NativeSelect {id} name={id} required={field.required} value={values[field.name] ?? ''}>
							{#if !field.required}
								<NativeSelectOption value="">
									{hint ?? 'Default'}
								</NativeSelectOption>
							{:else}
								<NativeSelectOption value="" disabled>Choose…</NativeSelectOption>
							{/if}
							{#each field.options as option (option)}
								<NativeSelectOption value={String(option)}>{option}</NativeSelectOption>
							{/each}
						</NativeSelect>
					{:else if field.kind === 'integer' || field.kind === 'number'}
						<Input
							{id}
							name={id}
							type="number"
							inputmode="decimal"
							step={field.kind === 'integer' ? '1' : 'any'}
							min={field.min ?? undefined}
							max={field.max ?? undefined}
							required={field.required}
							placeholder={field.default === null ? undefined : String(field.default)}
							value={values[field.name] ?? ''}
							aria-invalid={error ? 'true' : undefined}
							aria-describedby="{id}-hint"
						/>
					{:else}
						<Input
							{id}
							name={id}
							type="text"
							required={field.required}
							value={values[field.name] ?? ''}
							aria-invalid={error ? 'true' : undefined}
							aria-describedby="{id}-hint"
						/>
					{/if}
					<Field.Description id="{id}-hint">
						{field.description ?? ''}
						{#if field.min !== null || field.max !== null}
							{field.description ? ' ' : ''}Range {field.min ?? '…'} to {field.max ?? '…'}.
						{/if}
						{#if hint && field.kind !== 'enum'}{' '}{hint}.{/if}
					</Field.Description>
					{#if error}<Field.Error>{error}</Field.Error>{/if}
				</Field.Field>
			{/if}
		{/each}

		{#if data.form.outputs.length > 0}
			<p class={faint}>
				Writes {data.form.outputs.join(', ')}. This version shows mock metadata and does not store
				downloadable files.
			</p>
		{/if}

		<div class="border-t border-border pt-4" aria-live="polite">
			{#if price}
				<p class="text-[15px]">
					<strong>Price: {credits(price.credits)}</strong>
					for {data.file.name} ({formatDuration(
						data.file.durationSeconds
					)}){#if billedFor !== data.file.durationSeconds}, charged on the {formatDuration(
							billedFor
						)} result{/if}.
				</p>
				<p class={faint}>
					{price.rate}.
					{#if price.metered}
						{credits(price.held)} is held when the job starts; you are charged for the audio's length
						when it finishes.
						{#if data.form.operation === 'preview'}Without JavaScript this price follows the
							settings as last loaded, so it can differ from the charge until you reload the page
							with new settings.{/if}
					{/if}
					{#if !data.ratesFromBilling}Rates shown are the published ones.{/if}
					{#if balance !== null}Your balance: {credits(balance)}.{/if}
				</p>
			{:else}
				<p class="text-[15px]"><strong>No price yet.</strong></p>
				<p class={faint}>
					This operation has no credit rate, so it cannot be run from here.
					{#if balance !== null}Your balance: {credits(balance)}.{/if}
				</p>
			{/if}
		</div>

		{#if tooExpensive}
			<Alert tone="warn" role="alert">
				Your balance does not cover this job. Free credits renew each calendar month (UTC).
			</Alert>
		{/if}
		{#if runError}<Alert tone="warn" role="alert">{runError}</Alert>{/if}

		<div>
			<Button type="submit" variant="primary" disabled={tooExpensive || price === null}>
				Run {data.form.operation}{price ? ` for ${credits(price.credits)}` : ''}
			</Button>
		</div>
	</form>
</Panel>

{#if run}
	<section class="{section} mt-7" aria-labelledby="result-heading">
		<h2 id="result-heading" class={sectionTitle}>Result</h2>
		<p class={muted}>
			<StatusBadge status={run.status} />
			{run.operation} on {run.file}: {credits(run.credits)} charged. Job
			<span class="font-mono">{run.jobId}</span>.
		</p>
		{#if run.mock}
			<p class={faint}>The mock made up this result. The real API returns its own numbers.</p>
		{/if}
		<ResultView operation={run.operation} result={run.result} fileName={run.file} />
		<h3 class={sectionTitle}>Raw result</h3>
		<Panel label="Raw result" code>
			<CodeBlock label="Raw result" value={JSON.stringify(run.result, null, 2)} />
		</Panel>
		<Panel label="Request sent" code>
			<CodeBlock label="Request sent" value={JSON.stringify(run.request, null, 2)} />
		</Panel>
	</section>
{/if}
