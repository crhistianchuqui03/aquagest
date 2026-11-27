import { useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ROLE_NAMES,
  STAFF_ROLES,
  type Paginated,
  type RoleName,
  type UserSummary,
} from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import { Alert, Button, SelectField, TextField } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';

const PAGE_SIZE = 20;

/** Gestión de usuarios (solo ADMIN): listado, alta de personal, rol y estado. */
export function UsersPage() {
  const t = useT();
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [role, setRole] = useState<RoleName | ''>('');
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (appliedSearch) params.set('search', appliedSearch);
  if (role) params.set('role', role);

  const users = useQuery({
    queryKey: ['users', page, appliedSearch, role],
    queryFn: () => apiFetch<Paginated<UserSummary>>(`/users?${params.toString()}`),
    placeholderData: keepPreviousData,
  });

  const updateUser = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { role?: RoleName; isActive?: boolean } }) =>
      apiFetch<UserSummary>(`/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: t('users.updated') });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error) => setFeedback({ kind: 'error', text: errorMessage(error, t) }),
  });

  const totalPages = Math.max(1, Math.ceil((users.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('users.title')}</h1>
        <Button variant="secondary" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? t('common.cancel') : t('users.newUser')}
        </Button>
      </div>

      {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}

      {showCreate && (
        <CreateStaffForm
          onCreated={() => {
            setShowCreate(false);
            setFeedback({ kind: 'success', text: t('users.created') });
            void queryClient.invalidateQueries({ queryKey: ['users'] });
          }}
        />
      )}

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setAppliedSearch(search.trim());
        }}
      >
        <div className="min-w-64 flex-1">
          <TextField
            label={t('common.search')}
            placeholder={t('users.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-56">
          <SelectField
            label={t('users.role')}
            value={role}
            onChange={(e) => {
              setPage(1);
              setRole(e.target.value as RoleName | '');
            }}
          >
            <option value="">{t('users.allRoles')}</option>
            {ROLE_NAMES.map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <Button type="submit">{t('common.search')}</Button>
      </form>

      {users.isError && <Alert>{errorMessage(users.error, t)}</Alert>}

      <div className="overflow-x-auto rounded-lg border-2 border-slate-200">
        <table className="w-full text-left text-base">
          <caption className="sr-only">{t('users.title')}</caption>
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">{t('users.name')}</th>
              <th className="p-3">{t('auth.dni')}</th>
              <th className="p-3">{t('auth.email')}</th>
              <th className="p-3">{t('users.role')}</th>
              <th className="p-3">{t('users.status')}</th>
              <th className="p-3">{t('users.lastLogin')}</th>
            </tr>
          </thead>
          <tbody>
            {users.data?.items.map((u) => {
              const isMe = u.id === me?.id;
              return (
                <tr key={u.id} className="border-t border-slate-200">
                  <td className="p-3 font-semibold">
                    {u.lastName}, {u.firstName}
                  </td>
                  <td className="p-3">{u.dni}</td>
                  <td className="p-3">{u.email}</td>
                  <td className="p-3">
                    <label className="sr-only" htmlFor={`role-${u.id}`}>
                      {t('users.role')}
                    </label>
                    <select
                      id={`role-${u.id}`}
                      className="rounded border-2 border-slate-400 p-1"
                      value={u.role}
                      disabled={isMe || updateUser.isPending}
                      onChange={(e) =>
                        updateUser.mutate({ id: u.id, body: { role: e.target.value as RoleName } })
                      }
                    >
                      {ROLE_NAMES.map((r) => (
                        <option key={r} value={r}>
                          {t(`roles.${r}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3">
                    <span className={u.isActive ? 'text-green-800' : 'text-red-800'}>
                      {u.isActive ? t('users.active') : t('users.inactive')}
                    </span>{' '}
                    {!isMe && (
                      <button
                        type="button"
                        className="ml-2 font-semibold text-agua-700 underline disabled:opacity-50"
                        disabled={updateUser.isPending}
                        onClick={() =>
                          updateUser.mutate({ id: u.id, body: { isActive: !u.isActive } })
                        }
                      >
                        {u.isActive ? t('users.deactivate') : t('users.activate')}
                      </button>
                    )}
                  </td>
                  <td className="p-3">
                    {u.lastLoginAt
                      ? new Date(u.lastLoginAt).toLocaleString('es-PE')
                      : t('users.never')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {users.data?.items.length === 0 && <p className="p-4">{t('users.empty')}</p>}
      </div>

      <div className="flex items-center justify-between">
        <span>{t('users.total', { total: users.data?.total ?? 0 })}</span>
        <div className="flex items-center gap-3">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t('common.previous')}
          </Button>
          <span>{t('common.pageOf', { page, pages: totalPages })}</span>
          <Button
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('common.next')}
          </Button>
        </div>
      </div>
    </div>
  );
}

const emptyStaff = {
  dni: '',
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  password: '',
  role: 'OPERADOR',
};

function CreateStaffForm({ onCreated }: { onCreated: () => void }) {
  const t = useT();
  const [form, setForm] = useState(emptyStaff);
  const create = useMutation({
    mutationFn: () => apiFetch<UserSummary>('/users', { method: 'POST', body: form }),
    onSuccess: () => {
      setForm(emptyStaff);
      onCreated();
    },
  });
  const set = (field: keyof typeof emptyStaff) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  return (
    <form
      className="grid gap-4 rounded-xl border-2 border-agua-600 p-4 md:grid-cols-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <h2 className="text-xl font-semibold md:col-span-2">{t('users.newUser')}</h2>
      {create.isError && (
        <div className="md:col-span-2">
          <Alert>{errorMessage(create.error, t)}</Alert>
        </div>
      )}
      <TextField
        label={t('auth.dni')}
        required
        maxLength={8}
        value={form.dni}
        onChange={set('dni')}
      />
      <TextField
        label={t('auth.email')}
        required
        type="email"
        value={form.email}
        onChange={set('email')}
      />
      <TextField
        label={t('auth.firstName')}
        required
        value={form.firstName}
        onChange={set('firstName')}
      />
      <TextField
        label={t('auth.lastName')}
        required
        value={form.lastName}
        onChange={set('lastName')}
      />
      <TextField
        label={t('auth.phone')}
        required
        maxLength={9}
        value={form.phone}
        onChange={set('phone')}
      />
      <SelectField label={t('users.role')} value={form.role} onChange={set('role')}>
        {STAFF_ROLES.map((r) => (
          <option key={r} value={r}>
            {t(`roles.${r}`)}
          </option>
        ))}
      </SelectField>
      <TextField
        label={t('users.tempPassword')}
        hint={t('auth.passwordHint')}
        required
        type="password"
        autoComplete="new-password"
        value={form.password}
        onChange={set('password')}
      />
      <div className="flex items-end">
        <Button type="submit" disabled={create.isPending}>
          {t('users.create')}
        </Button>
      </div>
    </form>
  );
}
