const { worldRequest, newRequestId } = require('../../services/worldApi')
const { ensureIdentity, createVisibleSync } = require('../../services/worldUi')
function open(page, query = '') {
  wx.navigateTo({ url: '/pages/' + page + '/index' + query })
}
function detail(e) {
  const { type, id } = e.currentTarget.dataset
  open(
    'ActivityDetail',
    '?type=' + encodeURIComponent(type) + '&id=' + encodeURIComponent(id),
  )
}
function live(load) {
  return {
    onShow() {
      this.visible = true
      if (!this.sync)
        this.sync = createVisibleSync(
          this,
          async (ctx) => {
            const partner = await ensureIdentity()
            if (ctx.isCurrent()) await load.call(this, ctx, partner)
          },
          {
            onError: (e) => {
              if (this.cleanup) this.cleanup()
              this.setData({
                error: e.message || '加载失败，请重试',
                loading: false,
                item: null,
                order: null,
                items: [],
                points: [],
                wishCards: [],
                priority: null,
                reminders: [],
                specialDateReminder: null,
                space: null,
                paper: null,
                photos: [],
              })
              if (e.code === 'UNBOUND_PARTNER' && this.openIdentityGate) this.openIdentityGate()
            },
          },
        )
      return this.sync.start()
    },
    onHide() {
      this.visible = false
      if (this.sync) this.sync.stop()
      if (this.cleanup) this.cleanup()
      this.setData({
        loading: true,
        item: null,
        items: [],
        paper: null,
        priority: null,
        points: [],
        wishCards: [],
        reminders: [],
        space: null,
        specialDateReminder: null,
      })
    },
    onUnload() {
      this.onHide()
    },
    retry() {
      return this.sync.refresh()
    },
    detail,
  }
}
async function mutate(page, action, payload) {
  if (page.data.busy) return
  page.setData({ busy: true, error: '' })
  const key = JSON.stringify([action, payload])
  if (!page.pending || page.pending.key !== key)
    page.pending = { key, id: newRequestId() }
  try {
    const result = await worldRequest(action, {
      ...payload,
      requestId: page.pending.id,
    })
    page.pending = null
    return result
  } catch (e) {
    page.setData({ error: e.message || '未能保存，请重试' })
    return null
  } finally {
    page.setData({ busy: false })
  }
}
module.exports = { live, open, detail, mutate, worldRequest, newRequestId }
