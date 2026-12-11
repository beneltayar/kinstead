import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative base so the build works under GitHub Pages' /kinstead/ path.
  base: './',
  plugins: [react()],
  server: { host: true, port: 5173 },
});
