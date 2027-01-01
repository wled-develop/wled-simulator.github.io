import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import i18n from 'i18next';
import './shared/styles/shared.scss';
import './app/app.scss';
import { countVisit, initI18n, pick, type Lang } from './shared';
import { App } from './app/App';
import { site } from './app/site';
import { start } from './app/start';
import de from './app/locales/de.json';
import en from './app/locales/en.json';

initI18n(site.languages, { de, en });
// index.html has the English title only
const setTitle = () => (document.title = pick(site.title, i18n.language as Lang));
setTitle();
i18n.on('languageChanged', setTitle);
start(i18n.t);
if (site.counter) countVisit();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
