const { ensureIdentity } = require('../../services/worldUi')
const { praiseRequest, formatPraise } = require('../../services/praise')

Page({
  data: { ready: false, loading: false, items: [], filter: 'all', nextCursor: null, initialized: false, error: '' },
  async onShow() {
    this.visible = true
    const epoch = this.epoch = (this.epoch || 0) + 1
    try {
      const partner = await ensureIdentity()
      if (!this.visible || epoch !== this.epoch) return
      if (this.role && this.role !== partner.role) this.clearList()
      this.role = partner.role
      this.setData({ ready: true, error: '' }, () => {
        if (this.visible) wx.pageScrollTo({ scrollTop: this.scrollTop || 0, duration: 0 })
      })
      if (!this.data.initialized) return this.loadMore()
    } catch (error) {
      if (!this.visible || epoch !== this.epoch) return
      this.clearList()
      this.setData({ ready: false, error: error.message })
    }
  },
  onHide() {
    this.visible = false
    this.epoch = (this.epoch || 0) + 1
    this.setData({ ready: false, loading: false })
  },
  onUnload() { this.onHide(); this.clearList() },
  onPageScroll(event) { if (this.data.ready) this.scrollTop = event.scrollTop },
  onReachBottom() { if (this.data.nextCursor) return this.loadMore() },
  clearList() {
    this.scrollTop = 0
    this.setData({ items: [], nextCursor: null, initialized: false, loading: false, error: '' })
  },
  selectFilter(event) {
    const filter = event.currentTarget.dataset.filter
    if (!['all', 'received', 'sent'].includes(filter) || filter === this.data.filter) return
    this.epoch += 1
    this.clearList()
    this.setData({ filter })
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    return this.loadMore()
  },
  async onPullDownRefresh() {
    this.epoch = (this.epoch || 0) + 1
    this.clearList()
    try { await this.onShow() } finally { wx.stopPullDownRefresh() }
  },
  async loadMore() {
    if (!this.visible || !this.data.ready || this.data.loading || (this.data.initialized && !this.data.nextCursor)) return
    const epoch = this.epoch
    const filter = this.data.filter
    this.setData({ loading: true, error: '' })
    try {
      const result = await praiseRequest('listPraiseEntries', { filter, cursor: this.data.nextCursor, limit: 20 })
      if (!this.visible || epoch !== this.epoch) return
      const items = this.data.items.slice()
      const known = new Set(items.map(item => item.id))
      for (const row of result.items) {
        if (known.has(row.id)) continue
        const item = formatPraise(row)
        item.showMonth = !items.length || items[items.length - 1].month !== item.month
        items.push(item)
        known.add(item.id)
      }
      this.setData({ items, nextCursor: result.nextCursor, initialized: true, loading: false })
    } catch (error) {
      if (this.visible && epoch === this.epoch) this.setData({ loading: false, error: error.message })
    }
  },
  retry() { return this.data.ready ? this.loadMore() : this.onShow() },
  openEntry(event) {
    wx.navigateTo({ url: '/pages/PraiseDetail/index?id=' + encodeURIComponent(event.currentTarget.dataset.id) })
  },
})
