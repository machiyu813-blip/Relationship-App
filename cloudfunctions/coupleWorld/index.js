const crypto = require('crypto')
const partners = require('./partners.json')
const { check, detail } = require('./domain')
const { mp3Duration } = require('./audio')
const { DAY, ledger, sweep } = require('./collector')
const { CHUNK_BYTES, maxBytes, chunkId, decode, chunkCount, discardChunks, readChunk } = require('./media')
const { handleRoom } = require('./room')
const hash = (s) =>
  crypto.createHash('sha256').update(s).digest('hex').slice(0, 32)
const acts = 'WorldActivities',
  assets = 'MediaAssets'
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical)
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonical(v[k])]),
    )
  return v
}
function str(v, max) {
  check(typeof v === 'string' && v.trim() && v.length <= max)
  return v.trim()
}
async function get(db, col, id) {
  check(typeof id === 'string' && /^[\w-]{1,96}$/.test(id))
  try {
    return (await db.collection(col).doc(id).get()).data
  } catch (e) {
    if (/document.*(not exist|not found)/i.test(e.message)) return null
    throw e
  }
}
function put(db, col, id, row) {
  const { _id, ...data } = row
  return db.collection(col).doc(id).set({ data })
}
async function run(cloud, event) {
  const context = cloud.getWXContext()
  if (
    event.Type === 'Timer' &&
    event.TriggerName === 'world-media-sweep' &&
    !context.OPENID && !context.FROM_OPENID && !event.httpMethod && !event.requestContext
  ) {
    if (process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED !== 'true') return { disabled: true }
    return sweep(cloud, cloud.database(), { get, put, acts, assets })
  }
  const partner = partners.find((x) => x.openId === context.OPENID)
  check(partner, 'UNAUTHORIZED')
  const role = partner.role,
    db = cloud.database(),
    { action, payload: p = {} } = event
  const now = Date.now()
  const room = await handleRoom({ db, role, action, payload: p, now })
  if (room !== undefined) return room
  async function resolve(d, row) {
    const view = detail(row, role, now)
    if (row.type === 'memory') {
      const source = detail(await get(d, acts, row.sourceId), role, now)
      check(source.canRead && source.status !== 'draft', 'NOT_FOUND')
      view.source = source
      Object.assign(view, { sourceId: source.id, sourceType: source.type })
    }
    return view
  }
  if (action === 'getActivity' || action === 'getReplies') {
    const row = await get(db, acts, p.id)
    check(row && row.type === p.type, 'NOT_FOUND')
    const view = await resolve(db, row)
    let replies = view.replies,
      nextCursor = null
    if (view.canRead && row.replyCount) {
      const before =
        p.cursor === undefined ? row.replyCount + 1 : Number(p.cursor)
      check(Number.isSafeInteger(before) && before > 0)
      const page = await db
        .collection('WorldReplies')
        .where({ sourceId: row.id, sequence: db.command.lt(before) })
        .orderBy('sequence', 'desc')
        .limit(51)
        .get()
      replies = page.data
        .slice(0, 50)
        .map(({ id, authorRole, text, reaction, createdAt }) => ({
          id,
          authorRole,
          text,
          reaction,
          createdAt,
        }))
      nextCursor = page.data.length > 50 ? String(page.data[49].sequence) : null
    }
    return action === 'getReplies'
      ? { items: replies, nextCursor }
      : { ...view, replies, nextCursor }
  }
  if (['getWorld', 'getMemories', 'getWeeklyPaper'].includes(action)) {
    const items = []
    for (let skip = 0; ; skip += 100) {
      const { data } = await db
        .collection(acts)
        .orderBy('createdAt', 'desc')
        .orderBy('_id', 'desc')
        .skip(skip)
        .limit(100)
        .get()
      for (const row of data) {
        try {
          const v = await resolve(db, row)
          const summary = {
            id: v.id,
            type: v.type,
            title: v.title,
            status: v.status,
            authorRole: v.authorRole,
            createdAt: v.createdAt,
            availableAt: row.unlockAt || v.createdAt,
            version: v.version,
            unread: !v.readBy.includes(role) && v.canRead,
            locked: v.locked,
            requiresMyResponse: !!(v.canRead && v.status === 'pending' && (
              (v.type === 'photo' && v.contributions?.some(c => c.role === role && !c.submitted)) ||
              (v.type === 'decision' && !v.answeredRoles?.includes(role))
            )),
            subtitle: '',
          }
          if (action === 'getWeeklyPaper' && v.source) {
            const s = v.source
            summary.sourceId = s.id
            summary.sourceType = s.type
            summary.mediaIds =
              s.contributions?.map((x) => x.mediaId).filter(Boolean) ||
              (s.mediaKind === 'image' && s.mediaId ? [s.mediaId] : [])
            summary.excerpt =
              s.text?.slice(0, 160) ||
              s.options?.[s.resultIndex] ||
              s.theme ||
              s.title
          }
          if (v.type === 'photo' && v.status === 'revealed')
            summary.revealedAt = row.revealedAt || row.createdAt
          items.push(summary)
        } catch (e) {
          if (e.code !== 'NOT_FOUND') throw e
        }
      }
      if (data.length < 100) break
    }
    const memories = items.filter((x) => x.type === 'memory')
    if (action === 'getMemories') {
      let remaining = memories
      if (p.cursor != null) {
        check(typeof p.cursor === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(p.cursor))
        const bytes = Buffer.from(p.cursor, 'base64url')
        check(bytes.toString('base64url') === p.cursor)
        let tuple
        try { tuple = JSON.parse(bytes.toString('utf8')) } catch { check(false) }
        check(Array.isArray(tuple) && tuple.length === 2)
        const [time, id] = tuple
        check(Number.isSafeInteger(time) && time >= 0 && typeof id === 'string' && /^[a-f0-9]{32}$/.test(id))
        remaining = memories.filter(x => x.createdAt < time || (x.createdAt === time && x.id < id))
      }
      const page = remaining.slice(0, Math.max(1, Math.min(100, Number(p.limit) || 20)))
      const last = page[page.length - 1]
      return {
        items: page,
        nextCursor:
          page.length < remaining.length
            ? Buffer.from(JSON.stringify([last.createdAt,last.id])).toString('base64url')
            : null,
      }
    }
    if (action === 'getWeeklyPaper') {
      const day = 86400000,
        from =
          p.weekStart ??
          ((Math.floor((now + 8 * 3600000) / day + 3) / 7) | 0) * 7 * day -
            3 * day -
            8 * 3600000
      check(Number.isFinite(from))
      return {
        title: '我们这一周',
        from,
        to: from + 7 * day,
        items: memories.filter(
          (x) => x.createdAt >= from && x.createdAt < from + 7 * day,
        ),
      }
    }
    const space = await get(db, 'WorldSpace', 'home')
    const other = partners.find((x) => x.role !== role)
    const orders = await db
      .collection('RewardOrders')
      .where({ status: db.command.in(['pending', 'accepted']) })
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get()
    const order = orders.data[0]
    return {
      partner: { name: other.name, role: other.role },
      serverNow: now,
      space: {
        catName: space?.catName || '小猫',
        version: space?.version || 0,
        lastPetAt: space?.lastPetAt || null,
        lastPetBy: space?.lastPetBy || null,
        latestPhoto:
          items
            .filter((x) => x.type === 'photo' && x.status === 'revealed')
            .sort((a, b) => b.revealedAt - a.revealedAt)[0] || null,
        orderSticky: order ? { id: order._id, status: order.status } : null,
        memoryCount: memories.length,
      },
      activities: items.filter((x) => x.type !== 'memory'),
      memories,
      unreadCount: items.filter((x) => x.unread).length,
    }
  }
  function storage() {
    check(
      process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED === 'true',
      'MEDIA_UNAVAILABLE',
    )
  }
  if (action === 'readMedia') {
    storage()
    async function authorize(m) {
      check(m?.status === 'ready', 'NOT_FOUND')
      if (m.sourceId) {
        const view = await resolve(db, await get(db, acts, m.sourceId))
        check(
          view.canRead &&
            (view.mediaId === m.id ||
              view.contributions?.some((c) => c.mediaId === m.id)),
          'FORBIDDEN',
        )
      } else check(m.role === role, 'FORBIDDEN')
    }
    const m = await get(db, assets, p.id)
    await authorize(m)
    if (p.authorizeOnly === true) return { mimeType: m.mimeType }
    const segmented = p.offset !== undefined
    if (!segmented) {
      const bytes = (await cloud.downloadFile({ fileID: m.fileID })).fileContent
      check(bytes.length > 0 && bytes.length <= maxBytes(m.kind))
      return { base64: bytes.toString('base64'), mimeType: m.mimeType }
    }
    check(Number.isSafeInteger(p.offset) && p.offset >= 0 && p.offset < maxBytes(m.kind) && p.offset % CHUNK_BYTES === 0)
    const part = await readChunk(cloud, m, p.offset)
    await authorize(await get(db, assets, m.id))
    const end = p.offset + part.bytes.length
    return {
      base64: part.bytes.toString('base64'), mimeType: m.mimeType,
      totalBytes: part.totalBytes, nextOffset: end < part.totalBytes ? end : null,
    }
  }
  const request = str(p.requestId, 128),
    key = hash(role + '|' + request)
  const signature = hash(JSON.stringify([action, canonical(p)]))
  const id = hash(key + '|activity')
  let uploaded
  let uploadId
  let uploadedSize
  if (action === 'uploadMedia') {
    storage()
    const replay = await get(db, 'WorldCommands', key)
    if (replay) {
      check(replay.signature === signature, 'REQUEST_CONFLICT')
      return replay.result
    }
    const m = await get(db, assets, p.id)
    check(m?.role === role && m.status === 'reserved' && !m.sourceId && m.expiresAt > now, 'FORBIDDEN')
    const image = m.kind === 'image',
      max = (image ? 3 : 2) * 1048576
    let bytes
    if (p.chunked === true) {
      check(p.totalBytes === m.uploadBytes && p.base64 === undefined)
      const count = chunkCount(p.totalBytes, m.kind)
      const parts = await Promise.all(Array.from({ length: count }, (_, index) => get(db, ledger, chunkId(m.id, index))))
      bytes = Buffer.concat(parts.map((part, index) => {
        check(part?.state === 'chunk' && part.assetId === m.id && part.index === index && part.totalBytes === p.totalBytes && part.dueAt > now)
        const content = decode(part.base64, CHUNK_BYTES)
        check(content.length === Math.min(CHUNK_BYTES, p.totalBytes - index * CHUNK_BYTES))
        return content
      }))
      check(bytes.length === p.totalBytes)
    } else {
      check(!m.uploadBytes)
      bytes = decode(p.base64, max)
    }
    const header = bytes.subarray(0, 8).toString('hex')
    uploadedSize = bytes.length
    if (image)
      check(
        (p.mimeType === 'image/jpeg' && header.startsWith('ffd8ff')) ||
          (p.mimeType === 'image/png' && header === '89504e470d0a1a0a'),
      )
    else {
      const duration = mp3Duration(bytes)
      check(
        p.mimeType === 'audio/mpeg' &&
          duration > 0 &&
          duration <= 30000 &&
          Number.isFinite(p.durationMs) &&
          p.durationMs > 0 &&
          p.durationMs <= 30000,
      )
    }
    const prefix = process.env.COUPLE_WORLD_STORAGE_FILE_PREFIX
    check(/^cloud:\/\/[^/]+\/$/.test(prefix || ''), 'MEDIA_UNAVAILABLE')
    uploadId = crypto.randomBytes(16).toString('hex')
    const cloudPath = 'couple-world/' + m.id + '/' + uploadId
    const fileID = prefix + cloudPath
    await put(db, ledger, uploadId, {
      id: uploadId,
      assetId: m.id,
      fileID,
      state: 'uploading',
      dueAt: now + DAY,
    })
    uploaded = (await cloud.uploadFile({ cloudPath, fileContent: bytes }))
      .fileID
    if (uploaded !== fileID) {
      await put(db, ledger, uploadId, {
        id: uploadId,
        assetId: m.id,
        fileID: uploaded,
        state: 'mismatch',
        dueAt: now,
      })
      check(false, 'MEDIA_UNAVAILABLE')
    }
  }
  const result = await db.runTransaction(async (tx) => {
    const prior = await get(tx, 'WorldCommands', key)
    if (prior) {
      check(prior.signature === signature, 'REQUEST_CONFLICT')
      return prior.result
    }
    let result, eventAction
    if (['renameCat', 'petCat'].includes(action)) {
      const space = (await get(tx, 'WorldSpace', 'home')) || {
        version: 0,
        catName: '小猫',
      }
      if (action === 'renameCat') space.catName = str(p.name, 24)
      else Object.assign(space, { lastPetAt: now, lastPetBy: role })
      result = { id: 'home', version: ++space.version }
      await put(tx, 'WorldSpace', 'home', space)
    } else if (
      ['reserveMedia', 'uploadMediaChunk', 'uploadMedia', 'abandonMedia'].includes(action)
    ) {
      storage()
      let m
      if (action === 'reserveMedia') {
        check(
          (p.purpose === 'letter' && ['voice', 'image'].includes(p.kind)) ||
            (p.purpose === 'photo' && p.kind === 'image'),
        )
        m = {
          id,
          role,
          purpose: p.purpose,
          kind: p.kind,
          status: 'reserved',
          version: 0,
          expiresAt: now + DAY,
        }
      } else {
        m = await get(tx, assets, p.id)
        check(
          m?.role === role && !m.sourceId && m.status !== 'abandoned',
          'FORBIDDEN',
        )
        if (action === 'uploadMediaChunk') {
          check(m.status === 'reserved' && m.expiresAt > now, 'FORBIDDEN')
          const count = chunkCount(p.totalBytes, m.kind)
          check(Number.isSafeInteger(p.index) && p.index >= 0 && p.index < count)
          check(!m.uploadBytes || m.uploadBytes === p.totalBytes, 'REQUEST_CONFLICT')
          const bytes = decode(p.base64, CHUNK_BYTES)
          check(bytes.length === Math.min(CHUNK_BYTES, p.totalBytes - p.index * CHUNK_BYTES))
          const partId = chunkId(m.id, p.index)
          const priorPart = await get(tx, ledger, partId)
          check(!priorPart || priorPart.base64 === p.base64, 'REQUEST_CONFLICT')
          if (!priorPart) await put(tx, ledger, partId, {
            id: partId, assetId: m.id, index: p.index, totalBytes: p.totalBytes,
            base64: p.base64, state: 'chunk', dueAt: m.expiresAt,
          })
          m.uploadBytes = p.totalBytes
        } else if (action === 'uploadMedia') {
          const rec = await get(tx, ledger, uploadId)
          check(
            m.status === 'reserved' &&
              m.expiresAt > now &&
              rec?.state === 'uploading',
          )
          Object.assign(m, {
            status: 'ready',
            fileID: uploaded,
            mimeType: p.mimeType,
            sizeBytes: uploadedSize,
          })
          await put(tx, ledger, uploadId, { ...rec, state: 'ready' })
        } else m.status = 'abandoned'
      }
      result = { id: m.id, version: ++m.version }
      await put(tx, assets, m.id, m)
    } else {
      const create =
        ['createPhoto', 'createDecision'].includes(action) ||
        (action === 'saveLetter' && !p.id)
      let r = create
        ? {
            id,
            authorRole: role,
            createdAt: now,
            version: 0,
            replies: [],
            readBy: [role],
            hidden: [],
          }
        : await get(tx, acts, p.id)
      check(r, 'NOT_FOUND')
      const v = create ? null : await resolve(tx, r)
      if (p.type) check(p.type === r.type, 'NOT_FOUND')
      if (p.version !== undefined)
        check(p.version === r.version, 'VERSION_CONFLICT')
      async function attach(mid, purpose) {
        const m = await get(tx, assets, mid)
        check(
          m?.role === role &&
            m.status === 'ready' &&
            m.purpose === purpose &&
            (!m.sourceId || m.sourceId === r.id),
          'FORBIDDEN',
        )
        await put(tx, assets, mid, { ...m, sourceId: r.id })
        return m.kind
      }
      switch (action) {
        case 'saveLetter':
          check(create || (r.type === 'letter' && v.canEdit), 'FORBIDDEN')
          check(
            ['note', 'voice', 'timed'].includes(p.kind) &&
              typeof p.send === 'boolean',
          )
          check(
            typeof p.text === 'string' &&
              [...p.text].length <= (p.kind === 'timed' ? 2000 : 300) &&
              (!p.send || p.text.trim() || p.mediaId),
          )
          if (p.mediaId) {
            r.mediaKind = await attach(p.mediaId, 'letter')
            check(
              p.kind === 'timed' ||
                (p.kind === 'voice' && r.mediaKind === 'voice'),
            )
          }
          if (p.kind === 'voice' && p.send) check(p.mediaId)
          if (p.kind === 'timed' && p.send)
            check(Number.isSafeInteger(p.unlockAt) && p.unlockAt > now)
          Object.assign(r, {
            type: 'letter',
            title: '给你的一封信',
            status: p.send ? 'sent' : 'draft',
            kind: p.kind,
            text: p.text,
            mediaId: p.mediaId || null,
            unlockAt: p.kind === 'timed' ? p.unlockAt || null : null,
          })
          if (p.send) eventAction = 'sent'
          break
        case 'withdrawLetter':
          check(r.type === 'letter' && v.canRetract, 'FORBIDDEN')
          r.status = r.unlockAt > now ? 'draft' : 'retracted'
          break
        case 'createPhoto':
          Object.assign(r, {
            type: 'photo',
            title: str(p.theme, 100),
            photos: {},
            status: 'pending',
          })
          if (p.mediaId) {
            await attach(p.mediaId, 'photo')
            r.photos[role] = p.mediaId
          }
          eventAction = 'created'
          break
        case 'contributePhoto':
        case 'withdrawPhoto':
          check(
            r.type === 'photo' &&
              Number.isInteger(p.version) &&
              ['pending', 'revealed'].includes(r.status),
          )
          if (action === 'withdrawPhoto') {
            check(r.photos[role])
            delete r.photos[role]
            if (r.status === 'revealed') r.status = 'retracted'
          } else {
            check(r.status === 'pending')
            await attach(p.mediaId, 'photo')
            r.photos[role] = p.mediaId
            if (r.photos.me && r.photos.ta) {
              r.status = 'revealed'
              r.revealedAt = now
              eventAction = 'revealed'
            }
          }
          break
        case 'createDecision':
          check(
            Array.isArray(p.options) &&
              p.options.length >= 2 &&
              p.options.length <= 6,
          )
          Object.assign(r, {
            type: 'decision',
            title: str(p.title, 100),
            options: p.options.map((x) => str(x, 80)),
            answers: {},
            status: 'pending',
          })
          eventAction = 'created'
          break
        case 'answerDecision':
          check(
            r.type === 'decision' &&
              Number.isInteger(p.version) &&
              r.status === 'pending' &&
              !r.answers[role],
          )
          check(
            Array.isArray(p.choices) &&
              p.choices.length &&
              p.choices.every(
                (i) => Number.isInteger(i) && i >= 0 && i < r.options.length,
              ),
          )
          r.answers[role] = [...new Set(p.choices)]
          if (r.answers.me && r.answers.ta) {
            const matches = r.answers.me.filter((i) => r.answers.ta.includes(i))
            r.resultIndex = matches.length
              ? matches[crypto.randomInt(matches.length)]
              : null
            r.status = 'revealed'
            eventAction = 'revealed'
          }
          break
        case 'cancelActivity':
          check(Number.isInteger(p.version))
          check(v.canCancel, 'FORBIDDEN')
          r.status = 'canceled'
          break
        case 'markRead':
          check(Number.isInteger(p.version) && v.canRead)
          if (!r.readBy.includes(role)) {
            r.readBy.push(role)
            await put(tx, acts, r.id, r)
          }
          result = { id: r.id, version: r.version }
          break
        case 'hideActivity':
          r.hidden = [...new Set([...r.hidden, role])]
          break
        case 'replyActivity':
          check(v.canRead && !['pending', 'draft'].includes(r.status))
          check(p.text || p.reaction)
          r.replyCount = (r.replyCount || 0) + 1
          await put(tx, 'WorldReplies', id, {
            id,
            sourceId: r.id,
            sequence: r.replyCount,
            authorRole: role,
            text: p.text ? str(p.text, 1000) : '',
            reaction: p.reaction ? str(p.reaction, 16) : '',
            createdAt: now,
          })
          eventAction = 'replied'
          break
        case 'saveMemory': {
          check(
            v.canRead &&
              ['revealed', 'sent'].includes(r.status) &&
              !(r.unlockAt > now),
          )
          const mid = hash('memory|' + r.id)
          const existing = await get(tx, acts, mid)
          if (existing) {
            result = { id: mid, version: existing.version }
            break
          }
          r = {
            id: mid,
            type: 'memory',
            title: r.title,
            sourceId: r.id,
            status: 'saved',
            authorRole: role,
            createdAt: now,
            readBy: [role],
            hidden: [],
            replies: [],
            version: 0,
          }
          break
        }
        case 'completeMemory':
          check(
            r.type === 'memory' &&
              v.source.type === 'decision' &&
              !v.source.noMatch,
          )
          r.status = 'completed'
          break
        default:
          check(false, 'UNKNOWN_ACTION')
      }
      if (!result) {
        if (eventAction) r.readBy = [role]
        result = { id: r.id, version: ++r.version }
        if (eventAction === 'sent') r.sendVersion = r.version
        await put(tx, acts, r.id, r)
        if (eventAction)
          await put(tx, 'ActivityEvents', key, {
            type: r.type,
            sourceId: r.id,
            sourceVersion: r.version,
            action: eventAction,
            actorRole: role,
            recipientRole: role === 'me' ? 'ta' : 'me',
            createdAt: now,
            availableAt: r.unlockAt || now,
          })
      }
    }
    await put(tx, 'WorldCommands', key, { signature, result })
    return result
  })
  if (['uploadMedia', 'abandonMedia'].includes(action)) {
    const asset = await get(db, assets, p.id)
    await discardChunks(db, ledger, asset)
  }
  return result
}
exports.handle = async (cloud, event) => {
  try {
    return { ok: true, data: await run(cloud, event) }
  } catch (e) {
    return {
      ok: false,
      error: {
        code: e.publicError ? e.code : 'UNAVAILABLE',
        message: e.publicError ? e.message : '服务暂时不可用',
      },
    }
  }
}
exports.main = async (event) => {
  const cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
  return exports.handle(cloud, event)
}
