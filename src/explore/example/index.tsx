import { useState } from 'react';
import './example.css';

// A sandbox is a folder in src/explore/ whose index.tsx has a default export (the whole screen) and whose about.json
// gives its title and one line. It opens at ?try=<folder name>. Keep everything it needs inside its folder.

function Counter({ onRestart }: { onRestart(): void }) {
  const [count, setCount] = useState(0);
  return (
    <main className="example">
      <h1>Example</h1>
      <p>Tapped {count} times.</p>
      <button type="button" onClick={() => setCount(count + 1)}>
        Tap
      </button>
      <button type="button" onClick={onRestart}>
        Restart
      </button>
    </main>
  );
}

export default function Example() {
  const [run, setRun] = useState(0);
  return <Counter key={run} onRestart={() => setRun(run + 1)} />;
}
