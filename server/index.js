import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api-handler.js';

const app = express();
app.use(cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] })); app.use(express.json());
for (const endpoint of ['health', 'services', 'usage', 'summary', 'insights', 'series']) {
  app.get(`/api/${endpoint}`, (req, res) => handleApiRequest(endpoint, req, res));
}
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'An unexpected server error occurred.' }); });
const port = Number(process.env.PORT || 3001);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.env.NODE_ENV !== 'test') app.listen(port, '127.0.0.1', () => console.log(`Service Usage API listening on http://127.0.0.1:${port}`));
export default app;
