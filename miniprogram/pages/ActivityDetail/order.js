const api = require('../../services/coupleApi')
const { getOrderNotificationStatus } = require('../../services/notifications')
const { newRequestId } = require('../../services/worldApi')
const names = { me: '小马', ta: '鸭鸭' }
const statuses = { pending: '待安排', accepted: '安排中', completed: '已完成', canceled: '已撤销', unable: '这次无法安排' }
const notificationLabels = {
  pending: '提醒待处理', sending: '正在提交微信', submitted: '提醒已提交微信', retry: '提醒稍后重试',
  no_authorization: '这次没有可用的订阅授权', failed: '这次提醒未能发出', unknown: '提醒发送结果待核对', expired: '提醒已过期',
}

function decorate(order, role, now) {
  const active = ['pending', 'accepted'].includes(order.status)
  const createdAt = new Date(order.createdAt).getTime()
  const remaining = Number.isFinite(createdAt) ? Math.max(0, Math.ceil((createdAt + 1800000 - now) / 1000)) : 0
  const fields = { store: '店铺', itemDetail: '具体想要', size: '规格', sweetness: '甜度', ice: '冰量', taste: '口味', deliveryWindow: '希望时间', notes: '备注' }
  return {
    ...order, statusText: statuses[order.status] || '查看安排', requesterName: names[order.requesterRole],
    pointText: order.orderKind === 'care' ? '这份照顾不使用积分' : `本次 ${order.points} 积分`,
    preferenceRows: Object.keys(fields).filter(key => order.preferences && order.preferences[key])
      .map(key => ({ label: fields[key], value: order.preferences[key] })),
    canAccept: role === 'me' && order.status === 'pending',
    canComplete: role === 'me' && order.status === 'accepted',
    canCancel: active && remaining > 0 && role === order.requesterRole,
    canUnable: active && Number.isFinite(createdAt) && remaining === 0 && role === 'me',
    withdrawalText: remaining > 0 ? `还可撤销 ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` : '已过 30 分钟撤销时间',
  }
}

async function loadOrder(ctx, partner) {
  const result = await api.getRewardOrderDetail({ orderId: this.route.id })
  if (!ctx.isCurrent()) return
  if (!result || !result.ok) throw new Error((result && result.error && result.error.message) || '这条安排暂时无法打开')
  const data = result.data
  this.orderClockOffset = data.serverNow - Date.now()
  this.setData({ order: decorate(data.order, partner.role, data.serverNow), role: partner.role, loading: false, error: '' })
  const receipts = data.readReceipts || []
  this.setData({ readText: receipts.filter(row => row.role !== partner.role && row.status === data.order.status)
    .map(row => `${names[row.role]}已在小程序内查看这个状态`).join(''), notificationText: '' })
  // Reading is separate from business state, and a receipt failure cannot hide the order.
  if (!receipts.some(row => row.role === partner.role && row.status === data.order.status)) {
    try { await api.markRewardOrderRead({ orderId: this.route.id, status: data.order.status }) } catch (error) { /* Retry on next visible refresh. */ }
  }
  try {
    const notice = await getOrderNotificationStatus(this.route.id)
    if (ctx.isCurrent()) this.setData({ notificationText: (notice.jobs || []).map(job => notificationLabels[job.status] || '提醒待处理').join('；') })
  } catch (error) {
    if (ctx.isCurrent()) this.setData({ notificationText: '订单已保存，提醒状态暂时无法读取' })
  }
}

async function actOrder(event) {
  if (this.data.busy || !this.data.order) return
  const action = event.currentTarget.dataset.action
  const method = { accept: 'acceptRewardOrder', complete: 'completeRewardOrder', cancel: 'cancelRewardOrder', unable: 'unableToArrangeRewardOrder' }[action]
  if (!method) return
  const payload = { orderId: this.route.id }
  if (action === 'unable') {
    payload.reason = (this.data.unableReason || '').trim()
    if (!payload.reason) { this.setData({ error: '写下这次无法安排的原因' }); return }
  }
  const signature = JSON.stringify([method, payload])
  if (!this.orderAttempt || this.orderAttempt.signature !== signature) this.orderAttempt = { signature, id: newRequestId() }
  this.setData({ busy: true, error: '' })
  try {
    const result = await api[method]({ ...payload, requestId: this.orderAttempt.id })
    if (!result || !result.ok) throw new Error((result && result.error && result.error.message) || '这次操作未完成')
    this.orderAttempt = null
    this.setData({ unableReason: '' })
    await this.retry()
  } catch (error) { this.setData({ error: error.message }) }
  finally { this.setData({ busy: false }) }
}

module.exports = { loadOrder, actOrder, decorate }
