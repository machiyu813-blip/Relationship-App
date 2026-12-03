const api = require('./coupleApi')

function createCoupleDataStore(fetchers = api, options = {}) {
  const refreshWindowMs = Number(options.refreshWindowMs) || 30000
  const entries = Object.create(null)
  const pending = Object.create(null)
  const identity = options.identity || (() => {
    if (typeof getApp !== 'function') return ''
    const app = getApp()
    return (app.globalData && app.globalData.currentOpenId) || ''
  })
  let activeIdentity = identity()
  let epoch = 0

  function resetIdentity() {
    const current = identity()
    if (current !== activeIdentity) {
      activeIdentity = current
      epoch += 1
      Object.keys(entries).forEach((key) => delete entries[key])
      Object.keys(pending).forEach((key) => delete pending[key])
    }
  }

  function isFresh(entry) {
    return entry && Date.now() - entry.updatedAt < refreshWindowMs
  }

  async function read(key, load, force) {
    resetIdentity()
    const version = epoch
    const entry = entries[key]
    if (!force && isFresh(entry)) return entry.value
    if (pending[key]) return pending[key]

    const request = Promise.resolve(load()).then((value) => {
      // A write can invalidate this request while its network response is still pending.
      if (version === epoch && pending[key] === request && value && value.ok === true) entries[key] = { value, updatedAt: Date.now() }
      return value
    }).finally(() => {
      if (version === epoch && pending[key] === request) delete pending[key]
    })
    pending[key] = request
    return request
  }

  return {
    peek(key) {
      resetIdentity()
      return entries[key] ? entries[key].value : null
    },
    getTodayHub(options = {}) {
      return read('todayHub', () => fetchers.getTodayHub(), options.force)
    },
    getCoupleProfile(options = {}) {
      return read('coupleProfile', () => fetchers.getCoupleProfile(), options.force)
    },
    getPointHistory(payload = {}, options = {}) {
      const key = `pointHistory:${Number(payload.limit) || 5}`
      return read(key, () => fetchers.getPointHistory(payload), options.force)
    },
    invalidate(keys) {
      resetIdentity()
      for (const key of keys || []) {
        if (key === 'pointHistory') {
          for (const cacheKey of new Set([...Object.keys(entries), ...Object.keys(pending)])) {
            if (cacheKey.indexOf('pointHistory:') === 0) {
              delete entries[cacheKey]
              delete pending[cacheKey]
            }
          }
          continue
        }
        delete entries[key]
        delete pending[key]
      }
    },
  }
}

module.exports = {
  createCoupleDataStore,
  coupleDataStore: createCoupleDataStore(),
}
