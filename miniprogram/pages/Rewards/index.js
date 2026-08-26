const {
  listRewards,
  getTodayHub,
  createRewardOrder,
  acceptRewardOrder,
  completeRewardOrder,
  cancelRewardOrder,
} = require('../../services/coupleApi')

const ALL_FILTER = '全部'
const DUCK_FAVORITE_TAG = '鸭鸭爱吃'

const visualMarkers = {
  favorites: '偏',
  dessert: '甜',
  drink: '饮',
  meal: '饭',
  night: '宵',
  snack: '零',
  fruit: '果',
  period: '暖',
  unwell: '护',
  gift: '礼',
}

const categoryTone = {
  favorites: 'love',
  dessert: 'sweet',
  drink: 'drink',
  meal: 'meal',
  night: 'night',
  snack: 'snack',
  fruit: 'fruit',
  period: 'care',
  unwell: 'care',
  gift: 'gift',
}

const visualClassByRewardKey = {
  'drink-milk-tea': 'visual-milk-tea',
  'drink-bubble-tea': 'visual-milk-tea',
  'drink-taro-milk-tea': 'visual-milk-tea',
  'drink-roasted-milk-tea': 'visual-milk-tea',
  'drink-americano': 'visual-coffee',
  'drink-latte': 'visual-coffee',
  'drink-coconut-latte': 'visual-coffee',
  'drink-oat-latte': 'visual-coffee',
  'dessert-small-cake': 'visual-cake',
  'dessert-chocolate-cake': 'visual-cake',
  'dessert-strawberry-cake': 'visual-cake',
  'dessert-chocolate': 'visual-chocolate',
  'snack-chocolate-bar': 'visual-chocolate',
  'night-garlic-crayfish': 'visual-crayfish',
  'night-bbq': 'visual-bbq',
  'night-fried-chicken': 'visual-fried-chicken',
  'meal-zhajiang-noodle': 'visual-noodle',
  'meal-double-pepper-beef-noodle': 'visual-noodle',
  'meal-yibin-ran-noodle': 'visual-ran-noodle',
  'fruit-strawberry': 'visual-strawberry',
  'fruit-box': 'visual-fruit-box',
  'period-brown-sugar-ginger-tea': 'visual-ginger-tea',
  'period-warm-paste': 'visual-warm-paste',
  'unwell-warm-paste': 'visual-warm-paste',
  'gift-flowers': 'visual-flowers',
  'gift-small-bouquet': 'visual-flowers',
  'gift-preserved-flowers': 'visual-flowers',
  'gift-plush-toy': 'visual-gift',
  'gift-handwritten-letter': 'visual-gift',
}

const visualClassByCategory = {
  favorites: 'visual-favorite',
  dessert: 'visual-dessert',
  drink: 'visual-drink',
  meal: 'visual-meal',
  night: 'visual-night',
  snack: 'visual-snack',
  fruit: 'visual-fruit',
  period: 'visual-care',
  unwell: 'visual-care',
  gift: 'visual-gift',
}

const drinkPreferenceGroups = [
  { label: '甜度', field: 'sweetness', options: ['正常甜', '七分甜', '半糖', '微糖', '无糖'] },
  { label: '冰块', field: 'ice', options: ['正常冰', '少冰', '去冰', '常温', '热'] },
]

const mealPreferenceGroups = [
  { label: '口味', field: 'taste', options: ['不辣', '微辣', '中辣', '重辣'] },
  { label: '份量', field: 'size', options: ['小份', '标准', '加大'] },
]

const rewardStatusLabels = {
  pending: '待兑现',
  accepted: '安排中',
  completed: '已兑现',
  canceled: '已取消',
}

const careStatusLabels = {
  pending: '待安排',
  accepted: '小马安排中',
  completed: '已照顾到',
  canceled: '这次先不安排',
}

function safeTags(reward) {
  return Array.isArray(reward.tags) ? reward.tags : []
}

function getOrderStatusLabel(order) {
  const labels = order.orderKind === 'care' ? careStatusLabels : rewardStatusLabels
  return labels[order.status] || order.status
}

function shouldShowDrinkFields(reward) {
  return reward.category === 'drink'
}

function shouldShowMealFields(reward) {
  return ['meal', 'night', 'snack'].includes(reward.category)
}

function getRewardVisualClass(reward) {
  return visualClassByRewardKey[reward.key] || visualClassByCategory[reward.category] || 'visual-dessert'
}

function buildAvoidNote(reward) {
  if (!reward) return ''
  if (reward.category === 'fruit') {
    return '按鸭鸭喜欢的水果来，避开不喜欢的水果；想吃哪几样可以写在这里。'
  }
  if (reward.name === '轻食沙拉') {
    return '菜叶和配料按鸭鸭忌口避开，酱汁可以少一点；想加什么可以写在这里。'
  }
  if (['meal', 'night', 'snack'].includes(reward.category)) {
    return '按鸭鸭忌口避开不喜欢的配料，香菜、折耳根不要加；辣度、想吃哪些可以写在这里。'
  }
  return ''
}

Page({
  data: {
    loading: true,
    currentPartner: null,
    categories: [],
    rewards: [],
    filteredRewards: [],
    deliveryWindows: [],
    preferences: {},
    pendingOrders: [],
    activePendingCount: 0,
    activeCategory: '',
    activeFilter: ALL_FILTER,
    activeFilters: [ALL_FILTER],
    drinkPreferenceGroups,
    mealPreferenceGroups,
    pendingDrawerOpen: false,
    orderingReward: null,
    orderPreferences: {
      itemDetail: '',
      store: '',
      size: '',
      sweetness: '',
      ice: '',
      taste: '',
      notes: '',
      deliveryWindow: '尽快',
    },
  },

  onShow() {
    this.loadRewards()
  },

  async loadRewards() {
    try {
      const [rewardResult, hubResult] = await Promise.all([
        listRewards(),
        getTodayHub().catch(() => ({ data: {} })),
      ])
      if (!rewardResult || rewardResult.ok === false) {
        wx.showToast({ title: rewardResult.error.message || '暂时没读到奖励', icon: 'none' })
        this.setData({ loading: false })
        return
      }

      const data = rewardResult.data || {}
      const hub = hubResult.data || {}
      const pendingOrders = this.decorateOrders(data.orders || [])
      const categories = (data.categories || []).map((item) => ({
        ...item,
        tone: categoryTone[item.key] || 'default',
      }))
      const activeCategory = this.data.activeCategory || (categories[0] && categories[0].key) || ''
      this.setData({
        loading: false,
        currentPartner: hub.currentPartner || getApp().globalData.currentPartner || null,
        categories,
        rewards: data.rewards || [],
        deliveryWindows: data.deliveryWindows || [],
        preferences: data.preferences || {},
        pendingOrders,
        activePendingCount: pendingOrders.length,
        activeCategory,
      })
      this.refreshFilters()
      this.refreshFilteredRewards()
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({ title: '暂时没读到奖励', icon: 'none' })
    }
  },

  decorateOrders(orders) {
    return orders
      .filter((order) => order.status === 'pending' || order.status === 'accepted')
      .sort((a, b) => {
        if (a.orderKind === b.orderKind) return 0
        return a.orderKind === 'care' ? -1 : 1
      })
      .map((order) => ({
        ...order,
        statusText: getOrderStatusLabel(order),
        metaText: order.orderKind === 'care' ? `照顾 · ${getOrderStatusLabel(order)}` : `${order.points} 分 · ${getOrderStatusLabel(order)}`,
        acceptText: order.orderKind === 'care' ? '接下' : '接单',
        completeText: order.orderKind === 'care' ? '照顾到了' : '已兑现',
        cancelText: order.orderKind === 'care' ? '先不安排' : '取消',
      }))
  },

  refreshFilters() {
    const category = this.data.categories.find((item) => item.key === this.data.activeCategory)
    this.setData({
      activeFilters: category && category.filters ? category.filters : [ALL_FILTER],
      activeFilter: ALL_FILTER,
    })
  },

  rewardMatchesCategory(reward) {
    if (this.data.activeCategory === 'favorites') {
      return safeTags(reward).includes(DUCK_FAVORITE_TAG)
    }
    return reward.category === this.data.activeCategory
  },

  rewardMatchesFilter(reward) {
    if (this.data.activeFilter === ALL_FILTER) return true
    const tags = safeTags(reward)
    return tags.includes(this.data.activeFilter) || reward.name.includes(this.data.activeFilter)
  },

  decorateReward(reward) {
    const isCare = reward.orderKind === 'care'
    const currentRole = this.data.currentPartner ? this.data.currentPartner.role : 'me'
    return {
      ...reward,
      isCare,
      showDrinkFields: shouldShowDrinkFields(reward),
      showMealFields: shouldShowMealFields(reward),
      tone: categoryTone[reward.category] || 'default',
      marker: visualMarkers[reward.category] || visualMarkers[reward.visual] || '甜',
      visualClass: getRewardVisualClass(reward),
      pointsText: isCare ? '' : `${reward.points} 分`,
      hintText: isCare ? reward.careHint || '写下想怎么被照顾' : '',
      displayTags: safeTags(reward).slice(0, 2),
      actionText: isCare ? (currentRole === 'me' ? '给鸭鸭安排' : '小马来安排') : '想要这个',
      submitText: isCare ? '记下这份照顾' : '记下这个',
    }
  },

  refreshFilteredRewards() {
    const filteredRewards = this.data.rewards
      .filter((reward) => this.rewardMatchesCategory(reward))
      .filter((reward) => this.rewardMatchesFilter(reward))
      .map((reward) => this.decorateReward(reward))
    this.setData({ filteredRewards })
  },

  selectCategory(event) {
    this.setData({ activeCategory: event.currentTarget.dataset.key })
    this.refreshFilters()
    this.refreshFilteredRewards()
  },

  selectFilter(event) {
    this.setData({ activeFilter: event.currentTarget.dataset.filter })
    this.refreshFilteredRewards()
  },

  buildDefaultNotes(reward) {
    if (reward.orderKind === 'care') {
      return reward.careHint || '现在最想怎么被照顾，可以慢慢写。'
    }
    if (reward.category === 'night') {
      return buildAvoidNote(reward)
    }
    if (reward.category === 'meal') {
      return buildAvoidNote(reward)
    }
    return buildAvoidNote(reward)
  },

  togglePendingDrawer() {
    this.setData({ pendingDrawerOpen: !this.data.pendingDrawerOpen })
  },

  openOrderForm(event) {
    const reward = this.data.rewards.find((item) => item.key === event.currentTarget.dataset.key)
    if (!reward) return
    this.setData({
      orderingReward: this.decorateReward(reward),
      orderPreferences: {
        itemDetail: reward.name,
        store: '',
        size: '',
        sweetness: '',
        ice: '',
        taste: '',
        notes: this.buildDefaultNotes(reward),
        deliveryWindow: this.data.deliveryWindows[0] || '尽快',
      },
    })
  },

  closeOrderForm() {
    this.setData({ orderingReward: null })
  },

  inputPreference(event) {
    this.setData({ [`orderPreferences.${event.currentTarget.dataset.field}`]: event.detail.value })
  },

  selectDeliveryWindow(event) {
    this.setData({ 'orderPreferences.deliveryWindow': event.currentTarget.dataset.value })
  },

  selectPreferenceChip(event) {
    const { field, value } = event.currentTarget.dataset
    if (!field) return
    this.setData({ [`orderPreferences.${field}`]: value })
  },

  async submitOrder() {
    const reward = this.data.orderingReward
    if (!reward) return
    const result = await createRewardOrder({
      rewardKey: reward.key,
      preferences: this.data.orderPreferences,
    })
    if (!result || result.ok === false) {
      wx.showToast({
        title: (result && result.error && result.error.message) || '这次没记成功',
        icon: 'none',
      })
      return
    }
    wx.showToast({ title: '已记下', icon: 'success' })
    this.setData({ orderingReward: null })
    this.loadRewards()
  },

  async acceptOrder(event) {
    await acceptRewardOrder({ orderId: event.currentTarget.dataset.id })
    wx.showToast({ title: '已接下', icon: 'success' })
    this.loadRewards()
  },

  async completeOrder(event) {
    await completeRewardOrder({ orderId: event.currentTarget.dataset.id })
    wx.showToast({ title: '已完成', icon: 'success' })
    this.loadRewards()
  },

  async cancelOrder(event) {
    await cancelRewardOrder({ orderId: event.currentTarget.dataset.id, reason: '这次先不安排，改天再说' })
    wx.showToast({ title: '已取消', icon: 'success' })
    this.loadRewards()
  },
})
