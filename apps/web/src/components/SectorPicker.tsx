import { useState } from 'react';
import type { SectorOption } from '@aquagest/shared';
import { useAuth } from '../auth/AuthProvider';
import { useT } from '../i18n';
import { apiFetch } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { useSectorOptions } from '../lib/queries';
import { Alert, Button, SelectField } from './ui';

/** Permite al ciudadano elegir su sector de la lista o por GPS. */
export function SectorPicker({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const { user, updateProfile } = useAuth();
  const sectors = useSectorOptions();
  const [selected, setSelected] = useState(user?.sectorId ?? '');
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(sectorId: string) {
    setBusy(true);
    setMessage(null);
    try {
      await updateProfile({ sectorId });
      setMessage({ kind: 'success', text: t('citizen.sectorSaved') });
      onDone?.();
    } catch (error) {
      setMessage({ kind: 'error', text: errorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  }

  function locate() {
    if (!('geolocation' in navigator)) {
      setMessage({ kind: 'error', text: t('citizen.locationDenied') });
      return;
    }
    setBusy(true);
    setMessage({ kind: 'success', text: t('citizen.locating') });
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const { sector } = await apiFetch<{ sector: SectorOption | null }>(
            `/sectors/locate?lat=${coords.latitude}&lng=${coords.longitude}`,
          );
          if (!sector) {
            setMessage({ kind: 'error', text: t('citizen.locationNotFound') });
            setBusy(false);
            return;
          }
          setSelected(sector.id);
          await save(sector.id);
        } catch (error) {
          setMessage({ kind: 'error', text: errorMessage(error, t) });
          setBusy(false);
        }
      },
      () => {
        setMessage({ kind: 'error', text: t('citizen.locationDenied') });
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {message && <Alert kind={message.kind}>{message.text}</Alert>}
      <SelectField
        label={t('auth.sector')}
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
      >
        <option value="">{t('auth.sectorPlaceholder')}</option>
        {sectors.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SelectField>
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy || !selected} onClick={() => void save(selected)}>
          {t('common.save')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={locate}>
          {t('citizen.useLocation')}
        </Button>
      </div>
    </div>
  );
}
