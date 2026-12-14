import mongoose from 'mongoose';
import { dayKey } from './clock.js';

const counterSchema = new mongoose.Schema({ _id: String, sequence: { type: Number, default: 0 } });
const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

export async function nextPatientSerial() {
  const counter = await Counter.findByIdAndUpdate(
    'patient', { $inc: { sequence: 1 } }, { new: true, upsert: true }
  );
  return `CL-${String(counter.sequence).padStart(6, '0')}`;
}

export async function nextQueueNumber(specialtyId, date = new Date()) {
  const key = `queue:${specialtyId}:${dayKey(date)}`;
  const counter = await Counter.findByIdAndUpdate(
    key, { $inc: { sequence: 1 } }, { new: true, upsert: true }
  );
  return counter.sequence;
}

export async function nextNumber(kind) {
  const ns = process.env.COUNTER_NAMESPACE_OVERRIDE || '';
  const key = `${ns}billing:${kind}`;
  const counter = await Counter.findByIdAndUpdate(
    key, { $inc: { sequence: 1 } }, { new: true, upsert: true }
  );
  const prefix = kind === 'invoice' ? 'INV' : kind === 'payment' ? 'RCT' : kind.toUpperCase();
  return `${prefix}-${String(counter.sequence).padStart(6, '0')}`;
}
