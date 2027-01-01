import type { ReactNode } from 'react';
import { along, corners, dist, firstPoint, handles, isClosed, matrixLeds, matrixStart, panelBoxes, path } from '../core/geometry';
import { segmentIn, stripEnds } from '../core/edit';
import { housingReach, segmentLines } from '../core/leds';
import { isStrip, type Item, type Matrix, type Pt, type Strip } from '../core/model';
import { useApp } from './store';
import { useNumber } from './useNumber';
import { lines, panelRows } from '../core/wled';

const list = (points: Pt[]) => points.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
const Dot = ({
  at,
  r,
  ...rest
}: {
  at: Pt;
  r: number;
  className: string;
  'data-id'?: number;
  'data-section'?: number;
  'data-start'?: true;
  'data-handle'?: number;
  'data-segment'?: number;
}) => <circle cx={at[0]} cy={at[1]} r={r} {...rest} />;

/** Lines, handles and markers above the light. Everything draggable carries data-id. */
export function Overlay({ unit, scale, hover, frame }: { unit: number; scale: number; hover: Pt | null; frame: [Pt, Pt] | null }) {
  const { items, selection, step, tool, append, scale: known } = useApp();
  const format = useNumber();
  const drawing = step === 'draw';
  // fingers need at least 24 px (WCAG 2.2), a mouse gets by with less
  const touch = matchMedia('(pointer: coarse)').matches;
  const band = Math.max(26, (touch ? 24 : 14) * scale);
  const grip = Math.max(9 * unit, touch ? 12 * scale : 0);
  const single = selection.ids.length === 1;
  const rows = panelRows(items);
  const isSelected = (i: Item) => step !== 'export' && selection.ids.includes(i.id);
  const active = (k: number) => selection.section === null || selection.section === k;

  /** a divided strip in the step "effects": the chosen segment, and the borders to drag (SIM-35) */
  const divided = (s: Strip) => step === 'effects' && isSelected(s) && s.segments.length > 0;
  const segments = (s: Strip) => {
    const all = segmentLines(s);
    return (
      <>
        {all[segmentIn(selection, s)]!.map((line, k) => (
          <polyline key={k} points={list(line)} className="sim-selected sim-section" />
        ))}
        {all.map((lines, k) => {
          const at = lines[0]?.[0];
          if (!k || !at) return null;
          return (
            <g key={k} data-testid="segment-border">
              <Dot at={at} r={9 * unit} className="sim-handle" />
              <Dot at={at} r={grip} className="sim-grip" data-id={s.id} data-segment={k} />
            </g>
          );
        })}
      </>
    );
  };
  const stripLines = (s: Strip) => {
    const width = Math.max(band, 2 * housingReach(s));
    return s.sections.map((q, k) => {
      const line = path(q);
      const before = k ? path(s.sections[k - 1]!).at(-1)! : null;
      const at = { 'data-id': s.id, 'data-section': k };
      return (
        <g key={k}>
          <polyline points={list(line)} className="sim-hit" style={{ strokeWidth: width }} {...at} />
          {isSelected(s) && before && dist(before, line[0]!) > 6 && <polyline points={list([before, line[0]!])} className="sim-cable" />}
          {isSelected(s) && !divided(s) && active(k) && (
            <polyline points={list(line)} className={selection.section === k ? 'sim-selected sim-section' : 'sim-selected'} />
          )}
        </g>
      );
    });
  };
  const matrixLines = (m: Matrix) => (
    <>
      <polygon points={list(corners(m.points))} className="sim-hit sim-area" data-id={m.id} data-section={0} />
      {isSelected(m) && <polygon points={list(corners(m.points))} className="sim-selected" />}
    </>
  );

  /** way of the data line of each output through the matrix, first LED = dot, last LED = square */
  const wiring = (m: Matrix) => {
    const leds = matrixLeds(m);
    let at = 0;
    const parts = lines(m).map(({ length }) => leds.slice(at, (at += length)));
    return (
      <>
        {parts.map((own, k) => {
          const last = own.at(-1)!;
          return (
            <g key={k} data-testid="output-line">
              <polyline points={list(own)} className="sim-wire" />
              <rect x={last[0] - 5} y={last[1] - 5} width={10} height={10} className="sim-mark" />
              {(k > 0 || step === 'export') && <Dot at={own[0]!} r={6 * unit} className="sim-mark" />}
            </g>
          );
        })}
        {rows.length > 1 &&
          panelBoxes(m).map(([a, b], k) => (
            <text
              key={k}
              x={(a[0] + b[0]) / 2}
              y={(a[1] + b[1]) / 2 + 5 * unit}
              textAnchor="middle"
              className="sim-number"
              style={{ fontSize: 15 * unit }}
              data-testid="panel-number"
            >
              P{rows.filter((r) => r.id === m.id)[k]!.n}
            </text>
          ))}
      </>
    );
  };
  const marks = (i: Item): ReactNode => {
    const editable = isSelected(i) && drawing && single;
    const shapes = isStrip(i) ? i.sections : [{ shape: 'matrix' as const, points: i.points }];
    return (
      <>
        {!isStrip(i) && (step === 'export' || (isSelected(i) && drawing)) && wiring(i)}
        {editable &&
          shapes.map((s, k) =>
            !active(k)
              ? null
              : handles(s.shape, s.points).map((p, h) => (
                  <g key={`${k}-${h}`}>
                    <circle cx={p[0]} cy={p[1]} r={9 * unit} className="sim-handle" />
                    <Dot at={p} r={grip} className="sim-grip" data-id={i.id} data-section={k} data-handle={h} />
                  </g>
                )),
          )}
        {isStrip(i)
          ? step !== 'export' &&
            i.sections.map((s, k) => {
              const line = path(s);
              const points = along(line, 60);
              const [a, b] = [points[29]!, points[31]!];
              const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
              const movable = editable && isClosed(s) && active(k);
              return (
                <g key={k}>
                  <path d="M-8-8L8 0L-8 8z" transform={`translate(${b[0]} ${b[1]}) rotate(${angle}) scale(${unit})`} className="sim-mark" />
                  {movable ? (
                    <>
                      <Dot at={line[0]!} r={9 * unit} className="sim-mark sim-big" />
                      <Dot at={line[0]!} r={grip} className="sim-grip" data-id={i.id} data-section={k} data-start />
                    </>
                  ) : (
                    k === 0 && <Dot at={line[0]!} r={6 * unit} className="sim-mark" />
                  )}
                </g>
              );
            })
          : editable && (
              <>
                <Dot at={matrixStart(i)} r={9 * unit} className="sim-mark sim-big" />
                <Dot at={matrixStart(i)} r={grip} className="sim-grip" data-id={i.id} data-section={0} data-start />
              </>
            )}
      </>
    );
  };

  return (
    <>
      {items.map((i) => (
        <g key={i.id}>{isStrip(i) ? stripLines(i) : matrixLines(i)}</g>
      ))}
      {items.map((i, n) => {
        const at = isStrip(i) ? firstPoint(i) : i.points[0];
        return (
          <g key={i.id}>
            {marks(i)}
            {isStrip(i) && divided(i) && segments(i)}
            <text x={at[0] + 12 * unit} y={at[1] - 12 * unit} className="sim-number" style={{ fontSize: 15 * unit }}>
              {n + 1}
            </text>
          </g>
        );
      })}
      {(tool === 'line' || tool === 'arc') &&
        !append &&
        stripEnds(items).map(({ id, end, point }) => {
          const hot = hover !== null && dist(hover, point) < 1;
          return <Dot key={`${id}-${end}`} at={point} r={(hot ? 16 : 9) * unit} className={hot ? 'sim-end sim-hot' : 'sim-end'} />;
        })}
      {tool === 'scale' && known && (
        <>
          <polyline points={list(known.points)} className="sim-scale-line" style={{ strokeWidth: 3 * unit }} />
          {known.points.map((p, k) => (
            <circle key={k} cx={p[0]} cy={p[1]} r={9 * unit} className="sim-handle" />
          ))}
          <text
            x={(known.points[0][0] + known.points[1][0]) / 2}
            y={(known.points[0][1] + known.points[1][1]) / 2 - 12 * unit}
            className="sim-number"
            textAnchor="middle"
            style={{ fontSize: 18 * unit }}
          >
            {known.length === null ? '?' : `${format(known.length)} m`}
          </text>
        </>
      )}
      {frame && (
        <rect
          x={Math.min(frame[0][0], frame[1][0])}
          y={Math.min(frame[0][1], frame[1][1])}
          width={Math.abs(frame[0][0] - frame[1][0])}
          height={Math.abs(frame[0][1] - frame[1][1])}
          className="sim-frame"
        />
      )}
    </>
  );
}
