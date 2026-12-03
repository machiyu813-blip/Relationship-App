const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const partners = ['EXAMPLE_OPENID_ME', 'EXAMPLE_OPENID_TA']
const allowed = ["MarketList","MissionList"]
const denied = () => ({ ok: false, error: { code: 'LEGACY_FORBIDDEN', message: '请使用新版小程序' } })
const itemFields = { _id: true, _openid: true, date: true, credit: true, title: true, desc: true, available: true, star: true }

exports.main = async (event = {}) => {
  const caller = cloud.getWXContext().OPENID
  if (!partners.includes(caller) || !allowed.includes(event.list)) return denied()
  const db = cloud.database()
  return db.collection(event.list).where({ _openid: db.command.in(partners) }).field(itemFields).get()
}
