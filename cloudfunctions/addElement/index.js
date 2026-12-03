const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const partners = ['EXAMPLE_OPENID_ME', 'EXAMPLE_OPENID_TA']
const allowed = ["MissionList","MarketList"]
const denied = () => ({ ok: false, error: { code: 'LEGACY_FORBIDDEN', message: '请使用新版小程序' } })

exports.main = async (event = {}) => {
  const caller = cloud.getWXContext().OPENID
  if (!partners.includes(caller) || !allowed.includes(event.list)) return denied()
  const db = cloud.database()
  if (typeof event.title !== 'string' || !event.title.trim() || event.title.length > 200 ||
      typeof event.desc !== 'string' || event.desc.length > 2000 ||
      !['number','string'].includes(typeof event.credit) || !String(event.credit).trim()) return denied()
  const credit = Number(event.credit)
  if (!Number.isSafeInteger(credit) || credit <= 0) return denied()
  return db.collection(event.list).add({ data: { _openid: caller, date: db.serverDate(), credit,
    title: event.title.trim(), desc: event.desc, available: true, star: false } })
}
