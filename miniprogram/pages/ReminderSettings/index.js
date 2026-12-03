const { ensureIdentity } = require('../../services/worldUi')
const { getNotificationSettings, notificationRequest, subscribeToOrders } = require('../../services/notifications')

Page({
  data: { loading: true, enabled: false, role: '', settings: { orders: true, quietEnabled: false, quietStart: 23, quietEnd: 7 } },
  async onShow() {
    this.visible = true
    try {
      const partner = await ensureIdentity()
      const config = await getNotificationSettings()
      if (!this.visible) return
      this.config = config
      this.setData({ loading: false, role: partner.role, enabled: config.enabled, settings: config.settings, error: '' })
    } catch (error) {
      if (this.visible) this.setData({ loading: false, error: error.message })
    }
  },
  onHide() { this.visible = false },
  onUnload() { this.visible = false },
  retry() { return this.onShow() },
  toggle(event) { this.setData({ [`settings.${event.currentTarget.dataset.key}`]: event.detail.value }) },
  time(event) { this.setData({ [`settings.${event.currentTarget.dataset.key}`]: Number(event.detail.value.split(':')[0]) }) },
  async save() {
    if (this.data.busy) return
    this.setData({ busy: true, error: '' })
    try {
      await notificationRequest('saveSettings', this.data.settings)
      wx.showToast({ title: '已保存提醒偏好' })
    } catch (error) { this.setData({ error: error.message }) }
    finally { this.setData({ busy: false }) }
  },
  async subscribe(event) {
    if (this.data.busy) return
    const promise = subscribeToOrders(event.currentTarget.dataset.kind, this.config)
    this.setData({ busy: true, error: '' })
    try {
      const result = await promise
      this.setData({ feedback: result === 'accept'
        ? '这次已同意接收提醒。实际能否发出，以微信发送结果为准。'
        : result === 'unconfigured' ? '订阅提醒正在准备，订单仍可正常查看。' : '这次没有开启提醒，仍可随时回来查看。' })
    } catch (error) { this.setData({ error: error.message || error.errMsg || '这次没有完成授权' }) }
    finally { this.setData({ busy: false }) }
  },
})
