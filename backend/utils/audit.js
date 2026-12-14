import AuditLog from '../models/AuditLog.js';

export async function audit(req, action, entity, entityId, metadata = {}) {
  try {
    return await AuditLog.create({
      user: req?.user?._id,
      action,
      entity,
      entityId: String(entityId ?? ''),
      metadata
    });
  } catch (error) {
    console.error('AuditLog error:', error);
    return null;
  }
}
