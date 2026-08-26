// 云函数入口文件
const cloud = require('wx-server-sdk')
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const identityConfig = {
  userAOpenId: '',
  userBOpenId: '',
}

function resolveRecipientOpenId(senderOpenId) {
  if (!identityConfig.userAOpenId || !identityConfig.userBOpenId) return ''
  if (senderOpenId === identityConfig.userAOpenId) return identityConfig.userBOpenId
  if (senderOpenId === identityConfig.userBOpenId) return identityConfig.userAOpenId
  return ''
}

exports.main = async (event, context) => {
  try {
    console.log("Sending message with event data:", event);

    const senderOpenId = cloud.getWXContext().OPENID
    const recipientOpenId = resolveRecipientOpenId(senderOpenId)
    if (!recipientOpenId || !event.templateId) {
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: '双方 OpenID 或订阅消息模板尚未配置',
      }
    }

    const taskName = event.title || '叮咚～任务更新提醒'

    const result = await cloud.openapi.subscribeMessage.send({
      touser: recipientOpenId,
      data: {
        thing6: {
          value: taskName
        },
        thing9: {
          value: '小马在认真想着你哦'
        }
      },
      
      templateId: event.templateId, // 模板ID
      miniprogramState: 'trial',
      page: 'pages/MainPage/index' // 这个是发送完服务通知用户点击消息后跳转的页面
    })
    console.log("Sending message with event data:", event);

    console.log("Message sent successfully:", result);
    return { ok: true, result }
  } catch (err) {
    console.log("Error while sending message:", err);
    return {
      ok: false,
      code: 'SEND_FAILED',
      message: err.message,
    }
  }
}
