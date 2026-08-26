const { getTodayHub } = require('../../services/coupleApi')

Page({
  data: {
    loading: true,
    bound: false,
    openId: '',
    points: [],
    wishCards: [],
    wishSeason: null,
    reminders: [],
    specialDateReminder: null,
  },

  async onShow() {
    try {
      const result = await getTodayHub()
      const data = result.data || {}
      const profile = data.profile || {}
      const points = this.decoratePointCards(data.points || [])
      const wishSeason = profile.wishSeason || null
      this.setData({
        loading: false,
        bound: Boolean(data.bound),
        openId: data.openId || '',
        points,
        wishCards: this.buildWishCards(points, wishSeason),
        wishSeason,
        reminders: data.reminders || [],
        specialDateReminder: data.specialDateReminder || null,
      })
    } catch (error) {
      this.setData({
        loading: false,
        bound: false,
        reminders: [{ id: 'load-failed', text: '今天的小世界暂时没有连上云端，稍后再试一次。' }],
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
        progress: Math.min(Math.round((availablePoints / targetPoints) * 100), 100),
      }
    })
  },

  openTasksMode(mode) {
    getApp().globalData.nextTasksMode = mode
    wx.switchTab({ url: '/pages/Tasks/index' })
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
