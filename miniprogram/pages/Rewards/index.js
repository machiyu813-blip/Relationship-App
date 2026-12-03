const {
  listRewards,
  callCoupleApi,
  markRewardOrderRead, createRewardOrder, listFavoriteOrders, saveFavoriteOrder, deleteFavoriteOrder, getLastRewardOrder,
  acceptRewardOrder,
  completeRewardOrder,
  cancelRewardOrder,
  getRewardOrderDetail,
  unableToArrangeRewardOrder,
} = require('../../services/coupleApi')
const { newRequestId } = require('../../services/worldApi')
const { coupleDataStore } = require('../../services/coupleDataStore')
const { getMenuPhoto } = require('../../services/menuPhotography')

const ALL_FILTER = '全部'
const DUCK_FAVORITE_TAG = '鸭鸭爱吃'

function menuIdentityKey() {
  const data = getApp().globalData || {}
  return data.isBoundPartner && data.currentPartner && ['me', 'ta'].includes(data.currentPartner.role)
    ? data.currentOpenId || '' : ''
}

function menuResult(result) {
  if (result && result.ok) return result.data || {}
  const error = new Error(result && result.error && result.error.message || '暂时没有连上')
  error.code = result && result.error && result.error.code
  throw error
}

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

const visualImageByRewardKey = {
  'dessert-egg-tart': '/images/reward-dessert-egg-tart.jpg',
  'dessert-small-cake': '/images/reward-dessert-small-cake.jpg',
  'dessert-chocolate-cake': '/images/reward-dessert-chocolate-cake.jpg',
  'dessert-strawberry-cake': '/images/reward-dessert-strawberry-cake.jpg',
  'dessert-layer-cake': '/images/reward-dessert-layer-cake.jpg',
  'dessert-tiramisu': '/images/reward-dessert-tiramisu.jpg',
  'dessert-puff': '/images/reward-dessert-puff.jpg',
  'dessert-swiss-roll': '/images/reward-dessert-swiss-roll.jpg',
  'dessert-snow-mochi': '/images/reward-dessert-snow-mochi.jpg',
  'dessert-pudding': '/images/reward-dessert-pudding.jpg',
  'dessert-double-skin-milk': '/images/reward-dessert-double-skin-milk.jpg',
  'dessert-mango-pomelo-sago': '/images/reward-dessert-mango-pomelo-sago.jpg',
  'dessert-taro-ball': '/images/reward-dessert-taro-ball.jpg',
  'dessert-cream-bread': '/images/reward-dessert-cream-bread.jpg',
  'dessert-croissant': '/images/reward-dessert-croissant.jpg',
  'dessert-toast': '/images/reward-dessert-toast.jpg',
  'dessert-bagel': '/images/reward-dessert-bagel.jpg',
  'dessert-mochi': '/images/reward-dessert-mochi.jpg',
  'dessert-cookie': '/images/reward-dessert-cookie.jpg',
  'dessert-chocolate': '/images/reward-dessert-chocolate.jpg',
  'drink-milk-tea': '/images/reward-drink-milk-tea.jpg',
  'drink-bubble-tea': '/images/reward-drink-bubble-tea.jpg',
  'drink-taro-milk-tea': '/images/reward-drink-taro-milk-tea.jpg',
  'drink-roasted-milk-tea': '/images/reward-drink-roasted-milk-tea.jpg',
  'drink-matcha-latte': '/images/reward-drink-matcha-latte.jpg',
  'drink-hot-cocoa': '/images/reward-drink-hot-cocoa.jpg',
  'drink-americano': '/images/reward-drink-americano.jpg',
  'drink-latte': '/images/reward-drink-latte.jpg',
  'drink-coconut-latte': '/images/reward-drink-coconut-latte.jpg',
  'drink-oat-latte': '/images/reward-drink-oat-latte.jpg',
  'drink-fruit-tea': '/images/reward-drink-fruit-tea.jpg',
  'drink-lemon-tea': '/images/reward-drink-lemon-tea.jpg',
  'drink-grapefruit-tea': '/images/reward-drink-grapefruit-tea.jpg',
  'drink-mango-pomelo': '/images/reward-drink-mango-pomelo.jpg',
  'drink-soy-milk-tea': '/images/reward-drink-soy-milk-tea.jpg',
  'drink-hot-soy-milk': '/images/reward-drink-hot-soy-milk.jpg',
  'drink-hot-milk': '/images/reward-drink-hot-milk.jpg',
  'drink-honey-water': '/images/reward-drink-honey-water.jpg',
  'drink-red-date-tea': '/images/reward-drink-red-date-tea.jpg',
  'drink-ginger-tea': '/images/reward-drink-ginger-tea.jpg',
  'meal-rice-set': '/images/reward-meal-rice-set.jpg',
  'meal-chicken-leg-rice': '/images/reward-meal-chicken-leg-rice.jpg',
  'meal-beef-rice': '/images/reward-meal-beef-rice.jpg',
  'meal-braised-pork-rice': '/images/reward-meal-braised-pork-rice.jpg',
  'meal-over-rice': '/images/reward-meal-over-rice.jpg',
  'meal-bibimbap': '/images/reward-meal-bibimbap.jpg',
  'meal-fried-rice': '/images/reward-meal-fried-rice.jpg',
  'meal-curry-rice': '/images/reward-meal-curry-rice.jpg',
  'meal-salad': '/images/reward-meal-salad.jpg',
  'meal-malacauldron': '/images/reward-meal-malacauldron.jpg',
  'meal-maocai': '/images/reward-meal-maocai.jpg',
  'meal-fish-rice': '/images/reward-meal-fish-rice.jpg',
  'meal-braised-chicken-rice': '/images/reward-meal-braised-chicken-rice.jpg',
  'meal-bbq-bibimbap': '/images/reward-meal-bbq-bibimbap.jpg',
  'meal-soup-rice-noodle': '/images/reward-meal-soup-rice-noodle.jpg',
  'meal-rice-noodle': '/images/reward-meal-rice-noodle.jpg',
  'meal-hot-noodle-soup': '/images/reward-meal-hot-noodle-soup.jpg',
  'meal-zhajiang-noodle': '/images/reward-meal-zhajiang-noodle.jpg',
  'meal-double-pepper-beef-noodle': '/images/reward-meal-double-pepper-beef-noodle.jpg',
  'meal-dry-chicken-gizzard-noodle': '/images/reward-meal-dry-chicken-gizzard-noodle.jpg',
  'meal-yibin-ran-noodle': '/images/reward-meal-yibin-ran-noodle.jpg',
  'meal-wonton': '/images/reward-meal-wonton.jpg',
  'meal-dumplings': '/images/reward-meal-dumplings.jpg',
  'meal-xiaolongbao': '/images/reward-meal-xiaolongbao.jpg',
  'meal-porridge': '/images/reward-meal-porridge.jpg',
  'night-bbq': '/images/reward-night-bbq.jpg',
  'night-fried-chicken': '/images/reward-night-fried-chicken.jpg',
  'night-garlic-crayfish': '/images/reward-night-garlic-crayfish.jpg',
  'night-spiced-crayfish': '/images/reward-night-spiced-crayfish.jpg',
  'night-grilled-cold-noodle': '/images/reward-night-grilled-cold-noodle.jpg',
  'night-jianbing': '/images/reward-night-jianbing.jpg',
  'night-luwei': '/images/reward-night-luwei.jpg',
  'night-chicken-feet': '/images/reward-night-chicken-feet.jpg',
  'night-fried-rice-noodle': '/images/reward-night-fried-rice-noodle.jpg',
  'night-fried-noodle': '/images/reward-night-fried-noodle.jpg',
  'night-porridge': '/images/reward-night-porridge.jpg',
  'night-oden': '/images/reward-night-oden.jpg',
  'night-sausage': '/images/reward-night-sausage.jpg',
  'night-fries': '/images/reward-night-fries.jpg',
  'night-wrap': '/images/reward-night-wrap.jpg',
  'night-squid': '/images/reward-night-squid.jpg',
  'night-takoyaki': '/images/reward-night-takoyaki.jpg',
  'night-fried-skewers': '/images/reward-night-fried-skewers.jpg',
  'night-hot-rice-noodle': '/images/reward-night-hot-rice-noodle.jpg',
  'snack-chips': '/images/reward-snack-chips.jpg',
  'snack-biscuits': '/images/reward-snack-biscuits.jpg',
  'snack-chocolate-bar': '/images/reward-snack-chocolate-bar.jpg',
  'snack-nuts': '/images/reward-snack-nuts.jpg',
  'snack-dried-fruit': '/images/reward-snack-dried-fruit.jpg',
  'snack-latiao': '/images/reward-snack-latiao.jpg',
  'snack-seaweed': '/images/reward-snack-seaweed.jpg',
  'snack-pork-jerky': '/images/reward-snack-pork-jerky.jpg',
  'snack-beef-jerky': '/images/reward-snack-beef-jerky.jpg',
  'snack-konjac': '/images/reward-snack-konjac.jpg',
  'snack-dried-fish': '/images/reward-snack-dried-fish.jpg',
  'snack-candy': '/images/reward-snack-candy.jpg',
  'snack-gummy': '/images/reward-snack-gummy.jpg',
  'snack-jelly': '/images/reward-snack-jelly.jpg',
  'snack-popcorn': '/images/reward-snack-popcorn.jpg',
  'snack-cookie-box': '/images/reward-snack-cookie-box.jpg',
  'snack-wafer': '/images/reward-snack-wafer.jpg',
  'snack-yolk-pastry': '/images/reward-snack-yolk-pastry.jpg',
  'snack-mochi': '/images/reward-snack-mochi.jpg',
  'snack-bread': '/images/reward-snack-bread.jpg',
  'snack-yogurt': '/images/reward-snack-yogurt.jpg',
  'snack-lactic-drink': '/images/reward-snack-lactic-drink.jpg',
  'snack-guilinggao': '/images/reward-snack-guilinggao.jpg',
  'snack-chicken-breast': '/images/reward-snack-chicken-breast.jpg',
  'fruit-strawberry': '/images/reward-fruit-strawberry.jpg',
  'fruit-blueberry': '/images/reward-fruit-blueberry.jpg',
  'fruit-grape': '/images/reward-fruit-grape.jpg',
  'fruit-green-grape': '/images/reward-fruit-green-grape.jpg',
  'fruit-cherry': '/images/reward-fruit-cherry.jpg',
  'fruit-mango': '/images/reward-fruit-mango.jpg',
  'fruit-orange': '/images/reward-fruit-orange.jpg',
  'fruit-pomelo': '/images/reward-fruit-pomelo.jpg',
  'fruit-apple': '/images/reward-fruit-apple.jpg',
  'fruit-pear': '/images/reward-fruit-pear.jpg',
  'fruit-banana': '/images/reward-fruit-banana.jpg',
  'fruit-kiwi': '/images/reward-fruit-kiwi.jpg',
  'fruit-watermelon': '/images/reward-fruit-watermelon.jpg',
  'fruit-hami-melon': '/images/reward-fruit-hami-melon.jpg',
  'fruit-box': '/images/reward-fruit-box.jpg',
  'period-brown-sugar-ginger-tea': '/images/reward-period-brown-sugar-ginger-tea.jpg',
  'period-red-date-tea': '/images/reward-period-red-date-tea.jpg',
  'period-hot-milk': '/images/reward-period-hot-milk.jpg',
  'period-hot-soy-milk': '/images/reward-period-hot-soy-milk.jpg',
  'period-hot-cocoa': '/images/reward-period-hot-cocoa.jpg',
  'period-millet-porridge': '/images/reward-period-millet-porridge.jpg',
  'period-pumpkin-porridge': '/images/reward-period-pumpkin-porridge.jpg',
  'period-hot-noodle-soup': '/images/reward-period-hot-noodle-soup.jpg',
  'period-chicken-soup': '/images/reward-period-chicken-soup.jpg',
  'period-silver-ear-soup': '/images/reward-period-silver-ear-soup.jpg',
  'period-warm-paste': '/images/reward-period-warm-paste.jpg',
  'period-hot-water-bag': '/images/reward-period-hot-water-bag.jpg',
  'period-night-pants': '/images/reward-period-night-pants.jpg',
  'period-pads': '/images/reward-period-pads.jpg',
  'period-tissues-wipes': '/images/reward-period-tissues-wipes.jpg',
  'period-chocolate': '/images/reward-period-chocolate.jpg',
  'unwell-plain-porridge': '/images/reward-unwell-plain-porridge.jpg',
  'unwell-millet-porridge': '/images/reward-unwell-millet-porridge.jpg',
  'unwell-pumpkin-porridge': '/images/reward-unwell-pumpkin-porridge.jpg',
  'unwell-hot-noodle-soup': '/images/reward-unwell-hot-noodle-soup.jpg',
  'unwell-wonton-soup': '/images/reward-unwell-wonton-soup.jpg',
  'unwell-hot-soy-milk': '/images/reward-unwell-hot-soy-milk.jpg',
  'unwell-hot-milk': '/images/reward-unwell-hot-milk.jpg',
  'unwell-honey-water': '/images/reward-unwell-honey-water.jpg',
  'unwell-pear-soup': '/images/reward-unwell-pear-soup.jpg',
  'unwell-silver-ear-soup': '/images/reward-unwell-silver-ear-soup.jpg',
  'unwell-fruit-box': '/images/reward-unwell-fruit-box.jpg',
  'unwell-tissues-wipes': '/images/reward-unwell-tissues-wipes.jpg',
  'unwell-warm-paste': '/images/reward-unwell-warm-paste.jpg',
  'unwell-light-meal': '/images/reward-unwell-light-meal.jpg',
  'gift-flowers': '/images/reward-gift-flowers.jpg',
  'gift-small-bouquet': '/images/reward-gift-small-bouquet.jpg',
  'gift-preserved-flowers': '/images/reward-gift-preserved-flowers.jpg',
  'gift-aroma': '/images/reward-gift-aroma.jpg',
  'gift-hand-cream': '/images/reward-gift-hand-cream.jpg',
  'gift-lip-balm': '/images/reward-gift-lip-balm.jpg',
  'gift-hair-clip': '/images/reward-gift-hair-clip.jpg',
  'gift-plush-toy': '/images/reward-gift-plush-toy.jpg',
  'gift-pajamas': '/images/reward-gift-pajamas.jpg',
  'gift-scarf': '/images/reward-gift-scarf.jpg',
  'gift-earphones': '/images/reward-gift-earphones.jpg',
  'gift-instant-photo-paper': '/images/reward-gift-instant-photo-paper.jpg',
  'gift-handwritten-letter': '/images/reward-gift-handwritten-letter.jpg',
  'gift-date-fund': '/images/reward-gift-date-fund.jpg',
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
  unable: '这次无法安排',
}

const careStatusLabels = {
  pending: '待安排',
  accepted: '小马安排中',
  completed: '已照顾到',
  canceled: '这次先不安排',
  unable: '这次无法安排',
}

function safeTags(reward) {
  return Array.isArray(reward.tags) ? reward.tags : []
}

function getOrderStatusLabel(order) {
  const labels = order.orderKind === 'care' ? careStatusLabels : rewardStatusLabels
  return labels[order.status] || order.status
}

function decorateOrderDetail(order, role, now) {
  const createdAt = new Date(order.createdAt).getTime()
  const hasTime = Boolean(order.createdAt) && Number.isFinite(createdAt)
  const remaining = hasTime ? Math.max(0, Math.ceil((createdAt + 1800000 - now) / 1000)) : 0
  const active = order.status === 'pending' || order.status === 'accepted'
  const pad = value => String(value).padStart(2, '0')
  // Display consistently in China time, even if a phone uses another timezone.
  const date = new Date(createdAt + 8 * 3600000)
  const preferences = order.preferences || {}
  const fields = [['store', '店铺'], ['itemDetail', '具体想要什么'], ['taste', '口味'], ['size', '份量 / 规格'],
    ['sweetness', '甜度'], ['ice', '冰块'], ['deliveryWindow', '希望送到的时间'], ['notes', '备注']]
  return {
    ...order,
    statusText: getOrderStatusLabel(order),
    pointsText: order.orderKind === 'care' ? '照顾单 · 不使用积分' : `${order.points} 分`,
    requesterName: order.requesterRole === 'me' ? '小马' : '鸭鸭',
    createdAtText: hasTime ? `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}` : '下单时间暂未读到',
    preferenceRows: fields.filter(([key]) => typeof preferences[key] === 'string' && preferences[key].trim())
      .map(([key, label]) => ({ key, label, value: preferences[key].trim() })),
    withdrawalText: !hasTime ? '暂时无法确认撤销时间' : remaining > 0 ? `还可撤销 ${pad(Math.floor(remaining / 60))}:${pad(remaining % 60)}` : '已经过撤销时间',
    canAccept: role === 'me' && order.status === 'pending',
    canComplete: role === 'me' && order.status === 'accepted',
    canCancel: active && hasTime && remaining > 0 && role === order.requesterRole,
    canUnable: active && hasTime && remaining === 0 && role === 'me',
    active,
  }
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
    favorites: [],
    lastOrder: null,
    favoritesError: '',
    lastOrderError: '',
    notificationsError: '',
    notificationsLoading: false,
    notificationReady: false,
    menuRefreshError: '',
    activePendingCount: 0,
    activeCategory: '',
    activeFilter: ALL_FILTER,
    activeFilters: [ALL_FILTER],
    showFilters: false,
    drinkPreferenceGroups,
    mealPreferenceGroups,
    pendingDrawerOpen: false,
    orderingReward: null,
    orderDetail: null,
    detailLoading: false,
    orderActionBusy: false,
    unableFormOpen: false,
    unableReason: '',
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
    this.menuVisible = true
    return this.loadRewards()
  },

  onHide() {
    this.menuVisible = false
    this.menuRequest = (this.menuRequest || 0) + 1
    this.notificationConfig = null
    // Retain the shared catalog, but reauthorize private sections on every return.
    this.setData({ favorites: [], lastOrder: null, pendingOrders: [], activePendingCount: 0, orderingReward: null,
      favoritesError: '', lastOrderError: '', notificationsError: '',
      notificationsLoading: false, notificationReady: false,
    })
    this.closeOrderDetail()
  },

  onUnload() {
    this.onHide()
  },

  clearMenuData() {
    this.menuIdentity = ''
    this.notificationConfig = null
    this.setData({ currentPartner: null, categories: [], rewards: [], filteredRewards: [], preferences: {},
      favorites: [], lastOrder: null, pendingOrders: [], activePendingCount: 0, orderingReward: null,
      activeCategory: '', favoritesError: '', lastOrderError: '', notificationsError: '', menuRefreshError: '',
      notificationsLoading: false, notificationReady: false,
    })
  },

  isMenuCurrent(request, identity) {
    return this.menuVisible !== false && request === this.menuRequest &&
      (identity === undefined || identity === menuIdentityKey())
  },

  async loadMenuIdentity(request) {
    const previous = menuIdentityKey()
    try {
      const data = menuResult(await callCoupleApi('getCurrentPartner'))
      if (!this.isMenuCurrent(request)) return null
      if (!data.bound || !data.partner || !['me', 'ta'].includes(data.partner.role) || !data.openId) {
        const error = new Error('这是只属于我们两个人的小屋')
        error.code = 'UNBOUND_PARTNER'
        throw error
      }
      const current = menuIdentityKey()
      if (current && current !== previous && current !== data.openId) throw new Error('当前身份已经改变')
      if (this.menuIdentity && this.menuIdentity !== data.openId) {
        this.clearMenuData()
        this.setData({ loading: true, loadError: false })
      }
      Object.assign(getApp().globalData, { currentPartner: data.partner, currentOpenId: data.openId, isBoundPartner: true })
      return { partner: data.partner, identity: data.openId }
    } catch (error) {
      if (this.isMenuCurrent(request)) {
        if (menuIdentityKey() === previous) Object.assign(getApp().globalData, { currentPartner: null, currentOpenId: '', isBoundPartner: false })
        this.clearMenuData()
        this.setData({ loading: false, loadError: true })
      }
      throw error
    }
  },

  async loadRewards() {
    const request = this.menuRequest = (this.menuRequest || 0) + 1
    if (!this.menuIdentity || this.menuIdentity !== menuIdentityKey()) this.clearMenuData()
    this.setData({ loading: !this.data.rewards.length, loadError: false, menuRefreshError: '' })
    try {
      const [verified, rewardResult] = await Promise.all([
        this.loadMenuIdentity(request),
        listRewards().then(value => ({ value }), error => ({ error })),
      ])
      if (!this.isMenuCurrent(request)) return
      if (verified.identity !== menuIdentityKey()) {
        this.clearMenuData()
        this.setData({ loading: false, loadError: true })
        return
      }
      if (rewardResult.error) throw rewardResult.error
      const data = menuResult(rewardResult.value)
      this.menuIdentity = verified.identity
      const pendingOrders = this.decorateOrders(data.orders || [])
      const categories = (data.categories || []).map((item) => ({
        ...item,
        tone: categoryTone[item.key] || 'default',
      }))
      const activeCategory = this.data.activeCategory || (categories[0] && categories[0].key) || ''
      this.setData({
        loading: false, loadError: false,
        currentPartner: verified.partner,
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
      for (const kind of ['favorites', 'lastOrder', 'notifications']) this.loadMenuExtra(kind, request)
    } catch (error) {
      if (!this.isMenuCurrent(request)) return
      if (error.code === 'UNBOUND_PARTNER' || !this.menuIdentity || this.menuIdentity !== menuIdentityKey()) this.clearMenuData()
      const hasCatalog = this.data.rewards.length > 0
      this.setData({ loading: false, loadError: !hasCatalog, menuRefreshError: hasCatalog ? '菜单更新暂时没连上，点这里重试。' : '' })
    }
  },

  async loadMenuExtra(kind, request = this.menuRequest) {
    if (!['favorites', 'lastOrder', 'notifications'].includes(kind)) return
    const identity = this.menuIdentity
    if (!identity || !this.isMenuCurrent(request, identity)) return
    const pendingKey = `menuExtra_${kind}`
    if (this[pendingKey] === request) return
    this[pendingKey] = request
    if (kind === 'notifications') this.notificationConfig = null
    this.setData({ [`${kind}Error`]: '', ...(kind === 'notifications' ? { notificationsLoading: true, notificationReady: false } : {}) })
    try {
      const result = kind === 'favorites' ? await listFavoriteOrders()
        : kind === 'lastOrder' ? await getLastRewardOrder()
          : await require('../../services/notifications').getNotificationSettings()
      if (!this.isMenuCurrent(request, identity)) return
      if (kind === 'notifications') {
        this.notificationConfig = result
        this.setData({ notificationReady: Boolean(result && result.enabled && result.templates && result.templates.status && result.templates.status.templateId) })
      }
      else {
        const data = menuResult(result)
        this.setData(kind === 'favorites'
          ? { favorites: (data.items || []).map(item => this.decorateRepeat(item)) }
          : { lastOrder: data.order ? this.decorateRepeat(data.order) : null })
      }
    } catch (error) {
      if (!this.isMenuCurrent(request, identity)) return
      if (error.code === 'UNBOUND_PARTNER') {
        this.menuRequest += 1
        Object.assign(getApp().globalData, { currentPartner: null, currentOpenId: '', isBoundPartner: false })
        this.clearMenuData()
        this.setData({ loading: false, loadError: true })
        return
      }
      const label = kind === 'favorites' ? '常点' : kind === 'lastOrder' ? '上次订单' : '提醒设置'
      this.setData({ [`${kind}Error`]: `${label}暂时没连上，点这里重试。` })
    } finally {
      if (this[pendingKey] === request) this[pendingKey] = null
      if (kind === 'notifications' && this.isMenuCurrent(request, identity)) this.setData({ notificationsLoading: false })
    }
  },

  retryMenuExtra(event) {
    return this.loadMenuExtra(event.currentTarget.dataset.kind)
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
      }))
  },

  refreshFilters() {
    const category = this.data.categories.find((item) => item.key === this.data.activeCategory)
    const activeFilters = category && category.filters ? category.filters : [ALL_FILTER]
    this.setData({
      activeFilters,
      activeFilter: ALL_FILTER,
      showFilters: activeFilters.length > 1,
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
      visualImage: visualImageByRewardKey[reward.key] || '',
      photo: getMenuPhoto(reward.key),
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
    this.setData({
      activeCategory: event.currentTarget.dataset.key,
    })
    this.refreshFilters()
    this.refreshFilteredRewards()
    wx.pageScrollTo({ selector: '#menu-catalog', duration: 180 })
  },

  selectFilter(event) {
    this.setData({ activeFilter: event.currentTarget.dataset.filter })
    this.refreshFilteredRewards()
    wx.pageScrollTo({ selector: '#menu-catalog', duration: 180 })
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

  decorateRepeat(order) {
    const preferences = order.preferences || {}
    return {
      ...order,
      photo: getMenuPhoto(order.rewardKey),
      visualImage: visualImageByRewardKey[order.rewardKey] || '',
      preferenceText: ['store', 'sweetness', 'ice', 'taste', 'size']
        .map(field => preferences[field]).filter(Boolean).join(' · '),
    }
  },

  async saveFavorite() {
    const reward = this.data.orderingReward
    if (!reward) return
    try {
      const result = await saveFavoriteOrder({ rewardKey: reward.key, preferences: this.data.orderPreferences, requestId: newRequestId() })
      if (!result.ok) throw new Error(result.error.message)
      wx.showToast({ title: '已存为常点' })
      await this.loadRewards()
    } catch (error) { wx.showToast({ title: '未能保存常点', icon: 'none' }) }
  },

  async removeFavorite(event) {
    try {
      const result = await deleteFavoriteOrder({ rewardKey: event.currentTarget.dataset.key, requestId: newRequestId() })
      if (!result.ok) throw new Error(result.error.message)
      await this.loadRewards()
    } catch (error) { wx.showToast({ title: '未能移除常点', icon: 'none' }) }
  },

  reuseOrder(event) {
    const { key, last } = event.currentTarget.dataset
    const order = last ? this.data.lastOrder : this.data.favorites.find(item => item.rewardKey === key)
    if (!order || !this.data.rewards.some(item => item.key === order.rewardKey)) {
      wx.showToast({ title: '这份商品已下架，请重新选择', icon: 'none' })
      return
    }
    this.openOrderForm({ currentTarget: { dataset: { key: order.rewardKey } } })
    const preferences = { ...this.data.orderPreferences }
    for (const field of ['itemDetail','store','size','sweetness','ice','taste']) {
      if (order.preferences[field]) preferences[field] = order.preferences[field]
    }
    this.setData({ orderPreferences: preferences })
  },

  openOrderForm(event) {
    this.orderAttempt = null
    this.setData({ notifyOrder: false })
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

  async openOrderDetail(event) {
    if (this.data.orderActionBusy) return
    this.setData({ orderingReward: null, orderDetail: null, unableFormOpen: false, unableReason: '' })
    await this.refreshOrderDetail(event.currentTarget.dataset.id)
  },

  async refreshOrderDetail(orderId) {
    const request = (this.detailRequest || 0) + 1
    this.detailRequest = request
    this.setData({ detailLoading: true })
    try {
      const result = await getRewardOrderDetail({ orderId })
      if (request !== this.detailRequest) return
      if (!result || !result.ok) throw new Error((result && result.error && result.error.message) || '暂时没读到详情')
      this.orderClockOffset = result.data.serverNow - Date.now()
      this.setData({ currentPartner: result.data.currentPartner || this.data.currentPartner, orderDetail: result.data.order })
      const partner = result.data.currentPartner || this.data.currentPartner
      const receipts = result.data.readReceipts || []
      this.setData({ partnerReadText: result.data.readReceiptsAvailable === false ? '暂时无法读取已读状态' :
        receipts.some(item => partner && item.role !== partner.role && item.status === result.data.order.status) ? '对方已读当前状态' : '对方尚未读到当前状态' })
      if (markRewardOrderRead) markRewardOrderRead({ orderId, status: result.data.order.status }).catch(() => {})
      this.refreshOrderClock()
      this.stopOrderClock()
      this.orderClock = setInterval(() => this.refreshOrderClock(), 1000)
    } catch (error) {
      if (request === this.detailRequest) {
        this.stopOrderClock()
        this.setData({ orderDetail: null })
        wx.showToast({ title: error.message || '暂时没读到详情', icon: 'none' })
      }
    } finally {
      if (request === this.detailRequest) this.setData({ detailLoading: false })
    }
  },

  refreshOrderClock() {
    if (!this.data.orderDetail) return
    const role = this.data.currentPartner ? this.data.currentPartner.role : ''
    this.setData({ orderDetail: decorateOrderDetail(this.data.orderDetail, role, Date.now() + (this.orderClockOffset || 0)) })
  },

  stopOrderClock() {
    if (this.orderClock) clearInterval(this.orderClock)
    this.orderClock = null
  },

  closeOrderDetail() {
    this.detailRequest = (this.detailRequest || 0) + 1
    this.stopOrderClock()
    this.setData({ orderDetail: null, detailLoading: false, unableFormOpen: false, unableReason: '' })
  },

  showUnableForm() {
    this.setData({ unableFormOpen: true })
  },

  inputUnableReason(event) {
    this.setData({ unableReason: event.detail.value })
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

  toggleOrderNotification(event) { this.setData({ notifyOrder: this.data.notificationReady && event.detail.value.length > 0 }) },

  async submitOrder() {
    const reward = this.data.orderingReward
    if (!reward || this.submittingOrder) return
    if (this.data.notifyOrder && (!this.data.notificationReady || !this.notificationConfig)) {
      wx.showToast({ title: '提醒还没准备好，请重试或取消勾选后下单', icon: 'none' })
      return
    }
    this.submittingOrder = true
    this.setData({ submittingOrder: true })
    const payload = { rewardKey: reward.key, preferences: this.data.orderPreferences }
    const signature = JSON.stringify(payload)
    if (!this.orderAttempt || this.orderAttempt.signature !== signature) this.orderAttempt = { signature, id: newRequestId() }
    try {
      if (this.data.notifyOrder && this.notificationConfig) {
        try { await require('../../services/notifications').subscribeToOrders('status', this.notificationConfig) } catch (_) {}
      }
      const result = await createRewardOrder({ ...payload, requestId: this.orderAttempt.id })
      if (!result || !result.ok) throw new Error(result && result.error.message || '这次没记成功')
      wx.showToast({ title: '已记下', icon: 'success' })
      this.setData({ orderingReward: null })
      coupleDataStore.invalidate(['todayHub','pointHistory'])
      await this.loadRewards()
    } catch (error) {
      wx.showToast({ title: error.message || '这次没记成功', icon: 'none' })
    } finally { this.submittingOrder = false; this.setData({ submittingOrder: false }) }
  },

  async acceptOrder(event) {
    await this.runOrderAction(acceptRewardOrder, event.currentTarget.dataset.id, {}, '已接下')
  },

  async completeOrder(event) {
    await this.runOrderAction(completeRewardOrder, event.currentTarget.dataset.id, {}, '已完成')
  },

  async cancelOrder(event) {
    await this.runOrderAction(cancelRewardOrder, event.currentTarget.dataset.id, {}, '已撤销')
  },

  async unableOrder() {
    const reason = this.data.unableReason.trim()
    if (!reason) {
      wx.showToast({ title: '写下这次无法安排的原因', icon: 'none' })
      return
    }
    if (!this.data.orderDetail) return
    await this.runOrderAction(unableToArrangeRewardOrder, this.data.orderDetail._id, { reason }, '已记下原因')
  },

  async runOrderAction(action, orderId, payload, successText) {
    if (this.data.orderActionBusy) return
    this.setData({ orderActionBusy: true })
    try {
      const signature = JSON.stringify([orderId, successText, payload])
      if (!this.transitionAttempt || this.transitionAttempt.signature !== signature) this.transitionAttempt = { signature, id: newRequestId() }
      const result = await action({ orderId, ...payload, requestId: this.transitionAttempt.id })
      if (!result || !result.ok) {
        wx.showToast({ title: (result && result.error && result.error.message) || '这次操作没完成', icon: 'none' })
      } else {
        wx.showToast({ title: successText, icon: 'success' })
        coupleDataStore.invalidate(['todayHub', 'pointHistory'])
        this.setData({ unableFormOpen: false, unableReason: '' })
      }
      if (this.data.orderDetail && this.data.orderDetail._id === orderId) await this.refreshOrderDetail(orderId)
      await this.loadRewards()
    } catch (error) {
      wx.showToast({ title: '暂时没连上，请刷新后再试', icon: 'none' })
    } finally {
      this.setData({ orderActionBusy: false })
    }
  },
})
