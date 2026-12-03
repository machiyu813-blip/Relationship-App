const { callCoupleApi } = require('./coupleApi')

async function praiseRequest(action, payload) {
  const result = await callCoupleApi(action, payload)
  if (!result || !result.ok) throw Error(result?.error?.message || '暂时没能读到记录，请再试一次')
  return result.data
}

function formatPraise(entry) {
  const time = entry.createdAt == null ? NaN : Number(entry.createdAt)
  let dateText = '日期未记录', month = '以前留下的话'
  if (Number.isFinite(time)) {
    const date = new Date(time + 8 * 3600000)
    const pad = value => String(value).padStart(2, '0')
    month = `${date.getUTCFullYear()} 年 ${date.getUTCMonth() + 1} 月`
    dateText = `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())} · ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
  }
  return { ...entry, dateText, month, pointsText: entry.points == null ? '' : `${entry.points > 0 ? '+' : ''}${entry.points} 分` }
}

module.exports = { praiseRequest, formatPraise }
