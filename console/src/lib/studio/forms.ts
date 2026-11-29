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
};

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
	const rules: Schema[] = (request.allOf ?? []).filter((rule: Schema) =>
		ruleCovers(rule, operation)
	);

	let params: Schema | null = null;
	let paramsRequired = false;
	let outputs: string[] = [];
	for (const rule of rules) {
		const then = rule.then ?? {};
		if (then.properties?.params) {
			params = paramsSchemaOf(doc, then.properties.params) ?? params;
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

	return { operation, summary, fields, paramsRequired, outputs };
}

/** A form for every operation in the contract, in the contract's order. */
export function buildOperationForms(doc: OpenApiDoc): OperationForm[] {
	return contractOperations(doc).map((operation) => buildOperationForm(doc, operation));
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
	if (Object.keys(params).length === 0 && !form.paramsRequired) return { ok: true, params: null };
	return { ok: true, params };
}
