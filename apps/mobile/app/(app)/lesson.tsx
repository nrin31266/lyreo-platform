import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/navigation/back-button';
import { StudyPassage } from '@/components/study/study-passage';
import { Accordion } from '@/components/ui/accordion';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Text } from '@/components/ui/text';

export default function LessonScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen contentWidth="reading">
      <BackButton label={t('lesson.back')} />
      <ScreenHeader title={t('lesson.previewTitle')} description={t('lesson.previewDescription')} />
      <StudyPassage
        title={t('lesson.sampleSentence')}
        passage="Would you like to grab a cup of coffee after work?"
        support={t('lesson.sampleMeaning')}
      />
      <Accordion title={t('lesson.ipaTitle')}>
        <Text selectable>/wʊd ju laɪk tə ɡræb ə kʌp əv ˈkɑfi ˈæftɚ wɝk/</Text>
      </Accordion>
    </Screen>
  );
}
