/**
 * The Studio's operation forms, generated from the API contract (AudioKit 0093): the list of
 * operations, each one's settings, which settings are required and which outputs it writes all
 * come from `contract/openapi.yaml`, so a form cannot drift from the API. Nothing here is
 * written per operation. A new operation in the contract gets a form with no change to this
 * file; `tests/studio-forms.test.ts` fails when the contract and the forms disagree.
 *
 * Pure: it reads a parsed OpenAPI document and has no Svelte or server imports.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Schema = any;
export type OpenApiDoc = { components: { schemas: Record<string, Schema> } };

export type FieldKind = 'integer' | 'number' | 'boolean' | 'enum' | 'string';

/** One setting of an operation: a control in the form. */
export type FormField = {
	name: string;
	kind: FieldKind;
	required: boolean;
	description: string | null;
	default: string | number | boolean | null;
	min: number | null;
	max: number | null;
	/** The allowed values of an `enum` (or an integer enum, which is also an `enum` here). */
	options: (string | number)[];
};

export type OperationForm = {
	operation: string;
	/** The first line of the contract's description of the operation. */
	summary: string;
	fields: FormField[];
	/** The contract requires `params` for this operation (it is an object, not null). */
	paramsRequired: boolean;
	/** The outputs the operation writes, in the contract's order. */
	outputs: string[];
	/**
	 * The conditional rules of the params schema (`if`/`then`/`else`, e.g. MP3 tops out at
	 * 48000 Hz and `bit_depth` is for WAV and FLAC only), kept so combined settings can be checked.
	 */
	rules: ConditionalRule[];
};

/** One JSON Schema `if`/`then`/`else` of a params schema, as the contract writes it. */
export type ConditionalRule = { if?: Schema; then?: Schema; else?: Schema };

/** Follow `$ref`s and merge `allOf`, so a property reads as one schema. */
export function resolve(doc: OpenApiDoc, schema: Schema): Schema {
	if (!schema || typeof schema !== 'object') return {};
	if (typeof schema.$ref === 'string') {
		const name = schema.$ref.replace('#/components/schemas/', '');
		const target = doc.components.schemas[name];
		if (!target) throw new Error(`The contract has no schema ${name}`);
		const { $ref: _ref, ...siblings } = schema;
		return { ...resolve(doc, target), ...siblings };
	}
	if (Array.isArray(schema.allOf)) {
		const { allOf, ...rest } = schema;
		return allOf.reduce((merged: Schema, part: Schema) => ({ ...merged, ...resolve(doc, part) }), {
			...rest
		});
	}
	return schema;
}

function ruleCovers(rule: Schema, operation: string): boolean {
	const match = rule?.if?.properties?.operation;
	if (!match) return false;
	return match.const === operation || (Array.isArray(match.enum) && match.enum.includes(operation));
}

/** The `params` schema a rule applies, whether it is `{ $ref }` or `anyOf: [null, { $ref }]`. */
function paramsSchemaOf(doc: OpenApiDoc, params: Schema): Schema | null {
	if (!params) return null;
	if (Array.isArray(params.anyOf)) {
		const real = params.anyOf.find((part: Schema) => part.type !== 'null');
		return real ? resolve(doc, real) : null;
	}
	return resolve(doc, params);
}

/**
 * The conditional rules of a params schema. `resolve` merges `allOf` and would keep only the last
 * rule, so they are read from the schema itself: its own `if`/`then`/`else` and each `allOf` entry's.
 */
function conditionalRulesOf(doc: OpenApiDoc, params: Schema): ConditionalRule[] {
	const ref = Array.isArray(params?.anyOf)
		? params.anyOf.find((part: Schema) => part.type !== 'null')
		: params;
	if (!ref) return [];
	const target =
		typeof ref.$ref === 'string'
			? doc.components.schemas[ref.$ref.replace('#/components/schemas/', '')]
			: ref;
	if (!target) return [];
	const found: ConditionalRule[] = [];
	if (target.if) found.push({ if: target.if, then: target.then, else: target.else });
	for (const part of target.allOf ?? []) {
		if (part.if) found.push({ if: part.if, then: part.then, else: part.else });
	}
	return found;
}

function fieldKind(schema: Schema): FieldKind {
	if (Array.isArray(schema.enum)) return 'enum';
	const type = Array.isArray(schema.type)
		? schema.type.find((t: string) => t !== 'null')
		: schema.type;
	if (type === 'integer' || type === 'number' || type === 'boolean') return type;
	return 'string';
}

function toField(doc: OpenApiDoc, name: string, raw: Schema, required: boolean): FormField {
	const schema = resolve(doc, raw);
	return {
		name,
		kind: fieldKind(schema),
		required,
		description: typeof schema.description === 'string' ? schema.description.trim() : null,
		default: schema.default ?? null,
		min: typeof schema.minimum === 'number' ? schema.minimum : null,
		max: typeof schema.maximum === 'number' ? schema.maximum : null,
		options: Array.isArray(schema.enum) ? schema.enum : []
	};
}

/** The operations the contract lists. */
export function contractOperations(doc: OpenApiDoc): string[] {
	const operations = resolve(doc, doc.components.schemas.Operation).enum;
	if (!Array.isArray(operations) || operations.length === 0) {
		throw new Error('The contract lists no operations');
	}
	return operations;
}

/** Every operation a `JobRequest` rule names, for the test that no rule is left without a form. */
export function operationsNamedByRules(doc: OpenApiDoc): string[] {
	const rules: Schema[] = doc.components.schemas.JobRequest.allOf ?? [];
	const names = new Set<string>();
	for (const rule of rules) {
		const match = rule?.if?.properties?.operation;
		if (match?.const) names.add(match.const);
		for (const name of match?.enum ?? []) names.add(name);
	}
	return [...names];
}

/** The form of one operation. */
export function buildOperationForm(doc: OpenApiDoc, operation: string): OperationForm {
	const request = doc.components.schemas.JobRequest;
	const matching: Schema[] = (request.allOf ?? []).filter((rule: Schema) =>
		ruleCovers(rule, operation)
	);

	let params: Schema | null = null;
	let rules: ConditionalRule[] = [];
	let paramsRequired = false;
	let outputs: string[] = [];
	for (const rule of matching) {
		const then = rule.then ?? {};
		if (then.properties?.params) {
			params = paramsSchemaOf(doc, then.properties.params) ?? params;
			rules = conditionalRulesOf(doc, then.properties.params);
		}
		if (Array.isArray(then.required) && then.required.includes('params')) paramsRequired = true;
		const wanted = then.properties?.outputs?.required;
		if (Array.isArray(wanted)) outputs = wanted;
	}

	const properties: Record<string, Schema> = params?.properties ?? {};
	const required: string[] = params?.required ?? [];
	const fields = Object.entries(properties).map(([name, raw]) =>
		toField(doc, name, raw, required.includes(name))
	);

	const description = String(resolve(doc, doc.components.schemas.Operation).description ?? '');
	const line = description.split('\n').find((l) => l.trim().startsWith(`- \`${operation}\``));
	const summary = line ? line.replace(/^\s*-\s*`[^`]+`:\s*/, '').trim() : operation;

	return { operation, summary, fields, paramsRequired, outputs, rules };
}

/** A form for every operation in the contract, in the contract's order. */
export function buildOperationForms(doc: OpenApiDoc): OperationForm[] {
	return contractOperations(doc).map((operation) => buildOperationForm(doc, operation));
}

/** Whether `value` satisfies a property schema's `const` or `enum`. */
function matches(schema: Schema, value: unknown): boolean {
	if ('const' in schema) return schema.const === value;
	if (Array.isArray(schema.enum)) return schema.enum.includes(value);
	return true;
}

/**
 * Check the combined settings against the schema's conditional rules. An unset setting counts as
 * its default when a rule's `if` looks at it, so `normalize` with no `format` is FLAC, as the API
 * treats it. Returns the settings each broken rule names, with a message.
 */
export function checkRules(
	form: OperationForm,
	params: Record<string, string | number | boolean>
): Record<string, string> {
	const errors: Record<string, string> = {};
	const effective: Record<string, unknown> = {};
	for (const field of form.fields) {
		if (field.default !== null) effective[field.name] = field.default;
	}
	Object.assign(effective, params);

	const holds = (condition: Schema | undefined): boolean => {
		if (!condition) return true;
		for (const [name, schema] of Object.entries<Schema>(condition.properties ?? {})) {
			if (!matches(schema, effective[name])) return false;
		}
		// `required` in an `if` looks at what was actually set, not at defaults.
		return (condition.required ?? []).every((name: string) => name in params);
	};

	for (const rule of form.rules) {
		const branch = holds(rule.if) ? rule.then : rule.else;
		if (!branch) continue;
		for (const name of branch.not?.required ?? []) {
			if (name in params) errors[name] = 'Not used with the chosen format.';
		}
		for (const [name, schema] of Object.entries<Schema>(branch.properties ?? {})) {
			const value = params[name];
			if (
				typeof value === 'number' &&
				typeof schema.maximum === 'number' &&
				value > schema.maximum
			) {
				errors[name] = `At most ${schema.maximum} with the chosen format.`;
			}
			if (
				typeof value === 'number' &&
				typeof schema.minimum === 'number' &&
				value < schema.minimum
			) {
				errors[name] = `At least ${schema.minimum} with the chosen format.`;
			}
		}
	}
	return errors;
}

export type FieldValues = Record<string, string | undefined>;

export type ParamsResult =
	| { ok: true; params: Record<string, string | number | boolean> | null }
	| { ok: false; errors: Record<string, string> };

/**
 * Read the submitted values of a form into the `params` object of the job request. A setting the
 * person left blank is left out, so the API's own default applies. The checks are the schema's own
 * (required, whole number, range, allowed values); the API repeats them.
 */
export function readParams(form: OperationForm, values: FieldValues): ParamsResult {
	const params: Record<string, string | number | boolean> = {};
	const errors: Record<string, string> = {};

	for (const field of form.fields) {
		const raw = (values[field.name] ?? '').trim();
		if (field.kind === 'boolean') {
			if (raw === 'true' || raw === 'on') params[field.name] = true;
			// An unchecked box is not sent: the API's default applies, and the default is false.
			continue;
		}
		if (raw === '') {
			if (field.required) errors[field.name] = 'Required.';
			continue;
		}
		if (field.kind === 'enum') {
			const match = field.options.find((option) => String(option) === raw);
			if (match === undefined) errors[field.name] = 'Choose one of the listed values.';
			else params[field.name] = match;
		} else if (field.kind === 'integer' || field.kind === 'number') {
			const value = Number(raw);
			if (!Number.isFinite(value)) errors[field.name] = 'Enter a number.';
			else if (field.kind === 'integer' && !Number.isInteger(value))
				errors[field.name] = 'Enter a whole number.';
			else if (field.min !== null && value < field.min)
				errors[field.name] = `At least ${field.min}.`;
			else if (field.max !== null && value > field.max)
				errors[field.name] = `At most ${field.max}.`;
			else params[field.name] = value;
		} else {
			params[field.name] = raw;
		}
	}

	if (Object.keys(errors).length > 0) return { ok: false, errors };
	const combined = checkRules(form, params);
	if (Object.keys(combined).length > 0) return { ok: false, errors: combined };
	// A rule's `if` on a setting that was left out is true for a contract validator (an absent
	// property satisfies `properties`), though the API applies the default. So when other settings
	// are sent, send the defaults those rules look at, and the params read the same either way.
	if (Object.keys(params).length > 0) {
		for (const rule of form.rules) {
			const looked: string[] = Object.keys(rule.if?.properties ?? {});
			const required: string[] = rule.if?.required ?? [];
			for (const name of looked) {
				const field = form.fields.find((candidate) => candidate.name === name);
				if (field && field.default !== null && !(name in params) && !required.includes(name)) {
					params[name] = field.default as string | number | boolean;
				}
			}
		}
	}
	if (Object.keys(params).length === 0 && !form.paramsRequired) return { ok: true, params: null };
	return { ok: true, params };
}
