import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite blocks requests whose Host header it does not recognise (DNS-rebinding
// protection). Containers forward through their own hostnames, so without this
// a Codespace / Gitpod / tunnel URL gets a 403 "Blocked request".
//
// Override with VITE_ALLOWED_HOSTS="example.com,foo.example.com" if you deploy
// behind a different proxy. Adding a host is safer than disabling the check.
const env = ((globalThis as any).process?.env ?? {}) as Record<string, string | undefined>;
const allowedHosts = env.VITE_ALLOWED_HOSTS
  ? env.VITE_ALLOWED_HOSTS.split(',').map((h) => h.trim()).filter(Boolean)
  : [
      'localhost',
      '127.0.0.1',
      '.app.github.dev',      // GitHub Codespaces
      '.githubpreview.dev',   // legacy Codespaces domains
      '.gitpod.io',
      '.codesandbox.io',
      '.trycloudflare.com',   // cloudflared tunnels
    ];

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    allowedHosts,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Leaflet is only imported dynamically from /map, so it is already split
    // into its own chunk by the bundler. Keep the shell lean.
  },
});
