import { defineConfig } from 'vite';

// Vite 5 rejects unknown Host headers by default. Allow the preview hostnames for this chat.
const hosts = [
  'pv-5a178f8f2ef0-agent37-b1c1ce31-5073-4c13-9bba-664b9193db30.freebuff.site',
  '6hepf6nrpw-3000.agent37.app',
];
if (process.env.PREVIEW_HOST) hosts.push(process.env.PREVIEW_HOST);

export default defineConfig({
  server: { allowedHosts: hosts },
  preview: { allowedHosts: hosts },
});
