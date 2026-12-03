const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')

function harness() {
  let page, allowed = true, sequence = 0, renameFailure = false, worldRead
  const calls = [], invalidations = [], storage = new Map(), app = { globalData: {} }, navigation = []
  const imports = {
    '../../services/coupleApi': {},
    '../../services/coupleDataStore': { coupleDataStore: {
      invalidate: keys => invalidations.push(Array.from(keys)),
      getCoupleProfile: async () => ({ ok: true, data: { wishSeason: { name: '一束花', targetPoints: 600 } } }),
      getPointHistory: async () => ({ ok: true, data: { history: [] } }),
      getTodayHub: async () => ({ ok: true, data: { points: [
        { role: 'me', name: 'A', availablePoints: 300 }, { role: 'ta', name: 'B', availablePoints: 700 },
      ] } }),
    } },
    '../../services/worldUi': { ensureIdentity: async () => {
      if (!allowed) throw Object.assign(Error('private'), { code: 'UNBOUND_PARTNER' })
      const partner = { role: 'me' }
      Object.assign(app.globalData, { currentPartner: partner, currentOpenId: 'account-a', isBoundPartner: true })
      return partner
    } },
    '../../services/worldApi': { newRequestId: () => 'request-' + ++sequence, worldRequest: async (action, payload) => {
      calls.push({ action, payload })
      if (action === 'getWorld') return worldRead ? worldRead() : { space: { catName: '奶糕' } }
      if (renameFailure) throw renameFailure instanceof Error ? renameFailure : Error('offline')
      return { id: 'home', version: 2 }
    } },
  }
  const filename = path.join(__dirname, '../miniprogram/pages/Us/index.js')
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require: id => { assert.ok(id in imports, id); return imports[id] },
    Page: value => { page = value }, getApp: () => app,
    wx: { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
      showToast() {}, navigateTo: ({ url }) => navigation.push(url) },
  }, { filename })
  page.setData = data => Object.assign(page.data, data)
  return { page, calls, storage, app, navigation, invalidations, deny: () => { allowed = false }, failRename: value => { renameFailure = value }, pendingWorld: fn => { worldRead = fn } }
}

test('wish progress moves to Us without fetching the room until settings are opened', async () => {
  const h = harness()
  await h.page.onShow()
  assert.equal(h.page.data.bound, true)
  assert.equal(h.page.data.wishCards[0].progress, 50)
  assert.equal(h.page.data.wishCards[1].progress, 100)
  assert.equal(h.page.data.wishCards[1].remainingPoints, 0)
  assert.equal(h.calls.length, 0)
  await h.page.toggleRoomSettings()
  assert.equal(h.page.data.catName, '奶糕')
  assert.equal(h.calls[0].action, 'getWorld')
  h.page.goBonus()
  assert.equal(h.app.globalData.nextTasksMode, 'bonus')
  assert.deepEqual(h.navigation, ['/pages/Tasks/index'])
})

test('room preferences retain the exact storage keys read by Today', async () => {
  const h = harness()
  h.storage.set('room-motion-disabled', true)
  h.storage.set('room-hints-disabled', false)
  await h.page.onShow()
  await h.page.toggleRoomSettings()
  assert.equal(h.page.data.roomMotion, false)
  assert.equal(h.page.data.roomHints, true)
  h.page.changeRoomMotion({ detail: { value: true } })
  h.page.changeRoomHints({ detail: { value: false } })
  assert.equal(h.storage.get('room-motion-disabled'), false)
  assert.equal(h.storage.get('room-hints-disabled'), true)
})

test('renaming retries the same request and unbound identity never reaches a mutation', async () => {
  const h = harness()
  await h.page.onShow()
  await h.page.toggleRoomSettings()
  h.page.editCatName({ detail: { value: ' 糯米 ' } })
  h.failRename(true)
  await h.page.saveCatName()
  h.failRename(false)
  await h.page.saveCatName()
  const writes = h.calls.filter(row => row.action === 'renameCat')
  assert.equal(writes.length, 2)
  assert.equal(writes[0].payload.requestId, writes[1].payload.requestId)
  assert.equal(writes[1].payload.name, '糯米')
  assert.equal(h.page.data.catName, '糯米')
  h.deny()
  h.page.editCatName({ detail: { value: '另一个名字' } })
  await h.page.saveCatName()
  assert.equal(h.calls.filter(row => row.action === 'renameCat').length, 2)
  assert.equal(h.page.data.bound, false)
  assert.equal(h.page.data.wishCards.length, 0)
})

test('a settings response after hiding cannot restore private cat or wishes', async () => {
  const h = harness()
  await h.page.onShow()
  let release
  h.pendingWorld(() => new Promise(resolve => { release = resolve }))
  const load = h.page.toggleRoomSettings()
  await new Promise(resolve => setImmediate(resolve))
  h.page.onHide()
  release({ space: { catName: 'late private name' } })
  await load
  assert.equal(h.page.data.bound, false)
  assert.equal(h.page.data.catName, '')
  assert.equal(h.page.data.wishCards.length, 0)
  assert.equal(h.page.data.roomSettingsOpen, false)
})

test('Together exposes one letter composer entry and keeps existing letters accessible', async () => {
  let page, refresh
  const opened = []
  const filename = path.join(__dirname, '../miniprogram/pages/Together/index.js')
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Page: value => { page = value }, require: () => ({
      live(fn) { refresh = fn; return {} }, open: (...args) => opened.push(args),
      worldRequest: async () => ({ activities: [{ id: 'l', type: 'letter' }, { id: 'p', type: 'photo' }, { id: 'd', type: 'decision' }, { id: 'm', type: 'memory' }] }),
    }),
  }, { filename })
  page.setData = data => Object.assign(page.data, data)
  await refresh.call(page, { isCurrent: () => true })
  assert.equal(page.data.items.map(item => item.type).join(','), 'letter,photo,decision')
  page.go({ currentTarget: { dataset: { page: 'Compose', type: 'letter' } } })
  assert.deepEqual(opened, [['Compose', '?type=letter']])
  const markup = fs.readFileSync(filename.replace('.js', '.wxml'), 'utf8')
  assert.equal((markup.match(/data-type="letter"/g) || []).length, 1)
})

test('leaving during rename authorization prevents the delayed mutation', async () => {
  const h = harness()
  await h.page.onShow()
  await h.page.toggleRoomSettings()
  h.page.editCatName({ detail: { value: '新名字' } })
  const saving = h.page.saveCatName()
  h.page.onHide()
  await saving
  assert.equal(h.calls.filter(row => row.action === 'renameCat').length, 0)
  h.page.changeRoomMotion({ detail: { value: false } })
  assert.equal(h.storage.has('room-motion-disabled'), false)
})

test('a private world rejection clears the matching identity and shared cached reads', async () => {
  for (const action of ['getWorld', 'renameCat']) {
    const h = harness()
    const denied = Object.assign(Error('private'), { code: 'UNBOUND_PARTNER' })
    await h.page.onShow()
    if (action === 'getWorld') h.pendingWorld(async () => { throw denied })
    await h.page.toggleRoomSettings()
    if (action === 'renameCat') {
      h.page.editCatName({ detail: { value: '新名字' } })
      h.failRename(denied)
      await h.page.saveCatName()
    }
    assert.equal(h.app.globalData.currentOpenId, '', action)
    assert.equal(h.app.globalData.isBoundPartner, false, action)
    assert.equal(h.page.data.bound, false, action)
    assert.deepEqual(h.invalidations, [['todayHub', 'coupleProfile', 'pointHistory']])
  }
})

test('an old settings rejection cannot erase a newer verified identity', async () => {
  const h = harness()
  await h.page.onShow()
  let reject
  h.pendingWorld(() => new Promise((resolve, fail) => { reject = fail }))
  const pending = h.page.toggleRoomSettings()
  await new Promise(resolve => setImmediate(resolve))
  const newer = { role: 'ta' }
  Object.assign(h.app.globalData, { currentPartner: newer, currentOpenId: 'account-b', isBoundPartner: true })
  reject(Object.assign(Error('old private response'), { code: 'UNAUTHORIZED' }))
  await pending
  assert.equal(h.app.globalData.currentPartner, newer)
  assert.equal(h.app.globalData.currentOpenId, 'account-b')
  assert.equal(h.app.globalData.isBoundPartner, true)
  assert.equal(h.invalidations.length, 0)
  assert.equal(h.page.data.bound, false)
})
