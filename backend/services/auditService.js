import AuditLog from '../models/AuditLog.js';
import { startOfDay, endOfDay } from '../utils/clock.js';
import { buildMeta } from '../utils/pagination.js';

export async function listAuditLogs(filters = {}, pagination = { page: 1, limit: 50, skip: 0 }) {
  const query = {};
  if (filters.user) query.user = filters.user;
  if (filters.action) query.action = filters.action;
  if (filters.entity) query.entity = filters.entity;
  if (filters.entityId) query.entityId = filters.entityId;

  if (filters.from || filters.to) {
    query.createdAt = {};
    if (filters.from) {
      const fromDate = new Date(filters.from);
      if (!Number.isNaN(fromDate.getTime())) query.createdAt.$gte = startOfDay(fromDate);
    }
    if (filters.to) {
      const toDate = new Date(filters.to);
      if (!Number.isNaN(toDate.getTime())) query.createdAt.$lte = endOfDay(toDate);
    }
    if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(query)
      .populate('user', 'name role')
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit),
    AuditLog.countDocuments(query)
  ]);

  return { logs, meta: buildMeta({ page: pagination.page, limit: pagination.limit, total }) };
}

export async function distinctActions() {
  const actions = await AuditLog.distinct('action');
  return actions.sort();
}
