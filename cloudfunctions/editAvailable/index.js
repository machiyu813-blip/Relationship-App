const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const partners = ['EXAMPLE_OPENID_ME', 'EXAMPLE_OPENID_TA']
const allowed = ['StorageList', 'MarketList', 'MissionList']
const denied = () => ({ ok: false, error: { code: 'LEGACY_FORBIDDEN', message: '请使用新版小程序' } })
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 128

exports.main = async (event = {}) => {
  const caller = cloud.getWXContext().OPENID
  if (!partners.includes(caller) || !allowed.includes(event.list)) return denied()
  const db = cloud.database()
  if (!validId(event._id) || event.value !== false) return denied()
  if (event.list === 'StorageList') {
    return db.collection(event.list).where({ _id: event._id, _openid: caller, available: true }).update({ data: { available: false } })
  }
  // Both original flows identify the item only on this call. Settle its
  // other effects here instead of trusting the separate client-supplied delta.
  const partner = partners.find(id => id !== caller)
  const purchase = event.list === 'MarketList'
  const beneficiary = purchase ? caller : partner
  const accounts = await db.collection('UserList').where({ _openid: beneficiary }).limit(2).get()
  if (accounts.data.length !== 1) return denied()
  const tx = await db.startTransaction()
  try {
    const itemRef = tx.collection(event.list).doc(event._id)
    const { data: item } = await itemRef.get()
    if (!item || item._openid !== partner || typeof item.available !== 'boolean') {
      await tx.rollback()
      return denied()
    }
    if (!item.available) {
      await tx.rollback()
      return { stats: { updated: 0 } }
    }
    const accountRef = tx.collection('UserList').doc(accounts.data[0]._id)
    const { data: account } = await accountRef.get()
    if (!account || account._openid !== beneficiary || !Number.isFinite(account.credit) ||
        !Number.isFinite(item.credit) || item.credit < 0 || (purchase && account.credit < item.credit)) {
      await tx.rollback()
      return denied()
    }
    await itemRef.update({ data: { available: false } })
    await accountRef.update({ data: { credit: db.command.inc(purchase ? -item.credit : item.credit) } })
    if (purchase) {
      await tx.collection('StorageList').add({ data: { _openid: caller, title: item.title, desc: item.desc || '',
        credit: item.credit, available: true, star: false, date: db.serverDate() } })
    }
    await tx.commit()
    return { stats: { updated: 1 } }
  } catch (error) {
    await tx.rollback().catch(() => {})
    throw error
  }
}
