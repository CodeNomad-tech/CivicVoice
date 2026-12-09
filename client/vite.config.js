import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Forward API calls to the Express server so cookies stay same-origin in development.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
