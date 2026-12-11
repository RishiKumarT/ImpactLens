import mongoose from 'mongoose';

export async function connectDatabase(uri) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 5000,
  });
  await pingDatabase();
}

export async function pingDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB is disconnected');
  }

  await mongoose.connection.db.command({ ping: 1 });
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}
