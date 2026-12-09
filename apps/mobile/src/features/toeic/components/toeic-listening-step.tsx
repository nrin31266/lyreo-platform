import { useTranslation } from 'react-i18next';
import { Text } from '@/components/ui/text';
import type { ToeicStep } from '../toeic-types';
import { ToeicAudioBar } from './toeic-audio-bar';
import { ToeicImageViewer } from './toeic-image-viewer';
import { ToeicScrollableQuestions, type ToeicQuestionControls } from './toeic-question';

export function ToeicListeningStep({
  step,
  controls,
  exam,
  prefetch,
  showInlineAudio = true,
}: {
  step: ToeicStep;
  controls: ToeicQuestionControls;
  exam: boolean;
  prefetch: string[];
  showInlineAudio?: boolean;
}) {
  const { t } = useTranslation('mobile');
  const audio = step.media.find((asset) => asset.role === 'audio');
  const images = step.group?.media.filter((asset) => asset.role === 'image') ?? [];
  const first = step.questions[0]?.number;
  const last = step.questions.at(-1)?.number;
  return (
    <>
      {step.group ? <Text variant="caption" numeric>{t('toeic.questionRange', { first, last })}</Text> : null}
      {showInlineAudio && audio ? (
        <ToeicAudioBar
          key={audio.assetId}
          sessionId={controls.sessionId}
          assetId={audio.assetId}
          variant={exam ? 'exam' : 'study'}
          prefetch={prefetch}
        />
      ) : null}
      {images.map(({ assetId }) => (
        <ToeicImageViewer key={assetId} sessionId={controls.sessionId} assetId={assetId} />
      ))}
      <ToeicScrollableQuestions
        questions={step.questions}
        controls={controls}
        sharedImageIds={images.map(({ assetId }) => assetId)}
      />
    </>
  );
}
