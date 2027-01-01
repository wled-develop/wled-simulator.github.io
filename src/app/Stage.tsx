import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { endNear, NOTHING, removeSelected, segmentIn } from '../core/edit';
import { AREA, isStrip, type Pt } from '../core/model';
import { segmentName } from '../core/segments';
import type { Simulation } from '../engine/simulation';
import { reach, startGesture, type Gesture, type Hit } from './gestures';
import { EditIcon } from './icons';
import { Overlay } from './Overlay';
import { SCENE_PICTURES } from './scenes';
import { useApp } from './store';
import { useLight } from './useSimulation';

function remove() {
  const { items, selection, step, change, select } = useApp.getState();
  if (step !== 'draw' || !selection.ids.length) return;
  change({ items: removeSelected(items, selection) });
  select(NOTHING);
}

/** Del, Ctrl+Z, Ctrl+Y and Esc, except while typing (SIM-12) */
function useShortcuts(busy: () => boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = 'select, textarea, input:not([type=range]):not([type=checkbox])';
      if (busy() || (e.target instanceof Element && e.target.closest(typing))) return;
      const { undo, redo, tool, setTool, select } = useApp.getState();
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && key === 'z') (e.shiftKey ? redo : undo)();
      else if (ctrl && key === 'y') redo();
      else if (key === 'delete' || key === 'backspace') remove();
      else if (key === 'escape') {
        if (tool !== 'select') setTool('select');
        else select(NOTHING);
      } else return;
      if (key !== 'escape') e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [busy]);
}

function EditBar() {
  const { t } = useTranslation();
  const { items, selection, step, past, future, undo, redo } = useApp();
  const chosen = items.filter((i) => selection.ids.includes(i.id));
  const first = chosen[0];
  let label = t('bar.nothing');
  if (chosen.length > 1) label = t('bar.many', { count: chosen.length });
  else if (first && isStrip(first) && selection.section !== null)
    label = `${first.name} · ${selection.section + 1}. ${t(`shape.${first.sections[selection.section]!.shape}`)}`;
  else if (first) label = step === 'effects' ? segmentName(first, segmentIn(selection, first)) : first.name;
  if (step === 'export') return null;
  return (
    <div className="sim-bar" role="toolbar" aria-label={t('bar.title')}>
      <span className="sim-what" data-testid="selection">
        {label}
      </span>
      {step === 'draw' && (
        <button type="button" title={t('bar.deleteHint')} aria-label={t('bar.delete')} disabled={!chosen.length} onClick={remove}>
          <EditIcon name="delete" />
        </button>
      )}
      <button type="button" title={t('bar.undoHint')} aria-label={t('bar.undo')} disabled={!past.length} onClick={undo}>
        <EditIcon name="undo" />
      </button>
      <button type="button" title={t('bar.redoHint')} aria-label={t('bar.redo')} disabled={!future.length} onClick={redo}>
        <EditIcon name="redo" />
      </button>
    </div>
  );
}

/** Drawing area: photo, light, and the overlay that takes all pointer input. */
export function Stage({ simulation }: { simulation: Simulation | null }) {
  const { t } = useTranslation();
  const { tool, append, step, photo, scene } = useApp();
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /** only the finger that started a drag counts */
  const pointer = useRef<number | null>(null);
  const [frame, setFrame] = useState<[Pt, Pt] | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  /** drawing units per screen pixel */
  const [scale, setScale] = useState(1);
  const unit = Math.max(1, 0.75 * scale); // markers keep a readable size on small screens
  useLight(canvas, simulation);
  const [busy] = useState(() => () => gesture.current !== null);
  useShortcuts(busy);

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setScale(AREA.width / (e?.contentRect.width || AREA.width)));
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);

  const position = (e: PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) * AREA.width) / r.width, ((e.clientY - r.top) * AREA.height) / r.height];
  };
  const hitOf = (e: PointerEvent): Hit | null => {
    const d = (e.target as SVGElement).dataset;
    if (d.id === undefined) return null;
    return {
      id: Number(d.id),
      section: Number(d.section),
      handle: d.handle === undefined ? null : Number(d.handle),
      start: d.start !== undefined,
      segment: d.segment === undefined ? null : Number(d.segment),
    };
  };
  const names = {
    strip: (n: number) => t('name.strip', { n }),
    matrix: (n: number) => t('name.matrix', { n }),
  };
  const finish = (e: PointerEvent) => {
    if (gesture.current && e.pointerId !== pointer.current) return;
    gesture.current?.end();
    gesture.current = null;
    setHover(null);
  };

  return (
    <div className="sim-wrap">
      <div className="sim-stage">
        <img src={photo ?? SCENE_PICTURES[scene]} alt={photo ? t('stage.ownPhoto') : t(`example.picture.${scene}`)} />
        <canvas ref={canvas} width={AREA.width} height={AREA.height} data-testid="light" />
        <svg
          ref={svg}
          viewBox={`0 0 ${AREA.width} ${AREA.height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={t('stage.label')}
          className={`${tool === 'select' ? '' : 'sim-drawing'} ${step === 'export' ? 'sim-static' : ''}`}
          onMouseDown={(e) => e.preventDefault()} // no text selection, which would cancel the drag
          onPointerDown={(e) => {
            if (e.button || gesture.current) return;
            (document.activeElement as HTMLElement | null)?.blur();
            pointer.current = e.pointerId;
            svg.current!.setPointerCapture(e.pointerId);
            gesture.current = startGesture(hitOf(e), position(e), unit, e.shiftKey || e.ctrlKey || e.metaKey, names, setFrame);
          }}
          onPointerMove={(e) => {
            if (gesture.current && e.pointerId !== pointer.current) return;
            const p = position(e);
            if (gesture.current) gesture.current.move(p);
            else if ((tool === 'line' || tool === 'arc') && !append)
              setHover(endNear(useApp.getState().items, p, reach(unit))?.point ?? null);
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
        >
          <Overlay unit={unit} scale={scale} hover={hover} frame={frame} />
        </svg>
      </div>
      <EditBar />
    </div>
  );
}
