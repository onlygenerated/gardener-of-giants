import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works from any subfolder, such as the games site on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
});
