const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

const owner = 'EXAMPLE_OPENID_ME'
const duck = 'EXAMPLE_OPENID_TA'
const now = Date.parse('2026-09-28T10:00:00Z')

// External database boundary: snapshots commit together, and failed writes roll back.
function harness(overrides = {}, options = {}) {
  let state = {
    RewardOrders: { order: { _id: 'order', rewardName: '牛肉饭', orderKind: 'reward', points: 120,
      requesterRole: 'ta', requesterOpenId: duck, fulfillerRole: 'me', status: 'pending',
      createdAt: new Date(now - 60000), preferences: { notes: '海底捞的蒜蓉牛肉饭，微辣，6点送到' }, ...overrides } },
    PointAccounts: { account: { _id: 'account', partnerRole: 'ta', availablePoints: 80, reservedPoints: 120 } },
    PointHistory: {}, ActivityEvents: {}, CoupleRequests: {}, ReadReceipts: {}, FavoriteOrders: {}, BonusEntries: {}, Tasks: {},
  }
  let queue = Promise.resolve()
  let nextId = 0
  const clone = (value) => structuredClone(value)
  function collection(name, getState) {
    return {
      doc(id) {
        return {
          async get() { return { data: clone(getState()[name][id] || null) } },
          async set({ data }) { if (options.failAt === name) throw new Error('write failed'); getState()[name][id] = { ...clone(data), _id: id } },
          async remove() { delete getState()[name][id] },
          async update({ data }) {
            if (options.failAt === name) throw new Error('write failed')
            const record = getState()[name][id]
            if (!record) throw new Error('document missing')
            for (const [key, value] of Object.entries(data)) {
              record[key] = value && value.inc !== undefined ? (record[key] || 0) + value.inc : value
            }
            return { stats: { updated: 1 } }
          },
        }
      },
      where(query) {
        return { orderBy() { return this }, limit() { return this }, async update(input) {
          const rows = Object.values(getState()[name]).filter(row => Object.entries(query).every(([k, v]) => (v && v.in ? v.in.includes(row[k]) : row[k] === v)))
          for (const row of rows) await collection(name, getState).doc(row._id).update(input)
          return { stats: { updated: rows.length } }
        }, async get() {
          return { data: clone(Object.values(getState()[name]).filter(row => Object.entries(query).every(([k, v]) => (v && v.in ? v.in.includes(row[k]) : row[k] === v)))) }
        } }
      },
      async add({ data }) {
        if (options.failAt === name) throw new Error('write failed')
        const id = data._id || `new-${++nextId}`
        getState()[name][id] = { ...clone(data), _id: id }
        return { _id: id }
      },
    }
  }
  const db = {
    command: { inc: value => ({ inc: value }), in: values => ({ in: values }) },
    serverDate: () => new Date(now),
    collection: name => collection(name, () => state),
    async startTransaction() {
      const previous = queue
      let release
      queue = new Promise(resolve => { release = resolve })
      await previous
      const snapshot = clone(state)
      return {
        collection: name => collection(name, () => snapshot),
        async commit() { state = snapshot; release() },
        async rollback() { release() },
      }
    },
  }
  const file = path.resolve(__dirname, '../cloudfunctions/coupleApi/index.js')
  const localRequire = createRequire(file)
  class Clock extends Date { static now() { return now } }
  const sandbox = { exports: {}, Date: Clock, console: { ...console, error() {} },
    require: name => name === 'wx-server-sdk' ? { init() {}, database: () => db } : localRequire(name) }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file })
  return {
    state: () => state,
    call: (action, openId = duck, payload = {}) => sandbox.exports.main({ action, payload: { orderId: 'order', requestId: 'request-' + (++nextId), ...payload } }, { OPENID: openId }),
  }
}

module.exports = { harness, duck, owner, now }
