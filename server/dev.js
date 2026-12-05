import app from './index.js';
import { createServer } from 'vite';
import { listenLocal } from './listen.js';

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'spa',
});
app.use(vite.middlewares);
const server = await listenLocal(app, {
  preferredPort: Number(process.env.PORT || 3001),
  logMessage: (port) => `Service Operations running at http://127.0.0.1:${port}`,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close();
    await vite.close();
    process.exit(0);
  });
}
