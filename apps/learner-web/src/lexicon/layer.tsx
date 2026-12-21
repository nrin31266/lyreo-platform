import { RiCloseLine, RiPushpinLine } from '@remixicon/react';
import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import type { Learner } from '@/auth/profile';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { entryUrl, selectedText, type Lookup } from './model';
import './layer.css';

const QuickSearch = lazy(async () => ({ default: (await import('./search')).Search }));
const Open = createContext<(target?: Lookup) => void>(() => {});
export function useLookup() { return useContext(Open); }

export function LookupLayout() {
  const account = useOutletContext<Learner | undefined>();
  return account ? <LookupLayer key={account.me.id}><Outlet /></LookupLayer> : <Outlet />;
}

function LookupLayer({ children }: { children: ReactNode }) {
  const { t } = useTranslation(['learner', 'common']);
  const { key } = useLocation();
  const [lookup, setLookup] = useState<Lookup>();
  const [selected, select] = useState<ReturnType<typeof selectedText>>(null);
  const [draft, updateDraft] = useState<string>();
  const [pinned, pin] = useState(false);
  const [width, setWidth] = useState(40);
  const [height, setHeight] = useState(48);
  const [sequence, refresh] = useState(0);
  const origin = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement>(null);

  function open(target: Lookup = {}) {
    const active = document.activeElement;
    origin.current = active instanceof HTMLElement ? active : null;
    updateDraft(target.term);
    setLookup(target);
    refresh(n => n + 1);
    select(null);
  }

  function close() {
    updateDraft(undefined);
    setLookup(undefined);
    pin(false);
    const node = origin.current;
    requestAnimationFrame(() => {
      if (node?.isConnected && node !== document.body) node.focus();
      else document.getElementById('main')?.focus({ preventScroll: true });
    });
  }

  const [locationKey, moved] = useState(key);
  if (key !== locationKey) {
    moved(key);
    updateDraft(undefined);
    setLookup(undefined);
    select(null);
    pin(false);
  }
  useEffect(() => {
    if (pinned) panel.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
  }, [sequence, pinned]);

  useEffect(() => {
    function selection() {
      select(document.querySelector('[role=dialog]') ? null : selectedText(window.getSelection()));
    }
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.keyCode === 229 ||
        document.querySelector('[role=dialog],[role=menu]')) return;
      if (event.key === 'Escape' && pinned && panel.current?.contains(document.activeElement)) {
        event.preventDefault();
        close();
        return;
      }
      const node = event.target;
      if (node instanceof HTMLElement && (node.isContentEditable ||
        node.closest('input,textarea,select,[role=textbox],[role=combobox]'))) return;
      if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyD') {
        event.preventDefault();
        const chosen = selectedText(window.getSelection());
        open(chosen ? { term: chosen.term, context: chosen.context } : {});
        if (chosen) origin.current = chosen.anchor;
      }
    }
    function hideContext() {
      if (selectedText(window.getSelection())) window.getSelection()?.removeAllRanges();
      origin.current = null;
      select(null);
      updateDraft(undefined);
      setLookup(undefined);
      pin(false);
    }
    const quick = () => open();
    document.addEventListener('lyreo:hide-context', hideContext);
    document.addEventListener('lyreo:lookup', quick);
    document.addEventListener('selectionchange', selection);
    document.addEventListener('keydown', shortcut, true);
    return () => {
      document.removeEventListener('lyreo:hide-context', hideContext);
      document.removeEventListener('lyreo:lookup', quick);
      document.removeEventListener('selectionchange', selection);
      document.removeEventListener('keydown', shortcut, true);
    };
  }, [pinned]);

  const body = lookup && <>
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => pin(!pinned)}>
        <RiPushpinLine aria-hidden />{t(pinned ? 'dictionary.unpin' : 'dictionary.pin')}
      </Button>
      {(lookup.entryId || lookup.headwordId) && !lookup.context && <Button asChild variant="outline"><Link to={entryUrl(lookup)}>{t('dictionary.full')}</Link></Button>}
    </div>
    <Suspense fallback={<p role="status">{t('dictionary.loading')}</p>}>
      <QuickSearch key={sequence} compact target={lookup} initialTerm={draft} onInput={updateDraft}
        onOpen={setLookup} />
    </Suspense>
  </>;

  return <Open.Provider value={open}>
    <div className="lookup-layout" data-pinned={pinned} style={{
      '--lookup-columns': `minmax(0, ${100 - width}fr) minmax(20rem, ${width}fr)`,
      '--lookup-height': `${height}dvh`,
    } as CSSProperties}>
      <div className="min-w-0">{children}</div>
      {lookup && pinned && <aside aria-label={t('dictionary.open')} className="lookup-panel space-y-4" ref={panel}>
        <div className="sticky -top-4 z-10 flex items-center justify-between bg-surface py-1">
          <h2 className="text-lg font-bold">{t('dictionary.open')}</h2>
          <Button aria-label={t('common:actions.close')} size="icon" variant="ghost" onClick={close}><RiCloseLine aria-hidden /></Button>
        </div>
        <label className="lookup-size lookup-width">
          {t('dictionary.lookupWidth')}
          <input type="range" min={30} max={50} value={width} aria-valuetext={width + '%'}
            onChange={event => setWidth(event.target.valueAsNumber)} />
        </label>
        <label className="lookup-size lookup-height">
          {t('dictionary.lookupHeight')}
          <input type="range" min={32} max={65} value={height} aria-valuetext={height + '%'}
            onChange={event => setHeight(event.target.valueAsNumber)} />
        </label>
        {body}
      </aside>}
    </div>
    <Dialog open={!!lookup && !pinned} onOpenChange={value => { if (!value) close(); }}>
      <DialogContent className="sm:max-w-xl" aria-describedby={undefined} onCloseAutoFocus={event => event.preventDefault()}>
        <DialogTitle>{t('dictionary.open')}</DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
    {selected && <Button className="fixed bottom-6 left-1/2 z-20 max-w-[90vw] -translate-x-1/2 shadow-lg"
      onPointerDown={event => event.preventDefault()} onClick={() => {
        open({ term: selected.term, context: selected.context });
        origin.current = selected.anchor;
      }}><span className="truncate">{t('dictionary.selected', { term: selected.term })}</span></Button>}
  </Open.Provider>;
}
