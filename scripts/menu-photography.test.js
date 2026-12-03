const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { coupleProfile } = require('../cloudfunctions/coupleApi/coupleProfile')
const names = require('../miniprogram/data/menuPhotoNames')
const { getMenuPhoto } = require('../miniprogram/services/menuPhotography')

test('menu photographs cover each configured food and keep repeated dishes consistent', () => {
  const byName = new Map()
  const rewards = new Map(coupleProfile.rewards.map(reward => [reward.key, reward]))
  for (const [key, name] of Object.entries(names)) {
    assert.equal(rewards.get(key)?.name, name, key)
    const photo = getMenuPhoto(key)
    assert.ok(photo, key)
    assert.ok(fs.existsSync(path.join(__dirname, '../miniprogram', photo.src)), photo.src)
    if (byName.has(name)) assert.deepEqual(photo, byName.get(name), name)
    byName.set(name, photo)
  }
  assert.deepEqual(getMenuPhoto('drink-hot-milk'), getMenuPhoto('period-hot-milk'))
  assert.notDeepEqual(getMenuPhoto('dessert-cookie'), getMenuPhoto('dessert-chocolate'))
  assert.equal(getMenuPhoto('gift-flowers'), null)
  assert.equal(getMenuPhoto('unknown-reward'), null)
})
