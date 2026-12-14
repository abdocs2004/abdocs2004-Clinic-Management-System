import mongoose from 'mongoose';

mongoose.set('toJSON', { virtuals: true });

export async function connectDatabase() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  mongoose.set('strictQuery', true);
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected');
}

// 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
export function databaseReadyState() {
  return mongoose.connection.readyState;
}
