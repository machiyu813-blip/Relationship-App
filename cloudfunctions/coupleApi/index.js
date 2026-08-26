let cloud

try {
  cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
} catch (error) {
  cloud = null
}

const { coupleProfile } = require('./coupleProfile')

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

function requireString(payload, field) {
  if (!payload || typeof payload[field] !== 'string' || payload[field].trim() === '') {
    return `${field} is required`
  }
  return ''
}

function requirePositiveNumber(payload, field) {
  if (!payload || typeof payload[field] !== 'number' || payload[field] <= 0) {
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
  if (context && context.OPENID) return normalizeOpenId(context.OPENID)
  if (cloud && typeof cloud.getWXContext === 'function') return normalizeOpenId(cloud.getWXContext().OPENID)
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
  const exactMatch = coupleProfile.partners.find((partner) => normalizeOpenId(partner.openId) === normalized)
  if (exactMatch) return exactMatch

  const incomingTail = tail(normalized)
  if (incomingTail.length < 8) return null

  const tailMatches = coupleProfile.partners.filter((partner) => tail(partner.openId) === incomingTail)
  return tailMatches.length === 1 ? tailMatches[0] : null
}

function tail(value) {
  const text = normalizeOpenId(value)
  return text ? text.slice(-8) : ''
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

async function ensurePointAccount(db, partnerRole) {
  const existing = await findPointAccount(db, partnerRole)
  if (existing) return existing
  await db.collection(COLLECTIONS.POINT_ACCOUNTS).add({
    data: {
      partnerRole,
      availablePoints: 0,
      reservedPoints: 0,
      totalEarnedPoints: 0,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  return {
    partnerRole,
    availablePoints: 0,
    reservedPoints: 0,
    totalEarnedPoints: 0,
  }
}

async function getPointAccounts(db) {
  const accounts = []
  for (const partner of coupleProfile.partners) {
    const account = await ensurePointAccount(db, partner.role)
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

async function addHistory(db, data) {
  await db.collection(COLLECTIONS.POINT_HISTORY).add({
    data: {
      ...data,
      createdAt: db.serverDate(),
    },
  })
}

async function addPoints({ partnerRole, points, eventType, sourceId, reason }) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const _ = db.command
  await ensurePointAccount(db, partnerRole)
  await db.collection(COLLECTIONS.POINT_ACCOUNTS).where({ partnerRole }).update({
    data: {
      availablePoints: _.inc(points),
      totalEarnedPoints: _.inc(points),
      updatedAt: db.serverDate(),
    },
  })
  await addHistory(db, { partnerRole, points, eventType, sourceId, reason })
  return ok({ partnerRole, points })
}

async function reservePoints({ partnerRole, points, orderId, reason }) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const _ = db.command
  await ensurePointAccount(db, partnerRole)
  await db.collection(COLLECTIONS.POINT_ACCOUNTS).where({ partnerRole }).update({
    data: {
      availablePoints: _.inc(-points),
      reservedPoints: _.inc(points),
      updatedAt: db.serverDate(),
    },
  })
  await addHistory(db, {
    partnerRole,
    points: -points,
    eventType: POINT_EVENT_TYPE.REWARD_RESERVED,
    sourceId: orderId,
    reason,
  })
  return ok({ partnerRole, points, orderId })
}

async function completeReservedPoints({ partnerRole, points, orderId, reason }) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const _ = db.command
  await ensurePointAccount(db, partnerRole)
  await db.collection(COLLECTIONS.POINT_ACCOUNTS).where({ partnerRole }).update({
    data: {
      reservedPoints: _.inc(-points),
      updatedAt: db.serverDate(),
    },
  })
  await addHistory(db, {
    partnerRole,
    points: -points,
    eventType: POINT_EVENT_TYPE.REWARD_COMPLETED,
    sourceId: orderId,
    reason,
  })
  return ok({ partnerRole, points, orderId })
}

async function releaseReservedPoints({ partnerRole, points, orderId, reason }) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const _ = db.command
  await ensurePointAccount(db, partnerRole)
  await db.collection(COLLECTIONS.POINT_ACCOUNTS).where({ partnerRole }).update({
    data: {
      availablePoints: _.inc(points),
      reservedPoints: _.inc(-points),
      updatedAt: db.serverDate(),
    },
  })
  await addHistory(db, {
    partnerRole,
    points,
    eventType: POINT_EVENT_TYPE.REWARD_CANCELED,
    sourceId: orderId,
    reason,
  })
  return ok({ partnerRole, points, orderId })
}

async function createTask(payload, currentPartner, openId) {
  const message = validateCreateTask(payload)
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const performerRole = payload.performerRole
  const creatorRole = currentPartner ? currentPartner.role : ''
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

async function submitTask(payload) {
  const message = requireString(payload, 'taskId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  await db.collection(COLLECTIONS.TASKS).doc(payload.taskId).update({
    data: {
      status: TASK_STATUS.SUBMITTED,
      submittedAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  return ok({ taskId: payload.taskId, status: TASK_STATUS.SUBMITTED })
}

async function confirmTask(payload) {
  const message = requireString(payload, 'taskId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const taskResult = await db.collection(COLLECTIONS.TASKS).doc(payload.taskId).get()
  const task = taskResult.data || {}
  if (!task.performerRole || typeof task.points !== 'number') return fail('NOT_FOUND', 'Task not found')
  await db.collection(COLLECTIONS.TASKS).doc(payload.taskId).update({
    data: {
      status: TASK_STATUS.CONFIRMED,
      confirmedAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  await addPoints({
    partnerRole: task.performerRole,
    points: task.points,
    eventType: POINT_EVENT_TYPE.TASK_CONFIRMED,
    sourceId: payload.taskId,
    reason: task.title || '任务完成',
  })
  return ok({ taskId: payload.taskId, status: TASK_STATUS.CONFIRMED })
}

async function cancelTask(payload) {
  const message = requireString(payload, 'taskId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  await db.collection(COLLECTIONS.TASKS).doc(payload.taskId).update({
    data: {
      status: TASK_STATUS.CANCELED,
      canceledAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  return ok({ taskId: payload.taskId, status: TASK_STATUS.CANCELED })
}

async function createBonusEntry(payload, currentPartner, openId) {
  const message = validateBonusEntry(payload)
  if (message) return validationError(message)
  if (currentPartner && currentPartner.role === payload.toRole) return validationError('cannot award points to yourself')
  const db = getDb()
  if (!db) return databaseUnavailable()
  const addResult = await db.collection(COLLECTIONS.BONUS_ENTRIES).add({
    data: {
      fromRole: currentPartner ? currentPartner.role : '',
      fromOpenId: openId,
      toRole: payload.toRole,
      points: payload.points,
      reason: payload.reason.trim(),
      createdAt: db.serverDate(),
    },
  })
  await addPoints({
    partnerRole: payload.toRole,
    points: payload.points,
    eventType: POINT_EVENT_TYPE.BONUS_ENTRY,
    sourceId: addResult._id,
    reason: payload.reason.trim(),
  })
  return ok({ bonusEntryId: addResult._id })
}

async function createRewardOrder(payload, currentPartner, openId) {
  const db = getDb()
  if (!db) return databaseUnavailable()
  const reward = coupleProfile.rewards.find((item) => item.key === payload.rewardKey)
  const account = reward && reward.orderKind !== 'care' && currentPartner ? await ensurePointAccount(db, currentPartner.role) : null
  const draft = buildRewardOrderDraft(payload, currentPartner, openId, account)
  if (!draft.ok) return draft
  const order = draft.data
  const addResult = await db.collection(COLLECTIONS.REWARD_ORDERS).add({
    data: {
      rewardKey: order.rewardKey,
      rewardName: order.rewardName,
      orderKind: order.orderKind,
      points: order.points,
      requesterRole: order.requesterRole,
      requesterOpenId: order.requesterOpenId,
      fulfillerRole: order.fulfillerRole,
      preferences: order.preferences,
      status: REWARD_ORDER_STATUS.PENDING,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  if (order.shouldReservePoints) {
    await reservePoints({
      partnerRole: order.requesterRole,
      points: order.points,
      orderId: addResult._id,
      reason: order.rewardName,
    })
  }
  return ok({ orderId: addResult._id, orderKind: order.orderKind })
}

async function acceptRewardOrder(payload) {
  const message = requireString(payload, 'orderId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  await db.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId).update({
    data: {
      status: REWARD_ORDER_STATUS.ACCEPTED,
      acceptedAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  return ok({ orderId: payload.orderId, status: REWARD_ORDER_STATUS.ACCEPTED })
}

async function completeRewardOrder(payload) {
  const message = requireString(payload, 'orderId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const orderResult = await db.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId).get()
  const order = orderResult.data || {}
  if (!order.requesterRole || typeof order.points !== 'number') return fail('NOT_FOUND', 'Reward order not found')
  await db.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId).update({
    data: {
      status: REWARD_ORDER_STATUS.COMPLETED,
      completedAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  })
  if (order.orderKind !== 'care') {
    await completeReservedPoints({
      partnerRole: order.requesterRole,
      points: order.points,
      orderId: payload.orderId,
      reason: order.rewardName || '奖励兑现',
    })
  }
  return ok({ orderId: payload.orderId, status: REWARD_ORDER_STATUS.COMPLETED })
}

async function cancelRewardOrder(payload) {
  const message = requireString(payload, 'orderId')
  if (message) return validationError(message)
  const db = getDb()
  if (!db) return databaseUnavailable()
  const orderResult = await db.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId).get()
  const order = orderResult.data || {}
  if (!order.requesterRole || typeof order.points !== 'number') return fail('NOT_FOUND', 'Reward order not found')
  await db.collection(COLLECTIONS.REWARD_ORDERS).doc(payload.orderId).update({
    data: {
      status: REWARD_ORDER_STATUS.CANCELED,
      canceledAt: db.serverDate(),
      cancelReason: payload.reason || '',
      updatedAt: db.serverDate(),
    },
  })
  if (order.orderKind !== 'care') {
    await releaseReservedPoints({
      partnerRole: order.requesterRole,
      points: order.points,
      orderId: payload.orderId,
      reason: payload.reason || order.rewardName || '奖励取消',
    })
  }
  return ok({ orderId: payload.orderId, status: REWARD_ORDER_STATUS.CANCELED })
}

async function getPointHistory(payload = {}) {
  const db = getDb()
  if (!db) return ok({ history: [] })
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
    status: db.command.in([TASK_STATUS.OPEN, TASK_STATUS.SUBMITTED]),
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

function buildTodayHubFallback(currentPartner, openId) {
  return ok({
    profile: publicProfile(),
    currentPartner,
    openId,
    bound: Boolean(currentPartner),
    points: defaultPoints(),
    tasks: [],
    orders: [],
    reminders: [],
    specialDateReminder: null,
  })
}

async function getTodayHub(currentPartner, openId) {
  const db = getDb()
  if (!db) {
    return buildTodayHubFallback(currentPartner, openId)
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
    return buildTodayHubFallback(currentPartner, openId)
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
  if (db) {
    try {
      orders = await getActiveOrders(db)
    } catch (error) {
      orders = []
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

async function main(event = {}, context = {}) {
  const action = event.action
  const payload = event.payload || {}
  const openId = getOpenId(context)
  const currentPartner = getPartnerByOpenId(openId)

  if (action === 'getCoupleProfile') return ok(publicProfile())
  if (action === 'getCurrentPartner') {
    return ok({
      partner: currentPartner,
      openId,
      bound: Boolean(currentPartner),
    })
  }
  if (action === 'getTodayHub') return getTodayHub(currentPartner, openId)
  if (action === 'listRewards') return listRewards()
  if (action === 'getPointHistory') return getPointHistory(payload)
  if (action === 'createTask') return createTask(payload, currentPartner, openId)
  if (action === 'submitTask') return submitTask(payload)
  if (action === 'confirmTask') return confirmTask(payload)
  if (action === 'cancelTask') return cancelTask(payload)
  if (action === 'createBonusEntry') return createBonusEntry(payload, currentPartner, openId)
  if (action === 'createRewardOrder') return createRewardOrder(payload, currentPartner, openId)
  if (action === 'acceptRewardOrder') return acceptRewardOrder(payload)
  if (action === 'completeRewardOrder') return completeRewardOrder(payload)
  if (action === 'cancelRewardOrder') return cancelRewardOrder(payload)

  return fail('UNKNOWN_ACTION', `Unknown coupleApi action: ${action}`)
}

exports.main = main
exports._private = {
  publicProfile,
  getPartnerByOpenId,
  normalizeOpenId,
  ok,
  fail,
  defaultPoints,
  validationError,
  requireString,
  requirePositiveNumber,
  buildRewardOrderDraft,
  buildReminders,
  buildTodayHubFallback,
  addPoints,
  reservePoints,
  completeReservedPoints,
  releaseReservedPoints,
}
