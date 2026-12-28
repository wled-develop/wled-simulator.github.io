import { useTranslation } from 'react-i18next';
import { AppFooter, AppHeader, pick, RainbowTitle, type Lang } from '../shared';
import { EngineStatus } from './EngineStatus';
import { site, titleColors } from './site';

/** Start of the simulator (S1): only shows that the WLED engine runs. Drawing and effects follow in S2-S4. */
export function App() {
  const { t, i18n } = useTranslation();
  return (
    <>
      <AppHeader site={site} />
      <main id="main" className="container">
        <RainbowTitle text={pick(site.title, i18n.language as Lang)} colors={titleColors} />
        <p className="text-body-secondary">{t('app.subtitle')}</p>
        <div className="card mt-3">
          <div className="card-body">
            <h2 className="h5">{t('app.progressTitle')}</h2>
            <p>{t('app.progressText')}</p>
            <EngineStatus />
          </div>
        </div>
        <p className="small text-body-secondary mt-3">
          {t('app.licence')} <a href="https://github.com/wled/WLED">WLED</a> ·{' '}
          <a href="https://github.com/wled-develop/wled-simulator.github.io">{t('app.source')}</a> ·{' '}
          <a href={`${import.meta.env.BASE_URL}licenses.txt`}>{t('app.licences')}</a>
        </p>
      </main>
      <AppFooter site={site} />
    </>
  );
}
