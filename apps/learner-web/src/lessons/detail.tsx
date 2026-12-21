import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { uuid } from './catalog';
import { LessonOverview } from './overview';

export function Component() {
  const { t } = useTranslation();
  const { lessonId } = useParams();
  const [params] = useSearchParams();
  const activityId = params.get('activityId') ?? undefined;
  if (!lessonId || !uuid.test(lessonId) || params.getAll('activityId').length > 1 ||
      (activityId !== undefined && !uuid.test(activityId))) {
    return <div className="space-y-4"><p role="alert">{t('lessons.missing')}</p>
      <Link className="font-semibold text-primary underline" to="/lessons">{t('lessons.back')}</Link>
    </div>;
  }
  return <LessonOverview autoWatch={params.getAll('mode').length === 1 && params.get('mode') === 'WATCH'} key={lessonId} lessonId={lessonId.toLowerCase()} activityId={activityId?.toLowerCase()} />;
}
