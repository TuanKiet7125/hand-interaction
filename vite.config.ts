import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves a project site from /<repo-name>/.
// The deploy workflow sets BASE_PATH from the repository name; override it
// with BASE_PATH=/ for a <username>.github.io repository or a custom domain.
// `vite preview` also reports command 'serve', so it must keep the build base.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'serve' && !isPreview ? '/' : (process.env.BASE_PATH ?? '/hand-interaction/'),
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
}));
