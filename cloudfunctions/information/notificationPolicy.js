const crypto = require('crypto')
const terminal = new Set(['completed', 'canceled', 'unable'])
const statusLabels = { created: '待安排', accepted: '已接下', completed: '已完成', canceled: '已撤销', unable: '无法安排' }
const stamp = (value) => typeof value === 'number' ? value : new Date(value).getTime()

function planNotification(event, order, config, settings = {}, now = Date.now()) {
  if (!config.enabled || !config.enabledAt) return { skip: 'disabled' }
  if (!event || event.type !== 'order' || !order) return { skip: 'unsupported' }
  const createdAt = stamp(event.createdAt)
  if (!Number.isFinite(createdAt) || createdAt < config.enabledAt) return { skip: 'historical' }
  if (now - createdAt >= (config.maxAgeMs || 86400000)) return { skip: 'expired' }
  if (!['created', 'accepted', 'completed', 'canceled', 'unable'].includes(event.action)) return { skip: 'unsupported' }
  if (event.action === 'accepted') return { skip: 'in_app' }
  if (event.action === 'created' && terminal.has(order.status)) return { skip: 'superseded' }
  if (terminal.has(event.action) && order.status !== event.action) return { skip: 'superseded' }
  const recipientRole = ['created', 'canceled'].includes(event.action) ? 'me' : order.requesterRole
  if (!['me', 'ta'].includes(recipientRole)) return { skip: 'invalid_recipient' }
  if (event.actorRole === recipientRole) return { skip: 'self' }
  if (settings.orders === false) return { skip: 'opt_out' }
  const templateKind = event.action === 'created' ? 'created' : 'status'
  const template = config.templates && config.templates[templateKind]
  if (!template || !template.templateId || !template.fields || !Object.keys(template.fields).length) return { skip: 'unconfigured' }
  let nextAttemptAt = now
  if (settings.quietEnabled) {
    const hour = new Date(now + 8 * 3600000).getUTCHours()
    const start = settings.quietStart
    const end = settings.quietEnd
    const quiet = start > end ? hour >= start || hour < end : hour >= start && hour < end
    if (quiet) {
      const china = new Date(now + 8 * 3600000)
      china.setUTCHours(end, 0, 0, 0)
      if (china.getTime() - 8 * 3600000 <= now) china.setUTCDate(china.getUTCDate() + 1)
      nextAttemptAt = china.getTime() - 8 * 3600000
    }
  }
  const id = crypto.createHash('sha256').update(`${event._id}:${recipientRole}:${templateKind}:${template.version || '1'}:${template.templateId}`).digest('hex').slice(0, 40)
  return { id, recipientRole, templateKind, nextAttemptAt, expiresAt: createdAt + (config.maxAgeMs || 86400000) }
}

function classifySendResult(result, attempt) {
  const raw = result && (result.errCode !== undefined ? result.errCode : result.errcode)
  const code = Number(raw)
  if (raw !== undefined && code === 0) return { status: 'submitted', code: 0 }
  if (code === 43101) return { status: 'no_authorization', code }
  if (code === 43108 && attempt < 3) return { status: 'retry', code, delayMs: 30000 * Math.pow(2, attempt - 1) }
  if ([40001, 40003, 40014, 40037, 43107, 43108, 45168, 47003].includes(code)) return { status: 'failed', code }
  return { status: 'unknown', code: Number.isFinite(code) ? code : null }
}

function buildTemplateData(template, event, order, requesterName) {
  const time = new Date(stamp(event.createdAt) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
  const values = {
    product: order.rewardName || '点餐安排', contact: requesterName,
    time, status: statusLabels[event.action],
    remark: event.action === 'unable' ? (order.unableReason || order.closeReason || '打开查看说明') : '打开小程序查看这次安排',
  }
  const result = {}
  for (const [key, semantic] of Object.entries(template.fields || {})) {
    if (!/^(thing|name|phrase|time|date)\d+$/.test(key) || !Object.prototype.hasOwnProperty.call(values, semantic)) {
      throw new Error('订阅模板字段尚未核对')
    }
    const type = key.replace(/\d+$/, '')
    const limit = type === 'phrase' ? 5 : type === 'name' ? 10 : type === 'thing' ? 20 : 32
    const value = Array.from(String(values[semantic] || '').replace(/[\r\n\t]/g, ' ')).slice(0, limit).join('')
    if (!value || (type === 'phrase' && !/^[\u4e00-\u9fff]+$/.test(value))) throw new Error('订阅模板字段值无效')
    result[key] = { value }
  }
  if (!Object.keys(result).length) throw new Error('订阅模板字段尚未配置')
  return result
}

module.exports = { planNotification, classifySendResult, buildTemplateData }
