import { Component } from 'react';
import type { ReactNode } from 'react';
import { messageOfThrown } from '../lib/thrown';
import './CrashScreen.css';

interface CrashScreenProps {
  children: ReactNode;
}

interface CrashScreenState {
  crash: { detail: string | null } | null;
}

/**
 * Shows its children or, once they have thrown while rendering, that the page does not work and
 * why, where React would leave it blank. The texts are in English and not in the language files,
 * because a language file that cannot be used is one of the reasons to be here.
 */
export class CrashScreen extends Component<CrashScreenProps, CrashScreenState> {
  override state: CrashScreenState = { crash: null };

  static getDerivedStateFromError(thrown: unknown): CrashScreenState {
    return { crash: { detail: messageOfThrown(thrown) } };
  }

  override render(): ReactNode {
    const { crash } = this.state;
    if (crash === null) return this.props.children;
    return (
      <main className="crash-screen" lang="en">
        <h1>Sky Tracker</h1>
        <div className="notice notice--error" role="alert">
          <p>
            <strong>The page cannot be shown because of an error in the app.</strong>
          </p>
          {crash.detail !== null && <p>{crash.detail}</p>}
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload the page
        </button>
      </main>
    );
  }
}
