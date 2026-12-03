const crypto = require('crypto')
const https = require('https')
const { check } = require('./domain')

// A multiple of three keeps intermediate Base64 segments free of padding.
// Each JSON envelope is under 180 KiB, including the largest allowed segment.
const CHUNK_BYTES = 128 * 1024 - 2
const maxBytes = kind => (kind === 'image' ? 3 : 2) * 1024 * 1024
const chunkId = (id, index) => crypto.createHash('sha256').update(id + '|chunk|' + index).digest('hex').slice(0, 32)

function decode(base64, max) {
  check(typeof base64 === 'string' && base64.length > 0 &&
    base64.length <= Math.ceil(max / 3) * 4 && /^[A-Za-z0-9+/]+={0,2}$/.test(base64))
  const bytes = Buffer.from(base64, 'base64')
  check(bytes.length > 0 && bytes.length <= max && bytes.toString('base64') === base64)
  return bytes
}

function chunkCount(size, kind) {
  check(Number.isSafeInteger(size) && size > 0 && size <= maxBytes(kind))
  return Math.ceil(size / CHUNK_BYTES)
}

async function discardChunks(db, ledger, asset) {
  const size = asset?.uploadBytes
  if (!size) return
  const count = chunkCount(size, asset.kind)
  // The final file/command is already committed. Failed cleanup remains due for the collector.
  await Promise.allSettled(Array.from({ length: count }, (_, index) =>
    db.collection(ledger).doc(chunkId(asset.id, index)).remove()))
}

async function readChunk(cloud, asset, offset) {
  const result = await cloud.getTempFileURL({ fileList: [{ fileID: asset.fileID, maxAge: 60 }] })
  const url = result.fileList?.[0]?.tempFileURL
  check(typeof url === 'string' && new URL(url).protocol === 'https:', 'UNAVAILABLE')
  const max = maxBytes(asset.kind)
  const end = Math.min(offset + CHUNK_BYTES, max) - 1
  // The signed address stays on the server. Every caller has already been authorized.
  return new Promise((resolve, reject) => {
    let request, timer, settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) { reject(error); request?.destroy() } else resolve(value)
    }
    timer = setTimeout(() => finish(new Error('Media range timeout')), 10000)
    try {
      request = https.get(url, { headers: { Range: `bytes=${offset}-${end}`, 'Accept-Encoding': 'identity' } }, response => {
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers['content-range'] || '')
        const declared = response.headers['content-length']
        let total, length, valid = false
        if (response.statusCode === 206 && range) {
          const start = Number(range[1]), last = Number(range[2])
          total = Number(range[3])
          length = last - start + 1
          valid = start === offset && last === Math.min(end, total - 1) &&
            (declared === undefined || Number(declared) === length)
        } else if (response.statusCode === 200 && offset === 0 && !response.headers['content-range']) {
          // COS may return the complete small object. Its TLS storage length and actual body must agree.
          total = length = Number(declared)
          valid = /^[1-9]\d*$/.test(String(declared)) && total <= CHUNK_BYTES
        }
        if (!valid || !Number.isSafeInteger(total) || total <= offset || total > max ||
          (asset.sizeBytes && total !== asset.sizeBytes) || length <= 0 || length > CHUNK_BYTES ||
          (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')) {
          response.destroy()
          finish(new Error('Invalid media range response'))
          return
        }
        const parts = []
        let received = 0
        response.on('data', part => {
          received += part.length
          if (received > length) { response.destroy(); finish(new Error('Media range exceeded')); return }
          parts.push(part)
        })
        response.on('end', () => received === length
          ? finish(null, { bytes: Buffer.concat(parts), totalBytes: total })
          : finish(new Error('Incomplete media range')))
        response.on('aborted', () => finish(new Error('Media range aborted')))
        response.on('error', error => finish(error))
      })
      request.on('error', error => finish(error))
    } catch (error) { finish(error) }
  })
}

module.exports = { CHUNK_BYTES, maxBytes, chunkId, decode, chunkCount, discardChunks, readChunk }
