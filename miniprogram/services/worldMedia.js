const { worldRequest, newRequestId } = require('./worldApi')
const assets = new Map()
let fileSequence = 0
const MB = 1024 * 1024
const CHUNK_BYTES = 128 * 1024 - 2
const CHUNK_BASE64 = CHUNK_BYTES / 3 * 4

async function mediaRequest(action, payload) {
  for (let attempt = 0; ; attempt++) {
    try { return await worldRequest(action, payload) } catch (error) {
      if (attempt >= 2 || !['TRANSPORT_ERROR', 'UNAVAILABLE'].includes(error.code)) throw error
      await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 250))
    }
  }
}

function invoke(target, method, options) {
  return new Promise((resolve, reject) => target[method]({ ...options, success: resolve, fail: reject }))
}

async function fileSize(path) {
  const result = await invoke(wx.getFileSystemManager(), 'getFileInfo', { filePath: path })
  return Number(result.size)
}

async function upload(path, purpose, kind, mimeType, durationMs) {
  const size = await fileSize(path)
  if (!size || size > (kind === 'image' ? 3 : 2) * MB) {
    throw new Error(kind === 'image' ? '图片有点大，请换一张较小的照片' : '语音超过 2 MB，请重新录一段')
  }
  const file = await invoke(wx.getFileSystemManager(), 'readFile', { filePath: path, encoding: 'base64' })
  const reservation = await mediaRequest('reserveMedia', { purpose, kind, requestId: newRequestId() })
  let finalizing = false
  try {
    for (let start = 0, index = 0; start < file.data.length; start += CHUNK_BASE64, index++) {
      await mediaRequest('uploadMediaChunk', {
        id: reservation.id, index, totalBytes: size,
        base64: file.data.slice(start, start + CHUNK_BASE64), requestId: newRequestId(),
      })
    }
    finalizing = true
    await mediaRequest('uploadMedia', {
      id: reservation.id, chunked: true, totalBytes: size, mimeType, durationMs, requestId: newRequestId(),
    })
    return reservation.id
  } catch (error) {
    // A final response can be lost after commit. Leave that file for the private collector.
    if (!finalizing) mediaRequest('abandonMedia', { id: reservation.id, requestId: newRequestId() }).catch(() => {})
    throw error
  }
}

async function choosePhoto(purpose = 'photo') {
  const result = await invoke(wx, 'chooseMedia', {
    count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
  })
  const selected = result.tempFiles && result.tempFiles[0]
  if (!selected) throw new Error('还没有选择照片')
  if (Number(selected.size) > 10 * MB) throw new Error('请选择 10 MB 以内的照片')
  let imagePath = selected.tempFilePath
  const compressed = await invoke(wx, 'compressImage', { src: imagePath, quality: 75 })
  imagePath = compressed.tempFilePath
  if (await fileSize(imagePath) > 3 * MB) {
    const smaller = await invoke(wx, 'compressImage', { src: imagePath, quality: 40, compressedWidth: 1600 })
    imagePath = smaller.tempFilePath
  }
  const info = await invoke(wx, 'getImageInfo', { src: imagePath })
  const mimeType = info.type === 'png' ? 'image/png' : 'image/jpeg'
  return upload(imagePath, purpose, 'image', mimeType)
}

async function uploadVoice(path, durationMs, purpose = 'letter') {
  if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 30000) {
    throw new Error('语音长度需要在 30 秒以内')
  }
  return upload(path, purpose, 'voice', 'audio/mpeg', Math.round(durationMs))
}

async function readMedia(id) {
  let asset = assets.get(id)
  if (!asset) {
    asset = {}
    assets.set(id, asset)
  }
  const checkAccess = () => {
    if (assets.get(id) !== asset) throw new Error('附件访问已结束')
  }
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/aac': 'aac' }
  function validate(data, offset, first) {
    const base64 = data && data.base64
    if (!extensions[data?.mimeType] || typeof base64 !== 'string' ||
      !base64.length || base64.length > CHUNK_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4) {
      throw new Error('暂时不能打开这份附件，请重新进入后重试')
    }
    // Small replies from the older server remain readable during rollout.
    if (data.totalBytes === undefined && !offset && data.nextOffset === undefined) return
    const total = data.totalBytes
    const size = base64.length / 4 * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0)
    const max = data.mimeType.startsWith('image/') ? 3 * MB : 2 * MB
    const end = Math.min(offset + CHUNK_BYTES, total)
    if (!Number.isSafeInteger(total) || total <= 0 || total > max || offset >= total ||
      size !== end - offset || data.nextOffset !== (end < total ? end : null) ||
      (first && (first.totalBytes !== total || first.mimeType !== data.mimeType))) {
      throw new Error('附件没有接收完整，请重新进入后重试')
    }
  }
  try {
    const permission = await mediaRequest('readMedia', { id, authorizeOnly: true })
    checkAccess()
    if (!extensions[permission?.mimeType]) throw new Error('暂时不能打开这份附件，请重新进入后重试')
    // Every caller reauthorizes. Only immutable file assembly is shared locally.
    if (!asset.write) {
      asset.path = `${wx.env.USER_DATA_PATH}/world-${Date.now()}-${++fileSequence}.${extensions[permission.mimeType]}`
      asset.write = (async () => {
        const data = typeof permission.base64 === 'string'
          ? permission : await mediaRequest('readMedia', { id, offset: 0 })
        checkAccess()
        validate(data, 0)
        if (data.mimeType !== permission.mimeType) throw new Error('附件已改变，请重新进入后重试')
        const parts = [data.base64]
        let offset = data.nextOffset
        while (offset != null) {
          const part = await mediaRequest('readMedia', { id, offset })
          checkAccess()
          validate(part, offset, data)
          parts.push(part.base64)
          offset = part.nextOffset
        }
        checkAccess()
        await invoke(wx.getFileSystemManager(), 'writeFile', {
          filePath: asset.path, data: parts.join(''), encoding: 'base64',
        })
        if (assets.get(id) !== asset) remove(asset.path)
      })()
    }
    await asset.write
    checkAccess()
    return asset.path
  } catch (error) {
    if (assets.get(id) === asset) discard(id, asset)
    else if (asset.path) remove(asset.path)
    throw error
  }
}

function remove(filePath) {
  wx.getFileSystemManager().unlink({ filePath, success() {}, fail() {} })
}

function discard(id, asset) {
  assets.delete(id)
  if (asset.path) remove(asset.path)
}

function clearMediaCache() {
  for (const [id, asset] of assets) discard(id, asset)
}

function cleanupStaleMedia() {
  const fs = wx.getFileSystemManager()
  const root = wx.env.USER_DATA_PATH
  let files
  try { files = fs.readdirSync(root) } catch (_) { return }
  for (const name of files) {
    if (/^world-\d+-\d+\.(?:jpg|png|webp|mp3|aac)$/.test(name)) {
      try { fs.unlinkSync(root + '/' + name) } catch (_) { /* Retry on next launch. */ }
    }
  }
}

module.exports = { choosePhoto, uploadVoice, readMedia, clearMediaCache, cleanupStaleMedia }
