import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';

/** Une clases condicionales. */
export const cx = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(' ');

const inputClass =
  'w-full rounded-lg border-2 border-slate-500 bg-white px-3 py-3 text-lg text-slate-900 placeholder:text-slate-500 aria-[invalid=true]:border-red-700';

interface FieldShellProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optionalLabel?: string;
  children: ReactNode;
}

function FieldShell({ id, label, hint, error, optionalLabel, children }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold text-slate-900">
        {label}
        {optionalLabel && <span className="font-normal text-slate-600"> ({optionalLabel})</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-base text-slate-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-base font-semibold text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, hint?: string, error?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  optionalLabel?: string;
};

export function TextField({
  label,
  hint,
  error,
  optionalLabel,
  id,
  className,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} optionalLabel={optionalLabel}>
      <input
        id={fieldId}
        className={cx(inputClass, className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        {...props}
      />
    </FieldShell>
  );
}

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  error?: string;
  optionalLabel?: string;
  children: ReactNode;
};

export function SelectField({
  label,
  hint,
  error,
  optionalLabel,
  id,
  children,
  ...props
}: SelectFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} optionalLabel={optionalLabel}>
      <select
        id={fieldId}
        className={inputClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger';
};

export function Button({ variant = 'primary', className, ...props }: ButtonProps) {
  return (
    <button
      className={cx(
        'rounded-lg px-5 py-3 text-lg font-semibold disabled:cursor-not-allowed disabled:opacity-60',
        variant === 'primary' && 'bg-agua-700 text-white hover:bg-agua-900',
        variant === 'secondary' &&
          'border-2 border-agua-700 bg-white text-agua-900 hover:bg-agua-50',
        variant === 'danger' && 'border-2 border-red-700 bg-white text-red-800 hover:bg-red-50',
        className,
      )}
      {...props}
    />
  );
}

export function Alert({
  kind = 'error',
  children,
}: {
  kind?: 'error' | 'success';
  children: ReactNode;
}) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={cx(
        'rounded-lg border-2 p-4 text-lg font-semibold',
        kind === 'error'
          ? 'border-red-700 bg-red-50 text-red-900'
          : 'border-green-700 bg-green-50 text-green-900',
      )}
    >
      {children}
    </div>
  );
}
