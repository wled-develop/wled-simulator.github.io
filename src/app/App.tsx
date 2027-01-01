import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NOTHING } from '../core/edit';
import { isStrip } from '../core/model';
import { exceeded, MAX_FIELD, MAX_PANELS, MAX_PIXELS, segmentCount, totalPixels } from '../core/wled';
import { MAX_SEGMENTS } from '../engine/simulation';
import { DEFAULT_VERSION } from '../engine/versions';
import { AppFooter, AppHeader, pick, RainbowTitle, type Lang } from '../shared';
import { ToolIcon } from './icons';
import { DrawPanel } from './panels/DrawPanel';
import { EffectPanel } from './panels/EffectPanel';
import { ExportPanel } from './panels/ExportPanel';
import { begin, readPhoto } from './picture';
import { ProjectMenu } from './ProjectMenu';
import { site, titleColors } from './site';
import { Stage } from './Stage';
import { STEPS, useApp, type Tool } from './store';
import { useNumber } from './useNumber';
import { useSimulation, type EngineState } from './useSimulation';

const TOOLS: Tool[] = ['select', 'line', 'arc', 'rect', 'circle', 'matrix'];

function Steps() {
  const { t } = useTranslation();
  const { step, setStep } = useApp();
  return (
    <nav aria-label={t('step.title')}>
      <ol className="nav nav-pills sim-steps">
        {STEPS.map((s, i) => (
          <li key={s} className="nav-item">
            <button
              type="button"
              className={`nav-link ${s === step ? 'active' : ''}`}
              aria-current={s === step ? 'step' : undefined}
              onClick={() => setStep(s)}
            >
              {i + 1} · {t(`step.${s}`)}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Tools() {
  const { t } = useTranslation();
  const { tool, setTool, select } = useApp();
  const [failed, setFailed] = useState(false);
  return (
    <div className="d-flex flex-wrap gap-1 mb-2" role="group" aria-label={t('tool.title')}>
      {TOOLS.map((name) => (
        <button
          key={name}
          type="button"
          className={`btn btn-outline-primary sim-tool ${name === tool ? 'active' : ''}`}
          aria-pressed={name === tool}
          aria-label={t(`tool.${name}`)}
          title={t(`tool.${name}`)}
          onClick={() => setTool(name)}
        >
          <ToolIcon tool={name} />
          <span>{t(`tool.${name}`)}</span>
        </button>
      ))}
      <div className="d-flex gap-1 ms-auto">
        <button
          type="button"
          className={`btn btn-outline-secondary sim-tool ${tool === 'scale' ? 'active' : ''}`}
          aria-pressed={tool === 'scale'}
          aria-label={t('tool.scale')}
          title={t('tool.scaleHint')}
          onClick={() => {
            select(NOTHING);
            setTool(tool === 'scale' ? 'select' : 'scale');
          }}
        >
          <ToolIcon tool="scale" />
          <span>{t('tool.scale')}</span>
        </button>
        <label className="btn btn-outline-secondary sim-file">
          {t('stage.photo')}
          <input
            type="file"
            accept="image/*"
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // the same photo can be chosen again
              if (!file) return;
              const current = begin();
              readPhoto(file).then(
                (photo) => {
                  if (!current()) return;
                  setFailed(false);
                  useApp.getState().change({ photo });
                },
                () => setFailed(true),
              );
            }}
          />
        </label>
      </div>
      {failed && (
        <p className="w-100 small text-danger-emphasis mb-0" role="alert">
          {t('stage.photoFailed')}
        </p>
      )}
    </div>
  );
}

function Playback({ state }: { state: EngineState }) {
  const { t } = useTranslation();
  const format = useNumber();
  const { items, running, checking, play, flashing, flashStopped, photoLevel, glow, step, tool, append } = useApp();
  const pixels = totalPixels(items);
  const limit = exceeded(items);
  let hint = `hint.${step}`;
  if (step === 'export' && items.every(isStrip)) hint = 'hint.exportStrips';
  if (tool !== 'select') hint = append ? 'hint.append' : tool === 'line' || tool === 'arc' ? 'hint.snap' : 'hint.shape';
  if (tool === 'scale') hint = 'hint.scale';
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-3 mt-2">
        <button type="button" className="btn btn-primary" onClick={() => play(!running)}>
          {running ? t('play.pause') : t('play.run')}
        </button>
        <div className="d-flex align-items-center gap-2 small">
          <span>{t('stage.pale')}</span>
          <input
            type="range"
            className="form-range sim-short"
            min={-100}
            max={100}
            aria-label={t('stage.photoLevel')}
            value={photoLevel}
            onChange={(e) => {
              const v = Number(e.target.value);
              // the middle snaps, but not when stepping with the arrow keys
              const jump = Math.abs(v - photoLevel) > 1;
              useApp.setState({ photoLevel: jump && Math.abs(v) < 7 ? 0 : v });
            }}
          />
          <span>{t('stage.dark')}</span>
        </div>
        <label className="d-flex align-items-center gap-2 small">
          {t('stage.glow')}
          <input
            type="range"
            className="form-range sim-short"
            min={0}
            max={100}
            value={glow}
            onChange={(e) => useApp.setState({ glow: Number(e.target.value) })}
          />
        </label>
        <span className="small text-body-secondary ms-auto" role="status">
          {state === 'loading' && t('engine.loading')}
          {state === 'error' && t('engine.error')}
          {checking && `${t('flash.checking')} · `}
          {state === 'ready' && t('engine.ready', { version: DEFAULT_VERSION, count: pixels, n: format(pixels) })}
        </span>
      </div>
      <div role="status" data-testid="flash-warning">
        {flashing.length > 0 && (
          <p className="alert alert-warning py-2 mt-2 mb-0">
            <strong>{t('flash.title')}</strong> {flashing.map((f) => `${f.name}: ${f.effect}`).join(', ')}. {t('flash.text')}
            {flashStopped && <> {t('flash.paused')}</>}
          </p>
        )}
      </div>
      {limit && (
        <p className="alert alert-danger py-2 mt-2 mb-0">
          {t(`engine.limit.${limit}`, { max: format({ panels: MAX_PANELS, field: MAX_FIELD, pixels: MAX_PIXELS }[limit]) })}
        </p>
      )}
      {segmentCount(items) > MAX_SEGMENTS && (
        <p className="alert alert-danger py-2 mt-2 mb-0">{t('engine.tooManySegments', { max: MAX_SEGMENTS })}</p>
      )}
      <p className="small text-body-secondary mt-2 mb-0 sim-hint">{t(hint)}</p>
    </>
  );
}

export function App() {
  const { t, i18n } = useTranslation();
  const step = useApp((s) => s.step);
  const { simulation, state } = useSimulation();
  return (
    <>
      <AppHeader site={site} />
      <main id="main" className="container">
        <RainbowTitle text={pick(site.title, i18n.language as Lang)} colors={titleColors} />
        <p className="text-body-secondary mb-2">{t('app.subtitle')}</p>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <Steps />
          <ProjectMenu />
        </div>
        <div className="sim-grid mt-2">
          <section aria-label={t('stage.label')}>
            {step === 'draw' && <Tools />}
            <Stage simulation={simulation} />
            <Playback state={state} />
          </section>
          <section className="card" aria-label={t(`step.${step}`)}>
            <div className="card-body p-3">
              {step === 'draw' && <DrawPanel />}
              {step === 'effects' && <EffectPanel simulation={simulation} />}
              {step === 'export' && <ExportPanel simulation={simulation} />}
            </div>
          </section>
        </div>
        <p className="small text-body-secondary mt-3">{t('app.accuracy')}</p>
        <p className="small text-body-secondary">
          {t('app.licence')} <a href="https://github.com/wled/WLED">WLED</a> ·{' '}
          <a href="https://github.com/wled-simulator/wled-simulator.github.io">{t('app.source')}</a> ·{' '}
          <a href={`${import.meta.env.BASE_URL}licenses.txt`}>{t('app.licences')}</a>
        </p>
      </main>
      <AppFooter site={site} />
    </>
  );
}
