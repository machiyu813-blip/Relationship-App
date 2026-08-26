const { callCoupleApi } = require('../../services/coupleApi')

Page({
  data: {
    loading: true,
    bound: false,
    openId: '',
    partnerName: '',
  },

  async onShow() {
    try {
      const result = await callCoupleApi('getCurrentPartner')
      const data = result.data || {}
      getApp().globalData.currentPartner = data.partner
      getApp().globalData.currentOpenId = data.openId
      getApp().globalData.isBoundPartner = Boolean(data.bound)
      this.setData({
        loading: false,
        bound: Boolean(data.bound),
        openId: data.openId || '',
        partnerName: data.partner ? data.partner.name : '',
      })
    } catch (error) {
      this.setData({ loading: false, bound: false, openId: '读取失败' })
    }
  },

  enterHome() {
    wx.switchTab({ url: '/pages/Today/index' })
  },
})
