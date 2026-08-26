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
    name: 'coupleApi',
    data: { action, payload },
  })
  return response.result
}

const getTodayHub = () => callCoupleApi('getTodayHub')
const createTask = (payload) => callCoupleApi('createTask', payload)
const submitTask = (payload) => callCoupleApi('submitTask', payload)
const confirmTask = (payload) => callCoupleApi('confirmTask', payload)
const cancelTask = (payload) => callCoupleApi('cancelTask', payload)
const createBonusEntry = (payload) => callCoupleApi('createBonusEntry', payload)
const listRewards = (payload) => callCoupleApi('listRewards', payload)
const createRewardOrder = (payload) => callCoupleApi('createRewardOrder', payload)
const acceptRewardOrder = (payload) => callCoupleApi('acceptRewardOrder', payload)
const completeRewardOrder = (payload) => callCoupleApi('completeRewardOrder', payload)
const cancelRewardOrder = (payload) => callCoupleApi('cancelRewardOrder', payload)
const getPointHistory = (payload) => callCoupleApi('getPointHistory', payload)
const getCoupleProfile = () => callCoupleApi('getCoupleProfile')

module.exports = {
  callCoupleApi,
  getTodayHub,
  createTask,
  submitTask,
  confirmTask,
  cancelTask,
  createBonusEntry,
  listRewards,
  createRewardOrder,
  acceptRewardOrder,
  completeRewardOrder,
  cancelRewardOrder,
  getPointHistory,
  getCoupleProfile,
}
