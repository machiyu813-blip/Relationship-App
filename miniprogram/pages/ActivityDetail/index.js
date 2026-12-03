const {
  live,
  open,
  mutate,
  worldRequest,
  newRequestId,
} = require('../Together/shared')
const {
  choosePhoto,
  readMedia,
  clearMediaCache,
} = require('../../services/worldMedia')
const orderDetail = require('./order')
Page({
  exportPhoto: require('./photo').exportPhoto,
  data: { loading: true, reply: '', choices: [] },
  ...live(async function (ctx, partner) {
    if (this.route.type === 'order')
      return orderDetail.loadOrder.call(this, ctx, partner)
    const item = await worldRequest('getActivity', this.route)
    if (!ctx.isCurrent()) return
    if (
      this.data.item &&
      (!item.canRead ||
        this.data.item.mediaId !== item.mediaId ||
        this.data.item.version !== item.version)
    )
      this.cleanup()
    item.answered = (item.answeredRoles || []).includes(partner.role)
    item.submitted = (item.contributions || []).some(
      (c) => c.role === partner.role && c.submitted,
    )
    item.optionRows = (item.options || []).map((label, index) => ({
      label,
      index,
      checked: (item.ownChoices || []).includes(index),
    }))
    const statuses = { draft: '还没寄出的信', sent: '留给彼此的一封信', pending: '等待一起完成', revealed: '我们的共同答案', retracted: '已经撤回', canceled: '这次已取消', saved: '已收入回忆', completed: '我们一起做过' }
    item.statusText = item.locked ? '等到约定的时间，再拆开这封信' : statuses[item.status] || ''
    item.photoRows = (item.contributions || []).map(c => ({ ...c, name: c.role === 'me' ? '小马' : '鸭鸭', path: '' }))
    if (
      item.canRead &&
      !item.locked &&
      !(item.readBy || []).includes(partner.role)
    ) {
      let marked
      try {
        marked = await worldRequest('markRead', {
          ...this.route,
          version: item.version,
          requestId: newRequestId(),
        })
      } catch (e) {
        if (
          ['VERSION_CONFLICT', 'STALE_VERSION', 'CONFLICT'].includes(e.code)
        ) {
          if (ctx.isCurrent()) this.retry()
          return
        }
        throw e
      }
      item.version = marked.version
    }
    if (!ctx.isCurrent()) return
    this.setData({
      item,
      role: partner.role,
      loading: false,
      error: '',
      photos: [],
    })
    if (item.mediaId && item.mediaKind === 'image') {
      const path = await readMedia(item.mediaId)
      if (ctx.isCurrent()) this.setData({ photos: [path] })
    }
    if (item.contributions) {
      const photos = await Promise.all(
        item.contributions
          .filter((c) => c.mediaId)
          .map((c) => readMedia(c.mediaId)),
      )
      let position = 0
      item.photoRows = item.photoRows.map(c => ({ ...c, path: c.mediaId ? photos[position++] : '' }))
      if (ctx.isCurrent()) this.setData({ photos, 'item.photoRows': item.photoRows })
    }
  }),
  onLoad(q) {
    this.route = { type: q.type, id: q.id }
    wx.setNavigationBarTitle?.({ title: { letter: '给你的一封信', photo: '双人合拍', decision: '一起决定', memory: '我们的回忆', order: '这次安排' }[q.type] || '我们的小屋' })
  },
  onShareAppMessage() {
    return {
      title: '我在我们的小屋里留了一件小事',
      path: '/pages/ActivityDetail/index?type=' + encodeURIComponent(this.route.type) + '&id=' + encodeURIComponent(this.route.id),
      imageUrl: '/images/couple-home-v2.jpg',
    }
  },
  actOrder: orderDetail.actOrder,
  inputUnableReason(event) {
    this.setData({ unableReason: event.detail.value })
  },
  cleanup() {
    if (this.audio) this.audio.destroy()
    this.audio = null
    this.setData({ item: null, order: null, photos: [] })
    clearMediaCache()
  },
  again() {
    open('Compose', '?type=decision&id=' + encodeURIComponent(this.route.id))
  },
  edit() {
    open('Compose', '?type=letter&id=' + encodeURIComponent(this.route.id))
  },
  field(e) {
    this.setData({ reply: e.detail.value })
  },
  choices(e) {
    this.setData({ choices: e.detail.value.map(Number) })
  },
  async play() {
    try {
      const id = this.data.item.mediaId
      const version = this.data.item.version
      const src = await readMedia(id)
      if (
        !this.visible ||
        this.data.item?.mediaId !== id ||
        this.data.item?.version !== version
      )
        return
      if (this.audio) this.audio.destroy()
      this.audio = wx.createInnerAudioContext()
      this.audio.src = src
      this.audio.play()
    } catch (e) {
      this.setData({ error: e.message })
    }
  },
  async act(e) {
    const a = e.currentTarget.dataset.action
    const item = this.data.item
    if (!item || this.data.busy) return
    let p = { ...this.route }
    if (
      [
        'withdrawLetter',
        'withdrawPhoto',
        'contributePhoto',
        'cancelActivity',
        'answerDecision',
      ].includes(a)
    )
      p.version = item.version
    if (a === 'answerDecision') p.choices = this.data.choices
    if (a === 'replyActivity') p.text = this.data.reply
    try {
      if (a === 'contributePhoto') p.mediaId = await choosePhoto('photo')
      const r = await mutate(this, a, p)
      if (!r) return
      if (a === 'hideActivity') {
        wx.navigateBack()
        return
      }
      if (a === 'replyActivity') this.setData({ reply: '' })
      await this.retry()
    } catch (err) {
      this.setData({ error: err.message })
    }
  },
})
