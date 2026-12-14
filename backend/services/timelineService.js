import { PERMISSIONS } from '../config/permissions.js';
import { buildMeta } from '../utils/pagination.js';
import { visitsProvider } from './timeline/visitsProvider.js';
import { dentalProvider } from './timeline/dentalProvider.js';
import { prescriptionsProvider } from './timeline/prescriptionsProvider.js';
import { radiologyProvider } from './timeline/radiologyProvider.js';
import { attachmentsProvider } from './timeline/attachmentsProvider.js';

const MAX_EVENTS_PER_PROVIDER = 200;
const providers = [];

export function registerTimelineProvider(provider) {
  if (!provider?.key || !provider?.requires || typeof provider?.fetch !== 'function') {
    throw new Error('Invalid timeline provider');
  }
  providers.push(provider);
}

registerTimelineProvider(visitsProvider);
registerTimelineProvider(dentalProvider);
registerTimelineProvider(prescriptionsProvider);
registerTimelineProvider(radiologyProvider);
registerTimelineProvider(attachmentsProvider);

export async function getPatientTimeline(patientId, user, { page = 1, limit = 30, types = [] } = {}) {
  const allowedProviders = providers.filter((p) => {
    const roles = PERMISSIONS[p.requires];
    const hasPerm = Array.isArray(roles) && roles.includes(user.role);
    const matchesType = types.length === 0 || types.includes(p.key);
    return hasPerm && matchesType;
  });

  const chunks = await Promise.all(
    allowedProviders.map((p) => p.fetch(patientId, { limit: MAX_EVENTS_PER_PROVIDER }))
  );

  const merged = chunks
    .flat()
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const total = merged.length;
  const skip = (page - 1) * limit;
  const items = merged.slice(skip, skip + limit);

  return {
    items,
    meta: buildMeta({ page, limit, total })
  };
}
