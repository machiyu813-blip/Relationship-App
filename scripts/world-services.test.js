const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function service(name, globals = {}, imports = {}) {
  const filename = path.join(__dirname, '../miniprogram/services', name)
  const module = { exports: {} }
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, exports: module.exports, require: (key) => imports[key] || require(key),
    Date, Math, Promise, Error, Set, Map, setTimeout, clearTimeout, ...globals,
  }, { filename })
  return module.exports
}

test('world API preserves action payload and rejects structured cloud failure', async () => {
  let sent
  const api = service('worldApi.js', { wx: { cloud: { callFunction: async (input) => {
    sent = input
    return { result: { ok: false, error: { code: 'LOCKED', message: '还没到打开时间' } } }
  } } } })
  await assert.rejects(api.worldRequest('getActivity', { type: 'letter', id: 'a' }), { code: 'LOCKED' })
  assert.equal(sent.name, 'coupleWorld')
  assert.equal(sent.data.payload.id, 'a')
  assert.equal(sent.data.action, 'getActivity')
})

test('identity check clears stale bound state when a different visitor is rejected', async () => {
  const app = { globalData: { currentPartner: { role: 'me' }, isBoundPartner: true } }
  const ui = service('worldUi.js', { getApp: () => app }, {
    './coupleApi': { callCoupleApi: async () => ({ ok: true, data: { bound: false, partner: null } }) },
  })
  await assert.rejects(ui.ensureIdentity(), { code: 'UNBOUND_PARTNER' })
  assert.equal(app.globalData.isBoundPartner, false)
  assert.equal(app.globalData.currentPartner, null)
})

test('visible sync does not overlap loads and invalidates stale response after hide', async () => {
  let release
  let scope
  let loads = 0
  const timers = new Map()
  let timerId = 0
  const ui = service('worldUi.js', {
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId },
    clearTimeout: (id) => timers.delete(id),
  }, { './coupleApi': {} })
  const sync = ui.createVisibleSync({}, async (context) => {
    loads += 1
    scope = context
    await new Promise((resolve) => { release = resolve })
  })
  sync.start()
  assert.equal(loads, 1)
  assert.equal(scope.isCurrent(), true)
  sync.stop()
  assert.equal(scope.isCurrent(), false)
  release()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(timers.size, 0)
})

test('refresh after a mutation queues and awaits a fresh read beyond an old in-flight poll', async () => {
  const pending = []
  const scopes = []
  const ui = service('worldUi.js', {}, { './coupleApi': {} })
  const sync = ui.createVisibleSync({}, (scope) => {
    scopes.push(scope)
    return new Promise(resolve => pending.push(resolve))
  })
  sync.start()
  let refreshed = false
  const fresh = sync.refresh().then(() => { refreshed = true })
  assert.equal(scopes[0].isCurrent(), false)
  pending[0]()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(pending.length, 2)
  assert.equal(refreshed, false)
  pending[1]()
  await fresh
  sync.stop()
})

test('returning while old load is pending schedules a fresh visible load', async () => {
  const pending = []
  const timers = new Map()
  let timerId = 0
  const ui = service('worldUi.js', {
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId },
    clearTimeout: (id) => timers.delete(id),
  }, { './coupleApi': {} })
  const sync = ui.createVisibleSync({}, () => new Promise((resolve) => pending.push(resolve)))
  sync.start()
  sync.stop()
  sync.start()
  pending[0]()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(pending.length, 2)
  sync.stop()
  pending[1]()
})

test('media read always reauthorizes even when same media was previously viewed', async () => {
  let allowed = true
  let calls = 0
  const media = service('worldMedia.js', { wx: {
    env: { USER_DATA_PATH: '/private' },
    getFileSystemManager: () => ({ writeFile: (o) => o.success(), unlink: (o) => o.success() }),
  } }, { './worldApi': { newRequestId: () => 'test', worldRequest: async (action) => {
    calls += 1
    assert.equal(action, 'readMedia')
    if (!allowed) throw Object.assign(new Error('已撤回'), { code: 'RETRACTED' })
    return { base64: 'eA==', mimeType: 'image/jpeg' }
  } } })
  assert.match(await media.readMedia('m'), /\.jpg$/)
  allowed = false
  await assert.rejects(media.readMedia('m'), { code: 'RETRACTED' })
  assert.equal(calls, 2)
})

test('oversized or long voice is rejected before reserving upload', async () => {
  let reserved = false
  const media = service('worldMedia.js', { wx: {} }, { './worldApi': {
    newRequestId: () => 'test', worldRequest: async () => { reserved = true },
  } })
  await assert.rejects(media.uploadVoice('/voice.mp3', 30001, 'letter'), /30/)
  assert.equal(reserved, false)
})
test('media polling reauthorizes, shares one file, and removes it on denial', async () => {
  const writes=[],deleted=[]
  let calls=0,allowed=true
  const media=service('worldMedia.js',{wx:{env:{USER_DATA_PATH:'/data'},getFileSystemManager:()=>({
    writeFile(o){writes.push(o.filePath);o.success()},unlink(o){deleted.push(o.filePath);o.success()}
  })}},{'./worldApi':{async worldRequest(){calls++;if(!allowed)throw Error('denied');return {base64:'eA==',mimeType:'image/png'}}}})
  const paths=await Promise.all([media.readMedia('a'),media.readMedia('a')])
  assert.equal(await media.readMedia('a'),paths[0]);assert.equal(paths[0],paths[1]);assert.equal(writes.length,1)
  allowed=false;await assert.rejects(media.readMedia('a'),/denied/);assert.deepEqual(deleted,writes);assert.equal(calls,4)
})

test('clearing the media session rejects late authorization and cleans a late write',async()=>{
  let authorize,finish,writes=0
  const files=new Set()
  const media=service('worldMedia.js',{wx:{env:{USER_DATA_PATH:'/data'},getFileSystemManager:()=>({
    writeFile(o){writes++;finish=()=>{files.add(o.filePath);o.success()}},unlink(o){files.delete(o.filePath);o.success()}
  })}},{'./worldApi':{worldRequest:()=>new Promise(resolve=>{authorize=()=>resolve({base64:'eA==',mimeType:'image/png'})})}})
  const first=media.readMedia('a');media.clearMediaCache();authorize();await assert.rejects(first);assert.equal(writes,0)
  const next=media.readMedia('a');authorize();await new Promise(resolve=>setImmediate(resolve));media.clearMediaCache();finish();await assert.rejects(next);assert.equal(files.size,0)
})

test('startup reclamation selects only module-generated filenames',()=>{
  const removed=[]
  const media=service('worldMedia.js',{wx:{env:{USER_DATA_PATH:'/data'},getFileSystemManager:()=>({
    readdirSync:()=>['world-100-1.jpg','world-101-2.mp3','voice.mp3','world-family.jpg','world-1-1.txt','archive'],unlinkSync:path=>removed.push(path)
  })}},{'./worldApi':{}})
  media.cleanupStaleMedia();assert.deepEqual(removed,['/data/world-100-1.jpg','/data/world-101-2.mp3'])
})
