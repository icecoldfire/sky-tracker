// The sentence that tells the user what went wrong.

import type { AstroInputReason } from '../astro/service';
import type { LookupFailure, Problem } from '../model/problem';
import type { Translator } from './translate';

type Translate = Translator['t'];

function lookupFailureText(failure: LookupFailure, t: Translate): string {
  if (failure.code === 'http') return t('errors.lookup_failed.http', { status: String(failure.status) });
  return t(`errors.lookup_failed.${failure.code}`);
}

function inputReasonText(reason: AstroInputReason, t: Translate): string {
  switch (reason.code) {
    case 'number_range':
      return t(`errors.calculation_input.number_range.${reason.field}`, { min: reason.min, max: reason.max });
    case 'year_range':
      // As text: a year is written without a thousands separator.
      return t('errors.calculation_input.year_range', { min: String(reason.min), max: String(reason.max) });
    case 'step_range':
      return t('errors.calculation_input.step_range', { min: reason.min, max: reason.max });
    case 'unknown_body':
    case 'no_coordinates':
      return t(`errors.calculation_input.${reason.code}`, { id: reason.id });
    case 'elevation_not_finite':
    case 'bad_timestamp':
      return t(`errors.calculation_input.${reason.code}`);
  }
}

export function problemText(problem: Problem, t: Translate): string {
  switch (problem.code) {
    case 'object_name_length':
    case 'object_description_length':
    case 'lookup_name_length':
      return t(`errors.${problem.code}`, { max: problem.max });
    case 'entry_repeats':
      return t('errors.entry_repeats', { earlier: problem.earlier });
    case 'description_too_long':
      return t('errors.description_too_long', { max: problem.max, length: problem.count });
    case 'degrees_required':
    case 'degrees_not_number':
      return t(`errors.${problem.code}.${problem.field}`);
    case 'degrees_range':
      return t(`errors.degrees_range.${problem.field}`, { min: problem.min, max: problem.max });
    case 'site_elevation_range':
      return t('errors.site_elevation_range', { min: problem.min, max: problem.max });
    case 'object_not_found':
      return t('errors.object_not_found', { id: problem.id });
    case 'file_version':
      return problem.found === null
        ? t('errors.file_no_version', { supported: problem.supported })
        : t('errors.file_version', { found: problem.found, supported: problem.supported });
    case 'file_too_large':
      return t('errors.file_too_large', { maxMegabytes: problem.maxMegabytes });
    case 'lookup_failed':
      return lookupFailureText(problem.failure, t);
    case 'calculation_input':
      return inputReasonText(problem.reason, t);
    case 'calculation_failed':
      return t('errors.calculation_failed', { detail: problem.detail });
    case 'stored_shape':
      return t('errors.stored_shape', { path: problem.path });
    case 'stored_not_custom':
    case 'stored_no_coordinates':
    case 'stored_twice':
      return t(`errors.${problem.code}`, { id: problem.id });
    case 'stored_id_mismatch':
      return t('errors.stored_id_mismatch', { id: problem.id, name: problem.name });
    case 'stored_invalid':
      return t('errors.stored_invalid', { id: problem.id, reason: problemText(problem.problem, t) });
    case 'storage_refused':
    case 'engine_failed':
    case 'unexpected':
      return problem.detail === null
        ? t(`errors.${problem.code}`)
        : t(`errors.${problem.code}_detail`, { detail: problem.detail });
    default:
      return t(`errors.${problem.code}`);
  }
}
