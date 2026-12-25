import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Shared styles first, so component styles (imported by the components) can refine them.
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import { App } from './App';
import { LanguageProvider } from './i18n/LanguageProvider';
import { applyTheme, loadThemeChoice } from './lib/theme';
import { createBrowserSkyData } from './skyData/browserSkyData';
import { SkyDataContext } from './skyData/context';

// Before the first paint, so that a chosen theme does not flash in after the system's.
applyTheme(loadThemeChoice());

const container = document.getElementById('root');
if (!container) throw new Error('index.html has no #root element.');
createRoot(container).render(
  <StrictMode>
    <LanguageProvider>
      <SkyDataContext value={createBrowserSkyData()}>
        <App />
      </SkyDataContext>
    </LanguageProvider>
  </StrictMode>,
);
