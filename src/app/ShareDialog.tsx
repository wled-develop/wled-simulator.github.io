import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sharedProject, shareLink, upload, type ShareError } from './share';
import { useApp } from './store';

type State = { step: 'ask' | 'sending' } | { step: 'done'; link: string } | { step: 'error'; error: ShareError };

/** Says what becomes public, asks for the photo on its own, then shows the link (SIM-61 to SIM-63) */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const hasPhoto = useApp((s) => s.photo !== null);
  const [withPhoto, setWithPhoto] = useState(false);
  const [state, setState] = useState<State>({ step: 'ask' });
  const [copied, setCopied] = useState<'copied' | 'copyFailed' | null>(null);
  const title = useId();
  const link = useId();

  useEffect(() => {
    const d = dialog.current!;
    if (!d.open) d.showModal();
  }, []);

  const send = async () => {
    setState({ step: 'sending' });
    dialog.current!.focus(); // the button is disabled now, and keys must stay in here
    const sent = await upload(sharedProject(useApp.getState(), withPhoto));
    setState('id' in sent ? { step: 'done', link: shareLink(sent.id) } : { step: 'error', error: sent.error });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text); // missing in some browsers inside of apps
      setCopied('copied');
    } catch {
      setCopied('copyFailed');
    }
  };
  const sending = state.step === 'sending';

  return (
    <dialog
      ref={dialog}
      className="sim-dialog"
      aria-labelledby={title}
      aria-describedby={state.step === 'done' ? undefined : `${title}-text`}
      tabIndex={-1}
      data-testid="share"
      // once sent, the project is public: the visitor must get to see the link. Browsers do not let a page block Esc for good.
      onCancel={(e) => sending && e.preventDefault()}
      onClose={() => (sending ? dialog.current!.showModal() : onClose())}
      // keys in here must not reach the drawing area, where Del removes parts
      onKeyDown={(e) => e.stopPropagation()}
    >
      <h2 className="h5" id={title}>
        {t('share.title')}
      </h2>
      {state.step === 'done' ? (
        <>
          <label className="sim-label" htmlFor={link}>
            {t('share.link')}
          </label>
          <div className="input-group">
            <input id={link} className="form-control" readOnly value={state.link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn-primary" autoFocus onClick={() => void copy(state.link)}>
              {t('share.copy')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div id={`${title}-text`}>
            <p>{t('share.public')}</p>
            <p>{t('share.forever')}</p>
          </div>
          {hasPhoto && (
            <div className="form-check mb-3">
              <input
                id={`${link}-photo`}
                type="checkbox"
                className="form-check-input"
                checked={withPhoto}
                disabled={sending}
                aria-describedby={`${link}-note`}
                onChange={(e) => setWithPhoto(e.target.checked)}
              />
              <label className="form-check-label" htmlFor={`${link}-photo`}>
                {t('share.photo')}
              </label>
              <div className="small" id={`${link}-note`}>
                <p className="mb-1">{t('share.noPhoto')}</p>
                <p className={`mb-0 ${withPhoto ? 'fw-semibold' : ''}`}>{t('share.photoWarning')}</p>
              </div>
            </div>
          )}
        </>
      )}
      <div aria-live="polite" className="small my-2">
        {sending && t('share.sending')}
        {state.step === 'error' && <span className="text-danger-emphasis">{t(`share.${state.error}`)}</span>}
        {copied && t(`share.${copied}`)}
      </div>
      <div className="d-flex flex-wrap gap-2 justify-content-end">
        <button type="button" className="btn btn-outline-secondary" disabled={sending} onClick={() => dialog.current!.close()}>
          {t(state.step === 'done' ? 'share.close' : 'share.cancel')}
        </button>
        {state.step !== 'done' && (
          <button type="button" className="btn btn-primary" disabled={sending} onClick={() => void send()}>
            {t('share.create')}
          </button>
        )}
      </div>
    </dialog>
  );
}
