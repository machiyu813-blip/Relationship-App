const { deploymentConfig, getDeploymentState } = require('../../deploymentConfig')

/* Main page of the app */
Page({
    //允许接收服务通知
    async requestSubscribeMessage() {
        const deploymentState = getDeploymentState(deploymentConfig)
        if (!deploymentState.notificationsConfigured) {
          wx.showToast({
            icon: 'none',
            title: '服务通知尚未配置',
          })
          return
        }

        const templateId = deploymentConfig.notification.templateId
        wx.requestSubscribeMessage({
        //tmplIds: [templateId,templateId2,templateId3],
        tmplIds: [templateId],
        success: (res) => {
            //if (res[templateId] === 'accept'&&res[templateId2] === 'accept'&&res[templateId3] === 'accept') {
            if (res[templateId] === 'accept') {
            this.setData({
                requestSubscribeMessageResult: '成功',
            })
            } else {
            this.setData({
                requestSubscribeMessageResult: `失败（${res[templateId]}）`,
            })
            }
        },
        fail: (err) => {
            this.setData({
            requestSubscribeMessageResult: `失败（${JSON.stringify(err)}）`,
            })
        },
        })
    },
    data: {
        creditA: 0,
        creditB: 0,

        userA: '',
        userB: '',
        setupMessage: '',
        notificationAvailable: false,
    },

    async onShow(){
        const deploymentState = getApp().globalData.deploymentState
        this.setData({
            userA: getApp().globalData.userA,
            userB: getApp().globalData.userB,
            setupMessage: deploymentState.identityConfigured ? '' : '首次部署尚未绑定双方身份，完成云环境部署后再填写两个人的 OpenID。',
            notificationAvailable: deploymentState.notificationsConfigured,
        })

        if (!deploymentState.identityConfigured) return

        this.getCreditA()
        this.getCreditB()
    },

    getCreditA(){
        if (!getApp().globalData._openidA) return
        wx.cloud.callFunction({name: 'getElementByOpenId', data: {list: getApp().globalData.collectionUserList, _openid: getApp().globalData._openidA}})
        .then(res => {
          const user = res.result && res.result.data && res.result.data[0]
          if (user) this.setData({creditA: user.credit})
        })
        .catch(err => console.error('读取用户A积分失败', err))
    },
    
    getCreditB(){
        if (!getApp().globalData._openidB) return
        wx.cloud.callFunction({name: 'getElementByOpenId', data: {list: getApp().globalData.collectionUserList, _openid: getApp().globalData._openidB}})
        .then(res => {
            const user = res.result && res.result.data && res.result.data[0]
            if (user) this.setData({creditB: user.credit})
        })
        .catch(err => console.error('读取用户B积分失败', err))
    },
})
