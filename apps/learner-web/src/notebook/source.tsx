import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export function NoteLink({ source }: { source: string }) {
  const { t } = useTranslation();
  return <Link to="/notebook" state={{ source }} className="inline-block p-2 text-primary underline">
    {t('notebook.link')}
  </Link>;
}
