import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import type { SectorOption } from '@aquagest/shared';
import { useAuth } from '../auth/AuthProvider';
import { homeFor } from '../auth/routes';
import { Alert, Button, SelectField, TextField } from '../components/ui';
import { useT } from '../i18n';
import { apiFetch } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { AuthShell } from './AuthShell';
import {
  emptyRegisterForm,
  validateRegister,
  type RegisterErrors,
  type RegisterField,
} from './registerSchema';

export function RegisterPage() {
  const t = useT();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyRegisterForm);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sectors = useQuery({
    queryKey: ['sectors', 'options'],
    queryFn: () => apiFetch<SectorOption[]>('/sectors/options'),
    staleTime: 10 * 60_000,
  });

  const update = (field: RegisterField, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const fieldProps = (field: Exclude<RegisterField, 'acceptPrivacyPolicy'>) => ({
    name: field,
    value: form[field],
    error: errors[field] ? t(errors[field]) : undefined,
    onChange: (e: { target: { value: string } }) => update(field, e.target.value),
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setServerError(null);
    const { data, errors: validationErrors } = validateRegister(form);
    if (!data) {
      setErrors(validationErrors);
      // Lleva el foco al primer campo con error para lectores de pantalla.
      const first = Object.keys(validationErrors)[0];
      document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const user = await register(data);
      navigate(homeFor(user.role), { replace: true });
    } catch (err) {
      setServerError(errorMessage(err, t));
      window.scrollTo({ top: 0 });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell title={t('auth.registerTitle')} intro={t('auth.registerIntro')}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {serverError && <Alert>{serverError}</Alert>}
        <TextField
          label={t('auth.dni')}
          inputMode="numeric"
          maxLength={8}
          autoComplete="off"
          {...fieldProps('dni')}
        />
        <TextField
          label={t('auth.firstName')}
          autoComplete="given-name"
          {...fieldProps('firstName')}
        />
        <TextField
          label={t('auth.lastName')}
          autoComplete="family-name"
          {...fieldProps('lastName')}
        />
        <TextField
          label={t('auth.phone')}
          hint={t('auth.phoneHint')}
          type="tel"
          inputMode="numeric"
          maxLength={9}
          autoComplete="tel-national"
          {...fieldProps('phone')}
        />
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          {...fieldProps('email')}
        />
        <TextField
          label={t('auth.password')}
          hint={t('auth.passwordHint')}
          type="password"
          autoComplete="new-password"
          {...fieldProps('password')}
        />
        <TextField
          label={t('auth.confirmPassword')}
          type="password"
          autoComplete="new-password"
          {...fieldProps('confirmPassword')}
        />
        <SelectField
          label={t('auth.sector')}
          hint={t('auth.sectorHint')}
          optionalLabel={t('common.optional')}
          {...fieldProps('sectorId')}
        >
          <option value="">{t('auth.sectorPlaceholder')}</option>
          {sectors.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label={t('auth.supplyNumber')}
          hint={t('auth.supplyHint')}
          optionalLabel={t('common.optional')}
          inputMode="numeric"
          maxLength={12}
          {...fieldProps('supplyNumber')}
        />

        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-3 text-lg">
            <input
              type="checkbox"
              name="acceptPrivacyPolicy"
              className="mt-1 h-6 w-6 shrink-0"
              checked={form.acceptPrivacyPolicy}
              aria-invalid={errors.acceptPrivacyPolicy ? true : undefined}
              aria-describedby={errors.acceptPrivacyPolicy ? 'privacy-error' : undefined}
              onChange={(e) => update('acceptPrivacyPolicy', e.target.checked)}
            />
            <span>
              {t('auth.acceptPrivacy')}{' '}
              <Link
                to="/privacidad"
                target="_blank"
                className="font-semibold text-agua-700 underline"
              >
                {t('auth.privacyPolicy')}
              </Link>
            </span>
          </label>
          {errors.acceptPrivacyPolicy && (
            <p id="privacy-error" className="text-base font-semibold text-red-700">
              {t(errors.acceptPrivacyPolicy)}
            </p>
          )}
        </div>

        <Button type="submit" disabled={submitting}>
          {submitting ? t('auth.submittingRegister') : t('auth.submitRegister')}
        </Button>
        <p className="text-center text-lg">
          {t('auth.haveAccount')}{' '}
          <Link to="/login" className="font-semibold text-agua-700 underline">
            {t('auth.goLogin')}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
