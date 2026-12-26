import { useCallback, useState } from 'react';
import { sfx } from '../utils/soundEngine.js';

/** Human message for a field that fails its HTML5 constraints (the Constraint Validation API). */
function nativeMessage(el) {
  const v = el.validity;
  if (v.valueMissing) return 'Required';
  if (v.typeMismatch) return el.type === 'email' ? 'Enter a valid email address' : 'Enter a valid value';
  if (v.tooShort) return `At least ${el.minLength} characters`;
  if (v.tooLong) return `At most ${el.maxLength} characters`;
  if (v.patternMismatch) return el.dataset.patternMessage ?? 'Check the format';
  if (v.badInput) return 'Enter a number';
  if (v.rangeUnderflow) return `Must be at least ${el.min}`;
  if (v.rangeOverflow) return el.type === 'date' ? 'Cannot be in the future' : `Must be at most ${el.max}`;
  if (v.stepMismatch) return el.step === '1' ? 'Must be a whole number' : `Use steps of ${el.step}`;
  return el.validationMessage;
}

/** A rejected submit: the error thud, and focus on the first bad field. */
const rejectAt = (form, name) => {
  sfx('error');
  const el = form?.elements.namedItem(name);
  (el instanceof HTMLElement ? el : el?.[0])?.focus?.();
};

/**
 * CONSTRAINTS R1. Native constraints first, then the shared rules from shared/validation.js.
 * Errors show on blur and on submit, never per keystroke; a failed submit focuses the first bad field.
 * @param {(form: HTMLFormElement) => Record<string, string> | null | undefined} [customRules]
 */
export function useFormValidation(customRules) {
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));

  const collect = useCallback(
    (form) => {
      const next = {};
      for (const el of form.elements) {
        if (el.name && el.willValidate && !el.validity.valid) next[el.name] ??= nativeMessage(el);
      }
      for (const [field, message] of Object.entries(customRules?.(form) ?? {})) next[field] ??= message;
      return next;
    },
    [customRules],
  );

  /** Attach to the <form>: React's onBlur bubbles from every field. */
  const onBlur = useCallback(
    (e) => {
      const name = e.target.name;
      if (!name) return;
      const message = collect(e.currentTarget)[name];
      setErrors((prev) => {
        const next = { ...prev };
        if (message) next[name] = message;
        else delete next[name];
        return next;
      });
    },
    [collect],
  );

  /** Attach to the <form> too: a typed or pasted value that is now valid clears its own error at once; new errors still wait for blur. */
  const onInput = useCallback(
    (e) => {
      const { name } = e.target;
      if (!name || collect(e.currentTarget)[name]) return;
      setErrors((prev) => {
        if (!prev[name]) return prev;
        const { [name]: _fixed, ...rest } = prev;
        return rest;
      });
    },
    [collect],
  );

  /** Runs every rule; returns true when the form may be sent. */
  const validateAll = useCallback(
    (form) => {
      const next = collect(form);
      setErrors(next);
      const first = Object.keys(next)[0];
      if (first) rejectAt(form, first);
      return !first;
    },
    [collect],
  );

  /** Maps a 422/409 `details.fields` straight back onto the same fields. */
  const showServerErrors = useCallback((fields, form) => {
    setErrors(fields);
    const first = Object.keys(fields)[0];
    if (first) rejectAt(form, first);
  }, []);

  /** Spread onto an input: wires its error text and invalid state for assistive tech. */
  const fieldProps = (name) => ({
    name,
    id: name,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });

  return { errors, onBlur, onInput, validateAll, showServerErrors, fieldProps, clearErrors: () => setErrors({}) };
}
