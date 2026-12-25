import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateIncidentLifecycle } from '../src/services/incidentService.js';

const monitor = { _id: '507f1f77bcf86cd799439011', userId: '507f1f77bcf86cd799439012', isActive: true };
function model() {
  const state = { open: null, created: [], updates: [] };
  return {
    state,
    findOne() { const query = { session() { return query; }, lean: async () => state.open }; return query; },
    async create(records) { const incident = { _id: `incident-${state.created.length + 1}`, ...records[0] }; state.created.push(incident); state.open = incident; return [incident]; },
    async updateOne(filter, update) { state.updates.push({ filter, update }); if (state.open && filter.status === 'OPEN' && update.$set.status === 'RESOLVED') state.open = { ...state.open, ...update.$set }; return { matchedCount: state.open ? 1 : 0 }; },
  };
}
const failure = (time) => ({ outcome: 'failure', status: 'DOWN', checkedAt: new Date(time), errorCategory: 'timeout', errorMessage: 'The target request timed out.' });
const success = (time, status = 'UP') => ({ outcome: 'success', status, checkedAt: new Date(time), errorCategory: null, errorMessage: null });

test('opens on the second DOWN and does not duplicate an open incident', async () => {
  const IncidentModel = model();
  await evaluateIncidentLifecycle({ monitor, result: failure(1), failureCount: 1, successCount: 0, IncidentModel });
  assert.equal(IncidentModel.state.created.length, 0);
  await evaluateIncidentLifecycle({ monitor, result: failure(2), failureCount: 2, successCount: 0, IncidentModel });
  await evaluateIncidentLifecycle({ monitor, result: failure(3), failureCount: 3, successCount: 0, IncidentModel });
  assert.equal(IncidentModel.state.created.length, 1);
  assert.equal(IncidentModel.state.updates.length, 1);
});

test('resolves only after two successful checks and allows a later incident', async () => {
  const IncidentModel = model();
  await evaluateIncidentLifecycle({ monitor, result: failure(1), failureCount: 2, successCount: 0, IncidentModel });
  await evaluateIncidentLifecycle({ monitor, result: success(2), failureCount: 0, successCount: 1, IncidentModel });
  assert.equal(IncidentModel.state.open.status, 'OPEN');
  await evaluateIncidentLifecycle({ monitor, result: success(3), failureCount: 0, successCount: 2, IncidentModel });
  assert.equal(IncidentModel.state.open.status, 'RESOLVED');
  IncidentModel.state.open = null;
  await evaluateIncidentLifecycle({ monitor, result: failure(4), failureCount: 2, successCount: 0, IncidentModel });
  assert.equal(IncidentModel.state.created.length, 2);
});

test('DEGRADED is successful, while inactive and paused monitors do not change incidents', async () => {
  const IncidentModel = model();
  await evaluateIncidentLifecycle({ monitor, result: success(1, 'DEGRADED'), failureCount: 0, successCount: 1, IncidentModel });
  assert.equal(IncidentModel.state.created.length, 0);
  await evaluateIncidentLifecycle({ monitor: { ...monitor, isActive: false }, result: failure(2), failureCount: 2, successCount: 0, IncidentModel });
  await evaluateIncidentLifecycle({ monitor, result: { ...failure(3), status: 'PAUSED' }, failureCount: 2, successCount: 0, IncidentModel });
  assert.equal(IncidentModel.state.created.length, 0);
});
