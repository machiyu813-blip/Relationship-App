const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function load(name, mocks, wx = {}) {
  const file = path.join(__dirname, '../miniprogram/pages', name + '.js')
  let page
  const context = {
    module: { exports: {} },
    require(id) {
      assert.ok(id in mocks, 'unexpected require ' + id)
      return mocks[id]
    },
    wx,
    Page(value) {
      page = value
    },
  }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context, { filename: file })
  if (!page) return context.module.exports
  page.setData = function (update) {
    Object.assign(this.data, update)
  }
  return page
}

test('home refreshes the shared hub snapshot for subsequent tabs and honors write invalidation', async () => {
  const { createCoupleDataStore } = require('../miniprogram/services/coupleDataStore')
  let calls = 0
  const getTodayHub = async () => ({ ok: true, data: {
    version: ++calls, bound: true, currentPartner: { role: 'me' }, points: [], tasks: [],
  } })
  const store = createCoupleDataStore({ getTodayHub }, { identity: () => 'same-partner' })
  const page = load('Today/index', {
    './room': { roomData: {}, roomMethods: {} },
    '../../services/worldMedia': {},
    '../Together/shared': { live: () => ({}) },
    '../../services/coupleApi': { getTodayHub },
    '../../services/coupleDataStore': { coupleDataStore: store },
  })
  const context = { isCurrent: () => true }
  await store.getTodayHub()
  await page.loadHub(context)
  assert.equal(calls, 2, 'home polls freshly even inside the shared cache window')
  const tasksSnapshot = await store.getTodayHub()
  const usSnapshot = await store.getTodayHub()
  assert.equal(tasksSnapshot.data.version, 2, 'subsequent tabs see the snapshot fetched by home')
  assert.equal(tasksSnapshot, usSnapshot)
  assert.equal(calls, 2, 'switching tabs does not refetch the same fresh snapshot')
  await page.loadHub(context)
  assert.equal(calls, 3, 'the next home poll remains a forced refresh')
  store.invalidate(['todayHub'])
  assert.equal((await store.getTodayHub()).data.version, 4, 'a write invalidates the home-filled cache')
})

test('home counts tasks, orders and joint activities only when this partner can act', async () => {
  let refresh
  const partner = { role: 'ta' }
  const world = {
    space: {}, partner: { name: '小马' },
    activities: [
      { id: 'mine', type: 'letter', unread: true, authorRole: 'ta' },
      { id: 'theirs', type: 'letter', unread: true, authorRole: 'me' },
      { id: 'submitted', type: 'photo', status: 'pending', requiresMyResponse: false },
      { id: 'choice', type: 'decision', status: 'pending', requiresMyResponse: true },
    ],
  }
  const page = load('Today/index', {
    './room': { roomData: { roomBound: true, roomInbox: [] }, roomMethods: { roomStart() {} } },
    '../../services/worldMedia': {},
    '../Together/shared': { live(fn) { refresh = fn; return {} }, worldRequest: async () => world },
    '../../services/coupleDataStore': { coupleDataStore: { getTodayHub: async () => ({ ok: true, data: {
      bound: true, currentPartner: partner,
      tasks: [
        { _id: 'a', status: 'open', performerRole: 'ta', title: '拍天空' },
        { _id: 'b', status: 'submitted', confirmerRole: 'me', title: '已提交' },
      ],
      reminders: [{ id: 'order-1' }, { id: 'task-a' }],
    } }) } },
  })
  page.visible = true
  await refresh.call(page, { isCurrent: () => true }, partner)
  assert.equal(page.data.homeMessageTitle, '小马留下了新心意')
  assert.equal(page.data.homeMessageSubtitle, '3 件事等你回应')
  assert.equal(page.data.letterCount, 1)
  assert.equal(page.data.homeTaskRows[0].title, '拍天空')
  assert.equal(page.data.priority.id, 'theirs')
  world.activities = []
  await refresh.call(page, { isCurrent: () => true }, partner)
  assert.equal(page.data.homeHasUnread, false)
  assert.equal(page.data.homeMessageSubtitle, '2 件事等你回应')
})

test('a failed send keeps the draft and retries with the original request ID', async () => {
  const sent = []
  let count = 0
  const shared = load('Together/shared', {
    '../../services/worldApi': {
      newRequestId: () => String(++count),
      worldRequest: async (action, payload) => {
        sent.push(payload)
        if (sent.length === 1) throw Error('offline')
        return { id: 'ok' }
      },
    },
    '../../services/worldUi': {},
  })
  let target
  const page = load(
    'Compose/index',
    {
      '../Together/shared': shared,
      '../../services/worldUi': {},
      '../../services/worldMedia': {},
    },
    {
      redirectTo: (r) => {
        target = r.url
      },
    },
  )
  page.setData({ text: 'draft text' })
  const e = { currentTarget: { dataset: { mode: 'send' } } }
  await page.submit(e)
  assert.equal(page.data.error, 'offline')
  assert.equal(page.data.text, 'draft text')
  assert.equal(target, undefined)
  await page.submit(e)
  assert.equal(sent[0].requestId, sent[1].requestId)
  assert.match(target, /id=ok/)
})

test('weekly memory list uses returned cursors and discards hidden-page results', async () => {
  let loadPage
  const cursors = []
  const page = load('Memories/index', {
    '../../services/worldMedia': {},
    '../Together/shared': {
      live(fn) {
        loadPage = fn
        return {}
      },
      async worldRequest(action, p) {
        if (action === 'getWeeklyPaper') return { items: [] }
        cursors.push(p.cursor)
        return p.cursor
          ? { items: [{ id: 'two' }] }
          : { items: [{ id: 'one' }], nextCursor: 'one' }
      },
    },
  })
  page.pages = 2
  await loadPage.call(page, { isCurrent: () => true })
  assert.deepEqual(cursors, [undefined, 'one'])
  assert.equal(page.data.items.length, 2)
  page.setData({ items: [] })
  await loadPage.call(page, { isCurrent: () => false })
  assert.equal(page.data.items.length, 0)
})

test('re-recording uses one listener and a hidden-page stop never uploads', async () => {
  const listeners = []
  const recorder = {
    onError() {},
    onStop(fn) {
      listeners.push(fn)
    },
    start() {},
    stop() {},
  }
  let uploads = 0
  const page = load(
    'Compose/index',
    {
      '../Together/shared': {},
      '../../services/worldUi': {},
      '../../services/worldMedia': {
        uploadVoice: async () => String(++uploads),
      },
    },
    { getRecorderManager: () => recorder },
  )
  page.onShow()
  page.record()
  await listeners[0]({ tempFilePath: 'local-a', duration: 1000 })
  page.record()
  assert.equal(listeners.length, 1)
  page.onHide()
  await listeners[0]({ tempFilePath: 'local-b', duration: 1000 })
  assert.equal(uploads, 1)
  assert.equal(page.data.mediaId, '1')
})
test('locked detail never marks the letter read and newly readable detail uses the read mutation version', async () => {
  let render
  let locked = true
  const calls = []
  const page = load('ActivityDetail/index', {
    './order': {},
    './photo': {},
    '../../services/worldMedia': { clearMediaCache() {} },
    '../Together/shared': {
      newRequestId: () => 'read-once',
      live(fn) {
        render = fn
        return {}
      },
      async worldRequest(action) {
        calls.push(action)
        if (action === 'markRead') return { version: 2 }
        return {
          id: 'a',
          type: 'letter',
          locked,
          canRead: !locked,
          readBy: [],
          version: 1,
        }
      },
    },
  })
  page.onLoad({ type: 'letter', id: 'a' })
  const current = { isCurrent: () => true }
  await render.call(page, current, { role: 'ta' })
  assert.deepEqual(calls, ['getActivity'])
  locked = false
  await render.call(page, current, { role: 'ta' })
  assert.deepEqual(calls, ['getActivity', 'getActivity', 'markRead'])
  assert.equal(page.data.item.version, 2)
})
test('a pending or failed replacement cannot send the previous attachment', async () => {
  let rejectPhoto,
    sends = 0
  const page = load('Compose/index', {
    '../Together/shared': {
      mutate: async () => {
        sends++
      },
    },
    '../../services/worldUi': {},
    '../../services/worldMedia': {
      choosePhoto: () =>
        new Promise((_, reject) => {
          rejectPhoto = reject
        }),
    },
  })
  page.setData({ mediaId: 'old' })
  const operation = page.photo()
  await page.submit({ currentTarget: { dataset: { mode: 'send' } } })
  rejectPhoto(Error('offline'))
  await operation
  await page.submit({ currentTarget: { dataset: { mode: 'send' } } })
  assert.equal(sends, 0)
  assert.equal(page.data.mediaId, '')
})

test('returning to a private draft requires identity and clears fields after denial', async () => {
  let allow = true
  const page = load('Compose/index', {
    '../Together/shared': {},
    '../../services/worldMedia': {},
    '../../services/worldUi': {
      ensureIdentity: async () => {
        if (!allow) throw Error('denied')
        return { role: 'me' }
      },
    },
  })
  page.onLoad({})
  await page.onShow()
  page.setData({ text: 'private' })
  page.onHide()
  assert.equal(page.data.blocked, true)
  allow = false
  await page.onShow()
  assert.equal(page.data.text, '')
  assert.equal(page.data.blocked, true)
})

test('Us hides private rows immediately and ignores a late authorized response', async () => {
  let resolveHub
  const page = load(
    'Us/index',
    {
      '../../services/worldApi': {},
      '../../services/coupleApi': {},
      '../../services/worldUi': {
        ensureIdentity: async () => ({ role: 'ta' }),
      },
      '../../services/coupleDataStore': {
        coupleDataStore: {
          getTodayHub: () =>
            new Promise((resolve) => {
              resolveHub = resolve
            }),
          getPointHistory: async () => ({ ok: true, data: {} }),
          getCoupleProfile: async () => ({ ok: true, data: {} }),
        },
      },
    },
    { showToast() {} },
  )
  const read = page.onShow()
  await new Promise((resolve) => setImmediate(resolve))
  page.onHide()
  resolveHub({ ok: true, data: { points: [{ name: 'private' }] } })
  await read
  assert.equal(page.data.points.length, 0)
})

test('past weekly paper uses China Monday and reads authorized media for the selected issue', async () => {
  const calls = [],
    images = []
  const page = load(
    'Memories/index',
    {
      '../Together/shared': {
        live: () => ({}),
        worldRequest: async (a, p) => {
          calls.push(p.weekStart)
          return {
            from: p.weekStart,
            to: p.weekStart + 604800000,
            items: [{ title: 'spring', mediaIds: ['private-photo'] }],
          }
        },
      },
      '../../services/worldMedia': {
        readMedia: async (id) => {
          images.push(id)
          return 'verified-path'
        },
      },
    },
    {
      createCanvasContext: () => ({
        setFillStyle() {},
        fillRect() {},
        drawImage(src) {
          assert.equal(src, 'verified-path')
        },
        setFontSize() {},
        fillText() {},
        draw() {},
      }),
    },
  )
  page.visible = true
  page.retry = () => {}
  page.selectWeek({ detail: { value: '2026-11-25' } })
  await page.exportPaper()
  assert.equal(calls[0], Date.parse('2026-11-23T00:00:00+08:00'))
  assert.deepEqual(images, ['private-photo'])
  assert.equal(page.data.error, undefined)
})
test('retracted audio stops and a version-conflicted read is refreshed', async () => {
  let render,
    stopped = 0,
    cleared = 0,
    retries = 0,
    retracted = true
  const page = load('ActivityDetail/index', {
    './order': {},
    './photo': {},
    '../../services/worldMedia': {
      clearMediaCache() {
        cleared++
      },
    },
    '../Together/shared': {
      live(fn) {
        render = fn
        return {}
      },
      newRequestId: () => 'ack',
      async worldRequest(action, p) {
        if (action === 'getActivity') return { canRead: !retracted, version: 4 }
        assert.equal(p.version, 4)
        throw Object.assign(Error(), { code: 'VERSION_CONFLICT' })
      },
    },
  })
  page.onLoad({ type: 'letter', id: 'x' })
  page.audio = {
    destroy() {
      stopped++
    },
  }
  page.setData({ item: { mediaId: 'voice', version: 3 } })
  page.retry = () => {
    retries++
  }
  await render.call(page, { isCurrent: () => true }, { role: 'ta' })
  assert.equal(stopped, 1)
  assert.equal(cleared, 1)
  retracted = false
  await render.call(page, { isCurrent: () => true }, { role: 'ta' })
  assert.equal(retries, 1)
  assert.equal(page.data.item.canRead, false)
})
test('replacing a contributed photo sends one version-checked contribution', async () => {
  const calls = []
  const page = load('ActivityDetail/index', {
    './order': {},
    './photo': {},
    '../../services/worldMedia': { choosePhoto: async () => 'new' },
    '../Together/shared': {
      live: () => ({}),
      mutate: async (_, action, p) => {
        calls.push([action, p.version, p.mediaId])
        return { id: 'x' }
      },
    },
  })
  page.onLoad({ type: 'photo', id: 'x' })
  page.setData({ item: { submitted: true, version: 4 } })
  page.retry = () => {}
  await page.act({ currentTarget: { dataset: { action: 'contributePhoto' } } })
  assert.deepEqual(calls, [['contributePhoto', 4, 'new']])
})

test('photo invitations support a theme alone and expose only the selected own preview', async () => {
  const sent = [], read = [], titles = []
  const page = load('Compose/index', {
    '../Together/shared': { mutate: async (_, action, payload) => { sent.push({ action, payload }); return { id: 'invite' } } },
    '../../services/worldUi': { ensureIdentity: async () => ({ role: 'me' }) },
    '../../services/worldMedia': {
      choosePhoto: async () => 'own-media',
      readMedia: async id => { read.push(id); return 'own-preview' },
    },
  }, { redirectTo() {}, setNavigationBarTitle: x => titles.push(x.title) })
  page.onLoad({ type: 'photo' })
  await page.onShow()
  page.setData({ theme: '窗外的天空' })
  const event = { currentTarget: { dataset: { mode: 'send' } } }
  await page.submit(event)
  assert.equal(sent[0].action, 'createPhoto')
  assert.equal(sent[0].payload.theme, '窗外的天空')
  assert.equal('mediaId' in sent[0].payload, false)
  await page.photo()
  assert.equal(page.data.photoPath, 'own-preview')
  assert.deepEqual(read, ['own-media'])
  await page.submit(event)
  assert.equal(sent[1].payload.mediaId, 'own-media')
  assert.deepEqual(titles, ['双人合拍'])
})

test('decision option cards preserve edited order after removal and stop at six', async () => {
  const sent = []
  const page = load('Compose/index', {
    '../Together/shared': { mutate: async (_, action, payload) => { sent.push(payload) } },
    '../../services/worldUi': { ensureIdentity: async () => ({ role: 'ta' }) },
    '../../services/worldMedia': {},
  })
  page.onLoad({ type: 'decision' })
  await page.onShow()
  page.setData({ title: '周末去哪' })
  const input = (id, value) => page.optionInput({ currentTarget: { dataset: { id } }, detail: { value } })
  input(1, '公园')
  input(2, '电影')
  page.addOption()
  input(3, '书店')
  page.removeOption({ currentTarget: { dataset: { id: 2 } } })
  page.removeOption({ currentTarget: { dataset: { id: 1 } } })
  assert.equal(page.data.optionRows.length, 2)
  for (let i = 0; i < 8; i++) page.addOption()
  assert.equal(page.data.optionRows.length, 6)
  await page.submit({ currentTarget: { dataset: { mode: 'send' } } })
  assert.equal(JSON.stringify(sent[0].options), JSON.stringify(['公园', '书店']))
  assert.equal(sent[0].title, '周末去哪')
})

test('reusing a decision restores every option card before editing', async () => {
  const page = load('Compose/index', {
    '../Together/shared': { worldRequest: async () => ({ title: '周末', options: ['公园', '书店', '电影'] }) },
    '../../services/worldUi': { ensureIdentity: async () => ({ role: 'me' }) },
    '../../services/worldMedia': {},
  })
  page.onLoad({ type: 'decision', id: 'previous' })
  await page.onShow()
  assert.equal(page.data.title, '周末')
  assert.equal(JSON.stringify(page.data.optionRows.map(x => x.value)), JSON.stringify(['公园', '书店', '电影']))
})

test('switching an unsaved timed photo to voice abandons only the new image and requires a recording', async () => {
  const calls = [], sent = []
  const page = load('Compose/index', {
    '../Together/shared': {
      newRequestId: () => 'cleanup',
      worldRequest: async (action, payload) => calls.push({ action, payload }),
      mutate: async (_, action, payload) => { sent.push(payload) },
    },
    '../../services/worldUi': {},
    '../../services/worldMedia': { choosePhoto: async () => 'new-image', readMedia: async () => 'image-path' },
  })
  page.setData({ kind: 'timed', text: 'keep my words' })
  await page.photo()
  page.kind({ currentTarget: { dataset: { kind: 'voice' } } })
  assert.equal(page.data.text, 'keep my words')
  assert.equal(page.data.mediaId, '')
  assert.equal(page.data.photoPath, '')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].action, 'abandonMedia')
  assert.equal(calls[0].payload.id, 'new-image')
  await page.submit({ currentTarget: { dataset: { mode: 'send' } } })
  assert.equal(sent.length, 0)
  assert.match(page.data.error, /录音/)
  await page.submit({ currentTarget: { dataset: { mode: 'draft' } } })
  assert.equal(sent.length, 1)
  assert.equal('mediaId' in sent[0], false)
})

test('restoring and changing a saved timed photo never abandons its attached media', async () => {
  const calls = [], read = []
  const page = load('Compose/index', {
    '../Together/shared': { worldRequest: async (action) => {
      calls.push(action)
      return { id: 'draft', version: 2, kind: 'timed', text: 'saved words', mediaId: 'draft-image', mediaKind: 'image' }
    } },
    '../../services/worldUi': { ensureIdentity: async () => ({ role: 'me' }) },
    '../../services/worldMedia': { readMedia: async id => { read.push(id); return 'draft-preview' } },
  })
  page.onLoad({ type: 'letter', id: 'draft' })
  await page.onShow()
  assert.equal(page.data.photoPath, 'draft-preview')
  assert.deepEqual(read, ['draft-image'])
  page.kind({ currentTarget: { dataset: { kind: 'voice' } } })
  assert.equal(page.data.mediaId, '')
  assert.equal(page.data.text, 'saved words')
  assert.deepEqual(calls, ['getActivity'])
})

test('an attachment with an uncertain save result is not abandoned on a kind change', async () => {
  const calls = []
  const page = load('Compose/index', {
    '../Together/shared': {
      newRequestId: () => 'cleanup',
      worldRequest: async action => calls.push(action),
      mutate: async () => null,
    },
    '../../services/worldUi': {},
    '../../services/worldMedia': { choosePhoto: async () => 'possibly-attached', readMedia: async () => 'photo' },
  })
  page.setData({ kind: 'timed', text: 'draft' })
  await page.photo()
  await page.submit({ currentTarget: { dataset: { mode: 'draft' } } })
  page.kind({ currentTarget: { dataset: { kind: 'note' } } })
  assert.equal(page.data.mediaId, '')
  assert.deepEqual(calls, [])
})

test('changing long timed text preserves every character and blocks shorter letter modes', async () => {
  const sent = []
  const page = load('Compose/index', {
    '../Together/shared': { mutate: async (_, action, payload) => { sent.push(payload) } },
    '../../services/worldUi': {},
    '../../services/worldMedia': {},
  })
  const text = '字'.repeat(301)
  page.setData({ kind: 'timed', text })
  for (const kind of ['note', 'voice']) {
    page.kind({ currentTarget: { dataset: { kind } } })
    assert.equal(page.data.text, text)
    assert.match(page.data.error, /300/)
    await page.submit({ currentTarget: { dataset: { mode: 'draft' } } })
    assert.equal(sent.length, 0)
  }
  page.kind({ currentTarget: { dataset: { kind: 'timed' } } })
  await page.submit({ currentTarget: { dataset: { mode: 'draft' } } })
  assert.equal(sent[0].text, text)
  page.field({ currentTarget: { dataset: { key: 'text' } }, detail: { value: '♡'.repeat(2001) } })
  await page.submit({ currentTarget: { dataset: { mode: 'draft' } } })
  assert.equal(sent.length, 1)
  assert.match(page.data.error, /2000/)
})

test('submit rejects mismatched voice media and accepts the full unicode text limit', async () => {
  const sent = []
  const page = load('Compose/index', {
    '../Together/shared': { mutate: async (_, action, payload) => { sent.push(payload) } },
    '../../services/worldUi': {},
    '../../services/worldMedia': {},
  })
  page.setData({ kind: 'voice', attachmentKind: 'image', mediaId: 'image', text: 'caption' })
  await page.submit({ currentTarget: { dataset: { mode: 'send' } } })
  assert.equal(sent.length, 0)
  assert.match(page.data.error, /录音/)
  page.setData({ attachmentKind: 'voice', mediaId: 'voice', text: '😀'.repeat(300) })
  await page.submit({ currentTarget: { dataset: { mode: 'send' } } })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].mediaId, 'voice')
  assert.equal(sent[0].text, '😀'.repeat(300))
})
