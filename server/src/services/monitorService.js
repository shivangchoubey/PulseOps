import { Monitor } from '../models/Monitor.js';
import { getMonitoringPolicy } from './monitoringPolicy.js';
import { validateMonitorUrl } from '../utils/urlSafety.js';
import { HttpError } from '../utils/httpError.js';

const publicMonitor = (monitor) => monitor?.toObject ? monitor.toObject() : monitor;

export async function listMonitors(userId) {
  return Monitor.find({ userId }).sort({ createdAt: -1 }).lean();
}

export async function createMonitor(userId, input) {
  const url = await validateMonitorUrl(input.url);
  const policy = getMonitoringPolicy(input.provider, input.tier);
  return Monitor.create({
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
}

export async function getMonitor(userId, monitorId) {
  const monitor = await Monitor.findOne({ _id: monitorId, userId }).lean();
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  return monitor;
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
    { new: true, runValidators: true },
  ).lean();
  return publicMonitor(monitor);
}

export async function deleteMonitor(userId, monitorId) {
  const result = await Monitor.deleteOne({ _id: monitorId, userId });
  if (result.deletedCount === 0) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
}

export async function pauseMonitor(userId, monitorId) {
  const monitor = await Monitor.findOneAndUpdate(
    { _id: monitorId, userId },
    { $set: { isActive: false, status: 'PAUSED' } },
    { new: true, runValidators: true },
  ).lean();
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  return monitor;
}

export async function resumeMonitor(userId, monitorId) {
  const monitor = await Monitor.findOneAndUpdate(
    { _id: monitorId, userId },
    { $set: { isActive: true, status: 'UNKNOWN', failureCount: 0, successCount: 0, nextCheckAt: new Date() } },
    { new: true, runValidators: true },
  ).lean();
  if (!monitor) throw new HttpError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  return monitor;
}
