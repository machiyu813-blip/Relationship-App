const FILTERS = ['all', 'received', 'sent']

function encodeCursor(row, filter) {
  return Buffer.from(JSON.stringify({
    phase: row.createdAt === null ? 'undated' : 'dated',
    at: row.createdAt,
    id: row.id,
    filter,
  })).toString('base64url')
}

function decodeCursor(value, filter) {
  if (!value) return null
  if (typeof value !== 'string' || value.length > 1024 || !/^[\w-]+$/.test(value)) throw Error('INVALID_CURSOR')
  const cursor = JSON.parse(Buffer.from(value, 'base64url').toString())
  if (!cursor || cursor.filter !== filter || !['dated', 'undated'].includes(cursor.phase) ||
      typeof cursor.id !== 'string' || !/^[\w-]{1,128}$/.test(cursor.id) ||
      (cursor.phase === 'dated' ? !Number.isFinite(cursor.at) || cursor.at < 0 || cursor.at > 8640000000000000 : cursor.at !== null)) throw Error('INVALID_CURSOR')
  return cursor
}

function present(row, partners) {
  const from = partners.find(p => p.role === row.fromRole)
  const to = partners.find(p => p.role === row.toRole)
  const time = row.createdAt == null ? NaN : new Date(row.createdAt).getTime()
  return {
    id: row._id,
    fromRole: from?.role || '',
    toRole: to?.role || '',
    fromName: from?.name || '我们',
    toName: to?.name || '彼此',
    reason: typeof row.reason === 'string' ? row.reason : '',
    points: Number.isFinite(row.points) ? row.points : null,
    createdAt: Number.isFinite(time) ? time : null,
  }
}

async function listPraise(db, payload, partner, partners) {
  const filter = payload.filter || 'all'
  const limit = payload.limit === undefined ? 20 : payload.limit
  if (!FILTERS.includes(filter) || !Number.isInteger(limit) || limit < 1 || limit > 30) throw Error('INVALID_PRAISE_QUERY')
  const cursor = decodeCursor(payload.cursor, filter)
  const cmd = db.command
  const role = filter === 'received' ? { toRole: partner.role } : filter === 'sent' ? { fromRole: partner.role } : {}
  const rows = []
  if (cursor?.phase !== 'undated') {
    const conditions = [role, { createdAt: cmd.gte(new Date(0)) }]
    if (cursor) conditions.push(cmd.or([
      { createdAt: cmd.lt(new Date(cursor.at)) },
      { createdAt: new Date(cursor.at), _id: cmd.lt(cursor.id) },
    ]))
    const result = await db.collection('BonusEntries').where(cmd.and(conditions))
      .orderBy('createdAt', 'desc').orderBy('_id', 'desc').limit(limit + 1).get()
    rows.push(...result.data)
  }
  // Earlier versions always used server dates. Preserve any older undated entries too.
  if (rows.length < limit + 1) {
    const conditions = [role, cmd.or([{ createdAt: cmd.exists(false) }, { createdAt: cmd.eq(null) }])]
    if (cursor?.phase === 'undated') conditions.push({ _id: cmd.lt(cursor.id) })
    const result = await db.collection('BonusEntries').where(cmd.and(conditions))
      .orderBy('_id', 'desc').limit(limit + 1 - rows.length).get()
    rows.push(...result.data)
  }
  const items = rows.slice(0, limit).map(row => present(row, partners))
  return { items, nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1], filter) : null }
}

module.exports = { listPraise, present }
