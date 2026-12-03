let cloud

try {
  cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
} catch (error) {
  cloud = null
}

const { coupleProfile } = require('./coupleProfile')
const { notifyCommittedOrder } = require('./notificationHook')
const { listPraise, present: presentPraise } = require('./praise')

const COLLECTIONS = {
  POINT_ACCOUNTS: 'PointAccounts',
  POINT_HISTORY: 'PointHistory',
  TASKS: 'Tasks',
  REWARD_ORDERS: 'RewardOrders',
  BONUS_ENTRIES: 'BonusEntries',
}

const TASK_STATUS = {
  OPEN: 'open',
  SUBMITTED: 'submitted',
  CONFIRMED: 'confirmed',
  CANCELED: 'canceled',
}

const REWARD_ORDER_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  COMPLETED: 'completed',
  CANCELED: 'canceled',
  UNABLE: 'unable',
}

const POINT_EVENT_TYPE = {
  TASK_CONFIRMED: 'task_confirmed',
  BONUS_ENTRY: 'bonus_entry',
  REWARD_RESERVED: 'reward_reserved',
  REWARD_COMPLETED: 'reward_completed',
  REWARD_CANCELED: 'reward_canceled',
}

function ok(data) {
  return { ok: true, data }
}

function fail(code, message) {
  return { ok: false, error: { code, message } }
}

function validationError(message) {
  return fail('VALIDATION_ERROR', message)
}

function bonusWriteError(error) {
  return fail('BONUS_WRITE_FAILED', (error && (error.errMsg || error.message)) || 'BonusEntries write failed')
}

function requireString(payload, field) {
  if (!payload || typeof payload[field] !== 'string' || payload[field].trim() === '') {
    return `${field} is required`
  }
  return ''
}

function requirePositiveNumber(payload, field) {
  if (!payload || !Number.isSafeInteger(payload[field]) || payload[field] <= 0) {
    return `${field} must be positive`
  }
  return ''
}

function requireRole(payload, field) {
  const value = payload && payload[field]
  if (!['me', 'ta'].includes(value)) return `${field} must be me or ta`
  return ''
}

function getDb() {
  if (!cloud || typeof cloud.database !== 'function') return null
  return cloud.database()
}

function getOpenId(context) {
  if (cloud && typeof cloud.getWXContext === 'function') return normalizeOpenId(cloud.getWXContext().OPENID)
  if (context && context.OPENID) return normalizeOpenId(context.OPENID)
  return ''
}

function normalizeOpenId(openId) {
  return String(openId || '').trim()
}

function publicProfile() {
  return {
    partners: coupleProfile.partners.map(({ role, name, avatar }) => ({ role, name, avatar })),
    preferences: coupleProfile.preferences,
    deliveryWindows: coupleProfile.deliveryWindows,
    taskPointPresets: coupleProfile.taskPointPresets,
    bonusPointPresets: coupleProfile.bonusPointPresets,
    taskTemplates: coupleProfile.taskTemplates,
    rewardCategories: coupleProfile.rewardCategories,
    rewards: coupleProfile.rewards,
    duckAvoidList: coupleProfile.duckAvoidList,
    specialDates: coupleProfile.specialDates,
    wishSeason: coupleProfile.wishSeason,
  }
}

function getPartnerByOpenId(openId) {
  const normalized = normalizeOpenId(openId)
  return normalized ? coupleProfile.partners.find((partner) => normalizeOpenId(partner.openId) === normalized) || null : null
}

function otherRole(role) {
  return role === 'me' ? 'ta' : 'me'
}

function defaultPoints() {
  return coupleProfile.partners.map((partner) => ({
    role: partner.role,
    name: partner.name,
    availablePoints: 0,
    reservedPoints: 0,
    totalEarnedPoints: 0,
  }))
}

function databaseUnavailable() {
  return fail('DATABASE_UNAVAILABLE', 'Cloud database is unavailable in this runtime')
}

async function ensureCoupleCollections(db) {
  if (typeof db.createCollection !== 'function') return
  for (const name of Object.values(COLLECTIONS)) {
    try {
      await db.createCollection(name)
    } catch (error) {
      const message = (error && (error.errMsg || error.message)) || ''
      if (!/already exists|exist/i.test(message)) throw error
    }
  }
}

function firstValidationError(errors) {
  return errors.find(Boolean) || ''
}

function validateCreateTask(payload) {
  return firstValidationError([
    requireRole(payload, 'performerRole'),
    requireString(payload, 'title'),
    requirePositiveNumber(payload, 'points'),
  ])
}

function validateBonusEntry(payload) {
  return firstValidationError([
    requireRole(payload, 'toRole'),
    requirePositiveNumber(payload, 'points'),
    requireString(payload, 'reason'),
  ])
}

function validateRewardOrder(payload) {
  return firstValidationError([requireString(payload, 'rewardKey')])
}

function getTaskTransitionError(task, currentPartner, action) {
  if (!currentPartner) return 'UNBOUND_PARTNER'
  if (!task || !task.performerRole) return 'TASK_NOT_FOUND'
  if (action === 'submit') {
    if (task.status !== TASK_STATUS.OPEN) return 'TASK_NOT_OPEN'
    return task.performerRole === currentPartner.role ? '' : 'TASK_NOT_ASSIGNED_TO_YOU'
  }
  if (action === 'confirm') {
    if (task.status === TASK_STATUS.CONFIRMED) return 'TASK_ALREADY_CONFIRMED'
    if (task.status !== TASK_STATUS.SUBMITTED) return 'TASK_NOT_READY_TO_CONFIRM'
    return task.confirmerRole === currentPartner.role ? '' : 'TASK_NOT_ASSIGNED_TO_YOU'
  }
  return 'TASK_TRANSITION_UNKNOWN'
}

function buildTaskAssignmentRepair(task, performerRole) {
  return {
    performerRole,
    confirmerRole: otherRole(performerRole),
    status: TASK_STATUS.OPEN,
    submittedAt: null,
  }
}

function buildRewardOrderDraft(payload, currentPartner, openId, pointAccount) {
  const message = validateRewardOrder(payload)
  if (message) return validationError(message)

  const reward = coupleProfile.rewards.find((item) => item.key === payload.rewardKey)
  if (!reward) return validationError('rewardKey is unknown')

  const requesterRole = currentPartner ? currentPartner.role : ''
  const orderKind = reward.orderKind === 'care' ? 'care' : 'reward'
  const points = orderKind === 'care' ? 0 : reward.points

  if (orderKind === 'reward' && pointAccount && Number(pointAccount.availablePoints || 0) < points) {
    return fail('INSUFFICIENT_POINTS', '积分还差一点点，先攒攒再换这个。')
  }

  return ok({
    reward,
    orderKind,
    rewardKey: reward.key,
    rewardName: reward.name,
    points,
    requesterRole,
    requesterOpenId: openId,
    fulfillerRole: reward.fulfillerRole || 'me',
    preferences: payload.preferences || {},
    status: REWARD_ORDER_STATUS.PENDING,
    shouldReservePoints: orderKind === 'reward',
  })
}

async function findPointAccount(db, partnerRole) {
  const result = await db.collection(COLLECTIONS.POINT_ACCOUNTS).where({ partnerRole }).limit(1).get()
  return result.data && result.data[0] ? result.data[0] : null
}

async function readPointAccount(db, partnerRole) {
  const existing = await findPointAccount(db, partnerRole)
  if (existing) return existing
  return { partnerRole, availablePoints: 0, reservedPoints: 0, totalEarnedPoints: 0 }
}

async function getPointAccounts(db) {
  const accounts = []
  for (const partner of coupleProfile.partners) {
    const account = await readPointAccount(db, partner.role)
    accounts.push({
      role: partner.role,
      name: partner.name,
      availablePoints: Number(account.availablePoints || 0),
      reservedPoints: Number(account.reservedPoints || 0),
      totalEarnedPoints: Number(account.totalEarnedPoints || 0),
    })
  }
  return accounts
}

async function createTask(payload, currentPartner, openId) {
  const message = validateCreateTask(payload)
  if (message) return validationError(message)
  if (!currentPartner) return fail('UNBOUND_PARTNER', 'current partner is not bound')
  const db = getDb()
  if (!db) return databaseUnavailable()
  const performerRole = payload.performerRole
  const creatorRole = currentPartner.role
  const result = await db.collection(COLLECTIONS.TASKS).add({
    data: {
      title: payload.title.trim(),
      description: payload.description || '',
      points: payload.points,
      performerRole,
      confirmerRole: otherRole(performerRole),
      creatorRole,
      creatorOpenId: openId,
      status: TASK_STATUS.OPEN,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  return ok({ taskId: result._id })
}

async function repairTaskAssignment(payload, currentPartner) {
  const message = firstValidationError([requireString(payload, 'taskId'), requireRole(payload, 'performerRole')])
  if (message) return validationError(message)
  if (!currentPartner) return fail('UNBOUND_PARTNER', 'current partner is not bound')
  const db = getDb()
  if (!db) return databaseUnavailable()
  const taskResult = await db.collection(COLLECTIONS.TASKS).doc(payload.taskId).get()
  const task = taskResult.data || null
  if (!task) return fail('NOT_FOUND', 'Task not found')
  if (task.status === TASK_STATUS.CONFIRMED) return fail('TASK_ALREADY_CONFIRMED', 'Confirmed tasks cannot be reassigned')
  const updateResult = await db.collection(COLLECTIONS.TASKS).where({
    _id: payload.taskId,
    status: db.command.in([TASK_STATUS.OPEN, TASK_STATUS.SUBMITTED]),
  }).update({
    data: {
      ...buildTaskAssignmentRepair(task, payload.performerRole),
      updatedAt: db.serverDate(),
    },
  })
  if (!updateResult.stats || updateResult.stats.updated !== 1) return fail('TASK_NOT_OPEN', 'Task is no longer available to adjust')
  return ok({ taskId: payload.taskId, status: TASK_STATUS.OPEN })
}

async function submitTask(payload, currentPartner) {
  const message = requireString(payload, 'taskId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const taskResult = await db.collection(COLLECTIONS.TASKS).doc(payload.taskId).get()
  const task = taskResult.data || null
  const transitionError = getTaskTransitionError(task, currentPartner, 'submit')
  if (transitionError) return fail(transitionError, 'Task cannot be submitted by this partner')
  const updateResult = await db.collection(COLLECTIONS.TASKS).where({
    _id: payload.taskId,
    status: TASK_STATUS.OPEN,
    performerRole: currentPartner.role,
  }).update({
    data: {
      status: TASK_STATUS.SUBMITTED,
      submittedAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  if (!updateResult.stats || updateResult.stats.updated !== 1) return fail('TASK_NOT_OPEN', 'Task is no longer open')
  return ok({ taskId: payload.taskId, status: TASK_STATUS.SUBMITTED })
}

async function creditPoints(tx, db, account, partnerRole, points, eventType, sourceId, reason) {
  const ref = tx.collection(COLLECTIONS.POINT_ACCOUNTS).doc(account ? account._id : partnerRole)
  const fresh = await existingDocument(ref)
  if (fresh) {
    await ref.update({ data: { availablePoints: db.command.inc(points), totalEarnedPoints: db.command.inc(points), updatedAt: db.serverDate() } })
  } else {
    await ref.set({ data: { partnerRole, availablePoints: points, reservedPoints: 0, totalEarnedPoints: points, updatedAt: db.serverDate() } })
  }
  await tx.collection(COLLECTIONS.POINT_HISTORY).add({ data: { partnerRole, points, eventType, sourceId, reason, createdAt: db.serverDate() } })
}

async function confirmTask(payload, currentPartner) {
  const message = requireString(payload, 'taskId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const account = await findPointAccount(db, otherRole(currentPartner.role))
  const tx = await db.startTransaction()
  try {
    const ref = tx.collection(COLLECTIONS.TASKS).doc(payload.taskId)
    const task = await existingDocument(ref)
    const result = { taskId: payload.taskId, status: TASK_STATUS.CONFIRMED }
    if (task && task.status === TASK_STATUS.CONFIRMED && task.confirmerRole === currentPartner.role) {
      await tx.rollback()
      return ok(result)
    }
    const denied = getTaskTransitionError(task, currentPartner, 'confirm')
    if (denied || !Number.isFinite(task.points) || task.points <= 0 || task.performerRole !== otherRole(currentPartner.role)) {
      await tx.rollback()
      return fail(denied || 'INVALID_TASK', '任务当前不能确认')
    }
    await creditPoints(tx, db, account, task.performerRole, task.points, POINT_EVENT_TYPE.TASK_CONFIRMED, payload.taskId, task.title || '完成任务')
    await ref.update({ data: { status: TASK_STATUS.CONFIRMED, confirmedAt: db.serverDate(), updatedAt: db.serverDate() } })
    await tx.commit()
    return ok(result)
  } catch (error) {
    await tx.rollback().catch(() => {})
    throw error
  }
}

async function cancelTask(payload, currentPartner) {
  const message = requireString(payload, 'taskId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const changed = await db.collection(COLLECTIONS.TASKS).where({ _id: payload.taskId, creatorRole: currentPartner.role, status: db.command.in([TASK_STATUS.OPEN, TASK_STATUS.SUBMITTED]) }).update({
    data: {
      status: TASK_STATUS.CANCELED,
      canceledAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  if (!changed.stats || changed.stats.updated !== 1) return fail('TASK_FORBIDDEN', '当前不能撤销这个任务')
  return ok({ taskId: payload.taskId, status: TASK_STATUS.CANCELED })
}

async function createBonusEntry(payload, currentPartner, openId) {
  const message = validateBonusEntry(payload)
  if (message) return validationError(message)
  if (!currentPartner) return fail('UNBOUND_PARTNER', 'current partner is not bound')
  if (currentPartner.role === payload.toRole) return validationError('cannot award points to yourself')
  const db = getDb()
  if (!db) return databaseUnavailable()
  if (requireString(payload, 'requestId')) return validationError('requestId is required')
  const id = digest(['bonus', currentPartner.role, payload.requestId])
  const account = await findPointAccount(db, payload.toRole)
  const tx = await db.startTransaction()
  try {
    const ref = tx.collection(COLLECTIONS.BONUS_ENTRIES).doc(id)
    const prior = await existingDocument(ref)
    const reason = payload.reason.trim()
    if (prior) {
      await tx.rollback()
      return prior.toRole === payload.toRole && prior.points === payload.points && prior.reason === reason
        ? ok({ bonusEntryId: id }) : fail('REQUEST_CONFLICT', '请求参数已改变')
    }
    await ref.set({ data: { fromRole: currentPartner.role, fromOpenId: openId, toRole: payload.toRole, points: payload.points, reason, createdAt: db.serverDate() } })
    await creditPoints(tx, db, account, payload.toRole, payload.points, POINT_EVENT_TYPE.BONUS_ENTRY, id, reason)
    await tx.commit()
    return ok({ bonusEntryId: id })
  } catch (error) {
    await tx.rollback().catch(() => {})
    return bonusWriteError(error)
  }
}

async function recordOrderEvent(tx, sourceId, action, actorRole) {
  const now = Date.now()
  await tx.collection('ActivityEvents').add({ data: {
    _id: digest(['order', sourceId, action]), type: 'order', sourceId, action, actorRole,
    recipientRole: otherRole(actorRole), createdAt: now, availableAt: now,
  } })
}

function digest(parts) {
  return require('crypto').createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32)
}

async function existingDocument(ref) {
  try { return (await ref.get()).data || null }
  catch (error) {
    if (/document(?: with _id[^\n]*)? (?:does not exist|not (?:exist|found))/i.test(error.message || error.errMsg || '')) return null
    throw error
  }
}

async function createRewardOrder(payload, currentPartner, openId) {
  const message = validateRewardOrder(payload)
  if (message) return validationError(message)
  if (!currentPartner) return fail('UNBOUND_PARTNER', '这里是两个人的私密空间')
  if (requireString(payload, 'requestId')) return validationError('requestId is required')
  const draft = buildRewardOrderDraft(payload, currentPartner, openId)
  if (!draft.ok) return draft
  const order = draft.data
  const db = getDb()
  if (!db) return databaseUnavailable()
  let transaction
  try {
    const account = order.shouldReservePoints ? await findPointAccount(db, currentPartner.role) : null
    if (order.shouldReservePoints && !account) return fail('INSUFFICIENT_POINTS', '积分还差一点点，先攒攒再换这个。')
    transaction = await db.startTransaction()
    let receipt
    const fingerprint = digest([order.rewardKey, Object.entries(order.preferences).sort()])
    if (payload.requestId) {
      receipt = transaction.collection('CoupleRequests').doc(digest(['createOrder', currentPartner.role, payload.requestId]))
      const prior = await existingDocument(receipt)
      if (prior) {
        await transaction.rollback()
        return prior.fingerprint === fingerprint ? ok(prior.result) : fail('REQUEST_CONFLICT', '请求参数已改变')
      }
    }
    let accountRef
    if (order.shouldReservePoints) {
      accountRef = transaction.collection(COLLECTIONS.POINT_ACCOUNTS).doc(account._id)
      const { data: freshAccount } = await accountRef.get()
      if (!freshAccount || Number(freshAccount.availablePoints || 0) < order.points) {
        await transaction.rollback()
        return fail('INSUFFICIENT_POINTS', '积分还差一点点，先攒攒再换这个。')
      }
    }
    const addResult = await transaction.collection(COLLECTIONS.REWARD_ORDERS).add({ data: {
      rewardKey: order.rewardKey,
      rewardName: order.rewardName,
      orderKind: order.orderKind,
      points: order.points,
      requesterRole: order.requesterRole,
      requesterOpenId: order.requesterOpenId,
      fulfillerRole: 'me',
      preferences: order.preferences,
      status: REWARD_ORDER_STATUS.PENDING,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    } })
    if (accountRef) {
      await accountRef.update({ data: {
        availablePoints: db.command.inc(-order.points),
        reservedPoints: db.command.inc(order.points),
        updatedAt: db.serverDate(),
      } })
      await transaction.collection(COLLECTIONS.POINT_HISTORY).add({ data: {
        partnerRole: order.requesterRole,
        points: -order.points,
        eventType: POINT_EVENT_TYPE.REWARD_RESERVED,
        sourceId: addResult._id,
        reason: order.rewardName,
        createdAt: db.serverDate(),
      } })
    }
    const result = { orderId: addResult._id, orderKind: order.orderKind }
    await recordOrderEvent(transaction, result.orderId, 'created', currentPartner.role)
    if (receipt) await receipt.set({ data: { fingerprint, result } })
    await transaction.commit()
    return ok(result)
  } catch (error) {
    if (transaction) await transaction.rollback().catch(() => {})
    console.error('Reward order creation failed', error)
    return fail('ORDER_CREATE_FAILED', '这次没记成功，请稍后再试')
  }
}

function orderTransitionError(order, partner, action, reason, now) {
  if (!partner) return fail('UNBOUND_PARTNER', '这里是两个人的私密空间')
  if (!order || !order.requesterRole) return fail('NOT_FOUND', '没有找到这条安排')
  if (!['pending', 'accepted'].includes(order.status)) return fail('ORDER_CLOSED', '这条安排已经结束，请刷新查看')
  if (action !== 'cancel' && partner.role !== 'me') return fail('ORDER_FORBIDDEN', '这一步由小马来安排')
  if (action === 'accept' && order.status !== 'pending') return fail('ORDER_NOT_PENDING', '这条安排已经接下了')
  if (action === 'complete' && order.status !== 'accepted') return fail('ORDER_NOT_ACCEPTED', '先接下这条安排，再标记完成')
  if (action === 'cancel' || action === 'unable') {
    const createdAt = new Date(order.createdAt).getTime()
    if (!order.createdAt || !Number.isFinite(createdAt)) return fail('ORDER_TIME_UNKNOWN', '暂时无法确认下单时间，请稍后再试')
    const expired = now >= createdAt + 30 * 60 * 1000
    if (action === 'cancel') {
      if (order.requesterRole !== partner.role) return fail('ORDER_FORBIDDEN', '只有下单人可以撤销')
      if (expired) return fail('WITHDRAWAL_EXPIRED', '已经过撤销时间')
    } else {
      if (!expired) return fail('WITHDRAWAL_OPEN', '还在下单人的撤销时间内')
      if (typeof reason !== 'string' || !reason.trim()) return validationError('写下这次无法安排的原因')
    }
  }
  return null
}

async function transitionRewardOrder(payload, currentPartner, action) {
  const message = requireString(payload, 'orderId')
  if (message) return validationError(message)
  if (!currentPartner) return fail('UNBOUND_PARTNER', '这里是两个人的私密空间')
  const db = getDb()
  if (!db) return databaseUnavailable()
  let transaction
  try {
    // Account IDs are discovered outside the transaction: transaction queries only support doc().
    // All state and balances used for the decision are re-read inside its snapshot.
    const accounts = action === 'accept' ? [] : await Promise.all(coupleProfile.partners.map(partner => findPointAccount(db, partner.role)))
    transaction = await db.startTransaction()
    const receipt = payload.requestId && transaction.collection('CoupleRequests').doc(digest([action, currentPartner.role, payload.requestId]))
    const fingerprint = digest([payload.orderId, payload.reason || ''])
    if (receipt) {
      const prior = await existingDocument(receipt)
      if (prior) {
        await transaction.rollback()
        return prior.fingerprint === fingerprint ? ok(prior.result) : fail('REQUEST_CONFLICT', '请求参数已改变')
      }
    }
    const orderRef = transaction.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId)
    const { data: order } = await orderRef.get()
    const denied = orderTransitionError(order, currentPartner, action, payload.reason, Date.now())
    if (denied) {
      await transaction.rollback()
      return denied
    }
    const status = { accept: 'accepted', complete: 'completed', cancel: 'canceled', unable: 'unable' }[action]
    const timestampField = { accept: 'acceptedAt', complete: 'completedAt', cancel: 'canceledAt', unable: 'closedAt' }[action]
    const reason = action === 'unable' ? payload.reason.trim() : action === 'cancel' ? '下单人撤销' : order.rewardName
    if (action !== 'accept' && order.orderKind !== 'care') {
      const accountId = (accounts.find(account => account && account.partnerRole === order.requesterRole) || {})._id
      if (!accountId) throw new Error('Point account missing')
      const accountRef = transaction.collection(COLLECTIONS.POINT_ACCOUNTS).doc(accountId)
      const { data: account } = await accountRef.get()
      if (!account || !Number.isFinite(order.points) || order.points <= 0 || account.reservedPoints < order.points) throw new Error('Reserved points mismatch')
      await accountRef.update({ data: {
        reservedPoints: db.command.inc(-order.points),
        ...(action === 'complete' ? {} : { availablePoints: db.command.inc(order.points) }),
        updatedAt: db.serverDate(),
      } })
      await transaction.collection(COLLECTIONS.POINT_HISTORY).add({ data: {
        partnerRole: order.requesterRole,
        points: action === 'complete' ? -order.points : order.points,
        eventType: action === 'complete' ? POINT_EVENT_TYPE.REWARD_COMPLETED : POINT_EVENT_TYPE.REWARD_CANCELED,
        sourceId: payload.orderId,
        reason,
        createdAt: db.serverDate(),
      } })
    }
    await orderRef.update({ data: {
      status,
      [timestampField]: db.serverDate(),
      updatedAt: db.serverDate(),
      ...(action === 'cancel' ? { cancelReason: reason } : {}),
      ...(action === 'unable' ? { closeReason: reason } : {}),
    } })
    if (receipt) await receipt.set({ data: { fingerprint, result: { orderId: payload.orderId, status } } })
    await recordOrderEvent(transaction, payload.orderId, status, currentPartner.role)
    await transaction.commit()
    return ok({ orderId: payload.orderId, status })
  } catch (error) {
    if (transaction) await transaction.rollback().catch(() => {})
    console.error('Reward order transition failed', error)
    return fail('ORDER_UPDATE_FAILED', '这次操作没完成，请刷新后再试')
  }
}

async function getRewardOrderDetail(payload, currentPartner) {
  if (!currentPartner) return fail('UNBOUND_PARTNER', '这里是两个人的私密空间')
  const message = requireString(payload, 'orderId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  try {
    const { data: order } = await db.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId).get()
    if (!order) return fail('NOT_FOUND', '没有找到这条安排')
    let readReceipts = []
    let readReceiptsAvailable = true
    try {
      const result = await db.collection('ReadReceipts').where({ type: 'order', sourceId: payload.orderId }).limit(2).get()
      readReceipts = result.data.map(({ role, status, readAt }) => ({ role, status, readAt }))
    } catch (error) { readReceiptsAvailable = false }
    return ok({ order, readReceipts, readReceiptsAvailable, serverNow: Date.now(), currentPartner: { role: currentPartner.role, name: currentPartner.name } })
  } catch (error) {
    return fail('ORDER_READ_FAILED', '暂时没读到详情，请稍后再试')
  }
}
async function markRewardOrderRead(payload, partner) {
  const message = requireString(payload, 'orderId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const tx = await db.startTransaction()
  try {
    const order = await existingDocument(tx.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId))
    if (!order || (payload.status && payload.status !== order.status)) {
      await tx.rollback()
      return fail(order ? 'STALE_STATUS' : 'NOT_FOUND', '请刷新订单状态')
    }
    const id = digest(['order', payload.orderId, partner.role])
    const ref = tx.collection('ReadReceipts').doc(id)
    const prior = await existingDocument(ref)
    if (prior && prior.status === order.status) {
      await tx.rollback()
      return ok({ role: partner.role, status: order.status, readAt: prior.readAt })
    }
    const readAt = Date.now()
    await ref.set({ data: { type: 'order', sourceId: payload.orderId, role: partner.role, status: order.status, readAt } })
    await tx.commit()
    return ok({ role: partner.role, status: order.status, readAt })
  } catch (error) {
    await tx.rollback().catch(() => {})
    throw error
  }
}

async function getPointHistory(payload = {}) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const limit = Math.min(Number(payload.limit) || 50, 100)
  const result = await db.collection(COLLECTIONS.POINT_HISTORY).orderBy('createdAt', 'desc').limit(limit).get()
  return ok({ history: result.data || [] })
}

async function getActiveOrders(db) {
  const result = await db.collection(COLLECTIONS.REWARD_ORDERS).where({
    status: db.command.in([REWARD_ORDER_STATUS.PENDING, REWARD_ORDER_STATUS.ACCEPTED]),
  }).orderBy('createdAt', 'desc').get()
  return result.data || []
}

async function getActiveTasks(db) {
  const result = await db.collection(COLLECTIONS.TASKS).where({
    status: db.command.in([TASK_STATUS.OPEN, TASK_STATUS.SUBMITTED, TASK_STATUS.CONFIRMED]),
  }).orderBy('createdAt', 'desc').get()
  return result.data || []
}

function buildReminders({ tasks = [], orders = [], currentPartner }) {
  const currentRole = currentPartner ? currentPartner.role : ''
  const reminders = []
  for (const task of tasks) {
    if (task.status === TASK_STATUS.SUBMITTED && task.confirmerRole === currentRole) {
      reminders.push({ id: `task-${task._id}`, text: `有一个任务等你确认：${task.title}` })
    }
  }
  for (const order of orders) {
    if (order.fulfillerRole === currentRole || currentRole === 'me') {
      const prefix = order.orderKind === 'care' ? '有一条照顾单待安排' : '有一个奖励待兑现'
      reminders.push({ id: `order-${order._id}`, text: `${prefix}：${order.rewardName}` })
    }
  }
  return reminders
}

async function getTodayHub(currentPartner, openId) {
  const db = getDb()
  if (!db) {
    return databaseUnavailable()
  }
  let points = defaultPoints()
  let tasks = []
  let orders = []
  try {
    [points, tasks, orders] = await Promise.all([
      getPointAccounts(db),
      getActiveTasks(db),
      getActiveOrders(db),
    ])
  } catch (error) {
    return databaseUnavailable()
  }
  return ok({
    profile: publicProfile(),
    currentPartner,
    openId,
    bound: Boolean(currentPartner),
    points,
    tasks,
    orders,
    reminders: buildReminders({ tasks, orders, currentPartner }),
    specialDateReminder: null,
  })
}

async function listRewards() {
  const db = getDb()
  let orders = []
  if (!db) return databaseUnavailable()
  if (db) {
    try {
      orders = await getActiveOrders(db)
    } catch (error) {
      return databaseUnavailable()
    }
  }
  return ok({
    rewards: coupleProfile.rewards,
    categories: coupleProfile.rewardCategories,
    deliveryWindows: coupleProfile.deliveryWindows,
    preferences: coupleProfile.preferences,
    duckAvoidList: coupleProfile.duckAvoidList,
    orders,
  })
}

function reusableOrder(order) {
  const reward = coupleProfile.rewards.find(item => item.key === order.rewardKey)
  if (!reward) return null
  const preferences = {}
  for (const key of ['itemDetail', 'store', 'size', 'sweetness', 'ice', 'taste']) {
    const value = (order.preferences || {})[key]
    if (typeof value === 'string') preferences[key] = value.trim().slice(0, 200)
  }
  return { rewardKey: reward.key, rewardName: reward.name, preferences }
}

async function favoriteOrders(action, payload, partner) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const favorites = db.collection('FavoriteOrders')
  if (action === 'getLastRewardOrder') {
    const rows = await db.collection(COLLECTIONS.REWARD_ORDERS).where({ requesterRole: partner.role }).orderBy('createdAt', 'desc').limit(1).get()
    const prior = rows.data[0]
    return ok({ order: prior ? reusableOrder(prior) || { rewardKey: prior.rewardKey, rewardName: prior.rewardName, unavailable: true } : null })
  }
  if (action === 'listFavoriteOrders') {
    const rows = await favorites.where({ ownerRole: partner.role }).limit(100).get()
    return ok({ items: rows.data.map(reusableOrder).filter(Boolean) })
  }
  const reusable = reusableOrder(payload)
  if (!reusable) return validationError('rewardKey is unknown')
  const id = digest(['favorite', partner.role, reusable.rewardKey])
  if (requireString(payload, 'requestId')) return validationError('requestId is required')
  const tx = await db.startTransaction()
  try {
    const receipt = tx.collection('CoupleRequests').doc(digest([action, partner.role, payload.requestId]))
    const fingerprint = digest([reusable])
    const prior = await existingDocument(receipt)
    if (prior) {
      await tx.rollback()
      return prior.fingerprint === fingerprint ? ok({ id }) : fail('REQUEST_CONFLICT', '请求参数已改变')
    }
    const ref = tx.collection('FavoriteOrders').doc(id)
    if (action === 'saveFavoriteOrder') await ref.set({ data: { ...reusable, ownerRole: partner.role } })
    else if (await existingDocument(ref)) await ref.remove()
    await receipt.set({ data: { fingerprint } })
    await tx.commit()
    return ok({ id })
  } catch (error) {
    await tx.rollback().catch(() => {})
    throw error
  }
}

async function dispatch(event = {}, context = {}) {
  const action = event.action
  const payload = event.payload || {}
  const openId = getOpenId(context)
  const currentPartner = getPartnerByOpenId(openId)


  if (action === 'getCurrentPartner') {
    return ok({
      partner: currentPartner ? { role: currentPartner.role, name: currentPartner.name, avatar: currentPartner.avatar } : null,
      openId,
      bound: Boolean(currentPartner),
    })
  }
  if (!currentPartner) return fail('UNBOUND_PARTNER', '这里是两个人的私密空间')
  if (action === 'getCoupleProfile') return ok(publicProfile())
  if (['listFavoriteOrders','saveFavoriteOrder','deleteFavoriteOrder','getLastRewardOrder'].includes(action)) return favoriteOrders(action, payload, currentPartner)
  if (action === 'getTodayHub') return getTodayHub(currentPartner, openId)
  if (action === 'listRewards') return listRewards()
  if (action === 'getPointHistory') return getPointHistory(payload)
  if (action === 'listPraiseEntries') {
    const db = getDb()
    if (!db) return databaseUnavailable()
    try { return ok(await listPraise(db, payload, currentPartner, coupleProfile.partners)) }
    catch (error) {
      if (['INVALID_CURSOR', 'INVALID_PRAISE_QUERY'].includes(error.message) || error instanceof SyntaxError) return validationError('记录页码无效，请刷新后重试')
      throw error
    }
  }
  if (action === 'getPraiseEntry') {
    if (typeof payload.id !== 'string' || !/^[\w-]{1,128}$/.test(payload.id)) return validationError('记录编号无效')
    const db = getDb()
    if (!db) return databaseUnavailable()
    const row = await existingDocument(db.collection(COLLECTIONS.BONUS_ENTRIES).doc(payload.id))
    return row ? ok({ entry: presentPraise(row, coupleProfile.partners) }) : fail('NOT_FOUND', '这条记录暂时找不到了')
  }
  if (action === 'createTask') return createTask(payload, currentPartner, openId)
  if (action === 'repairTaskAssignment') return repairTaskAssignment(payload, currentPartner)
  if (action === 'submitTask') return submitTask(payload, currentPartner)
  if (action === 'confirmTask') return confirmTask(payload, currentPartner)
  if (action === 'cancelTask') return cancelTask(payload, currentPartner)
  if (action === 'createBonusEntry') return createBonusEntry(payload, currentPartner, openId)
  if (action === 'createRewardOrder') return createRewardOrder(payload, currentPartner, openId)
  if (action === 'markRewardOrderRead') return markRewardOrderRead(payload, currentPartner)
  if (action === 'getRewardOrderDetail') return getRewardOrderDetail(payload, currentPartner)
  if (action === 'acceptRewardOrder') return transitionRewardOrder(payload, currentPartner, 'accept')
  if (action === 'completeRewardOrder') return transitionRewardOrder(payload, currentPartner, 'complete')
  if (action === 'cancelRewardOrder') return transitionRewardOrder(payload, currentPartner, 'cancel')
  if (action === 'unableToArrangeRewardOrder') return transitionRewardOrder(payload, currentPartner, 'unable')

  return fail('UNKNOWN_ACTION', `Unknown coupleApi action: ${action}`)
}

exports.main = async (event, context) => {
  try {
    const result = await dispatch(event, context)
    await notifyCommittedOrder(cloud, event, result)
    return result
  }
  catch (error) { return databaseUnavailable() }
}
exports._private = {
  publicProfile,
  getPartnerByOpenId,
  normalizeOpenId,
    getTaskTransitionError,
    buildTaskAssignmentRepair,
  ensureCoupleCollections,
  bonusWriteError,
  ok,
  fail,
  defaultPoints,
  validationError,
  requireString,
  requirePositiveNumber,
  buildRewardOrderDraft,
  buildReminders,
  reusableOrder,
}
