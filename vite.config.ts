import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error The game itself has no use for Node's types.
import { execSync } from 'node:child_process';

/** The commit this is built from, for playtest notes. */
function commit(): string {
  try {
    return String(execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })).trim();
  } catch {
    return 'unknown';
  }
}

// Relative base so the build works from any subfolder, such as the games site on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __COMMIT__: JSON.stringify(commit()) },
});
