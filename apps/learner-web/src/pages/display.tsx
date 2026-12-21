import { RiAddLine, RiArrowRightLine, RiCheckLine, RiComputerLine, RiMoonLine, RiSunLine, RiSubtractLine } from '@remixicon/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import bird from '../../../mobile/assets/mascot/coffee-study.webp';
import { SplitPane } from '@/components/split-pane';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useTheme } from '@/theme';
import { useDisplay } from './display-preferences';
import './display.css';

const modes = [
  { mode: 'light', icon: RiSunLine },
  { mode: 'dark', icon: RiMoonLine },
  { mode: 'system', icon: RiComputerLine },
] as const;

function DisplayForm() {
  const { t } = useTranslation(['learner', 'common']);
  const { mode, setMode } = useTheme();
  const { size, reduced, update, blocked } = useDisplay();
  const [notice, setNotice] = useState(false);

  return (
    <form className="display-form" onChange={() => setNotice(false)} onSubmit={event => event.preventDefault()}>
      <fieldset>
        <legend>{t('display.theme')}</legend>
        <div className="mode-picker">
          {modes.map(({ mode: value, icon: Icon }) => (
            <label key={value}>
              <input type="radio" name="theme" value={value} checked={mode === value} onChange={() => setMode(value)} />
              <Icon size={24} aria-hidden />
              {t(`common:theme.${value}`)}
              {value === mode && <RiCheckLine className="mode-check" size={16} aria-hidden />}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="preference">
        <span id="size-label">{t('display.size')}</span>
        <div role="group" aria-labelledby="size-label" className="stepper">
          <Button variant="ghost" type="button" size="icon" aria-label={t('display.decrease')}
            disabled={size <= 90} onClick={() => { update(size - 10, reduced); setNotice(false); }}>
            <RiSubtractLine aria-hidden />
          </Button>
          <output>{size}%</output>
          <Button variant="ghost" type="button" size="icon" aria-label={t('display.increase')}
            disabled={size >= 130} onClick={() => { update(size + 10, reduced); setNotice(false); }}>
            <RiAddLine aria-hidden />
          </Button>
        </div>
      </div>
      <label className="preference">
        <span>{t('display.motion')}<small>{t('display.motionHint')}</small></span>
        <input type="checkbox" role="switch" checked={reduced} onChange={event => update(size, event.target.checked)} />
      </label>
      <Dialog>
        <DialogTrigger asChild><Button type="button" variant="outline">{t('display.reset')}</Button></DialogTrigger>
        <DialogContent>
          <DialogTitle>{t('display.reset')}</DialogTitle>
          <DialogDescription>{t('display.confirm')}</DialogDescription>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">{t('common:actions.cancel')}</Button></DialogClose>
            <DialogClose asChild>
              <Button onClick={() => { setMode('system'); update(100, false); setNotice(true); }}>{t('display.restore')}</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <p role="status" className="text-muted text-sm">{blocked ? t('display.browserOnly') : notice ? t('display.done') : t('display.local')}</p>
    </form>
  );
}

function Preview() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="preview-title" className="sample">
      <div className="sample-art">
        <h2 id="preview-title">{t('display.preview')}</h2>
        <img src={bird} alt="" />
      </div>
      <div className="sample-copy">
        <h3 lang="en">{t('display.word')}</h3>
        <p className="text-muted"><span lang="en-fonipa">/ˈkjʊəriəs/</span> · {t('display.pos')}</p>
        <p className="mt-4">{t('display.definition')}</p>
        <blockquote lang="en">{t('display.example')}</blockquote>
      </div>
    </section>
  );
}

export function Display() {
  const { t } = useTranslation();
  return (
    <>
      <title>{`${t('nav.display')} · Lyreo`}</title>
      <header className="page-heading">
        <h1>{t('nav.display')}</h1>
        <p>{t('display.description')}</p>
      </header>
      <SplitPane id="appearance" label={t('display.separator')} first={<DisplayForm />} second={<Preview />} initialPercent={55} />
      <Link data-focus-key="display-shortcuts" className="inline-flex items-center gap-2 min-h-11 mt-6 text-primary font-semibold"
        to="/help/shortcuts">{t('display.shortcuts')}<RiArrowRightLine size={18} aria-hidden /></Link>
    </>
  );
}
