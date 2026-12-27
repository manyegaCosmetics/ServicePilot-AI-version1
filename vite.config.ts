import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {
  resolveAppEnvironment,
  resolveBackendFirebaseConfig,
  resolveFrontendFirebaseConfig,
} from './src/lib/firebaseConfig.ts';

export default defineConfig(() => {
  // Build-time fail-closed guard: when building for staging/preview or production,
  // abort immediately if required Firebase env vars are missing, partial, mismatched,
  // forbidden, or pointing staging at production. Local development builds stay untouched.
  const targetEnv = resolveAppEnvironment(process.env);
  if (targetEnv !== 'development') {
    resolveFrontendFirebaseConfig(process.env);
    resolveBackendFirebaseConfig(process.env);
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // Forward only the non-secret Vercel deployment tier so frontend config fails closed
    // on Preview/Production builds even when VITE_APP_ENV is omitted. Never expose secrets here.
    ...(process.env.VERCEL_ENV
      ? {
          define: {
            'import.meta.env.VERCEL_ENV': JSON.stringify(process.env.VERCEL_ENV),
          },
        }
      : {}),
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
