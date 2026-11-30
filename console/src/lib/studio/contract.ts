/**
 * The API contract as the Studio reads it: `contract/openapi.yaml`, inlined at build time (it is
 * the repo's copy, which `npm run contract:check` keeps current), parsed once, and turned into one
 * form per operation. Server only: the pages get the forms as data.
 */
import YAML from 'yaml';
import contractText from '../../../../contract/openapi.yaml?raw';
import { buildOperationForms, type OpenApiDoc } from './forms';

export const contractDoc = YAML.parse(contractText) as OpenApiDoc;

export const operationForms = buildOperationForms(contractDoc);
