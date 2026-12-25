import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  getMonitorCheckHistory,
  listMonitors,
  pauseMonitor,
  resumeMonitor,
  updateMonitor,
} from '../services/monitorService.js';
import { createMonitorSchema, monitorIdSchema, updateMonitorSchema } from '../validators/monitorValidator.js';
import { healthCheckHistoryQuerySchema } from '../validators/healthCheckValidator.js';

export const monitorController = {
  list: async (req, res) => res.status(200).json({ monitors: await listMonitors(req.userId) }),
  create: async (req, res) => {
    const input = createMonitorSchema.parse(req.body);
    const monitor = await createMonitor(req.userId, input);
    res.status(201).json({ monitor });
  },
  get: async (req, res) => {
    const monitorId = monitorIdSchema.parse(req.params.id);
    res.status(200).json({ monitor: await getMonitor(req.userId, monitorId) });
  },
  checks: async (req, res) => {
    const monitorId = monitorIdSchema.parse(req.params.id);
    const query = healthCheckHistoryQuerySchema.parse(req.query);
    const healthChecks = await getMonitorCheckHistory(req.userId, monitorId, query);
    res.status(200).json({ healthChecks });
  },
  update: async (req, res) => {
    const monitorId = monitorIdSchema.parse(req.params.id);
    const input = updateMonitorSchema.parse(req.body);
    res.status(200).json({ monitor: await updateMonitor(req.userId, monitorId, input) });
  },
  remove: async (req, res) => {
    const monitorId = monitorIdSchema.parse(req.params.id);
    await deleteMonitor(req.userId, monitorId);
    res.status(204).end();
  },
  pause: async (req, res) => {
    const monitorId = monitorIdSchema.parse(req.params.id);
    res.status(200).json({ monitor: await pauseMonitor(req.userId, monitorId) });
  },
  resume: async (req, res) => {
    const monitorId = monitorIdSchema.parse(req.params.id);
    res.status(200).json({ monitor: await resumeMonitor(req.userId, monitorId) });
  },
};
