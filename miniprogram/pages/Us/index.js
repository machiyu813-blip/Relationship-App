const { worldRequest, newRequestId } = require('../../services/worldApi')
const { coupleDataStore } = require('../../services/coupleDataStore')
const { ensureIdentity } = require('../../services/worldUi')

function formatDateText(date) {
  if (date.type === 'solar' && date.date) return date.date
  if (date.type === 'solar') return `${date.month} 月 ${date.day} 日`
  if (date.type === 'lunar') return `每年农历 ${date.month} 月 ${date.day} 日`
  return ''
}

function daysUntilSolar(month, day) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let target = new Date(now.getFullYear(), month - 1, day)
  if (target < today) target = new Date(now.getFullYear() + 1, month - 1, day)
  return Math.ceil((target.getTime() - today.getTime()) / 86400000)
}

function formatSpecialDate(date) {
  const item = {
    name: date.name,
    dateText: formatDateText(date),
    reminder: '',
  }

  if (date.type === 'solar' && date.month && date.day) {
    const days = daysUntilSolar(date.month, date.day)
    item.reminder = days === 0 ? '就是今天' : `还有 ${days} 天`
  } else if (date.type === 'solar' && date.date) {
    const target = new Date(`${date.date}T00:00:00`)
    const today = new Date()
    const start = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    )
    const days = Math.ceil((target.getTime() - start.getTime()) / 86400000)
    item.reminder = days > 0 ? `还有 ${days} 天` : '已经记在我们的小世界里'
  } else if (date.type === 'lunar') {
    item.reminder = '先作为年度提醒展示'
  }

  return item
}

function formatHistoryRow(record) {
  const points = Number(record.points) || 0
  const sign = points > 0 ? `+${points}` : `${points}`
  const labels = {
    task_confirmed: '完成任务',
    bonus_entry: '今天夸夸 TA',
    reward_reserved: '待兑现奖励',
    reward_completed: '兑现奖励',
    reward_canceled: '订单取消退回',
  }
  return {
    id: record._id || `${record.eventType}-${record.sourceId}`,
    title: `${sign} ${labels[record.eventType] || '积分变化'}`,
    reason: record.reason || '',
  }
}

function wishCards(points, season) {
  const target = Number(season && season.targetPoints)
  if (!Number.isFinite(target) || target <= 0) return []
  return points.map(item => {
    const currentPoints = Math.max(0, Number(item.availablePoints) || 0)
    return { role: item.role, name: item.name, currentPoints,
      remainingPoints: Math.max(0, target - currentPoints),
      progress: Math.min(100, Math.round(currentPoints / target * 100)) }
  })
}

Page({
  data: {
    loading: true,
    bound: false,
    points: [],
    wishSeason: null,
    wishCards: [],
    roomSettingsOpen: false,
    settingsLoading: false,
    settingsSaving: false,
    roomSettingsError: '',
    catName: '',
    catNameDraft: '',
    roomMotion: true,
    roomHints: false,
    historyRows: [],
    preferences: {
      likes: [],
      dislikes: [],
    },
    specialDates: [],
  },

  onShow() {
    this.clearPrivate()
    return this.loadData()
  },
  clearPrivate() {
    this.generation = (this.generation || 0) + 1
    this.catNamePending = null
    this.setData({
      bound: false,
      points: [],
      wishSeason: null,
      wishCards: [],
      roomSettingsOpen: false, settingsLoading: false, settingsSaving: false,
      roomSettingsError: '', catName: '', catNameDraft: '', roomMotion: true, roomHints: false,
      historyRows: [],
      preferences: { likes: [], dislikes: [] },
      specialDates: [],
      loading: true,
      error: '',
    })
  },
  onHide() {
    this.clearPrivate()
  },
  onUnload() {
    this.clearPrivate()
  },

  async loadData() {
    const generation = this.generation
    try {
      await ensureIdentity()
      if (generation !== this.generation) return
      const results = await Promise.all([
        coupleDataStore.getCoupleProfile(),
        coupleDataStore.getPointHistory({ limit: 5 }),
        coupleDataStore.getTodayHub(),
      ])
      if (generation !== this.generation) return
      if (results.some((r) => !r.ok)) throw Error('暂时没读到我们页')
      const profile = results[0].data || {}
      const historyData = results[1].data || {}
      const hub = results[2].data || {}
      const season = (hub.profile && hub.profile.wishSeason) || profile.wishSeason || null
      const taPreferences = (profile.preferences && profile.preferences.ta) || {
        likes: [],
        dislikes: [],
      }

      this.setData({
        loading: false,
        bound: true,
        points: hub.points || [],
        wishSeason: season,
        wishCards: wishCards(hub.points || [], season),
        historyRows: (historyData.history || []).map(formatHistoryRow),
        preferences: taPreferences,
        specialDates: (profile.specialDates || []).map(formatSpecialDate),
      })
    } catch (error) {
      if (generation !== this.generation) return
      this.clearPrivate()
      this.setData({ loading: false, error: error.message })
      wx.showToast({ title: '暂时没读到我们页', icon: 'none' })
    }
  },

  goBonus() {
    if (!this.data.bound) return
    getApp().globalData.nextTasksMode = 'bonus'
    wx.navigateTo({ url: '/pages/Tasks/index' })
  },
  async toggleRoomSettings() {
    if (!this.data.bound || this.data.settingsSaving) return
    const request = this.settingsRequest = (this.settingsRequest || 0) + 1
    if (this.data.roomSettingsOpen) {
      this.setData({ roomSettingsOpen: false, settingsLoading: false, catName: '', catNameDraft: '' })
      return
    }
    const generation = this.generation
    let identity
    let roomMotion = true, roomHints = false
    try {
      roomMotion = wx.getStorageSync('room-motion-disabled') !== true
      roomHints = wx.getStorageSync('room-hints-disabled') === false
    } catch (_) {}
    this.setData({ roomSettingsOpen: true, settingsLoading: true, roomSettingsError: '', roomMotion, roomHints })
    try {
      await ensureIdentity()
      if (generation !== this.generation || request !== this.settingsRequest) return
      identity = this.settingsIdentity()
      const world = await worldRequest('getWorld')
      if (generation !== this.generation || request !== this.settingsRequest) return
      const name = world.space && world.space.catName || '小猫'
      this.setData({ catName: name, catNameDraft: name })
    } catch (error) {
      if (request === this.settingsRequest) this.settingsError(error, generation, identity)
    } finally {
      if (generation === this.generation && request === this.settingsRequest) this.setData({ settingsLoading: false })
    }
  },
  settingsIdentity() {
    const data = getApp().globalData
    return { partner: data.currentPartner, openId: data.currentOpenId }
  },
  settingsError(error, generation, identity) {
    if (generation !== this.generation) return
    if (['UNBOUND_PARTNER', 'UNAUTHORIZED'].includes(error.code)) {
      const data = getApp().globalData
      if (identity && data.currentPartner === identity.partner && data.currentOpenId === identity.openId) {
        Object.assign(data, { currentPartner: null, currentOpenId: '', isBoundPartner: false })
        coupleDataStore.invalidate(['todayHub', 'coupleProfile', 'pointHistory'])
      }
      this.clearPrivate()
      this.setData({ loading: false, error: error.message })
    } else this.setData({ roomSettingsError: error.message || '暂时没有保存，请重试' })
  },
  editCatName(e) {
    if (this.data.bound && !this.data.settingsSaving) this.setData({ catNameDraft: e.detail.value })
  },
  async saveCatName() {
    if (!this.data.bound || !this.data.roomSettingsOpen || this.data.settingsLoading || this.data.settingsSaving) return
    const name = (this.data.catNameDraft || '').trim()
    if (!name || name.length > 24) { this.setData({ roomSettingsError: '给小猫写一个 24 字以内的名字吧' }); return }
    if (name === this.data.catName) return
    const generation = this.generation
    let identity
    if (!this.catNamePending || this.catNamePending.name !== name) this.catNamePending = { name, requestId: newRequestId() }
    const payload = this.catNamePending
    this.setData({ settingsSaving: true, roomSettingsError: '' })
    try {
      await ensureIdentity()
      if (generation !== this.generation) return
      identity = this.settingsIdentity()
      await worldRequest('renameCat', payload)
      if (generation !== this.generation) return
      this.catNamePending = null
      this.setData({ catName: name, catNameDraft: name })
      wx.showToast({ title: '小猫记住新名字啦', icon: 'none' })
    } catch (error) { this.settingsError(error, generation, identity) }
    finally { if (generation === this.generation) this.setData({ settingsSaving: false }) }
  },
  changeRoomMotion(e) { this.saveRoomPreference('roomMotion', 'room-motion-disabled', e.detail.value) },
  changeRoomHints(e) { this.saveRoomPreference('roomHints', 'room-hints-disabled', e.detail.value) },
  saveRoomPreference(field, key, enabled) {
    if (!this.data.bound || !this.data.roomSettingsOpen) return
    try {
      wx.setStorageSync(key, !enabled)
      this.setData({ [field]: Boolean(enabled), roomSettingsError: '' })
    } catch (_) { this.setData({ [field]: this.data[field], roomSettingsError: '本机设置没有保存，请重试' }) }
  },
})
