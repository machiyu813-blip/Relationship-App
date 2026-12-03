const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const https = require('node:https')
const { EventEmitter } = require('node:events')
const { Readable } = require('node:stream')
const { handle } = require('../cloudfunctions/coupleWorld')
const partners = require('../cloudfunctions/coupleWorld/partners.json')
const { CHUNK_BYTES, chunkId } = require('../cloudfunctions/coupleWorld/media')

// The real client and cloud handler meet at a deliberately small JSON envelope.
// Storage/database are local; no personal media or cloud environment is touched.
function fixture(t, bytes, mimeType = 'image/jpeg') {
  const previous = { ...process.env }
  process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED = 'true'
  process.env.COUPLE_WORLD_STORAGE_FILE_PREFIX = 'cloud://test.bucket/'
  t.after(() => {
    for (const key of ['COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED', 'COUPLE_WORLD_STORAGE_FILE_PREFIX']) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
  const rows = {}, files = new Map(), local = new Map(), calls = [], lost = new Set(), loseEvery = new Set()
  let sequence = 0, chain = Promise.resolve(), role = 'me', outage = false, uploads = 0, onCall, downloadedBytes = 0, fullDownloads = 0, rangeMode
  const rangeRequests = [], rangeConnections = []
  function store(state) {
    return { collection(col) {
      let matches = Object.values(state).filter(row => row._col === col)
      return {
        where(query) { matches = matches.filter(row => Object.entries(query).every(([k, v]) => typeof v === 'function' ? v(row[k]) : row[k] === v)); return this },
        orderBy(k) { matches.sort((a,b) => a[k]-b[k]); return this },
        limit(n) { matches = matches.slice(0,n); return this },
        async get() { return { data: structuredClone(matches) } },
        doc(id) { return {
          async get() { return { data: structuredClone(state[col + '/' + id] || null) } },
          async set({ data }) { state[col + '/' + id] = { ...structuredClone(data), _col: col } },
          async remove() { delete state[col + '/' + id] },
        } },
      }
    } }
  }
  const db = { ...store(rows), command: { lte: n => v => v <= n }, runTransaction(fn) {
    const pending = chain.then(async () => {
      const copy = structuredClone(rows)
      const result = await fn(store(copy))
      for (const key of Object.keys(rows)) delete rows[key]
      Object.assign(rows, copy)
      return result
    })
    chain = pending.catch(() => {})
    return pending
  } }
  const cloud = {
    database: () => db,
    getWXContext: () => ({ OPENID: partners.find(p => p.role === role)?.openId || 'unknown' }),
    async uploadFile({ cloudPath, fileContent }) { uploads++; const fileID = 'cloud://test.bucket/' + cloudPath; files.set(fileID, fileContent); return { fileID } },
    async downloadFile({ fileID }) { fullDownloads++; const fileContent = files.get(fileID); downloadedBytes += fileContent.length; return { fileContent } },
    async getTempFileURL({ fileList }) {
      assert.equal(fileList[0].maxAge, 60)
      return { fileList: [{ fileID: fileList[0].fileID, tempFileURL: 'https://private.invalid/file?id=' + encodeURIComponent(fileList[0].fileID) }] }
    },
    async deleteFile({ fileList }) { fileList.forEach(id => files.delete(id)); return { fileList: fileList.map(() => ({ status: 0 })) } },
  }
  t.mock.method(https, 'get', (url, options, callback) => {
    const request = new EventEmitter()
    let response
    request.destroy = () => { if (response) response.destroy(); request.destroyed = true }
    rangeConnections.push(request)
    rangeRequests.push(options.headers.Range)
    queueMicrotask(() => {
      if (request.destroyed) return
      if (rangeMode === 'hang') return
      if (rangeMode === 'network') { request.emit('error', Error('unreachable ' + url)); return }
      const bytes = files.get(new URL(url).searchParams.get('id'))
      const [, startText, endText] = /^bytes=(\d+)-(\d+)$/.exec(options.headers.Range)
      const start = Number(startText), end = Math.min(Number(endText), bytes.length - 1)
      let content = bytes.subarray(start, end + 1)
      if (rangeMode === 'full') content = bytes
      if (rangeMode === 'extra') content = Buffer.concat([content, Buffer.from([1])])
      if (rangeMode === 'short') content = content.subarray(0, content.length - 1)
      response = new Readable({ read() {
        if (this.sent) return
        this.sent = true
        downloadedBytes += content.length
        this.push(content)
        this.push(null)
      } })
      response.statusCode = rangeMode === 'full' ? 200 : rangeMode === 'redirect' ? 302 : 206
      response.headers = {
        'content-range': `bytes ${rangeMode === 'wrong-start' ? start + 1 : start}-${end}/${bytes.length}`,
        'content-length': String(end - start + 1),
      }
      if (rangeMode === 'full') {
        response.headers['content-length'] = String(bytes.length)
        delete response.headers['content-range']
      }
      if (rangeMode === 'wrong-length') response.headers['content-length'] = String(end - start + 2)
      if (rangeMode === 'wrong-total') response.headers['content-range'] = `bytes ${start}-${end}/${bytes.length + 1}`
      if (rangeMode === 'oversized-total') response.headers['content-range'] = `bytes ${start}-${end}/${4 * 1024 * 1024}`
      if (rangeMode === 'missing-range') delete response.headers['content-range']
      if (rangeMode === 'redirect') response.headers.location = 'https://unexpected.invalid/'
      if (rangeMode === 'gzip') response.headers['content-encoding'] = 'gzip'
      callback(response)
    })
    return request
  })
  const wx = {
    env: { USER_DATA_PATH: '/private' },
    cloud: { async callFunction(input) {
      const requestBytes = Buffer.byteLength(JSON.stringify(input.data))
      if (requestBytes > 256 * 1024) throw Error('cloud.callFunction:fail Error: data exceed max size')
      const { action, payload } = input.data
      if (onCall) await onCall(action, payload)
      calls.push({ action, payload, requestBytes })
      if (outage && action === 'uploadMediaChunk') throw Error('cloud.callFunction:fail network disconnected')
      const result = await handle(cloud, input.data)
      const responseBytes = Buffer.byteLength(JSON.stringify(result))
      calls.at(-1).responseBytes = responseBytes
      if (responseBytes > 256 * 1024) throw Error('cloud.callFunction:fail Error: data exceed max size')
      if ((lost.delete(action) || loseEvery.has(action)) && result.ok) throw Error('cloud.callFunction:fail timeout after commit')
      return { result }
    } },
    chooseMedia(o) { o.success({ tempFiles: [{ tempFilePath: '/selection', size: bytes.length }] }) },
    compressImage(o) { o.success({ tempFilePath: o.src }) },
    getImageInfo(o) { o.success({ type: mimeType === 'image/png' ? 'png' : 'jpeg' }) },
    getFileSystemManager: () => ({
      getFileInfo(o) { o.success({ size: bytes.length }) },
      readFile(o) { o.success({ data: bytes.toString('base64') }) },
      writeFile(o) { local.set(o.filePath, Buffer.from(o.data, o.encoding)); o.success() },
      unlink(o) { local.delete(o.filePath); o.success() },
    }),
  }
  function service(name, imports = {}) {
    const module = { exports: {} }, filename = path.join(__dirname, '../miniprogram/services', name + '.js')
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
      module, exports: module.exports, require: name => imports[name], wx,
      setTimeout: fn => setTimeout(fn, 0), clearTimeout,
    }, { filename })
    return module.exports
  }
  const api = service('worldApi'), media = service('worldMedia', { './worldApi': api })
  return {
    media, rows, files, local, calls, lost, loseEvery, rangeRequests, rangeConnections,
    get uploads() { return uploads }, get downloadedBytes() { return downloadedBytes }, get fullDownloads() { return fullDownloads },
    setRole(value) { role = value }, setOutage(value) { outage = value },
    onCall(fn) { onCall = fn },
    setRangeMode(value) { rangeMode = value },
    async call(action, payload = {}) { return handle(cloud, { action, payload: { requestId: 'test-' + ++sequence, ...payload } }) },
    async sweep() { return handle({ ...cloud, getWXContext: () => ({}) }, { Type: 'Timer', TriggerName: 'world-media-sweep' }) },
  }
}

function photo(size) { const bytes = Buffer.alloc(size, 7); bytes.set([255,216,255,224]); return bytes }

test('full 3 MiB photo uploads and reads byte-exact within small request AND response envelopes', async t => {
  const bytes = photo(3 * 1024 * 1024), h = fixture(t, bytes)
  h.lost.add('uploadMediaChunk'); h.lost.add('uploadMedia')
  const id = await h.media.choosePhoto()
  const localPath = await h.media.readMedia(id)
  assert.deepEqual(h.local.get(localPath), bytes)
  assert.equal(h.uploads, 1, 'lost final acknowledgment replays the same command')
  assert.equal(h.files.size, 1)
  assert.equal(Object.values(h.rows).filter(r => r.state === 'chunk').length, 0)
  assert.equal(h.downloadedBytes, bytes.length, 'Range requests collectively transfer exactly one original image')
  assert.equal(h.fullDownloads, 0, 'segment reads never invoke whole-file storage download')
  const byteReplies = h.calls.filter(c => c.action === 'readMedia' && c.payload.offset !== undefined).length
  for (let i = 0; i < 3; i++) assert.equal(await h.media.readMedia(id), localPath)
  assert.equal(h.calls.filter(c => c.action === 'readMedia' && c.payload.offset !== undefined).length, byteReplies, 'cached polling authorizes without fetching segment data')
  assert.equal(h.downloadedBytes, bytes.length)
  assert.ok(h.calls.slice(-3).every(c => c.payload.authorizeOnly === true && c.responseBytes < 128))
  assert.ok(h.calls.every(c => c.requestBytes < 256 * 1024 && c.responseBytes < 256 * 1024))
  const chunks = h.calls.filter(c => c.action === 'uploadMediaChunk')
  assert.ok(chunks.length > 1)
  assert.equal(chunks[0].payload.requestId, chunks[1].payload.requestId)
  assert.equal(chunks[0].payload.base64, chunks[1].payload.base64)
  t.diagnostic(`3 MiB round trip: max request ${Math.max(...h.calls.map(c => c.requestBytes))} bytes; max response ${Math.max(...h.calls.map(c => c.responseBytes))} bytes; storage bytes ${h.downloadedBytes}; 3 cache polls: 0 media bytes`)
})

test('an existing large private file reads in bounded segments without re-upload', async t => {
  const bytes = photo(3 * 1024 * 1024), h = fixture(t, bytes)
  h.files.set('cloud://existing', bytes)
  h.rows['MediaAssets/existing'] = { id: 'existing', role: 'me', kind: 'image', status: 'ready', mimeType: 'image/jpeg', fileID: 'cloud://existing' }
  assert.deepEqual(h.local.get(await h.media.readMedia('existing')), bytes)
  assert.equal(h.uploads, 0)
  assert.equal(h.downloadedBytes, bytes.length, 'legacy ranges collectively transfer exactly one original image')
  h.media.clearMediaCache()
  assert.deepEqual(h.local.get(await h.media.readMedia('existing')), bytes)
  assert.equal(h.downloadedBytes, bytes.length * 2, 'a fresh local cache needs one additional image worth of ranges')
  assert.equal(h.fullDownloads, 0)
  assert.ok(h.calls.length > 1)
})

test('2 MiB MP3 remains supported with duration validation and bounded transport', async t => {
  const bytes = Buffer.alloc(2 * 1024 * 1024)
  bytes.write('ID3', 0)
  bytes[3] = 4
  const frameSize = 417
  let tagSize = bytes.length - 10 - frameSize
  for (let i = 9; i >= 6; i--) { bytes[i] = tagSize & 127; tagSize >>>= 7 }
  bytes.set([255,251,144,0], bytes.length - frameSize)
  const h = fixture(t, bytes, 'audio/mpeg')
  const id = await h.media.uploadVoice('/voice', 1000)
  assert.deepEqual(h.local.get(await h.media.readMedia(id)), bytes)
  assert.ok(h.calls.every(c => c.requestBytes < 256 * 1024 && c.responseBytes < 256 * 1024))
  const image = (await h.call('reserveMedia', { kind: 'voice', purpose: 'letter' })).data.id
  assert.equal((await h.call('uploadMediaChunk', { id: image, index: 0, totalBytes: bytes.length + 1, base64: bytes.subarray(0, CHUNK_BYTES).toString('base64') })).error.code, 'VALIDATION_ERROR')
})

test('failed segment transfer is bounded, abandons unused pieces, and permits a fresh retry', async t => {
  const h = fixture(t, photo(CHUNK_BYTES + 3))
  h.setOutage(true)
  await assert.rejects(h.media.choosePhoto(), error => error.code === 'TRANSPORT_ERROR' && !error.message.includes('callFunction'))
  await new Promise(resolve => setImmediate(resolve))
  const attempts = h.calls.filter(c => c.action === 'uploadMediaChunk')
  assert.equal(attempts.length, 3)
  assert.equal(new Set(attempts.map(c => c.payload.requestId)).size, 1)
  assert.equal(Object.values(h.rows).find(r => r._col === 'MediaAssets').status, 'abandoned')
  h.setOutage(false)
  const id = await h.media.choosePhoto()
  assert.equal(h.rows['MediaAssets/' + id].status, 'ready')
  assert.equal(h.files.size, 1)
})

test('segments are owner-only, immutable, sized, and cannot be mixed or completed with a gap', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  const id = (await h.call('reserveMedia', { kind: 'image', purpose: 'photo' })).data.id
  const part = { id, index: 0, totalBytes: bytes.length, base64: bytes.subarray(0, CHUNK_BYTES).toString('base64'), requestId: 'piece-0' }
  h.setRole('ta')
  assert.equal((await h.call('uploadMediaChunk', part)).error.code, 'FORBIDDEN')
  h.setRole('unknown')
  assert.equal((await h.call('uploadMediaChunk', part)).error.code, 'UNAUTHORIZED')
  h.setRole('me')
  assert.equal((await h.call('uploadMediaChunk', { ...part, totalBytes: 3 * 1024 * 1024 + 1 })).error.code, 'VALIDATION_ERROR')
  assert.equal((await h.call('uploadMediaChunk', { ...part, index: 2 })).error.code, 'VALIDATION_ERROR')
  assert.equal((await h.call('uploadMediaChunk', { ...part, index: 0.5 })).error.code, 'VALIDATION_ERROR')
  assert.equal((await h.call('uploadMediaChunk', part)).ok, true)
  const before = structuredClone(h.rows['MediaAssets/' + id])
  assert.equal((await h.call('uploadMediaChunk', part)).ok, true)
  assert.deepEqual(h.rows['MediaAssets/' + id], before)
  const changed = Buffer.from(bytes.subarray(0, CHUNK_BYTES)); changed[5]++
  assert.equal((await h.call('uploadMediaChunk', { ...part, requestId: 'changed', base64: changed.toString('base64') })).error.code, 'REQUEST_CONFLICT')
  assert.equal((await h.call('uploadMediaChunk', { ...part, requestId: 'same-request-changed-size', totalBytes: bytes.length + 1 })).error.code, 'REQUEST_CONFLICT')
  assert.equal((await h.call('uploadMedia', { id, chunked: true, totalBytes: bytes.length, mimeType: 'image/jpeg' })).error.code, 'VALIDATION_ERROR')
  assert.equal(h.files.size, 0)
  assert.equal((await h.call('readMedia', { id, offset: 0 })).error.code, 'NOT_FOUND')
  assert.equal((await h.call('abandonMedia', { id })).ok, true)
  assert.equal(h.rows['WorldMediaUploads/' + chunkId(id, 0)], undefined)
  assert.equal((await h.call('uploadMediaChunk', { ...part, requestId: 'after-abandon' })).error.code, 'FORBIDDEN')
})

test('private and unrevealed photo access is checked for every segment, including after withdrawal', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  const id = await h.media.choosePhoto()
  h.setRole('ta')
  assert.equal((await h.call('readMedia', { id, offset: 0 })).error.code, 'FORBIDDEN')
  h.setRole('me')
  const source = await h.call('createPhoto', { theme: 'window', mediaId: id })
  h.setRole('ta')
  for (const offset of [0, CHUNK_BYTES]) assert.equal((await h.call('readMedia', { id, offset })).error.code, 'FORBIDDEN')
  const other = await h.media.choosePhoto()
  assert.equal((await h.call('contributePhoto', { id: source.data.id, version: 1, mediaId: other })).ok, true)
  assert.equal((await h.call('readMedia', { id, offset: CHUNK_BYTES })).ok, true)
  h.onCall(async (action, payload) => {
    if (action === 'readMedia' && payload.offset > 0) {
      h.setRole('me')
      assert.equal((await h.call('withdrawPhoto', { id: source.data.id, version: 2 })).ok, true)
      h.setRole('ta')
    }
  })
  await assert.rejects(h.media.readMedia(id), error => ['FORBIDDEN', 'NOT_FOUND'].includes(error.code))
  assert.equal(h.local.size, 0, 'partially received private content never becomes a local file')
  h.onCall(null)
  for (const offset of [0, CHUNK_BYTES]) assert.equal((await h.call('readMedia', { id, offset })).ok, false)
})

test('expired pieces are reclaimed without file IDs and cannot be resumed', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  const id = (await h.call('reserveMedia', { kind: 'image', purpose: 'photo' })).data.id
  const payload = { id, index: 0, totalBytes: bytes.length, base64: bytes.subarray(0, CHUNK_BYTES).toString('base64') }
  assert.equal((await h.call('uploadMediaChunk', payload)).ok, true)
  h.rows['WorldMediaUploads/' + chunkId(id, 0)].dueAt = 0
  h.rows['MediaAssets/' + id].expiresAt = 0
  assert.equal((await h.sweep()).data.removed, 1)
  assert.equal(h.rows['WorldMediaUploads/' + chunkId(id, 0)], undefined)
  assert.equal(h.rows['MediaAssets/' + id].status, 'expired')
  assert.equal((await h.call('uploadMediaChunk', payload)).error.code, 'FORBIDDEN')
  assert.equal(h.files.size, 0)
})

test('attached media is not abandoned or deleted by a late upload retry', async t => {
  const h = fixture(t, photo(CHUNK_BYTES + 3))
  const id = await h.media.choosePhoto()
  const final = h.calls.find(c => c.action === 'uploadMedia').payload
  const source = await h.call('createPhoto', { theme: 'window', mediaId: id })
  assert.equal(source.ok, true)
  assert.equal((await h.call('uploadMedia', final)).ok, true)
  assert.equal((await h.call('abandonMedia', { id })).error.code, 'FORBIDDEN')
  assert.equal(h.files.size, 1)
  assert.equal(h.rows['MediaAssets/' + id].sourceId, source.data.id)
})

test('losing every final acknowledgment preserves the committed file and a replay can recover it', async t => {
  const h = fixture(t, photo(CHUNK_BYTES + 3))
  h.loseEvery.add('uploadMedia')
  await assert.rejects(h.media.choosePhoto(), error => error.code === 'TRANSPORT_ERROR')
  const finals = h.calls.filter(c => c.action === 'uploadMedia')
  assert.equal(finals.length, 3)
  assert.equal(new Set(finals.map(c => c.payload.requestId)).size, 1)
  assert.equal(h.calls.some(c => c.action === 'abandonMedia'), false)
  assert.equal(h.uploads, 1)
  const recovered = await h.call('uploadMedia', finals[0].payload)
  assert.equal(recovered.ok, true)
  assert.equal(h.rows['MediaAssets/' + recovered.data.id].status, 'ready')
  assert.equal(Object.values(h.rows).filter(r => r.state === 'chunk').length, 0)
})

test('media transport never bypasses the private storage gate, including segment reads and writes', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  const id = (await h.call('reserveMedia', { kind: 'image', purpose: 'photo' })).data.id
  delete process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED
  assert.equal((await h.call('uploadMediaChunk', { id, index: 0, totalBytes: bytes.length, base64: bytes.subarray(0, CHUNK_BYTES).toString('base64') })).error.code, 'MEDIA_UNAVAILABLE')
  assert.equal((await h.call('readMedia', { id, offset: 0 })).error.code, 'MEDIA_UNAVAILABLE')
  assert.equal(h.files.size, 0)
})

test('Range rejects whole files, redirects and inconsistent headers before consuming a body', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  h.files.set('cloud://existing', bytes)
  h.rows['MediaAssets/existing'] = { id: 'existing', role: 'me', kind: 'image', status: 'ready', mimeType: 'image/jpeg', fileID: 'cloud://existing', sizeBytes: bytes.length }
  for (const mode of ['full', 'redirect', 'wrong-start', 'wrong-length', 'wrong-total', 'oversized-total', 'missing-range', 'gzip']) {
    h.setRangeMode(mode)
    const result = await h.call('readMedia', { id: 'existing', offset: 0 })
    assert.equal(result.error.code, 'UNAVAILABLE', mode)
    assert.equal(h.downloadedBytes, 0, mode)
    assert.equal(h.rangeConnections.at(-1).destroyed, true, mode)
    assert.ok(!JSON.stringify(result).includes('private.invalid'), 'signed address never reaches a caller')
  }
  assert.equal(h.rangeRequests.length, 8, 'redirects never trigger another request')
})

test('incomplete, oversized and failed Range bodies reject without creating a local file', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  h.files.set('cloud://existing', bytes)
  h.rows['MediaAssets/existing'] = { id: 'existing', role: 'me', kind: 'image', status: 'ready', mimeType: 'image/jpeg', fileID: 'cloud://existing' }
  for (const mode of ['short', 'extra', 'network']) {
    h.setRangeMode(mode)
    const before = h.downloadedBytes
    await assert.rejects(h.media.readMedia('existing'), error => error.code === 'UNAVAILABLE' && !error.message.includes('private.invalid'))
    assert.ok(h.downloadedBytes - before <= 3 * (CHUNK_BYTES + 1), mode)
    assert.equal(h.local.size, 0, mode)
    assert.equal(h.rangeConnections.at(-1).destroyed, true, mode)
  }
  h.setRangeMode(null)
  assert.deepEqual(h.local.get(await h.media.readMedia('existing')), bytes, 'a later retry starts cleanly')
})

test('a stalled Range request is destroyed after the total deadline', async t => {
  const bytes = photo(12), h = fixture(t, bytes)
  h.files.set('cloud://existing', bytes)
  h.rows['MediaAssets/existing'] = { id: 'existing', role: 'me', kind: 'image', status: 'ready', mimeType: 'image/jpeg', fileID: 'cloud://existing' }
  h.setRangeMode('hang')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = h.call('readMedia', { id: 'existing', offset: 0 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.rangeConnections.length, 1)
  t.mock.timers.tick(10000)
  const result = await pending
  assert.equal(result.error.code, 'UNAVAILABLE')
  assert.equal(h.rangeConnections[0].destroyed, true)
  assert.equal(h.downloadedBytes, 0)
})

test('cached authorization failure clears the local copy without another storage request', async t => {
  const bytes = photo(CHUNK_BYTES + 3), h = fixture(t, bytes)
  const id = await h.media.choosePhoto()
  await h.media.readMedia(id)
  const downloaded = h.downloadedBytes, requests = h.rangeRequests.length
  h.setRole('ta')
  await assert.rejects(h.media.readMedia(id), error => error.code === 'FORBIDDEN')
  assert.equal(h.local.size, 0)
  assert.equal(h.downloadedBytes, downloaded)
  assert.equal(h.rangeRequests.length, requests)
})

test('a complete small storage response may return 200, including legacy assets without size metadata', async t => {
  const bytes = photo(120), h = fixture(t, bytes)
  const id = await h.media.choosePhoto()
  h.setRangeMode('full')
  assert.deepEqual(h.local.get(await h.media.readMedia(id)), bytes)
  assert.equal(h.downloadedBytes, bytes.length)
  h.media.clearMediaCache()
  delete h.rows['MediaAssets/' + id].sizeBytes
  assert.deepEqual(h.local.get(await h.media.readMedia(id)), bytes)
  assert.equal(h.downloadedBytes, bytes.length * 2)
  h.media.clearMediaCache()
  h.rows['MediaAssets/' + id].sizeBytes = bytes.length + 1
  const before = h.downloadedBytes
  assert.equal((await h.call('readMedia', { id, offset: 0 })).error.code, 'UNAVAILABLE')
  assert.equal(h.downloadedBytes, before, 'a known size mismatch rejects 200 before consuming any body')
  delete h.rows['MediaAssets/' + id].sizeBytes
  assert.equal((await h.call('readMedia', { id, offset: CHUNK_BYTES })).error.code, 'UNAVAILABLE')
  assert.equal(h.downloadedBytes, before, 'nonzero offsets never accept a whole-file response')
})
