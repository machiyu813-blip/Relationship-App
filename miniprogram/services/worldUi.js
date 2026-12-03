const { callCoupleApi } = require('./coupleApi')

async function ensureIdentity() {
  const app = getApp()
  try {
    const result = await callCoupleApi('getCurrentPartner')
    const data = result && result.ok && result.data
    if (!data || !data.bound || !data.partner || !['me', 'ta'].includes(data.partner.role)) {
      const error = new Error('这是只属于我们两个人的小屋')
      error.code = 'UNBOUND_PARTNER'
      throw error
    }
    Object.assign(app.globalData, {
      currentPartner: data.partner, currentOpenId: data.openId || '', isBoundPartner: true,
    })
    return data.partner
  } catch (error) {
    Object.assign(app.globalData, { currentPartner: null, currentOpenId: '', isBoundPartner: false })
    throw error
  }
}

// The load callback can use isCurrent() before applying an asynchronous response.
function createVisibleSync(page, load, options = {}) {
  const intervalMs = Math.max(1000, Number(options.intervalMs) || 10000)
  let visible = false
  let generation = 0
  let timer = null
  let pending = null
  let needsFresh = false

  function clearTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function refresh() {
    if (!visible) return Promise.resolve()
    clearTimer()
    if (pending) {
      needsFresh = true
      generation += 1
      return pending.then(() => pending)
    }
    const version = generation
    const context = { isCurrent: () => visible && version === generation }
    // Invoke immediately so start + refresh cannot launch overlapping loads.
    let operation
    try { operation = load.call(page, context) } catch (error) { operation = Promise.reject(error) }
    pending = Promise.resolve(operation).catch((error) => {
      if (context.isCurrent() && options.onError) options.onError(error)
    }).finally(() => {
      pending = null
      if (!visible) return
      if (needsFresh || version !== generation) {
        needsFresh = false
        refresh()
      } else {
        timer = setTimeout(refresh, intervalMs)
      }
    })
    return pending
  }

  return {
    start() {
      if (visible) return refresh()
      visible = true
      generation += 1
      needsFresh = Boolean(pending)
      return refresh()
    },
    stop() { visible = false; generation += 1; needsFresh = false; clearTimer() },
    refresh,
  }
}

module.exports = { ensureIdentity, createVisibleSync }
