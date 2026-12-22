import { app } from './app.ts';
import { getDb } from './store.ts';

// Warm the in-memory / /tmp store on cold start
getDb();

export default app;
