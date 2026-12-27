import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  optimizeDeps: {
    // ONNX Runtime Web loads .wasm files dynamically; excluding avoids dev bundling issues.
    exclude: ['onnxruntime-web'],
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
