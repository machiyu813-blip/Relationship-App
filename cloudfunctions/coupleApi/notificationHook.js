const orderWrites = new Set(['createRewardOrder', 'acceptRewardOrder', 'completeRewardOrder', 'cancelRewardOrder', 'unableToArrangeRewardOrder'])

async function notifyCommittedOrder(cloud, event, result, env = process.env) {
  if (!event || !orderWrites.has(event.action) || !result || !result.ok || !result.data || !result.data.orderId) return
  const key = env.COUPLE_NOTIFICATION_DISPATCH_KEY
  if (env.COUPLE_NOTIFICATIONS_ENABLED !== 'true' || typeof key !== 'string' || key.length < 32 || !cloud || !cloud.callFunction) return
  let timer
  try {
    await Promise.race([
      cloud.callFunction({ name: 'coupleNoticeV2', data: { action: 'dispatch', payload: { key, orderId: result.data.orderId } } }),
      new Promise(resolve=>{timer=setTimeout(resolve,1000)})
    ])
  } catch (error) {
    // The event is already durable. A later trusted sweep can pick it up.
    // Never expose the key or turn a committed order into a failed submission.
  } finally {clearTimeout(timer)}
}

module.exports = { notifyCommittedOrder }
