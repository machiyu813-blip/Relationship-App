const { ensureIdentity } = require('../../services/worldUi')
const { praiseRequest, formatPraise } = require('../../services/praise')

Page({
  data: { loading: true, entry: null, error: '' },
  onLoad(options) { this.id = options.id },
  async onShow() {
    const epoch = this.epoch = (this.epoch || 0) + 1
    this.setData({ loading: true, error: '', entry: null })
    try {
      await ensureIdentity()
      if (epoch !== this.epoch) return
      const result = await praiseRequest('getPraiseEntry', { id: this.id })
      if (epoch === this.epoch) this.setData({ entry: formatPraise(result.entry), loading: false })
    } catch (error) {
      if (epoch === this.epoch) this.setData({ loading: false, error: error.message })
    }
  },
  onHide() { this.epoch = (this.epoch || 0) + 1; this.setData({ entry: null }) },
  onUnload() { this.onHide() },
  retry() { return this.onShow() },
})
