import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { homeFor } from '../auth/routes';
import { Alert, Button, TextField } from '../components/ui';
import { useT } from '../i18n';
import { errorMessage } from '../lib/errors';
import { AuthShell } from './AuthShell';

export function LoginPage() {
  const t = useT();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(identifier.trim(), password);
      const from = (location.state as { from?: string } | null)?.from;
      // Solo se vuelve a la ruta pedida si corresponde al área del rol.
      const home = homeFor(user.role);
      navigate(from?.startsWith(home) ? from : home, { replace: true });
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell title={t('auth.loginTitle')}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {error && <Alert>{error}</Alert>}
        <TextField
          label={t('auth.identifier')}
          hint={t('auth.identifierHint')}
          name="identifier"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <TextField
          label={t('auth.password')}
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label className="flex items-center gap-2 text-base">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={showPassword}
            onChange={(e) => setShowPassword(e.target.checked)}
          />
          {t('auth.showPassword')}
        </label>
        <Button type="submit" disabled={submitting || !identifier || !password}>
          {submitting ? t('auth.submittingLogin') : t('auth.submitLogin')}
        </Button>
        <p className="text-center text-lg">
          {t('auth.noAccount')}{' '}
          <Link to="/registro" className="font-semibold text-agua-700 underline">
            {t('auth.createAccount')}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
