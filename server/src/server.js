import dotenv from 'dotenv';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase, pingDatabase } from './config/database.js';
import { readConfig } from './config/env.js';

async function start() {
  dotenv.config({ quiet: true });
  const { PORT, CLIENT_ORIGIN, MONGODB_URI } = readConfig();

  try {
    await connectDatabase(MONGODB_URI);
  } catch {
    throw new Error('Could not connect to MongoDB. Check MONGODB_URI and database availability.');
  }

  const app = createApp({ clientOrigin: CLIENT_ORIGIN, pingDatabase });
  const host = '127.0.0.1';
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(PORT, host, (error) => {
      if (error) reject(new Error(`Could not listen on ${host}:${PORT} (${error.code}).`));
      else resolve(listener);
    });
  });

  console.log(`ImpactLens API listening at http://${host}:${PORT} with MongoDB connected.`);

  function shutdown() {
    server.close(() => {
      disconnectDatabase().catch(() => {
        console.error('Could not close the MongoDB connection.');
        process.exitCode = 1;
      });
    });
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  await start();
} catch (error) {
  console.error(error.message);
  try {
    await disconnectDatabase();
  } catch {
    console.error('Could not close the MongoDB connection.');
  }
  process.exitCode = 1;
}
