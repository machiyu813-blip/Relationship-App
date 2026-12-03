const assert = require('node:assert/strict')
const test = require('node:test')

const {
  resolvePerformerRole,
  buildTaskParticipantLabels,
  buildPerformerChoices,
} = require('../miniprogram/services/taskAssignment')

test('鸭鸭选择对方完成时，任务应指派给小马', () => {
  assert.equal(resolvePerformerRole('partner', { role: 'ta' }), 'me')
})

test('小马选择对方完成时，任务应指派给鸭鸭', () => {
  assert.equal(resolvePerformerRole('partner', { role: 'me' }), 'ta')
})

test('任务参与者标签使用具体姓名', () => {
  const labels = buildTaskParticipantLabels({ performerRole: 'me', confirmerRole: 'ta' }, [
    { role: 'me', name: '小马' },
    { role: 'ta', name: '鸭鸭' },
  ])

  assert.deepEqual(labels, { performerName: '小马', confirmerName: '鸭鸭' })
})

test('发布页为当前登录人显示两位完成者的具体名字', () => {
  assert.deepEqual(buildPerformerChoices({ role: 'ta' }, [
    { role: 'me', name: '小马' },
    { role: 'ta', name: '鸭鸭' },
  ]), [
    { key: 'self', role: 'ta', label: '鸭鸭来完成' },
    { key: 'partner', role: 'me', label: '小马来完成' },
  ])
})
