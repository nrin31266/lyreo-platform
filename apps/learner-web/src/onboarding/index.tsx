import {
  RiAddLine, RiSubtractLine, RiArrowLeftLine, RiArrowRightLine, RiBriefcaseLine, RiChat3Line, RiFileList3Line, RiQuestionLine,
} from '@remixicon/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import thinking from '../../../mobile/assets/mascot/thinking.webp';
import reading from '../../../mobile/assets/mascot/reading.webp';
import studying from '../../../mobile/assets/mascot/coffee-study.webp';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import './onboarding.css';

const goals = [
  ['CONVERSATION', RiChat3Line], ['WORK', RiBriefcaseLine],
  ['TOEIC', RiFileList3Line], ['UNDECIDED', RiQuestionLine],
] as const;
const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'UNKNOWN'] as const;
const steps = ['goal', 'level', 'time'] as const;
const mascots = { goal: thinking, level: reading, time: studying };
type Step = typeof steps[number];
type Goal = typeof goals[number][0];
type Level = typeof levels[number];
export type OnboardingInput = {
  goal: Goal;
  currentLevel: Level;
  dailyMinutes: number;
  toeicTargetScore: number | null;
};

function parseInteger(text: string) {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text) : NaN;
}

function Target({ kind, value, onChange, invalid }: {
  kind: 'score' | 'minutes';
  value: string;
  onChange: (text: string) => void;
  invalid: boolean;
}) {
  const { t } = useTranslation();
  const presets = kind === 'minutes' ? [5, 10, 15, 20, 30, 60] : [450, 600, 750, 900];
  const number = parseInteger(value);
  const score = Number.isFinite(number) ? number : 600;
  function adjust(direction: -1 | 1) {
    const round = direction > 0 ? Math.floor : Math.ceil;
    const next = (round(score / 5) + direction) * 5;
    onChange(String(Math.max(10, Math.min(990, next))));
  }
  return (
    <div className="plan-target">
      <label htmlFor={kind}>{t(`onboarding.${kind}`)}</label>
      <div className="plan-numbers">
        <div className="plan-number-field">
          {kind === 'score' && <Button type="button" variant="outline" size="icon"
            aria-label={t('onboarding.decreaseScore')} disabled={number === 10} onClick={() => adjust(-1)}>
            <RiSubtractLine aria-hidden />
          </Button>}
          <Input id={kind} type="text" inputMode="numeric" autoComplete="off"
            value={value} onChange={event => onChange(event.target.value)}
            aria-invalid={invalid} aria-describedby={`${kind}-hint`} />
          {kind === 'score' && <Button type="button" variant="outline" size="icon"
            aria-label={t('onboarding.increaseScore')} disabled={number === 990} onClick={() => adjust(1)}>
            <RiAddLine aria-hidden />
          </Button>}
        </div>
        {presets.map(preset => (
          <Button type="button" variant="outline" key={preset} aria-pressed={number === preset}
            onClick={() => onChange(String(preset))}>{preset}</Button>
        ))}
      </div>
      <p id={`${kind}-hint`} role={invalid ? 'alert' : undefined}>{t(`onboarding.${kind}Hint`)}</p>
    </div>
  );
}

export function Onboarding({ onSave }: { onSave: (input: OnboardingInput) => Promise<void> }) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [goal, setGoal] = useState<Goal>();
  const [level, setLevel] = useState<Level>();
  const [score, setScore] = useState('600');
  const [minutes, setMinutes] = useState('10');
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const points = parseInteger(score);
  const daily = parseInteger(minutes);
  const validGoal = goal && (goal !== 'TOEIC' || (points >= 10 && points <= 990 && points % 5 === 0));
  const validTime = daily >= 5 && daily <= 240;
  // History holds only the step. A stale entry after reload cannot skip unanswered questions.
  const requested = location.state?.onboardingStep;
  const step: Step = requested === 'time' && validGoal && level ? 'time'
    : (requested === 'level' || requested === 'time') && validGoal ? 'level' : 'goal';
  const canContinue = step === 'goal' ? validGoal : step === 'level' ? Boolean(level) : validTime;
  const saving = status === 'saving';

  useEffect(() => { heading.current?.focus(); }, [step]);

  function go(next: Step) {
    if (pending.current) return;
    setStatus('idle');
    const offset = steps.indexOf(next) - steps.indexOf(step);
    if (offset < 0) {
      void navigate(offset);
      return;
    }
    void navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      state: { ...location.state, onboardingStep: next },
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !canContinue || !goal) return;
    if (step !== 'time') return go(step === 'goal' ? 'level' : 'time');
    if (!level) return;
    pending.current = true;
    setStatus('saving');
    try {
      await onSave({ goal, currentLevel: level, dailyMinutes: daily, toeicTargetScore: goal === 'TOEIC' ? points : null });
      // The session owner leaves this screen after Core confirms the saved profile.
    } catch {
      pending.current = false;
      setStatus('error');
    }
  }

  const progress = t('onboarding.progress', { step: steps.indexOf(step) + 1 });
  return (
    <form className="study-plan" onSubmit={submit} onChange={() => setStatus('idle')}>
      <title>{t(`onboarding.${step}`) + ' · Lyreo'}</title>
      <header className="plan-intro">
        <div>
          <p className="plan-step" id="plan-step">{progress}</p>
          <div className="plan-track" aria-hidden>
            {steps.map(name => <span key={name} data-current={step === name} />)}
          </div>
          <h1 id="plan-title" tabIndex={-1} ref={heading} aria-describedby="plan-step">{t(`onboarding.${step}`)}</h1>
          <p>{t(`onboarding.${step}Hint`)}</p>
        </div>
        <img src={mascots[step]} alt="" />
      </header>
      <fieldset aria-labelledby="plan-title" disabled={saving} key={step}>
        {step === 'goal' && <>
          <div className="plan-options">
            {goals.map(([value, Icon]) => (
              <label key={value}>
                <Icon size={24} aria-hidden />
                {t(`onboarding.goals.${value}`)}
                <input type="radio" name="goal" value={value} checked={goal === value} onChange={() => setGoal(value)} />
              </label>
            ))}
          </div>
          {goal === 'TOEIC' && <Target kind="score" value={score} onChange={setScore} invalid={!validGoal} />}
        </>}
        {step === 'level' && <div className="plan-options">
          {levels.map(value => (
            <label key={value}>
              {value !== 'UNKNOWN' && <strong>{value}</strong>}
              {t(`onboarding.levels.${value}`)}
              <input type="radio" name="level" value={value} checked={level === value} onChange={() => setLevel(value)} />
            </label>
          ))}
        </div>}
        {step === 'time' && goal && level && <>
          <Target kind="minutes" value={minutes} onChange={value => { setMinutes(value); setStatus('idle'); }} invalid={!validTime} />
          {validTime && <p className="plan-week">{t('onboarding.weekly', { minutes: daily * 7 })}</p>}
          <section className="plan-summary">
            <h2>{t('onboarding.review')}</h2>
            <div>
              <span>{goal === 'TOEIC' ? t('onboarding.target', { score: points }) : t(`onboarding.goals.${goal}`)}</span>
              <Button type="button" variant="link" onClick={() => go('goal')}>{t('onboarding.changeGoal')}</Button>
            </div>
            <div>
              <span>{level === 'UNKNOWN' ? t('onboarding.levels.UNKNOWN') : level}</span>
              <Button type="button" variant="link" onClick={() => go('level')}>{t('onboarding.changeLevel')}</Button>
            </div>
          </section>
        </>}
      </fieldset>
      {status === 'error' && <p role="alert">{t('onboarding.failed')}</p>}
      <footer>
        {step !== 'goal' && <Button type="button" variant="ghost" disabled={saving}
          onClick={() => go(step === 'time' ? 'level' : 'goal')}>
          <RiArrowLeftLine aria-hidden />{t('onboarding.back')}
        </Button>}
        <Button type="submit" size="lg" disabled={!canContinue || saving}>
          {saving ? t('onboarding.saving') : step !== 'time' ? t('onboarding.next')
            : status === 'error' ? t('onboarding.retry') : t('onboarding.save')}
          {!saving && <RiArrowRightLine aria-hidden />}
        </Button>
      </footer>
    </form>
  );
}
