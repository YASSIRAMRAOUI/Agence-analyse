/** Result of a form submitted to a server action (see src/lib/form-action.ts). */
export interface FormState {
  ok: boolean;
  /** Toast shown after the submission. */
  message: string | null;
  /** Error per field name. */
  errors: Record<string, string>;
}

export const INITIAL_FORM_STATE: FormState = { ok: false, message: null, errors: {} };

/** Signature of a form action used with `useActionState`. */
export type FormAction = (previous: FormState, formData: FormData) => Promise<FormState>;

/**
 * A request the user can fix (duplicate name, record still in use…). Thrown
 * by services, shown as is; `field` attaches the message to a form field.
 */
export class UserError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "UserError";
  }
}
