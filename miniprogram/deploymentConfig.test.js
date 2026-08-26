const assert = require('node:assert/strict')
const test = require('node:test')

const { deploymentConfig, getDeploymentState } = require('./deploymentConfig')

test('keeps identity and notifications disabled before owner configuration', () => {
  const state = getDeploymentState(deploymentConfig)

  assert.equal(state.identityConfigured, false)
  assert.equal(state.notificationsConfigured, false)
  assert.deepEqual(state.missing, ['userA.openId', 'userB.openId', 'notification.templateId'])
})

test('enables identity only when both users have distinct OpenIDs', () => {
  const config = {
    userA: { name: '甲', openId: 'openid-a' },
    userB: { name: '乙', openId: 'openid-b' },
    notification: { enabled: false, templateId: '' },
  }

  assert.equal(getDeploymentState(config).identityConfigured, true)

  config.userB.openId = 'openid-a'
  assert.equal(getDeploymentState(config).identityConfigured, false)
})

test('enables notifications only with an explicit switch and template ID', () => {
  const config = {
    userA: { name: '甲', openId: 'openid-a' },
    userB: { name: '乙', openId: 'openid-b' },
    notification: { enabled: true, templateId: 'template-from-owner-account' },
  }

  assert.equal(getDeploymentState(config).notificationsConfigured, true)

  config.notification.enabled = false
  assert.equal(getDeploymentState(config).notificationsConfigured, false)
})

