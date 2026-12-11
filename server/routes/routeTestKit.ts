/** Test helper: minimal express app + 127.0.0.1 listener for route-module tests (no network beyond loopback). */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

export interface TestServer {
  app: Express;
  base: string;
  close: () => Promise<void>;
}

/** Same 500 contract as server/app.ts: generic body, never the error message or stack. */
export function testErrorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  void err;
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Unexpected server error.' });
}

export async function startRouteApp(register: (app: Express) => void): Promise<TestServer> {
  const app = express();
  app.use(express.json());
  register(app);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND' });
  });
  app.use(testErrorHandler);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    app,
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Fake admin guard: `Authorization: Bearer secret` passes, no header -> 401, wrong -> 403. */
export const fakeAdmin: RequestHandler = (req, res, next) => {
  const h = req.header('authorization');
  if (!h) {
    res.status(401).json({ error: 'UNAUTHORIZED' });
    return;
  }
  if (h !== 'Bearer secret') {
    res.status(403).json({ error: 'FORBIDDEN' });
    return;
  }
  next();
};

export const ADMIN_HEADERS = { authorization: 'Bearer secret' };
