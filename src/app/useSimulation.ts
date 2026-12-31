import { useEffect, useRef, useState, type RefObject } from 'react';
import { pixelSpots } from '../core/leds';
import type { Item } from '../core/model';
import { Simulation } from '../engine/simulation';
import { LightRenderer } from '../render/light';
import { useApp } from './store';

export type EngineState = 'loading' | 'ready' | 'error';

/** Loads WLED once for the page. */
export function useSimulation(): { simulation: Simulation | null; state: EngineState } {
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    Simulation.load()
      .then((s) => active && setSimulation(s))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);
  return { simulation, state: failed ? 'error' : simulation ? 'ready' : 'loading' };
}

/** Runs WLED and draws its output on the canvas; also redraws after every change while paused (SIM-18). */
export function useLight(canvas: RefObject<HTMLCanvasElement | null>, simulation: Simulation | null): void {
  const frame = useRef(0);
  useEffect(() => {
    if (!simulation || !canvas.current) return;
    const renderer = new LightRenderer(canvas.current);
    let drawn: Item[] | null = null;
    let spots = pixelSpots([]);
    let ok = false;
    let last = performance.now();
    const follow = () => {
      useApp.getState().fillSettings((effect, current) => simulation.effectDefaults(effect, current));
      const { items, brightness, running } = useApp.getState();
      try {
        ok = simulation.sync({ items, brightness }, !running);
      } catch (e) {
        // the page must stay usable, otherwise a saved project could lock it for good
        console.error(e);
        ok = false;
      }
      // single LEDs only within WLED's limits: far more of them would block the browser
      const shown = ok ? items : [];
      if (shown !== drawn) spots = pixelSpots(shown);
      drawn = shown;
    };
    const draw = () => {
      const s = useApp.getState();
      const look = { photo: s.photoLevel, glow: s.glow, emphasize: !s.running || s.step === 'draw' };
      renderer.draw(s.items, spots, ok ? simulation.pixels() : new Uint32Array(), ok ? simulation.brightness() : 0, look);
    };
    const tick = (now: number) => {
      frame.current = requestAnimationFrame(tick);
      const ms = Math.round(now - last);
      last += ms;
      if (!useApp.getState().running) return;
      if (ok) simulation.frame(ms);
      draw();
    };
    const changed = () => {
      follow();
      if (!useApp.getState().running) draw();
    };
    changed();
    const stop = useApp.subscribe(changed);
    frame.current = requestAnimationFrame(tick);
    return () => {
      stop();
      cancelAnimationFrame(frame.current);
    };
  }, [canvas, simulation]);
}
