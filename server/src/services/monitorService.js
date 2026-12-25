import mongoose from 'mongoose';
import { HealthCheck } from '../models/HealthCheck.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { getMonitoringPolicy } from './monitoringPolicy.js';
import { validateMonitorUrl } from '../utils/urlSafety.js';
import { HttpError } from '../utils/httpError.js';

const publicMonitor = (monitor) => {
  if (!monitor) return monitor;
  const plain = monitor.toObject ? monitor.toObject({ virtuals: true }) : { ...monitor };
  if (plain._id !== undefined && plain.id === undefined) plain.id = plain._id.toString();
  return plain;
};

export async function listMonitors(userId) {
  const monitors = await Monitor.find({ userId }).sort({ createdAt: -1 }).lean();
  return monitors.map(publicMonitor);
}

export async function createMonitor(userId, input) {
  const url = await validateMonitorUrl(input.url);
  const policy = getMonitoringPolicy(input.provider, input.tier);
  const monitor = await Monitor.create({
    ...input,
    url,
    userId,
    method: 'GET',
    policy,
    status: 'UNKNOWN',
    isActive: true,
    failureCount: 0,
    successCount: 0,
    nextCheckAt: new Date(),
  });
  return publicMonitor(monitor);
}

export async function getMonitor(userId, monitorId) {
  const monitor = await Monitor.findOne({ _id: monitorId, userId }).lean();
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  return publicMonitor(monitor);
}

export async function updateMonitor(userId, monitorId, input) {
  const existing = await Monitor.findOne({ _id: monitorId, userId });
  if (!existing) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  const updates = { ...input };
  if (updates.url !== undefined) updates.url = await validateMonitorUrl(updates.url);
  const provider = updates.provider ?? existing.provider;
  const tier = updates.tier ?? existing.tier;
  if (updates.provider !== undefined || updates.tier !== undefined) {
    updates.policy = getMonitoringPolicy(provider, tier);
    updates.nextCheckAt = new Date();
  }
  const monitor = await Monitor.findOneAndUpdate(
    { _id: monitorId, userId },
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  return publicMonitor(monitor);
}

export async function deleteMonitor(userId, monitorId) {
  const session = await mongoose.startSession();
  let deleted = false;
  try {
    await session.withTransaction(async () => {
      const monitor = await Monitor.findOneAndDelete({ _id: monitorId, userId }, { session });
      if (!monitor) return;
      await HealthCheck.deleteMany({ monitorId, userId }, { session });
      await Incident.deleteMany({ monitorId, userId }, { session });
      deleted = true;
    });
  } finally {
    await session.endSession();
  }
  if (!deleted) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
}

export async function getMonitorCheckHistory(userId, monitorId, { limit, before } = {}) {
  const monitor = await Monitor.exists({ _id: monitorId, userId });
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');

  const filter = { monitorId, userId };
  if (before) filter.checkedAt = { $lt: before };
  return HealthCheck.find(filter).sort({ checkedAt: -1, _id: -1 }).limit(limit).lean();
}

export async function pauseMonitor(userId, monitorId) {
  const monitor = await Monitor.findOneAndUpdate(
    { _id: monitorId, userId },
    { $set: { isActive: false, status: 'PAUSED' } },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  return publicMonitor(monitor);
}

export async function resumeMonitor(userId, monitorId) {
  const monitor = await Monitor.findOneAndUpdate(
    { _id: monitorId, userId },
    { $set: { isActive: true, status: 'UNKNOWN', failureCount: 0, successCount: 0, nextCheckAt: new Date() } },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  return publicMonitor(monitor);
}
