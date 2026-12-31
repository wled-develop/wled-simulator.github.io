import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NOTHING } from '../core/edit';
import type { Item } from '../core/model';
import { readProject, writeProject } from '../core/project';
import { DEFAULT_VERSION } from '../engine/versions';
import { begin, download, shrinkPhoto, viewAsPng } from './picture';
import { sample } from './start';
import { useApp, type Snapshot } from './store';

const MAX_FILE = 50_000_000;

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
  const unreadable = useApp((s) => s.unreadable);
  const [message, setMessage] = useState<{ key: string; error?: boolean } | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) menu.current?.removeAttribute('open');
    };
    addEventListener('pointerdown', onPointer);
    return () => removeEventListener('pointerdown', onPointer);
  }, []);

  const open = async (chosen: File) => {
    const current = begin();
    try {
      const read = chosen.size > MAX_FILE ? { error: 'invalid' } : readProject(await chosen.text());
      if (!('project' in read)) return setMessage({ key: `project.${read.error}`, error: true });
      const { project } = read;
      const photo = project.photo && (await shrinkPhoto(project.photo));
      if (!current()) return;
      replace({ ...project, photo });
      setMessage({ key: 'project.opened' });
    } catch {
      setMessage({ key: 'project.invalid', error: true }); // file or photo not readable
    }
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
    begin(); // a photo still being read belongs to the old project
    replace({ items, photo: null });
    setMessage({ key: 'project.replaced' });
  };
  const run = (action: () => void) => {
    menu.current?.removeAttribute('open');
    menu.current?.querySelector('summary')?.focus();
    setMessage(null);
    useApp.setState({ unreadable: false });
    action();
  };

  return (
    <>
      <details
        className="sim-menu ms-auto"
        ref={menu}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.removeAttribute('open');
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !e.currentTarget.open) return;
          e.stopPropagation(); // Esc also ends the selection on the drawing area
          e.currentTarget.removeAttribute('open');
          e.currentTarget.querySelector('summary')?.focus();
        }}
      >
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
        {unreadable && <p className="mb-0 text-danger-emphasis">{t('project.unreadable')}</p>}
        {unsaved && <p className="mb-0 text-danger-emphasis">{t('project.unsaved')}</p>}
      </div>
    </>
  );
}
