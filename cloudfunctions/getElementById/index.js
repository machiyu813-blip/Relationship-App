const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const partners = ['EXAMPLE_OPENID_ME', 'EXAMPLE_OPENID_TA']
const allowed = ["MarketList","MissionList","StorageList"]
const denied = () => ({ ok: false, error: { code: 'LEGACY_FORBIDDEN', message: '请使用新版小程序' } })
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 128
const itemFields = { _id: true, _openid: true, date: true, credit: true, title: true, desc: true, available: true, star: true }

exports.main = async (event = {}) => {
  const caller = cloud.getWXContext().OPENID
  if (!partners.includes(caller) || !allowed.includes(event.list)) return denied()
  const db = cloud.database()
  if (!validId(event._id)) return denied()
  const owner = event.list === 'StorageList' ? caller : db.command.in(partners)
  return db.collection(event.list).where({ _id: event._id, _openid: owner }).field(itemFields).get()
}
