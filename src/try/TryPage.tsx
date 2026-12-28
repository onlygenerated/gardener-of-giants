import { Component, Suspense, lazy, type ReactNode } from 'react';
import { SandboxList } from './SandboxList';
import { sandboxes } from './sandboxes';
import './try.css';

class Broken extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: String(error) };
  }
  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <div className="try-note">
        <h1>This sandbox broke</h1>
        <p>{this.state.error}</p>
        <button type="button" onClick={() => location.reload()}>
          Reload
        </button>
        <p>
          <a href="?try=">All sandboxes</a>
        </p>
      </div>
    );
  }
}

/** The page at ?try=name: that sandbox full screen, without the game or its save. An unknown name shows the list. */
export function TryPage({ name }: { name: string }) {
  const sandbox = sandboxes.find((s) => s.name === name);
  if (!sandbox) {
    return (
      <div className="try-note">
        <h1>Sandboxes</h1>
        {name && <p>There is no sandbox called {name}.</p>}
        <SandboxList />
        <p>
          <a href="?">Back to the game</a>
        </p>
      </div>
    );
  }
  const Screen = lazy(sandbox.load);
  return (
    <div className="try-screen">
      <Broken>
        <Suspense fallback={<p className="try-note">Loading...</p>}>
          <Screen />
        </Suspense>
      </Broken>
    </div>
  );
}
