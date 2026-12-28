import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Engine } from '../engine/engine';
import { DEFAULT_VERSION } from '../engine/versions';

/** Loads the engine and reports the WLED version and the number of effects (SIM-37). */
export function EngineStatus() {
  const { t } = useTranslation();
  const [effects, setEffects] = useState<number | 'error' | null>(null);
  useEffect(() => {
    let active = true;
    Engine.load()
      .then((e) => active && setEffects(e.effects().length))
      .catch(() => active && setEffects('error'));
    return () => {
      active = false;
    };
  }, []);
  return (
    <p className="mb-0" role="status">
      {effects === null && t('engine.loading')}
      {effects === 'error' && t('engine.error')}
      {typeof effects === 'number' && t('engine.ready', { version: DEFAULT_VERSION, count: effects })}
    </p>
  );
}
