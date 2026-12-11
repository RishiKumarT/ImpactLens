import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { readConfig } from '../src/config/env.js';
import { SeedConflictError, seedDemoProjects } from '../src/demo/seed.js';

let stage = 'configuration';
try {
  dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
  const { MONGODB_URI } = readConfig();
  stage = 'connection';
  await connectDatabase(MONGODB_URI);
  stage = 'insertion';
  await seedDemoProjects(({ status, name, id }) => console.log(`${status}: ${name} (${id})`));
} catch (error) {
  if (stage === 'configuration' || error instanceof SeedConflictError) console.error(error.message);
  else if (stage === 'connection') console.error('Could not connect to MongoDB. Check MONGODB_URI and database availability.');
  else console.error('Could not finish seeding the demonstration projects. Check database write access and retry.');
  process.exitCode = 1;
} finally {
  try {
    await disconnectDatabase();
  } catch {
    console.error('Could not close the MongoDB connection.');
    process.exitCode = 1;
  }
}
