const { live, worldRequest } = require('../Together/shared')
const { readMedia, clearMediaCache } = require('../../services/worldMedia')
function params(page) {
  return page.weekStart === undefined ? {} : { weekStart: page.weekStart }
}
Page({
  data: { items: [], loading: true },
  ...live(async function (ctx) {
    const [list, paper] = await Promise.all([
      worldRequest('getMemories', { limit: 20 }),
      worldRequest('getWeeklyPaper', params(this)),
    ])
    const items = list.items.slice()
    let cursor = list.nextCursor
    for (let i = 1; i < (this.pages || 1) && cursor && ctx.isCurrent(); i++) {
      const next = await worldRequest('getMemories', { cursor, limit: 20 })
      items.push(...next.items)
      cursor = next.nextCursor
    }
    if (ctx.isCurrent())
      this.setData({
        items,
        next: cursor,
        paper,
        weekLabel:
          paper.from === undefined
            ? ''
            : new Date(paper.from + 28800000).toISOString().slice(0, 10),
        error: '',
        loading: false,
      })
  }),
  cleanup() {
    this.exportEpoch = (this.exportEpoch || 0) + 1
    clearMediaCache()
  },
  selectWeek(e) {
    const date = new Date(e.detail.value + 'T00:00:00Z')
    this.weekStart =
      date.getTime() - ((date.getUTCDay() + 6) % 7) * 86400000 - 28800000
    this.exportEpoch = (this.exportEpoch || 0) + 1
    this.setData({ loading: true })
    return this.retry()
  },
  more() {
    this.pages = (this.pages || 1) + 1
    this.retry()
  },
  async exportPaper() {
    try {
      const epoch = (this.exportEpoch = (this.exportEpoch || 0) + 1)
      const current = () => this.visible && this.exportEpoch === epoch
      const p = await worldRequest('getWeeklyPaper', params(this))
      if (!current()) return
      const ids = p.items
        .reduce((all, item) => all.concat(item.mediaIds || []), [])
        .slice(0, 2)
      const photos = await Promise.all(ids.map((id) => readMedia(id)))
      if (!current()) return
      const c = wx.createCanvasContext('paper', this)
      c.setFillStyle('#fff7e7')
      c.fillRect(0, 0, 320, 500)
      const art = photos.length ? photos : ['/images/us-window-hero.jpg']
      art.forEach((src, i) =>
        c.drawImage(src, (i * 320) / art.length, 0, 320 / art.length, 128),
      )
      c.setFillStyle('#493c32')
      c.setFontSize(24)
      c.fillText(p.title || '我们的小屋周报', 20, 167)
      c.setFontSize(12)
      const date = (t) => new Date(t + 28800000).toISOString().slice(0, 10)
      c.fillText(date(p.from) + ' — ' + date(p.to - 1), 20, 190)
      p.items.slice(0, 4).forEach((x, i) => {
        c.setFontSize(16)
        c.fillText(x.title, 20, 230 + i * 60, 280)
        c.setFontSize(12)
        c.fillText(
          Array.from(x.excerpt || '')
            .slice(0, 22)
            .join(''),
          20,
          252 + i * 60,
          280,
        )
      })
      if (!p.items.length) c.fillText('这一周还没有收藏的回忆。', 20, 245)
      if (p.items.length > 4)
        c.fillText('本周共收藏 ' + p.items.length + ' 个瞬间', 20, 476)
      c.draw(false, () =>
        wx.canvasToTempFilePath(
          {
            canvasId: 'paper',
            success: (r) =>
              current() && wx.previewImage({ urls: [r.tempFilePath] }),
            fail: (e) => this.setData({ error: e.errMsg }),
          },
          this,
        ),
      )
    } catch (e) {
      this.setData({ error: e.message })
    }
  },
})
