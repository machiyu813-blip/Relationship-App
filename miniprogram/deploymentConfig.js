const deploymentConfig = {
  userA: {
    name: '用户A',
    openId: '',
  },
  userB: {
    name: '用户B',
    openId: '',
  },
  notification: {
    enabled: false,
    templateId: '',
  },
}

function getDeploymentState(config) {
  const missing = []
  const userAOpenId = config.userA.openId.trim()
  const userBOpenId = config.userB.openId.trim()
  const templateId = config.notification.templateId.trim()

  if (!userAOpenId) missing.push('userA.openId')
  if (!userBOpenId) missing.push('userB.openId')
  if (!templateId) missing.push('notification.templateId')

  return {
    identityConfigured: Boolean(userAOpenId && userBOpenId && userAOpenId !== userBOpenId),
    notificationsConfigured: Boolean(config.notification.enabled && templateId),
    missing,
  }
}

module.exports = {
  deploymentConfig,
  getDeploymentState,
}

