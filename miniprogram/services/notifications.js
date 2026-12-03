const { newRequestId } = require('./worldApi')

async function notificationRequest(action, payload = {}) {
  const response = await wx.cloud.callFunction({ name: 'coupleNoticeV2', data: { action, payload } })
  const result = response.result
  if (!result || !result.ok) {
    const error = new Error((result && result.error && result.error.message) || '提醒设置暂时没有连上')
    error.code = result && result.error && result.error.code
    throw error
  }
  return result.data
}

function subscribeToOrders(kind, config) {
  const template = config && config.templates && config.templates[kind]
  if (!config || !config.enabled || !template || !template.templateId) return Promise.resolve('unconfigured')
  // Keep this call inside the user gesture; fetch config when the page opens.
  return new Promise((resolve, reject) => wx.requestSubscribeMessage({
    tmplIds: [template.templateId],
    success(response) {
      const result = response[template.templateId]
      if (!['accept', 'reject', 'ban'].includes(result)) return resolve('unavailable')
      notificationRequest('recordConsent', { kind, result, requestId: newRequestId() })
        .then(() => resolve(result), reject)
    },
    fail: reject,
  }))
}

const getNotificationSettings = () => notificationRequest('getSettings')
const getOrderNotificationStatus = (id) => notificationRequest('getOrderNotificationStatus', { id })
module.exports = { notificationRequest, getNotificationSettings, getOrderNotificationStatus, subscribeToOrders }
