const { getPointHistory, getCoupleProfile, getTodayHub } = require('../../services/coupleApi')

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
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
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

Page({
  data: {
    loading: true,
    points: [],
    historyRows: [],
    preferences: {
      likes: [],
      dislikes: [],
    },
    specialDates: [],
  },

  onShow() {
    this.loadData()
  },

  async loadData() {
    try {
      const results = await Promise.all([
        getCoupleProfile(),
        getPointHistory({ limit: 50 }),
        getTodayHub(),
      ])
      const profile = results[0].data || {}
      const historyData = results[1].data || {}
      const hub = results[2].data || {}
      const taPreferences = (profile.preferences && profile.preferences.ta) || { likes: [], dislikes: [] }

      this.setData({
        loading: false,
        points: hub.points || [],
        historyRows: (historyData.history || []).map(formatHistoryRow),
        preferences: taPreferences,
        specialDates: (profile.specialDates || []).map(formatSpecialDate),
      })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({ title: '暂时没读到我们页', icon: 'none' })
    }
  },
})
