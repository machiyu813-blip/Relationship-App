function getWx() {
  if (typeof wx !== 'undefined') {
    return wx
  }
  return global.wx
}

function requireCloud() {
  const wxApi = getWx()
  if (!wxApi || !wxApi.cloud || typeof wxApi.cloud.callFunction !== 'function') {
    throw new Error('wx.cloud.callFunction is unavailable')
  }
  return wxApi.cloud
}

async function callCoupleApi(action, payload = {}) {
  const response = await requireCloud().callFunction({
    name: 'coupleApiV2',
    data: { action, payload },
  })
  return response.result
}

const getTodayHub = () => callCoupleApi('getTodayHub')
const createTask = (payload) => callCoupleApi('createTask', payload)
const repairTaskAssignment = (payload) => callCoupleApi('repairTaskAssignment', payload)
const submitTask = (payload) => callCoupleApi('submitTask', payload)
const confirmTask = (payload) => callCoupleApi('confirmTask', payload)
const cancelTask = (payload) => callCoupleApi('cancelTask', payload)
const createBonusEntry = (payload) => callCoupleApi('createBonusEntry', payload)
const listRewards = (payload) => callCoupleApi('listRewards', payload)
const createRewardOrder = (payload) => callCoupleApi('createRewardOrder', payload)
const acceptRewardOrder = (payload) => callCoupleApi('acceptRewardOrder', payload)
const completeRewardOrder = (payload) => callCoupleApi('completeRewardOrder', payload)
const cancelRewardOrder = (payload) => callCoupleApi('cancelRewardOrder', payload)
const getRewardOrderDetail = (payload) => callCoupleApi('getRewardOrderDetail', payload)
const unableToArrangeRewardOrder = (payload) => callCoupleApi('unableToArrangeRewardOrder', payload)
const getPointHistory = (payload) => callCoupleApi('getPointHistory', payload)
const getCoupleProfile = () => callCoupleApi('getCoupleProfile')
const listFavoriteOrders = (payload) => callCoupleApi('listFavoriteOrders', payload)
const saveFavoriteOrder = (payload) => callCoupleApi('saveFavoriteOrder', payload)
const deleteFavoriteOrder = (payload) => callCoupleApi('deleteFavoriteOrder', payload)
const getLastRewardOrder = (payload) => callCoupleApi('getLastRewardOrder', payload)
const markRewardOrderRead = (payload) => callCoupleApi('markRewardOrderRead', payload)

module.exports = {
  callCoupleApi,
  getTodayHub,
  createTask,
  repairTaskAssignment,
  submitTask,
  confirmTask,
  cancelTask,
  createBonusEntry,
  listRewards,
  createRewardOrder,
  acceptRewardOrder,
  completeRewardOrder,
  cancelRewardOrder,
  getRewardOrderDetail,
  unableToArrangeRewardOrder,
  getPointHistory,
  getCoupleProfile,
  listFavoriteOrders,
  saveFavoriteOrder,
  deleteFavoriteOrder,
  getLastRewardOrder,
  markRewardOrderRead,
}
