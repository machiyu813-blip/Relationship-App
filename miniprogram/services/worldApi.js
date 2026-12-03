function newRequestId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

async function callWorld(action, payload = {}) {
  try {
    const response = await wx.cloud.callFunction({ name: 'coupleWorld', data: { action, payload } })
    return response.result
  } catch (_) {
    const error = new Error('暂时没有连上小屋，请稍后重试')
    error.code = 'TRANSPORT_ERROR'
    throw error
  }
}

async function worldRequest(action, payload = {}) {
  const result = await callWorld(action, payload)
  if (!result || result.ok !== true) {
    const detail = result && result.error
    const messages = {
      UNAUTHORIZED: '这是只属于我们两个人的小屋，请重新进入',
      NOT_FOUND: '这份内容已撤回、隐藏，或暂时无法打开',
      FORBIDDEN: '现在还不能进行这个操作，请刷新后再试',
      VERSION_CONFLICT: '对方刚刚更新了内容，请刷新后再试',
      REQUEST_CONFLICT: '这次内容已改变，请重新打开后再提交',
      VALIDATION_ERROR: '请检查填写内容、照片或打开时间',
      MEDIA_UNAVAILABLE: '照片和语音正在准备，请先使用文字留言',
    }
    const message = detail && (messages[detail.code] || detail.message)
    const error = new Error(message || '暂时没有连上小屋，请稍后重试')
    error.code = (detail && detail.code) || 'INVALID_RESPONSE'
    throw error
  }
  return result.data
}

module.exports = { callWorld, worldRequest, newRequestId }
