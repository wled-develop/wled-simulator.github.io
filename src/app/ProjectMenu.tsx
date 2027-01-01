import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NOTHING } from '../core/edit';
import { SCENES } from '../core/examples';
import { importConfig, type ImportNote } from '../core/import';
import type { Item } from '../core/model';
import { readProject, writeProject } from '../core/project';
import { DEFAULT_VERSION } from '../engine/versions';
import { showShared } from './autosave';
import { Menu } from './Menu';
import { begin, download, shrinkPhoto, viewAsPng } from './picture';
import { SCENE_PICTURES } from './scenes';
import { fetchShared, linkedId } from './share';
import { ShareDialog } from './ShareDialog';
import { example } from './start';
import { useApp, type Snapshot } from './store';

const MAX_FILE = 50_000_000;

/** One step for "undo", so nothing is lost by accident */
function replace(next: Partial<Snapshot>) {
  const { change, select, setStep } = useApp.getState();
  useApp.setState({ flashAccepted: [] }); // another project, another decision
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

export function ImportNotes({ notes }: { notes: ImportNote[] }) {
  const { t } = useTranslation();
  if (!notes.length) return null;
  return (
    <ul className="mb-0">
      {notes.map((n) => (
        <li key={n}>{t(`import.note.${n}`)}</li>
      ))}
    </ul>
  );
}

/** Save, open, picture, start anew: reachable in every step */
export function ProjectMenu() {
  const { t } = useTranslation();
  const photo = useApp((s) => s.photo);
  const unsaved = useApp((s) => s.unsaved);
  const unreadable = useApp((s) => s.unreadable);
  const [message, setMessage] = useState<{ key: string; error?: boolean; notes?: ImportNote[] } | null>(null);
  const [sharing, setSharing] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  // the page was opened with a link to a shared project
  useEffect(() => {
    const id = linkedId();
    if (id === null) return;
    const current = begin();
    const open = async () => {
      setMessage({ key: 'share.loading' });
      const loaded = await fetchShared(id);
      // the visitor has opened something else in the meantime
      if (!current()) return setMessage((m) => (m?.key === 'share.loading' ? null : m));
      if ('error' in loaded) return setMessage({ key: `share.${loaded.error}`, error: true });
      const read = readProject(loaded.json);
      if (!('project' in read)) return setMessage({ key: read.error === 'newer' ? 'project.newer' : 'share.missing', error: true });
      showShared(() => replace(read.project));
      setMessage({ key: 'share.opened' });
    };
    void open();
  }, []);

  const open = async (chosen: File) => {
    const current = begin();
    try {
      const text = chosen.size > MAX_FILE ? '' : await chosen.text();
      const imported = importConfig(text, { strip: (n) => t('name.strip', { n }), matrix: (n) => t('name.matrix', { n }) });
      if (imported) {
        if (!current()) return;
        replace({ items: imported.items, importNotes: imported.notes });
        return setMessage({ key: 'import.done', notes: imported.notes });
      }
      const read = readProject(text);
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
  const anew = (items: Item[], scene = useApp.getState().scene) => {
    begin(); // a photo still being read belongs to the old project
    replace({ items, photo: null, scene, scale: null, importNotes: [] });
    setMessage({ key: 'project.replaced' });
  };
  const run = (action: () => void) => {
    setMessage(null);
    useApp.setState({ unreadable: false });
    action();
  };

  return (
    <>
      <div className="sim-menus">
        <Menu name="examples" title={t('example.title')}>
          {SCENES.map((scene) => (
            <li key={scene}>
              <button type="button" className="dropdown-item sim-example" onClick={() => run(() => anew(example(scene, t), scene))}>
                <img src={SCENE_PICTURES[scene]} alt="" width={80} height={50} />
                {t(`example.name.${scene}`)}
              </button>
            </li>
          ))}
        </Menu>
        <Menu name="project" title={t('project.title')}>
          <Entry name="save" onClick={() => run(save)} />
          <Entry name="share" onClick={() => run(() => setSharing(true))} />
          <Entry name="open" onClick={() => run(() => file.current?.click())} />
          <Entry name="import" onClick={() => run(() => file.current?.click())} />
          <li className="sim-menu-note small text-body-secondary">{t('import.where')}</li>
          <Entry name="picture" onClick={() => run(() => void picture())} />
          <li>
            <hr className="dropdown-divider" />
          </li>
          {photo && <Entry name="removePhoto" onClick={() => run(() => useApp.getState().change({ photo: null }))} />}
          <Entry name="empty" onClick={() => run(() => anew([]))} />
          <li className="sim-menu-note small text-body-secondary">{t(photo ? 'project.notePhoto' : 'project.note')}</li>
        </Menu>
      </div>
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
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
        {message?.notes && <ImportNotes notes={message.notes} />}
        {unreadable && <p className="mb-0 text-danger-emphasis">{t('project.unreadable')}</p>}
        {unsaved && <p className="mb-0 text-danger-emphasis">{t('project.unsaved')}</p>}
      </div>
    </>
  );
}
