import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
export default defineConfig({ root: 'industries', plugins: [react()], build: { outDir: '../dist-ind', emptyOutDir: true } });
