const { coupleDataStore } = require('../../services/coupleDataStore')
const { live, open, worldRequest, mutate } = require('../Together/shared')
const { readMedia, clearMediaCache } = require('../../services/worldMedia')
const { roomData, roomMethods } = require('./room')

Page({
  data: {
    ...roomData,
    loading: true,
    bound: false,
    openId: '',
    points: [],
    wishCards: [],
    wishSeason: null,
    reminders: [],
    specialDateReminder: null,
    orders: [],
    homePanel: '',
    homePanelAnchor: '',
    homeHasUnread: false,
    homeTaskRows: [],
    homeMessageTitle: '正在打开小屋',
    homeMessageSubtitle: '正在查看消息和待办',
    homeSceneScale: 1,
    homeSceneHeight: 0,
    homeSceneOffset: 0,
    catMessage: '小猫在这里等你们回来。',
  },

  onLoad() {
    const size = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    this.sizeHomeScene(size)
  },
  onResize({ size }) {
    this.sizeHomeScene(size)
  },
  sizeHomeScene({ windowWidth, windowHeight }) {
    if (!windowWidth || !windowHeight) return
    const originalHeight = windowWidth * 4 / 3
    const height = Math.min(originalHeight, windowHeight)
    this.setData({ homeSceneHeight: windowHeight, homeSceneScale: height / originalHeight,
      homeSceneOffset: (windowHeight - height) / 2 })
  },
  ...live(async function (ctx, partner) {
    await Promise.all([this.roomStart(), this.loadHub(ctx), this.loadHomeWorld(ctx, partner)])
    if (ctx.isCurrent()) this.refreshHomeMessage()
  }),
  ...roomMethods,
  async loadHomeWorld(ctx, partner) {
    const w = await worldRequest('getWorld', {})
    if (!ctx.isCurrent()) return
    const activities = (w.activities || []).filter(x => !['draft', 'canceled', 'retracted'].includes(x.status))
    const unread = activities.filter(x => x.unread && !x.locked && (!partner || x.authorRole !== partner.role))
    const pending = activities.filter(x => x.requiresMyResponse)
    const priority = unread[0] || pending[0] || (w.memories || [])[0]
    this.homeUnreadCount = unread.length
    this.homeActivityTodos = pending.length
    this.homePartnerName = w.partner && w.partner.name
    this.setData({
      space: w.space,
      priority: priority || null,
      items: activities.filter(x => x !== priority && (x.unread || x.locked || x.status === 'pending')),
      letterCount: unread.filter(x => x.type === 'letter').length,
      memoryCount: w.space.memoryCount || (w.memories || []).length,
      catMessage: w.space.lastPetAt && w.serverNow - w.space.lastPetAt < 300000
        ? `${w.space.lastPetBy === 'me' ? '小马' : '鸭鸭'}刚刚摸了摸小猫。`
        : priority && priority.unread ? '小猫替你收好了一份新的心意。' : '小猫在这里等你们回来。',
      error: '',
      loading: false,
    })
    await this.loadFrame(ctx, w.space.latestPhoto)
  },
  refreshHomeMessage() {
    if (!this.visible || !this.data.roomBound) return
    const hasNote = this.data.roomInbox.length > 0
    const todos = (this.homeActivityTodos || 0) + (this.homeOrderTodos || 0) + this.data.homeTaskRows.length
    const partner = this.homePartnerName || '对方'
    const title = hasNote ? partner + '留下了一条线索'
      : this.homeUnreadCount ? partner + '留下了新心意'
      : todos ? '有件事等你回应' : '回家啦'
    this.setData({
      homeHasUnread: Boolean(hasNote || this.homeUnreadCount),
      homeMessageTitle: title,
      homeMessageSubtitle: todos ? todos + ' 件事等你回应'
        : this.data.hubError || this.data.roomInboxError ? '部分消息暂时没连上，点开查看'
        : hasNote ? '点开线索，在家里找找看' : this.homeUnreadCount ? '点开看看' : '查看消息与待办',
    })
  },
  openHomeInbox() {
    if (!this.data.roomBound) return
    this.pauseRoomCat()
    this.setData({ homePanel: 'inbox', homePanelAnchor: '' })
  },
  openHomeActions() {
    if (!this.data.roomBound) return
    this.pauseRoomCat()
    this.setData({ homePanel: 'actions', homePanelAnchor: '' })
  },
  openHomeNote() {
    if (!this.data.roomBound) return
    this.openHomeActions()
    this.setData({ roomFormOpen: true, roomReader: null, homePanelAnchor: 'home-room-form' })
  },
  closeHomePanel() {
    this.setData({ homePanel: '', homePanelAnchor: '', roomReader: null })
    this.resumeRoomCat()
  },
  goHomeTasks() {
    this.openTasksMode('list')
  },
  openIdentityGate() {
    if (this.visible && wx.redirectTo) wx.redirectTo({ url: '/pages/Entry/index' })
  },
  async loadFrame(ctx, source) {
    if (!source || !source.id) { this.frameKey = ''; this.setData({ framePhoto: '' }); return }
    try {
      const photo = await worldRequest('getActivity', { type: 'photo', id: source.id })
      if (!ctx.isCurrent()) return
      const media = photo.revealed && photo.contributions && photo.contributions.find(item => item.mediaId)
      if (!media) { this.frameKey = ''; this.setData({ framePhoto: '' }); return }
      if (this.frameKey === media.mediaId && this.data.framePhoto) return
      const file = await readMedia(media.mediaId)
      if (ctx.isCurrent()) { this.frameKey = media.mediaId; this.setData({ framePhoto: file }) }
    } catch (error) {
      if (ctx.isCurrent()) { this.frameKey = ''; this.setData({ framePhoto: '' }) }
    }
  },
  goRoom(e) {
    const page = e.currentTarget.dataset.page
    if (['Together', 'Rewards'].includes(page))
      wx.switchTab({ url: '/pages/' + page + '/index' })
    else
      open(
        page,
        e.currentTarget.dataset.type
          ? '?type=' + e.currentTarget.dataset.type
          : '',
      )
  },
  openFrame() {
    const frame = this.data.space && this.data.space.latestPhoto
    if (frame && frame.id) open('ActivityDetail', '?type=photo&id=' + encodeURIComponent(frame.id))
    else open('Compose', '?type=photo')
  },
  pet() {
    return this.petRoomCat()
  },
  cleanup() {
    this.roomStop()
    this.homeActivityTodos = 0
    this.homeOrderTodos = 0
    this.homeUnreadCount = 0
    this.homePartnerName = ''
    this.frameKey = ''
    clearMediaCache()
    this.setData({ homePanel: '', homePanelAnchor: '', homeTaskRows: [], homeHasUnread: false,
      homeMessageTitle: '正在打开小屋', homeMessageSubtitle: '正在查看消息和待办', bound: false, hubError: '',
      letterCount: 0, memoryCount: 0, openId: '', catMessage: '小猫在这里等你们回来。', framePhoto: '', orders: [], points: [], wishCards: [] })
  },
  rename() {
    wx.showModal({
      title: '给猫咪起名字',
      editable: true,
      success: async (r) => {
        if (
          r.confirm &&
          r.content &&
          (await mutate(this, 'renameCat', { name: r.content.trim() }))
        )
          this.retry()
      },
    })
  },
  async loadHub(ctx) {
    try {
      const result = await coupleDataStore.getTodayHub({ force: true })
      if (!ctx.isCurrent()) return
      if (!result.ok) throw Error('小屋积分暂时不可用')
      const data = result.data || {}
      const profile = data.profile || {}
      const points = this.decoratePointCards(data.points || [])
      const wishSeason = profile.wishSeason || null
      const role = data.currentPartner && data.currentPartner.role
      const homeTaskRows = (data.tasks || []).filter(task => role && (
        (task.status === 'open' && task.performerRole === role) ||
        (task.status === 'submitted' && task.confirmerRole === role)
      )).map(task => ({ id: task._id, title: task.title, statusText: task.status === 'open' ? '等你完成' : '等你确认' }))
      this.homeOrderTodos = (data.reminders || []).filter(r => r.id.startsWith('order-')).length
      this.setData({
        loading: false,
        bound: Boolean(data.bound),
        openId: data.openId || '',
        points,
        wishCards: this.buildWishCards(points, wishSeason),
        wishSeason,
        reminders: data.reminders || [],
        orders: data.orders || [],
        homeTaskRows,
        hubError: '',
        specialDateReminder: data.specialDateReminder || null,
      })
    } catch (error) {
      if (!ctx.isCurrent()) return
      this.homeOrderTodos = 0
      this.setData({
        loading: false,
        bound: false,
        points: [], orders: [], wishCards: [], homeTaskRows: [],
        hubError: '安排和积分暂时没连上，稍后再试一次。',
        reminders: [
          {
            id: 'load-failed',
            text: '今天的小世界暂时没有连上云端，稍后再试一次。',
          },
        ],
      })
    }
  },

  decoratePointCards(points) {
    const order = { me: 1, ta: 2 }
    return points
      .slice()
      .sort((a, b) => (order[a.role] || 99) - (order[b.role] || 99))
      .map((item) => ({
        ...item,
        availablePoints: Number(item.availablePoints || 0),
        reservedPoints: Number(item.reservedPoints || 0),
      }))
  },

  buildWishCards(points, wishSeason) {
    if (!wishSeason || !wishSeason.targetPoints) return []
    const targetPoints = Number(wishSeason.targetPoints)
    return points.map((item) => {
      const availablePoints = Number(item.availablePoints || 0)
      const remainingPoints = Math.max(targetPoints - availablePoints, 0)
      return {
        role: item.role,
        name: item.name,
        currentPoints: availablePoints,
        remainingPoints,
        progress: Math.min(
          Math.round((availablePoints / targetPoints) * 100),
          100,
        ),
      }
    })
  },

  openTasksMode(mode) {
    getApp().globalData.nextTasksMode = mode
    wx.navigateTo({ url: '/pages/Tasks/index' })
  },

  goBonus() {
    this.openTasksMode('bonus')
  },

  goTaskCreate() {
    this.openTasksMode('create')
  },

  goRewards() {
    wx.switchTab({ url: '/pages/Rewards/index' })
  },
})
