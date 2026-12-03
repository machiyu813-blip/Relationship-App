const { envList } = require('./envList')

App({
  globalData: {
    currentPartner: null,
    currentOpenId: '',
    isBoundPartner: false,
    nextTasksMode: '',
  },

  onLaunch() {
    require('./services/worldMedia').cleanupStaleMedia()
    this.initCloud()
  },

  initCloud() {
    if (Array.isArray(envList) && envList[0] && envList[0].envId) {
      wx.cloud.init({
        traceUser: true,
        env: envList[0].envId,
      })
      return
    }

    wx.showModal({
      content: '还没有配置云开发环境',
      showCancel: false,
    })
  },
})
