import mongoose from 'mongoose';

const failureTitle = () => 'Monitor is unavailable';

export async function evaluateIncidentLifecycle({ monitor, result, failureCount, successCount, IncidentModel, session }) {
  if (!monitor.isActive || result.status === 'PAUSED' || result.status === 'UNKNOWN') return;
  const monitorId = monitor._id ?? monitor.id;
  if (!mongoose.isValidObjectId(monitorId) || !mongoose.isValidObjectId(monitor.userId)) return;

  if (result.outcome === 'failure' && result.status === 'DOWN' && failureCount >= 2) {
    const existing = await IncidentModel.findOne({ monitorId, status: 'OPEN' }).session(session).lean();
    if (existing) {
      await IncidentModel.updateOne(
        { _id: existing._id, status: 'OPEN' },
        { $set: { lastFailureAt: result.checkedAt, failureCategory: result.errorCategory, failureReason: result.errorMessage } },
        { session },
      );
      return;
    }
    try {
      await IncidentModel.create([{
        monitorId,
        userId: monitor.userId,
        title: failureTitle(),
        status: 'OPEN',
        severity: 'high',
        failureCategory: result.errorCategory,
        failureReason: result.errorMessage,
        openedAt: result.checkedAt,
        lastFailureAt: result.checkedAt,
      }], { session });
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    return;
  }

  if (result.outcome === 'success' && successCount >= 2) {
    await IncidentModel.updateOne(
      { monitorId, userId: monitor.userId, status: 'OPEN' },
      { $set: { status: 'RESOLVED', resolvedAt: result.checkedAt, recoveryAt: result.checkedAt, recoveryStatus: result.status } },
      { session },
    );
  }
}
