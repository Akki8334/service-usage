import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './index.js';
import { listenLocal } from './listen.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, '../dist');
app.use(express.static(clientDist));
app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));

await listenLocal(app, {
  preferredPort: Number(process.env.PORT || 3001),
  logMessage: (port) => `Service Operations preview running at http://127.0.0.1:${port}`,
});
