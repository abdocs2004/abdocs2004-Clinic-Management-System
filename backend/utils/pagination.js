export function parsePagination(query = {}, { defaultLimit = 50, maxLimit = 100 } = {}) {
  const hasPagination = query.page !== undefined || query.limit !== undefined;
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1
    ? Math.min(Math.floor(rawLimit), maxLimit)
    : defaultLimit;
  const skip = (page - 1) * limit;
  return { hasPagination, page, limit, skip };
}

export function buildMeta({ page, limit, total }) {
  return {
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit))
  };
}
