const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const { listPraise } = require('../cloudfunctions/coupleApi/praise')
const { coupleProfile } = require('../cloudfunctions/coupleApi/coupleProfile')

const partners = coupleProfile.partners
const time = Date.parse('2026-11-27T12:00:00Z')

function database(rows) {
  function matches(row, query) {
    if (query.and) return query.and.every(q => matches(row, q))
    if (query.or) return query.or.some(q => matches(row, q))
    return Object.entries(query).every(([key, expected]) => {
      const value = row[key]
      if (expected && !(expected instanceof Date) && typeof expected === 'object') {
        if ('exists' in expected) return Object.hasOwn(row, key) === expected.exists
        if ('eq' in expected) return value === expected.eq
        const operand = expected.lt ?? expected.gte
        if (operand instanceof Date && !(value instanceof Date)) return false
        return 'lt' in expected ? value < operand : value >= operand
      }
      return expected instanceof Date ? value instanceof Date && +value === +expected : value === expected
    })
  }
  const db = {
    command: {
      and: and => ({ and }), or: or => ({ or }), lt: lt => ({ lt }), gte: gte => ({ gte }),
      exists: exists => ({ exists }), eq: eq => ({ eq }),
    },
    collection(name) {
      assert.equal(name, 'BonusEntries')
      let query = {}, limit = Infinity
      const order = []
      return {
        where(value) { query = value; return this },
        orderBy(field, direction) { order.push([field, direction]); return this },
        limit(value) { limit = value; return this },
        async get() {
          return { data: rows.filter(row => matches(row, query)).sort((a, b) => {
            for (const [field, direction] of order) {
              const comparison = a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0
              if (comparison) return comparison * (direction === 'desc' ? -1 : 1)
            }
            return 0
          }).slice(0, limit) }
        },
        doc(id) { return { get: async () => ({ data: rows.find(row => row._id === id) || null }) } },
      }
    },
  }
  return db
}

function records() {
  return Array.from({ length: 73 }, (_, index) => ({
    _id: 'entry-' + String(index).padStart(3, '0'),
    createdAt: new Date(time - Math.floor(index / 7) * 1000),
    fromRole: index % 2 ? 'me' : 'ta', toRole: index % 2 ? 'ta' : 'me',
    reason: '谢谢你\n记得我的小事 ' + index, points: 5, fromOpenId: 'private-openid',
  })).concat([
    { _id: 'older-null', createdAt: null, reason: '缺日期的旧记录', fromRole: 'me', toRole: 'ta', points: 10 },
    { _id: 'older-missing', reason: '更早的记录', fromRole: 'ta', toRole: 'me' },
  ])
}

test('praise history traverses every dated and undated record, with stable timestamp ties', async () => {
  const rows = records(), db = database(rows), items = []
  let cursor
  do {
    const page = await listPraise(db, { limit: 20, cursor }, partners[0], partners)
    items.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  assert.equal(items.length, rows.length)
  assert.equal(new Set(items.map(item => item.id)).size, rows.length)
  assert.deepEqual(items.slice(0, 7).map(item => item.id), rows.slice(0, 7).map(row => row._id).reverse())
  assert.deepEqual(items.slice(-2).map(item => item.createdAt), [null, null])
  assert.equal(JSON.stringify(items).includes('private-openid'), false)
  assert.equal(items[0].reason.includes('\n'), true)
})

test('deleted anchors and new entries cannot shift pagination, filters remain bound to the viewer', async () => {
  const rows = records(), db = database(rows)
  const first = await listPraise(db, { filter: 'received', limit: 20 }, partners[0], partners)
  const anchorId = first.items.at(-1).id
  const expected = rows.filter(row => row.toRole === 'me' && !first.items.some(item => item.id === row._id)).map(row => row._id).sort()
  rows.splice(rows.findIndex(row => row._id === anchorId), 1)
  rows.push({ ...rows[0], _id: 'brand-new', createdAt: new Date(time + 1000), toRole: 'me' })
  const next = await listPraise(db, { filter: 'received', cursor: first.nextCursor, limit: 30 }, partners[0], partners)
  assert.deepEqual(next.items.map(item => item.id).sort(), expected)
  assert.equal(next.nextCursor, null)
  await assert.rejects(listPraise(db, { filter: 'sent', cursor: first.nextCursor }, partners[0], partners), /INVALID_CURSOR/)
  await assert.rejects(listPraise(db, { cursor: Buffer.from('null').toString('base64url') }, partners[0], partners), /INVALID_CURSOR/)
})

test('the real entry point enforces trusted identity for list and detail', async () => {
  const file = path.resolve(__dirname, '../cloudfunctions/coupleApi/index.js')
  const localRequire = createRequire(file)
  let openId = 'outsider'
  const sandbox = { exports: {}, console, require: name => name === 'wx-server-sdk'
    ? { init() {}, getWXContext: () => ({ OPENID: openId }), database: () => database(records()) }
    : localRequire(name) }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file })
  for (const action of ['listPraiseEntries', 'getPraiseEntry']) {
    const result = await sandbox.exports.main({ action, payload: { id: 'entry-000' } }, { OPENID: partners[0].openId })
    assert.equal(result.error.code, 'UNBOUND_PARTNER')
  }
  openId = partners[0].openId
  const detail = await sandbox.exports.main({ action: 'getPraiseEntry', payload: { id: 'entry-000' } })
  assert.equal(detail.ok, true)
  assert.equal(detail.data.entry.reason, records()[0].reason)
  assert.equal('fromOpenId' in detail.data.entry, false)
  const gone = await sandbox.exports.main({ action: 'getPraiseEntry', payload: { id: 'gone' } })
  assert.equal(gone.error.code, 'NOT_FOUND')
})

test('native scrolling loads older pages, retries without losing rows and returns to the same position', async () => {
  const file = path.resolve(__dirname, '../miniprogram/pages/PraiseBook/index.js')
  const rows = records(), db = database(rows)
  let definition, calls = 0, failNext = false
  const scrolls = []
  const { formatPraise } = require('../miniprogram/services/praise')
  const wx = { pageScrollTo: options => scrolls.push(options.scrollTop), stopPullDownRefresh() {}, navigateTo() {} }
  const sandbox = { Page: value => { definition = value }, wx,
    require: name => name.includes('worldUi') ? { ensureIdentity: async () => partners[0] } : {
      formatPraise,
      praiseRequest: async (action, payload) => {
        calls++
        if (failNext) { failNext = false; throw Error('network') }
        return listPraise(db, payload, partners[0], partners)
      },
    } }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file })
  const page = { ...definition, data: structuredClone(definition.data), setData(value, callback) { Object.assign(this.data, value); callback?.() } }
  await page.onShow()
  assert.equal(page.data.items.length, 20)
  failNext = true
  await page.onReachBottom()
  assert.equal(page.data.items.length, 20)
  assert.equal(page.data.error, 'network')
  await page.retry()
  assert.equal(page.data.items.length, 40)
  page.onPageScroll({ scrollTop: 2100 })
  page.onHide()
  const previousCalls = calls
  await page.onShow()
  assert.equal(calls, previousCalls)
  assert.equal(scrolls.at(-1), 2100)
  while (page.data.nextCursor) await page.onReachBottom()
  assert.equal(page.data.items.length, 75)
  assert.equal(new Set(page.data.items.map(item => item.id)).size, 75)
})
