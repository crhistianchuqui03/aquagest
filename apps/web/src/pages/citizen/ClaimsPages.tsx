import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  CLAIM_CATEGORIES,
  SUPPLY_NUMBER_REGEX,
  type ClaimCategory,
  type ClaimDetail,
  type ClaimSummary,
  type Paginated,
  type SupplySummary,
} from '@aquagest/shared';
import {
  ClaimStatusBadge,
  ClaimTimeline,
  DeadlineBox,
  DeadlineText,
} from '../../components/claims';
import { AuthorizedPhoto } from '../../components/incidents';
import { Alert, Button, SelectField, TextField, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { useClaim, useMySupplies } from '../../lib/claims';
import { errorMessage } from '../../lib/errors';
import { formatDateInline, formatDateTime } from '../../lib/format';
import { MAX_PHOTO_BYTES } from '../../lib/incidents';

const MAX_ATTACHMENTS = 2;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const linkButton = 'rounded-lg px-5 py-3 text-center text-lg font-semibold';

/** Lista de mis reclamos con su plazo. */
export function MyClaimsPage() {
  const t = useT();
  const list = useQuery({
    queryKey: ['claims', 'mine'],
    queryFn: () => apiFetch<Paginated<ClaimSummary>>('/claims/mine?pageSize=50'),
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-3xl font-bold">{t('claims.title')}</h1>
        <p className="mt-1 text-base text-slate-700">{t('claims.intro')}</p>
      </div>
      <Link to="/app/reclamos/nuevo" className={cx(linkButton, 'bg-agua-700 text-white')}>
        {t('claims.new')}
      </Link>
      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}
      {list.data?.items.length === 0 && <p className="text-lg">{t('claims.empty')}</p>}
      <ul className="flex flex-col gap-3">
        {list.data?.items.map((c) => (
          <li key={c.id}>
            <Link
              to={`/app/reclamos/${c.id}`}
              className="flex flex-col gap-1 rounded-xl border-2 border-slate-300 p-4 text-slate-900 no-underline"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-mono text-base font-bold text-agua-900">{c.code}</span>
                <ClaimStatusBadge status={c.status} />
              </span>
              <span className="text-lg font-bold">{c.subject}</span>
              <span className="text-base text-slate-700">
                {t(`claimCategories.${c.category}`)} · {formatDateTime(c.createdAt)}
              </span>
              <DeadlineText claim={c} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Formulario de nuevo reclamo. */
export function NewClaimPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const supplies = useMySupplies();
  const [category, setCategory] = useState<ClaimCategory>('FACTURACION');
  const [supplyId, setSupplyId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [newSupply, setNewSupply] = useState('');

  useEffect(() => {
    if (!supplyId && supplies.data?.[0]) setSupplyId(supplies.data[0].id);
  }, [supplies.data, supplyId]);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const linkSupply = useMutation({
    mutationFn: () =>
      apiFetch<SupplySummary[]>('/supplies/mine', {
        method: 'POST',
        body: { number: newSupply.trim() },
      }),
    onSuccess: (list) => {
      queryClient.setQueryData(['supplies', 'mine'], list);
      const added = list.find((s) => s.number === newSupply.trim());
      if (added) setSupplyId(added.id);
      setNewSupply('');
      setShowLink(false);
    },
  });

  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set('category', category);
      form.set('subject', subject.trim());
      form.set('description', description.trim());
      if (supplyId) form.set('supplyId', supplyId);
      files.forEach((f) => form.append('attachments', f));
      return apiFetch<ClaimDetail>('/claims', { method: 'POST', body: form });
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['claims'] }),
  });

  function addFiles(list: FileList | null) {
    setFileError(null);
    const next = [...files];
    for (const file of Array.from(list ?? [])) {
      if (next.length >= MAX_ATTACHMENTS) return setFileError(t('claims.tooManyAttachments'));
      if (!ACCEPTED.includes(file.type))
        return setFileError(t('report.photoWrongType', { name: file.name }));
      if (file.size > MAX_PHOTO_BYTES)
        return setFileError(t('report.photoTooBig', { name: file.name }));
      next.push(file);
      setFiles([...next]);
    }
  }

  const valid = subject.trim().length >= 5 && description.trim().length >= 20;

  if (submit.data) {
    return (
      <div className="flex flex-col items-center gap-4 pt-6 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-green-700 text-white">
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h1 className="text-3xl font-bold">{t('claims.sentTitle')}</h1>
        <p className="text-lg">{t('claims.sentCode')}</p>
        <p className="rounded-xl bg-agua-50 px-4 py-3 font-mono text-2xl font-bold text-agua-900">
          {submit.data.code}
        </p>
        <p className="text-lg text-slate-700">
          {t('claims.sentDue', { date: formatDateInline(submit.data.dueDate) })}
        </p>
        <Link
          to={`/app/reclamos/${submit.data.id}`}
          className={cx(linkButton, 'w-full bg-agua-700 text-white')}
        >
          {t('claims.seeClaim')}
        </Link>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (valid) submit.mutate();
      }}
    >
      <Link to="/app/reclamos" className="font-semibold text-agua-700 underline">
        ← {t('claims.backToList')}
      </Link>
      <h1 className="text-3xl font-bold">{t('claims.newTitle')}</h1>
      {submit.isError && <Alert>{errorMessage(submit.error, t)}</Alert>}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-lg font-bold">{t('claims.categoryLegend')}</legend>
        <div role="radiogroup" className="flex flex-col gap-2">
          {CLAIM_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => setCategory(c)}
              className={cx(
                'flex flex-col items-start rounded-xl p-3 text-left',
                category === c
                  ? 'border-[3px] border-agua-700 bg-agua-700 text-white'
                  : 'border-2 border-slate-300 bg-white',
              )}
            >
              <span className="text-lg font-bold">{t(`claimCategories.${c}`)}</span>
              <span className={cx('text-sm', category === c ? 'text-agua-50' : 'text-slate-600')}>
                {t(`claimCategoryHints.${c}`)}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <SelectField
          label={t('claims.supply')}
          value={supplyId}
          onChange={(e) => setSupplyId(e.target.value)}
        >
          <option value="">{t('claims.supplyNone')}</option>
          {supplies.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.number}
              {s.address ? ` · ${s.address}` : ''}
            </option>
          ))}
        </SelectField>
        {!showLink ? (
          <button
            type="button"
            className="self-start font-semibold text-agua-700 underline"
            onClick={() => setShowLink(true)}
          >
            + {t('claims.addSupply')}
          </button>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl bg-slate-100 p-3">
            {linkSupply.isError && <Alert>{errorMessage(linkSupply.error, t)}</Alert>}
            <TextField
              label={t('claims.supplyNumber')}
              hint={t('claims.supplyHint')}
              inputMode="numeric"
              maxLength={12}
              value={newSupply}
              onChange={(e) => setNewSupply(e.target.value.replace(/\D/g, ''))}
            />
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              disabled={!SUPPLY_NUMBER_REGEX.test(newSupply) || linkSupply.isPending}
              onClick={() => linkSupply.mutate()}
            >
              {t('claims.linkSupply')}
            </Button>
          </div>
        )}
      </div>

      <TextField
        label={t('claims.subject')}
        hint={t('claims.subjectHint')}
        maxLength={200}
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
      />

      <div className="flex flex-col gap-1">
        <label htmlFor="detalle-reclamo" className="font-semibold">
          {t('claims.description')}
        </label>
        <textarea
          id="detalle-reclamo"
          rows={5}
          maxLength={2000}
          aria-describedby="detalle-reclamo-ayuda"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border-2 border-slate-500 p-3 text-lg"
        />
        <p id="detalle-reclamo-ayuda" className="text-base text-slate-600">
          {t('claims.descriptionHint')}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <span className="font-semibold">
          {t('claims.attachments')}{' '}
          <span className="font-normal text-slate-600">({t('common.optional')})</span>
        </span>
        <p className="text-base text-slate-600">{t('claims.attachmentsHint')}</p>
        {fileError && <Alert>{fileError}</Alert>}
        <div className="grid grid-cols-3 gap-2">
          {previews.map((url, i) => (
            <div
              key={url}
              className="relative aspect-square overflow-hidden rounded-lg bg-slate-200"
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                aria-label={t('claims.removeAttachment', { n: i + 1 })}
                onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white"
              >
                ✕
              </button>
            </div>
          ))}
          {files.length < MAX_ATTACHMENTS && (
            <label className="flex aspect-square cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-agua-700 bg-agua-50 p-2 text-center text-sm font-semibold text-agua-900">
              {t('claims.addAttachment')}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={(e) => addFiles(e.target.files)}
              />
            </label>
          )}
        </div>
      </div>

      <Button type="submit" disabled={!valid || submit.isPending}>
        {submit.isPending ? t('claims.sending') : t('claims.send')}
      </Button>
    </form>
  );
}

/** Detalle de mi reclamo: plazo, línea de tiempo y respuesta formal. */
export function ClaimDetailPage() {
  const t = useT();
  const { id } = useParams();
  const claim = useClaim(id);

  if (claim.isError) {
    return (
      <div className="flex flex-col gap-4">
        <Alert>{t('claims.notFound')}</Alert>
        <Link to="/app/reclamos" className="font-semibold text-agua-700 underline">
          ← {t('claims.backToList')}
        </Link>
      </div>
    );
  }
  const data = claim.data;
  if (!data) return <p role="status">{t('common.loading')}</p>;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/app/reclamos" className="font-semibold text-agua-700 underline">
        ← {t('claims.backToList')}
      </Link>
      <div className="flex flex-col gap-1">
        <span className="font-mono text-lg font-bold text-agua-900">{data.code}</span>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{data.subject}</h1>
          <ClaimStatusBadge status={data.status} />
        </div>
        <span className="text-base text-slate-700">
          {t(`claimCategories.${data.category}`)}
          {data.supplyNumber ? ` · ${t('claims.supply')} ${data.supplyNumber}` : ''}
        </span>
      </div>

      <DeadlineBox claim={data} />

      {data.response && (
        <section
          className={cx(
            'flex flex-col gap-1 rounded-xl border-2 p-4',
            data.status === 'RESUELTO'
              ? 'border-green-700 bg-green-50'
              : 'border-slate-400 bg-slate-50',
          )}
        >
          <h2 className="text-lg font-bold">{t('claims.response')}</h2>
          <p className="whitespace-pre-line text-lg">{data.response}</p>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">{t('claims.timeline')}</h2>
        <ClaimTimeline history={data.history} />
      </section>

      <section className="flex flex-col gap-2 rounded-xl border-2 border-slate-200 p-4">
        <h2 className="text-lg font-bold">{t('claims.yourClaim')}</h2>
        <p className="whitespace-pre-line text-base">{data.description}</p>
        {data.attachments.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {data.attachments.map((a, i) => (
              <AuthorizedPhoto
                key={a.id}
                src={`/claims/${data.id}/attachments/${a.id}`}
                alt={t('claims.attachmentAlt', { n: i + 1 })}
                className="aspect-square w-full rounded-lg"
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
