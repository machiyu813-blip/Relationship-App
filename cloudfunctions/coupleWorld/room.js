const crypto = require('crypto')
const { check } = require('./domain')

const ROOM_ACTIONS = Object.freeze(['getRoomSurprises', 'hideSurprise', 'discoverSurprise'])
const LOCATIONS = new Set([
  'entry-shelf', 'entry-bowl', 'window-chair', 'window-desk', 'bedroom-pillow', 'bedroom-drawer',
])
const TYPE = 'room-surprise'
const PAGE_SIZE = 20
const hash = value => crypto.createHash('sha256').update(value).digest('hex').slice(0, 32)

function text(value, max) {
  check(typeof value === 'string' && value.trim() && [...value].length <= max)
  return value.trim()
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
  }
  return value
}

async function get(db, collection, id) {
  try {
    return (await db.collection(collection).doc(id).get()).data
  } catch (error) {
    if (/document.*(not exist|not found)/i.test(error.message)) return null
    throw error
  }
}

function put(db, collection, id, row) {
  const { _id, ...data } = row
  return db.collection(collection).doc(id).set({ data })
}

function detail(row, role) {
  check(row.authorRole === role || row.recipientRole === role, 'FORBIDDEN')
  const canRead = row.authorRole === role || row.status === 'found'
  return {
    id: row.id,
    locationId: row.locationId,
    hint: row.hint,
    authorRole: row.authorRole,
    recipientRole: row.recipientRole,
    status: row.status,
    createdAt: row.createdAt,
    discoveredAt: row.discoveredAt,
    canRead,
    ...(canRead ? { text: row.text } : {}),
  }
}

function cursorSequence(cursor, role, tab) {
  check(typeof cursor === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(cursor))
  const bytes = Buffer.from(cursor, 'base64url')
  check(bytes.toString('base64url') === cursor)
  let value
  try { value = JSON.parse(bytes.toString('utf8')) } catch { check(false) }
  check(Array.isArray(value) && value.length === 3)
  check(value[0] === role && value[1] === tab && Number.isSafeInteger(value[2]) && value[2] > 0)
  return value[2]
}

async function list(db, role, payload) {
  const tab = payload.tab === undefined ? 'inbox' : payload.tab
  check(['inbox', 'found', 'mine'].includes(tab))
  const filter = tab === 'mine'
    ? { type: TYPE, authorRole: role }
    : { type: TYPE, recipientRole: role, status: tab === 'inbox' ? 'hidden' : 'found' }
  if (payload.cursor != null) filter.sequence = db.command.lt(cursorSequence(payload.cursor, role, tab))
  const { data } = await db.collection('WorldSpace')
    .where(filter).orderBy('sequence', 'desc').limit(PAGE_SIZE + 1).get()
  const page = data.slice(0, PAGE_SIZE)
  return {
    items: page.map(row => detail(row, role)),
    nextCursor: data.length > PAGE_SIZE
      ? Buffer.from(JSON.stringify([role, tab, page[PAGE_SIZE - 1].sequence])).toString('base64url')
      : null,
  }
}

async function handleRoom({ db, role, action, payload = {}, now = Date.now() }) {
  if (!ROOM_ACTIONS.includes(action)) return undefined
  check(role === 'me' || role === 'ta', 'UNAUTHORIZED')
  check(payload && typeof payload === 'object' && !Array.isArray(payload))
  if (action === 'getRoomSurprises') return list(db, role, payload)
  check(Number.isSafeInteger(now) && now >= 0)
  const requestId = text(payload.requestId, 128)
  const key = hash(role + '|' + requestId)
  const signature = hash(JSON.stringify([action, canonical(payload)]))
  return db.runTransaction(async tx => {
    const prior = await get(tx, 'WorldCommands', key)
    if (prior) {
      check(prior.signature === signature, 'REQUEST_CONFLICT')
      return prior.result
    }
    check(LOCATIONS.has(payload.locationId))
    let row
    if (action === 'hideSurprise') {
      const hint = text(payload.hint, 80)
      const body = text(payload.text, 1000)
      const counter = await get(tx, 'WorldSpace', 'room-surprises')
      const sequence = (counter?.sequence ?? 0) + 1
      check(Number.isSafeInteger(sequence) && sequence > 0)
      row = {
        id: 'room-' + hash(key + '|surprise'),
        type: TYPE,
        sequence,
        authorRole: role,
        recipientRole: role === 'me' ? 'ta' : 'me',
        locationId: payload.locationId,
        hint,
        text: body,
        status: 'hidden',
        createdAt: now,
        discoveredAt: null,
      }
      await put(tx, 'WorldSpace', 'room-surprises', { type: 'room-surprise-counter', sequence })
      await put(tx, 'WorldSpace', row.id, row)
    } else {
      check(typeof payload.id === 'string' && /^room-[a-f0-9]{32}$/.test(payload.id))
      row = await get(tx, 'WorldSpace', payload.id)
      check(row && row.type === TYPE && row.id === payload.id, 'NOT_FOUND')
      check(row.recipientRole === role && row.locationId === payload.locationId, 'FORBIDDEN')
      check(row.status === 'hidden' || row.status === 'found', 'NOT_FOUND')
      if (row.status === 'hidden') {
        row = { ...row, status: 'found', discoveredAt: now }
        await put(tx, 'WorldSpace', row.id, row)
      }
    }
    const result = detail(row, role)
    await put(tx, 'WorldCommands', key, { signature, result })
    return result
  })
}

module.exports = { handleRoom, ROOM_ACTIONS }
