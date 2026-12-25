import { getIncident, listIncidents } from '../services/incidentQueryService.js';
import { incidentIdSchema, incidentListQuerySchema } from '../validators/incidentValidator.js';

export const incidentController = {
  list: async (req, res) => {
    const query = incidentListQuerySchema.parse(req.query);
    res.status(200).json(await listIncidents(req.userId, query));
  },
  get: async (req, res) => {
    const incidentId = incidentIdSchema.parse(req.params.id);
    res.status(200).json({ incident: await getIncident(req.userId, incidentId) });
  },
  listForMonitor: async (req, res) => {
    const query = incidentListQuerySchema.parse({ ...req.query, monitorId: req.params.id });
    res.status(200).json(await listIncidents(req.userId, query));
  },
};
