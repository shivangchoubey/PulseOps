import { Incident } from '../models/Incident.js';
import { HttpError } from '../utils/httpError.js';

export async function listIncidents(userId, query = {}, IncidentModel = Incident) {
  const filter = { userId };
  if (query.status) filter.status = query.status;
  if (query.monitorId) filter.monitorId = query.monitorId;
  const page = query.page ?? 1;
  const limit = query.limit ?? 25;
  const [incidents, total] = await Promise.all([
    IncidentModel.find(filter).sort({ openedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    IncidentModel.countDocuments(filter),
  ]);
  return { incidents, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getIncident(userId, incidentId, IncidentModel = Incident) {
  const incident = await IncidentModel.findOne({ _id: incidentId, userId }).lean();
  if (!incident) throw new HttpError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
  return incident;
}
