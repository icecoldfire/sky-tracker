import { useState } from 'react';
import { App } from './App';
import { CrashScreen } from './components/CrashScreen';
import { LanguageProvider } from './i18n/LanguageProvider';
import { createBrowserSkyData } from './skyData/browserSkyData';
import { SkyDataContext } from './skyData/context';

/** The app on the catalogue, the storage and the worker of the browser. */
function AppOnBrowserData() {
  const [skyData] = useState(createBrowserSkyData);
  return (
    <SkyDataContext value={skyData}>
      <App />
    </SkyDataContext>
  );
}

/** Everything on the page. What fails while it starts, a faulty language file say, is shown. */
export function BrowserApp() {
  return (
    <CrashScreen>
      <LanguageProvider>
        <AppOnBrowserData />
      </LanguageProvider>
    </CrashScreen>
  );
}
