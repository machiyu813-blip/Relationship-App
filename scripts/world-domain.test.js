const test = require('node:test')
const assert = require('node:assert/strict')
const { detail } = require('../cloudfunctions/coupleWorld/domain')
test('timed letter uses server time and redacts body and media', () => {
  const row = {
    id: 'x',
    type: 'letter',
    status: 'sent',
    kind: 'timed',
    authorRole: 'me',
    unlockAt: 100,
    text: 'secret',
    mediaId: 'private',
    readBy: [],
    replies: [],
  }
  const locked = detail(row, 'ta', 99)
  assert.equal(locked.locked, true)
  assert.doesNotMatch(JSON.stringify(locked), /secret|private/)
  assert.equal(detail(row, 'ta', 100).text, 'secret')
})
