import { defineConfig, type Plugin } from 'vite';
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

/**
 * A PR preview must be one JS and one CSS file (tools/assemble-previews.mjs), and it is the only build that asks to inline
 * every asset. Only there are the lazily loaded sandboxes folded into the one bundle.
 */
const oneFileForPreviews: Plugin = {
  name: 'one-file-for-previews',
  config(config) {
    if (Number(config.build?.assetsInlineLimit) < 100_000_000 || config.build?.assetsInlineLimit === undefined) return;
    return { build: { cssCodeSplit: false, rollupOptions: { output: { inlineDynamicImports: true } } } };
  },
};

// Relative base so the build works from any subfolder, such as the games site on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react(), oneFileForPreviews],
  define: { __COMMIT__: JSON.stringify(commit()) },
});
