import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { Server as SocketIOServer } from 'socket.io';
import { app, setRealtimeEmitter } from './server/app.ts';
import { getDb } from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const server = http.createServer(app);

const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true,
  },
});

io.on('connection', (socket) => {
  socket.emit('data:connected', { connectedAt: new Date().toISOString() });
});

setRealtimeEmitter((event, payload) => {
  io.emit(event, payload);
});

async function startServer() {
  // Ensure database is initialized on boot
  getDb();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        next();
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[ClassRescue] Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[ClassRescue] Failed to start server:', err);
  process.exit(1);
});
