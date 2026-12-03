function check(ok, code = 'VALIDATION_ERROR') {
  if (!ok) throw Object.assign(new Error(code), { code, publicError: true })
}
function detail(row, role, now) {
  check(row && !(row.hidden || []).includes(role), 'NOT_FOUND')
  const own = row.authorRole === role
  check(own || row.status !== 'draft', 'NOT_FOUND')
  const dead = ['retracted', 'canceled'].includes(row.status)
  const locked = !own && row.type === 'letter' && row.unlockAt > now
  const readable = !dead && !locked
  const {
    id,
    type,
    title,
    status,
    authorRole,
    createdAt,
    version,
    readBy = [],
  } = row
  const dto = {
    id,
    type,
    title,
    status,
    authorRole,
    createdAt,
    version,
    readBy,
    locked,
    canRead: readable,
    canEdit: own && status === 'draft',
    canCancel: (own || type === 'decision') && status === 'pending',
    canRetract: own && status === 'sent',
    replies: readable ? row.replies || [] : [],
  }
  if (type === 'letter') {
    Object.assign(dto, { kind: row.kind, unlockAt: row.unlockAt })
    if (readable)
      Object.assign(dto, {
        text: row.text,
        mediaId: row.mediaId,
        mediaKind: row.mediaId ? row.mediaKind : null,
      })
  }
  if (type === 'photo' && readable) {
    dto.theme = title
    dto.revealed = status === 'revealed'
    dto.contributions = ['me', 'ta'].map((owner) => ({
      role: owner,
      submitted: !!row.photos[owner],
      ...(row.photos[owner] && (owner === role || dto.revealed)
        ? { mediaId: row.photos[owner] }
        : {}),
    }))
  }
  if (type === 'decision' && readable)
    Object.assign(dto, {
      options: row.options,
      ownChoices: row.answers[role] || [],
      answeredRoles: Object.keys(row.answers),
      revealed: status === 'revealed',
      resultIndex: row.resultIndex ?? null,
      noMatch: status === 'revealed' && row.resultIndex === null,
    })
  return dto
}
module.exports = { check, detail }
