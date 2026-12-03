function readConfig(env = process.env) {
  let templates = {}
  try { templates = JSON.parse(env.COUPLE_NOTIFICATION_TEMPLATES || '{}') } catch (error) { /* Invalid configuration stays disabled. */ }
  const enabledAt = Date.parse(env.COUPLE_NOTIFICATIONS_ENABLED_AT || '')
  return {
    enabled: env.COUPLE_NOTIFICATIONS_ENABLED === 'true' && Number.isFinite(enabledAt),
    enabledAt,
    templates,
    maxAgeMs: 24 * 60 * 60 * 1000,
    miniprogramState: ['developer', 'trial', 'formal'].includes(env.COUPLE_NOTIFICATION_STATE) ? env.COUPLE_NOTIFICATION_STATE : 'trial',
  }
}
module.exports = { readConfig }
