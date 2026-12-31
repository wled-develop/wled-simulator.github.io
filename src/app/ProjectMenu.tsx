import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NOTHING } from '../core/edit';
import type { Item } from '../core/model';
import { readProject, writeProject } from '../core/project';
import { DEFAULT_VERSION } from '../engine/versions';
import { download, viewAsPng } from './picture';
import { sample } from './start';
import { useApp, type Snapshot } from './store';

/** One step for "undo", so nothing is lost by accident */
function replace(next: Partial<Snapshot>) {
  const { change, select, setStep } = useApp.getState();
  change(next);
  setStep('draw');
  select(NOTHING);
}

function Entry({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <li>
      <button type="button" className="dropdown-item" onClick={onClick}>
        {t(`project.${name}`)}
      </button>
    </li>
  );
}

/** Save, open, picture, start anew: reachable in every step */
export function ProjectMenu() {
  const { t } = useTranslation();
  const photo = useApp((s) => s.photo);
  const unsaved = useApp((s) => s.unsaved);
  const [message, setMessage] = useState<{ key: string; error?: boolean } | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = () => menu.current?.removeAttribute('open');
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !menu.current?.open) return;
      close();
      menu.current.querySelector('summary')?.focus();
    };
    addEventListener('pointerdown', onPointer);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('pointerdown', onPointer);
      removeEventListener('keydown', onKey);
    };
  }, []);

  const open = async (chosen: File) => {
    const read = readProject(await chosen.text());
    if ('error' in read) return setMessage({ key: `project.${read.error}`, error: true });
    const { photoLevel, glow, ...rest } = read.project;
    replace(rest);
    useApp.setState({ photoLevel, glow });
    setMessage({ key: 'project.opened' });
  };
  const picture = async () => {
    try {
      const stage = document.querySelector('.sim-stage')!;
      download(await viewAsPng(stage.querySelector('img')!, stage.querySelector('canvas')!), 'png');
    } catch {
      setMessage({ key: 'project.pictureFailed', error: true });
    }
  };
  const save = () => download(new Blob([writeProject(useApp.getState(), DEFAULT_VERSION)], { type: 'application/json' }), 'json');
  const anew = (items: Item[]) => {
    replace({ items, photo: null });
    setMessage({ key: 'project.replaced' });
  };
  const run = (action: () => void) => {
    menu.current?.removeAttribute('open');
    menu.current?.querySelector('summary')?.focus();
    setMessage(null);
    action();
  };

  return (
    <>
      <details className="sim-menu ms-auto" ref={menu}>
        <summary className="btn btn-outline-secondary dropdown-toggle">{t('project.title')}</summary>
        <ul className="dropdown-menu show">
          <Entry name="save" onClick={() => run(save)} />
          <Entry name="open" onClick={() => run(() => file.current?.click())} />
          <Entry name="picture" onClick={() => run(() => void picture())} />
          <li>
            <hr className="dropdown-divider" />
          </li>
          {photo && <Entry name="removePhoto" onClick={() => run(() => useApp.getState().change({ photo: null }))} />}
          <Entry name="empty" onClick={() => run(() => anew([]))} />
          <Entry name="sample" onClick={() => run(() => anew(sample(t)))} />
          <li className="sim-menu-note small text-body-secondary">{t(photo ? 'project.notePhoto' : 'project.note')}</li>
        </ul>
      </details>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="project-file"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = ''; // the same file can be opened again
          if (chosen) void open(chosen);
        }}
      />
      <div className="w-100 small" aria-live="polite" data-testid="project-message">
        {message && <p className={`mb-0 ${message.error ? 'text-danger-emphasis' : ''}`}>{t(message.key)}</p>}
        {unsaved && <p className="mb-0 text-danger-emphasis">{t('project.unsaved')}</p>}
      </div>
    </>
  );
}
