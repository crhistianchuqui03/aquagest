import { Link } from 'react-router-dom';
import { useT } from '../i18n';

/** Texto informativo de la Ley N.º 29733 (debe ser revisado por el área legal de SEDA). */
export function PrivacyPage() {
  const t = useT();
  const sections = ['who', 'what', 'why', 'rights'] as const;
  return (
    <main id="contenido" className="mx-auto flex max-w-xl flex-col gap-5 p-6">
      <Link to="/registro" className="text-lg font-semibold text-agua-700 underline">
        ← {t('privacy.back')}
      </Link>
      <h1 className="text-3xl font-bold">{t('privacy.title')}</h1>
      <p className="text-lg">{t('privacy.intro')}</p>
      {sections.map((key) => (
        <section key={key}>
          <h2 className="text-xl font-semibold">{t(`privacy.${key}Title`)}</h2>
          <p className="mt-1 text-lg">{t(`privacy.${key}`)}</p>
        </section>
      ))}
    </main>
  );
}
