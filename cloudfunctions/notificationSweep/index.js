async function sweep(cloud, env = process.env) {
  const context = cloud.getWXContext()
  if (context.OPENID || context.FROM_OPENID) return {ok:false}
  const key = env.COUPLE_NOTIFICATION_DISPATCH_KEY
  if (env.COUPLE_NOTIFICATIONS_ENABLED !== 'true' || !key || key.length < 32) return {ok:true,disabled:true}
  const reply = await cloud.callFunction({name:'coupleNoticeV2',data:{action:'dispatch',payload:{key}}})
  return reply.result
}
exports.sweep = sweep
exports.main = async () => {
  const cloud = require('wx-server-sdk')
  cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
  return sweep(cloud)
}
