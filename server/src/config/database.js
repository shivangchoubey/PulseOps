import mongoose from 'mongoose';

export async function connectDatabase(uri) {
  if (!uri) return false;

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });

  return true;
}

export function getDatabaseStatus(isConfigured) {
  if (!isConfigured) return 'not_configured';
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
