const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function roomHarness(request = async () => ({ items: [] }), wxOverrides = {}, autoImageLoad = true) {
  const timers = new Map(), calls = [], storage = {}
  let timerId = 0, requestId = 0, now = 1000
  const due = new Map()
  const wx = {
    nextTick: fn => fn(),
    getStorageSync: key => storage[key],
    setStorageSync: (key, value) => { storage[key] = value },
    ...wxOverrides,
  }
  const shared = {
    worldRequest: async (action, payload) => { calls.push({ action, payload }); return request(action, payload) },
    newRequestId: () => 'request-' + ++requestId,
  }
  const context = { module: { exports: {} }, wx, require: () => shared,
    Date: class extends Date { static now() { return now } },
    setTimeout: (fn, delay = 0) => { timers.set(++timerId, fn); due.set(timerId, now + delay); return timerId },
    clearTimeout: id => { timers.delete(id); due.delete(id) },
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../miniprogram/pages/Today/room.js'), 'utf8'), context)
  const room = context.module.exports
  const page = { ...room.roomMethods, data: JSON.parse(JSON.stringify(room.roomData)), visible: true,
    setData(update, callback) {
      Object.assign(this.data, update)
      if (callback) callback()
      if (autoImageLoad && update.roomAssetsRequested === true) this.roomImageLoaded({ detail: { src: this.data.roomImage, requestId: this.data.roomAssetAttempt } })
    },
  }
  function advance(ms) {
    const end = now + ms
    for (let count = 0; count < 10000; count++) {
      const next = [...due].filter(([id, time]) => timers.has(id) && time <= end).sort((a,b) => a[1]-b[1])[0]
      if (!next) break
      now = next[1]
      const fn = timers.get(next[0]); timers.delete(next[0]); due.delete(next[0]); fn()
    }
    now = end
  }
  return { page, room, wx, calls, timers, storage, advance }
}
const event = (key, value) => ({ currentTarget: { dataset: { [key]: value } } })
const tick = () => new Promise(resolve => setImmediate(resolve))

test('unavailable room image APIs never interrupt bound identity or inbox data', async () => {
  const { page } = roomHarness(async () => ({ items: [{ id: 'real-note', locationId: 'window-chair', hint: '坐垫下面' }] }),
    { loadSubpackage: undefined, preDownloadSubpackage: () => { throw Error('worker-only API must not be called') } })
  await page.roomStart()
  assert.equal(page.data.roomBound, true)
  assert.equal(page.data.roomInbox[0].id, 'real-note')
  assert.equal(page.data.roomCushionNote, true)
  page.roomStop()
})

test('room assets can retry after failure and hidden-page callbacks never restart animation', async () => {
  const { page, timers } = roomHarness(undefined, {}, false)
  await page.roomStart()
  const first = { detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } }
  assert.equal(page.data.roomAssetsRequested, true)
  assert.equal(page.data.roomAssetsReady, false, 'mounting a placeholder is not a loaded image')
  page.roomImageError(first)
  assert.equal(page.data.roomAssetsReady, false)
  assert.match(page.data.roomAssetError, /重试/)
  page.loadRoomAssets()
  page.roomImageLoaded(first)
  assert.equal(page.data.roomAssetsReady, false, 'an event from the old mount is ignored')
  page.roomImageLoaded({ detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } })
  assert.equal(page.data.roomAssetsReady, true)
  assert.ok(timers.size > 0)
  page.roomStop()
  assert.equal(timers.size, 0)
  page.roomStart()
  const late = { detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } }
  page.roomStop()
  page.roomImageLoaded(late)
  assert.equal(timers.size, 0)
  assert.equal(page.data.roomAssetsRequested, false)
})

test('an async component placeholder times out without hiding business data and can remount', async () => {
  const { page, advance } = roomHarness(async () => ({ items: [{ id: 'note' }] }), {}, false)
  await page.roomStart()
  const old = { detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } }
  advance(12000)
  assert.equal(page.data.roomAssetsReady, false)
  assert.equal(page.data.roomAssetsRequested, false)
  assert.equal(page.data.roomAssetsLoading, false)
  assert.equal(page.data.roomBound, true)
  assert.equal(page.data.roomInbox[0].id, 'note')
  assert.match(page.data.roomAssetError, /重试/)
  page.loadRoomAssets()
  assert.equal(page.data.roomAssetsRequested, true)
  page.roomImageLoaded(old)
  assert.equal(page.data.roomAssetsReady, false)
  page.roomImageLoaded({ detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } })
  assert.equal(page.data.roomAssetsReady, true)
  page.roomStop()
})

test('switching rooms rejects the old image load until the selected room really loads', async () => {
  const { page } = roomHarness(undefined, {}, false)
  await page.roomStart()
  const old = { detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } }
  page.switchRoom(event('scene', 'bedroom'))
  page.roomImageLoaded(old)
  assert.equal(page.data.roomAssetsReady, false)
  assert.equal(page.data.roomCatWalking, false)
  page.roomImageLoaded({ detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } })
  assert.equal(page.data.roomAssetsReady, true)
  page.roomStop()
})

test('a deferred component mount cannot expose private imagery after leaving the page', async () => {
  let mount
  const { page, timers } = roomHarness(undefined, { nextTick: fn => { mount = fn } }, false)
  await page.roomStart()
  assert.equal(page.data.roomAssetsRequested, false)
  page.roomStop()
  mount()
  assert.equal(page.data.roomAssetsRequested, false)
  assert.equal(timers.size, 0)
})

test('quiet mode persists and stops all cat motion until explicitly resumed', () => {
  const { page, timers, storage } = roomHarness()
  page.roomStart()
  assert.ok(timers.size > 0)
  page.toggleRoomMotion()
  assert.equal(timers.size, 0)
  assert.equal(storage['room-motion-disabled'], true)
  page.roomStop()
  page.roomStart()
  assert.equal(timers.size, 0)
  page.toggleRoomMotion()
  assert.ok(timers.size > 0)
  page.roomStop()
})

test('cat uses the supplied walk, seated and petting rows and never walks through bedroom furniture', async () => {
  const { page, advance } = roomHarness()
  await page.roomStart()
  assert.equal(page.data.roomCatFrameY, -210)
  page.switchRoom(event('scene', 'bedroom'))
  assert.ok(page.data.roomCatY >= 93 && page.data.roomCatY <= 97)
  advance(800)
  assert.equal(page.data.roomCatWalking, true)
  assert.equal(page.data.roomCatFrameY, 0)
  assert.ok(page.data.roomCatX >= 30 && page.data.roomCatX <= 80)
  page.petRoomCat()
  assert.equal(page.data.roomCatFrameX, -210)
  assert.equal(page.data.roomCatFrameY, -210)
  advance(700)
  assert.equal(page.data.roomCatFrameX, -420)
  page.roomStop()
})

test('living room side-walk stays on a short level floor route and rests between trips', async () => {
  const { page, advance } = roomHarness()
  await page.roomStart()
  assert.equal(page.data.roomSceneId, 'window')
  assert.equal(page.data.roomScenes.map(x => x.id).join(','), 'window,entry,bedroom')
  advance(1400)
  assert.equal(page.data.roomCatWalking, true)
  assert.ok(page.data.roomCatX > 74 && page.data.roomCatX < 88)
  const poses = new Set()
  for (let i = 0; i < 900; i++) {
    advance(66)
    const { roomCatX:x, roomCatY:y, roomCatScale:scale } = page.data
    assert.ok(x >= 74 && x <= 88)
    assert.equal(y,94.5)
    assert.equal(scale,.60)
    poses.add(page.data.roomCatPose)
  }
  assert.ok(poses.has('sit') && poses.has('sleep') && poses.has('walk'))
  page.roomStop()
})

test('petting interrupts the currently rendered position and resumes the same unfinished route', async () => {
  const { page, advance, timers } = roomHarness()
  await page.roomStart()
  advance(2400)
  const before = [page.data.roomCatX, page.data.roomCatY, page.data.roomCatScale]
  assert.equal(page.petRoomCat(), true)
  assert.equal(page.petRoomCat(), false, 'a second tap does not restart the local reaction')
  advance(700)
  assert.deepEqual([page.data.roomCatX, page.data.roomCatY, page.data.roomCatScale], before)
  advance(2300)
  assert.ok(page.data.roomCatX > before[0])
  page.pauseRoomCat()
  const paused = page.data.roomCatX
  advance(10000)
  assert.equal(page.data.roomCatX, paused)
  assert.equal(timers.size, 0)
  page.setData({ homePanel: 'actions' })
  page.resumeRoomCat()
  assert.equal(timers.size, 0)
  page.setData({ homePanel: '' })
  page.resumeRoomCat()
  advance(1500)
  assert.notEqual(page.data.roomCatX, paused)
  page.roomStop()
})

test('every used cat pose compensates the measured transparent foot margin',async()=>{
  const {page,advance}=roomHarness();await page.roomStart()
  const footRows=[[337,344,337,345],[351,347,347,337]]
  const contacts=[[[17.19,86.72],[16.67,84.9],[14.84,85.16],[17.71,92.19]],[[12.76,73.44],[17.19,68.49],[17.97,71.09],[14.32,86.98]]]
  const check=()=>{
    const r=-page.data.roomCatFrameY/210,c=-page.data.roomCatFrameX/210
    assert.ok(Math.abs(footRows[r][c]*210/384+page.data.roomCatFootOffset-210)<.001)
    const [left,right]=contacts[r][c]
    assert.ok(Math.abs(page.data.roomCatShadowLeft-((page.data.roomCatFacing<0?100-right:left)-2))<.001)
    assert.ok(Math.abs(page.data.roomCatShadowWidth-(right-left+4))<.001)
  }
  for(let i=0;i<650;i++){advance(66);check()}
  page.petRoomCat();check();advance(700);check()
  page.roomStop()
})

test('book, cabinet, lamp, curtain and frame interactions are local and closable',async()=>{
  const {page,calls,advance}=roomHarness();await page.roomStart()
  const before=calls.length
  page.toggleRoomBook();assert.equal(page.data.roomBookOpen,true)
  const stopped=page.data.roomCatX;advance(6000);assert.equal(page.data.roomCatX,stopped)
  page.turnRoomBookPage();assert.equal(page.data.roomBookPage,1)
  page.closeRoomBook();assert.equal(page.data.roomBookOpen,false)
  page.toggleRoomCabinet();assert.equal(page.data.roomCabinetOpen,true)
  page.toggleRoomCabinet();assert.equal(page.data.roomCabinetOpen,false)
  page.openRoomFrame();assert.equal(page.data.roomFrameOpen,true)
  page.closeRoomFrame();assert.equal(page.data.roomFrameOpen,false)
  page.toggleRoomCurtain();assert.equal(page.data.roomCurtainOpen,false)
  page.switchRoom(event('scene','bedroom'))
  page.toggleRoomLamp();assert.equal(page.data.roomLampOn,false)
  page.toggleRoomDrawer();assert.equal(page.data.roomDrawerOpen,true)
  page.toggleRoomDrawer();assert.equal(page.data.roomDrawerOpen,false)
  assert.equal(calls.length,before,'ordinary objects issue no cloud request')
  page.roomStop()
})

test('Today pet entry stays local and drawer discovery uses only an actual received note',async()=>{
  const note={id:'drawer-note',locationId:'bedroom-drawer',hint:'床头柜里'}
  const h=roomHarness(async action=>action==='discoverSurprise'?{...note,text:'真的纸条',canRead:true}:{items:[note]})
  let page
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../miniprogram/pages/Today/index.js'),'utf8'),{
    Page:value=>{page=value},
    require:id=>id==='./room'?h.room:id.endsWith('/shared')?{live:()=>({}),mutate:()=>{throw Error('pet must not publish a shared action')}}:{},
  })
  page.data=JSON.parse(JSON.stringify(page.data));page.visible=true;page.setData=h.page.setData
  page.refreshHomeMessage=()=>{}
  await page.roomStart();assert.equal(page.pet(),true)
  assert.equal(h.calls.filter(x=>x.action!=='getRoomSurprises').length,0)
  page.switchRoom(event('scene','bedroom'))
  page.toggleRoomDrawer();await tick()
  assert.equal(h.calls.filter(x=>x.action==='discoverSurprise').length,1)
  assert.equal(page.data.roomReader.text,'真的纸条')
  page.roomStop()
})

test('the empty cushion stays local until an explicit note-writing gesture', async () => {
  const { page, advance, calls } = roomHarness()
  await page.roomStart()
  assert.equal(page.data.roomHints, false)
  assert.equal(page.data.roomCushionNote, false)
  page.touchRoomObject(event('location', 'window-chair'))
  assert.equal(page.data.roomCushionLifted, true)
  assert.equal(page.data.roomFormOpen, false)
  advance(600)
  assert.equal(page.data.roomFormOpen, false, 'lifting an empty cushion does not open a form')
  page.writeAtCushion()
  assert.equal(page.data.homePanel, 'actions')
  assert.equal(page.data.roomFormOpen, true)
  assert.equal(page.data.roomDraftLocation, 'window-chair')
  assert.equal(calls.some(call => call.action === 'discoverSurprise'), false)
  page.roomStop()
  assert.equal(page.data.roomCushionLifted, false)
})

test('a cushion paper exists only for a real waiting record and discovery opens the reader panel', async () => {
  const note = { id:'real', locationId:'window-chair', hint:'坐垫下面', canRead:false }
  const { page, calls } = roomHarness(async action => action === 'discoverSurprise'
    ? { ...note, text:'真实纸条', canRead:true, status:'found' } : { items:[note] })
  await page.roomStart()
  assert.equal(page.data.roomCushionNote, true)
  page.touchRoomObject(event('location','window-chair'))
  await tick()
  assert.equal(page.data.roomCushionNote, false)
  assert.equal(page.data.homePanel, 'inbox')
  assert.equal(page.data.homePanelAnchor, 'home-room-reader')
  assert.equal(page.data.roomReader.text, '真实纸条')
  assert.equal(calls.filter(call => call.action==='discoverSurprise').length,1)
  page.roomStop()
})

test('successfully hiding a cushion note puts the cushion back over its real hiding place', async () => {
  const { page } = roomHarness(async action => action === 'hideSurprise' ? { id:'saved' } : { items:[] })
  await page.roomStart()
  page.setData({ roomCushionLifted:true, roomObject:'window-chair', roomFormOpen:true,
    roomDraftLocation:'window-chair', roomDraftHint:'坐垫下', roomDraftText:'留给你' })
  await page.saveRoomSurprise()
  assert.equal(page.data.roomCushionLifted,false)
  assert.equal(page.data.roomObject,'')
  assert.equal(page.data.roomCushionNote,false, 'the author does not invent an incoming paper')
  page.roomStop()
})

test('cached personal room assets remain hidden until the current identity is verified again', async () => {
  let allow = true, releaseIdentity, mounts = 0, checked = 0
  const app = { globalData: {} }
  const h = roomHarness()
  const evaluate = (file, mocks, extra = {}) => {
    const context = { module: { exports: {} }, wx: h.wx, getApp: () => app, setTimeout, clearTimeout,
      require: id => { assert.ok(id in mocks, id); return mocks[id] }, ...extra }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../miniprogram', file), 'utf8'), context)
    return context.module.exports
  }
  const ui = evaluate('services/worldUi.js', { './coupleApi': { callCoupleApi: async () => {
    checked++
    if (checked === 2) await new Promise(resolve => { releaseIdentity = resolve })
    return allow ? { ok: true, data: { bound: true, partner: { role: 'me' } } } : { ok: true, data: { bound: false } }
  } } })
  const shared = evaluate('pages/Together/shared.js', {
    '../../services/worldUi': ui,
    '../../services/worldApi': { worldRequest: async () => ({ space: {}, activities: [] }), newRequestId: () => 'id' },
  })
  let page
  evaluate('pages/Today/index.js', {
    './room': h.room, '../Together/shared': shared,
    '../../services/coupleDataStore': { coupleDataStore: { getTodayHub: async () => ({ ok: true, data: { bound: true } }) } },
    '../../services/worldMedia': { clearMediaCache() {} },
  }, { Page: value => { page = value } })
  page.setData = (update, callback) => {
    Object.assign(page.data, update)
    if (callback) callback()
    if (update.roomAssetsRequested === true) {
      mounts++
      page.roomImageLoaded({ detail: { src: page.data.roomImage, requestId: page.data.roomAssetAttempt } })
    }
  }
  assert.equal(page.data.roomAssetsReady, false)
  assert.equal(mounts, 0)
  await page.onShow()
  assert.equal(page.data.roomAssetsReady, true)
  assert.equal(mounts, 1)
  page.onHide()
  assert.equal(page.data.roomAssetsReady, false)
  allow = false
  const returnToPage = page.onShow()
  await tick()
  assert.equal(page.data.roomAssetsReady, false)
  assert.equal(mounts, 1)
  releaseIdentity()
  await returnToPage
  assert.equal(page.data.roomAssetsReady, false)
  assert.equal(page.data.roomBound, false)
  assert.equal(mounts, 1)
  page.onHide()
})

test('scrolling the scene out of view suspends motion and detaches observation on leave', () => {
  let observe, disconnected = 0
  const observer = { relativeToViewport() { return this }, observe(selector, fn) { observe = fn }, disconnect() { disconnected++ } }
  const { page, timers } = roomHarness(undefined, { createIntersectionObserver: () => observer })
  page.roomStart()
  observe({ intersectionRatio: 0 })
  assert.equal(timers.size, 0)
  observe({ intersectionRatio: 1 })
  assert.ok(timers.size > 0)
  page.roomStop()
  assert.equal(disconnected, 1)
  observe({ intersectionRatio: 1 })
  assert.equal(timers.size, 0)
})

test('room history loads older pages without dropping rows and ignores results after hide', async () => {
  let delayed, fail = true
  const { page, calls } = roomHarness(async (action, p) => {
    if (p.tab === 'inbox') return { items: [] }
    if (!p.cursor) return { items: [{ id: 'new', text: 'new note' }], nextCursor: 'older' }
    if (fail) throw Error('offline')
    return new Promise(resolve => { delayed = resolve })
  })
  page.roomStart()
  await page.roomHistoryTab(event('tab', 'found'))
  await page.moreRoomHistory()
  assert.equal(page.data.roomHistory.length, 1)
  assert.equal(page.data.roomHistoryCursor, 'older')
  fail = false
  const pending = page.moreRoomHistory()
  await tick()
  page.roomStop()
  delayed({ items: [{ id: 'old', text: 'private' }] })
  await pending
  assert.equal(page.data.roomHistory.length, 0)
  assert.equal(page.data.roomReader, null)
  assert.equal(calls.filter(x => x.payload.cursor === 'older').length, 2)
})

test('hiding a surprise preserves failed text and retries the same request without duplicates', async () => {
  let fail = true
  const { page, calls } = roomHarness(async (action) => {
    if (action === 'hideSurprise') { if (fail) throw Error('offline'); return { id: 'saved' } }
    return { items: [] }
  })
  page.roomStart()
  page.setData({ roomDraftHint: 'look under the cushion', roomDraftText: 'private words', roomDraftLocation: 'bedroom-pillow' })
  await page.saveRoomSurprise()
  assert.equal(page.data.roomDraftText, 'private words')
  fail = false
  await page.saveRoomSurprise()
  const writes = calls.filter(x => x.action === 'hideSurprise')
  assert.equal(writes.length, 2)
  assert.equal(writes[0].payload.requestId, writes[1].payload.requestId)
  assert.equal(writes[1].payload.locationId, 'bedroom-pillow')
  assert.equal(page.data.roomDraftText, '')
  page.roomStop()
})

test('older found surprises append once and their complete text remains readable', async () => {
  const { page } = roomHarness(async (_, p) => p.tab === 'inbox' ? { items: [] } : p.cursor
    ? { items: [{ id: 'older', text: 'the complete older note', canRead: true }] }
    : { items: [{ id: 'newer', text: 'newer note', canRead: true }], nextCursor: 'older' })
  await page.roomStart()
  await page.roomHistoryTab(event('tab', 'found'))
  await page.moreRoomHistory()
  assert.equal(page.data.roomHistory.map(x => x.id).join(','), 'newer,older')
  assert.equal(page.data.roomHistoryCursor, '')
  page.readRoomHistory(event('id', 'older'))
  assert.equal(page.data.roomReader.text, 'the complete older note')
  page.roomStop()
})

test('discovery is explicitly triggered and a double tap issues one write', async () => {
  let resolveDiscovery
  const { page, calls } = roomHarness(async (action) => {
    if (action === 'discoverSurprise') return new Promise(resolve => { resolveDiscovery = resolve })
    return { items: [{ id: 'hidden', locationId: 'entry-shelf', hint: 'on the shelf', canRead: false }] }
  })
  await page.roomStart()
  await tick()
  assert.equal(page.data.roomInbox[0].text, undefined)
  assert.equal(calls.filter(x => x.action === 'discoverSurprise').length, 0)
  const pending = page.discoverRoomSurprise(event('id', 'hidden'))
  await page.discoverRoomSurprise(event('id', 'hidden'))
  resolveDiscovery({ id: 'hidden', locationId: 'entry-shelf', text: 'found words', canRead: true, status: 'found' })
  await pending
  assert.equal(calls.filter(x => x.action === 'discoverSurprise').length, 1)
  assert.equal(page.data.roomReader.text, 'found words')
  page.roomStop()
})

test('the pillow note disappears immediately after its last waiting surprise is found', async () => {
  const rows = ['first', 'last'].map(id => ({ id, locationId: 'bedroom-pillow', hint: id, canRead: false }))
  const { page } = roomHarness(async (action, p) => action === 'discoverSurprise'
    ? { ...rows.find(row => row.id === p.id), canRead: true, text: 'found', status: 'found' }
    : { items: rows })
  await page.roomStart()
  assert.equal(page.data.roomPillowNote, true)
  await page.discoverRoomSurprise(event('id', 'first'))
  assert.equal(page.data.roomPillowNote, true)
  await page.discoverRoomSurprise(event('id', 'last'))
  assert.equal(page.data.roomPillowNote, false)
  assert.equal(page.data.roomInbox.length, 0)
  page.roomStop()
})

test('invalid surprise fields never reach a cloud mutation', async () => {
  const { page, calls } = roomHarness()
  page.roomStart()
  page.setData({ roomDraftHint: 'a'.repeat(81), roomDraftText: 'hello' })
  await page.saveRoomSurprise()
  assert.equal(calls.filter(x => x.action === 'hideSurprise').length, 0)
  assert.match(page.data.roomError, /80/)
  page.roomStop()
})

test('lifting the pillow puts the drawer back before exposing the bed underneath', () => {
  const { page, calls } = roomHarness()
  page.roomStart()
  page.switchRoom(event('scene', 'bedroom'))
  page.toggleRoomDrawer()
  assert.equal(page.data.roomDrawerOpen, true)
  page.touchRoomObject(event('location', 'bedroom-pillow'))
  assert.equal(page.data.roomDrawerOpen, false)
  assert.equal(page.data.roomObject, 'bedroom-pillow')
  assert.equal(calls.filter(x => x.action === 'discoverSurprise').length, 0)
  page.roomStop()
})

test('Today retains existing task, meal, letter and photo navigation with unavailable room assets', () => {
  const { room } = roomHarness()
  const navigations = [], app = { globalData: {} }
  let page
  const context = { Page: x => { page = x }, getApp: () => app,
    wx: { navigateTo: x => navigations.push(x.url), switchTab: x => navigations.push(x.url) },
    require: id => id === './room' ? room : id.endsWith('/shared') ? { live: () => ({}), open: (p, query = '') => navigations.push('/pages/' + p + '/index' + query) } : {},
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../miniprogram/pages/Today/index.js'), 'utf8'), context)
  page.setData = update => Object.assign(page.data, update)
  page.goBonus()
  assert.equal(app.globalData.nextTasksMode, 'bonus')
  page.goTaskCreate()
  page.goRoom(event('page', 'Rewards'))
  page.goRoom({ currentTarget: { dataset: { page: 'Compose', type: 'photo' } } })
  assert.deepEqual(navigations, ['/pages/Tasks/index', '/pages/Tasks/index', '/pages/Rewards/index', '/pages/Compose/index?type=photo'])
})
