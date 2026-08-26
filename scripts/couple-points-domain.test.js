const assert = require('node:assert/strict')
const test = require('node:test')

const { coupleProfile } = require('../miniprogram/config/coupleProfile')
const { TASK_STATUS, REWARD_ORDER_STATUS, labels } = require('../miniprogram/domain/status')

test('couple profile is intentionally two-person only with private nicknames', () => {
  assert.equal(coupleProfile.partners.length, 2)
  assert.deepEqual(coupleProfile.partners.map((partner) => partner.role), ['me', 'ta'])
  assert.deepEqual(coupleProfile.partners.map((partner) => partner.name), ['小马', '鸭鸭'])
})

test('partner preferences prioritize known favorites and avoid disliked foods', () => {
  assert.ok(coupleProfile.preferences.ta.likes.includes('巧克力'))
  assert.ok(coupleProfile.preferences.ta.likes.includes('蒜蓉小龙虾'))
  assert.ok(coupleProfile.preferences.ta.dislikes.includes('香菜'))
  assert.ok(coupleProfile.preferences.ta.dislikes.includes('折耳根'))
})

test('duck avoid list separates confirmed avoids from broad ordering notes', () => {
  assert.ok(coupleProfile.duckAvoidList)
  assert.ok(coupleProfile.duckAvoidList.confirmedAvoids.includes('香菜'))
  assert.ok(coupleProfile.duckAvoidList.confirmedAvoids.includes('折耳根'))
  assert.ok(coupleProfile.duckAvoidList.confirmedAvoids.includes('鸭脖'))
  assert.ok(coupleProfile.duckAvoidList.avoidNotes.some((note) => note.includes('水果')))
  assert.ok(coupleProfile.duckAvoidList.avoidNotes.some((note) => note.includes('泛类')))
})

test('reward categories are short scenario labels with favorite aggregation', () => {
  const categoryNames = coupleProfile.rewardCategories.map((category) => category.name)
  assert.deepEqual(categoryNames, ['偏爱', '甜品', '饮品', '正餐', '夜宵', '零食', '水果', '经期', '不适', '礼物'])
  assert.equal(categoryNames.includes('她爱吃的'), false)
  assert.equal(categoryNames.includes('随便哄哄'), false)
})

test('reward library contains concrete seed items and excludes special-date exchanges', () => {
  const rewardNames = coupleProfile.rewards.map((reward) => reward.name)
  for (const name of ['蛋挞', '泡芙', '珍珠奶茶', '炸酱面', '蒜蓉小龙虾', '薯片', '草莓', '一束花']) {
    assert.ok(rewardNames.includes(name), `${name} should exist`)
  }
  assert.equal(rewardNames.includes('纪念日惊喜'), false)
  assert.ok(coupleProfile.rewards.length >= 150)
})

test('reward library excludes confirmed duck avoid items while keeping safe favorites', () => {
  const rewardNames = coupleProfile.rewards.map((reward) => reward.name)
  assert.equal(rewardNames.includes('鸭脖'), false)
  assert.equal(rewardNames.includes('鸭脖零食'), false)
  assert.equal(rewardNames.some((name) => name.includes('鸭爪')), false)
  assert.equal(rewardNames.some((name) => name.includes('鸭翅')), false)
  assert.ok(rewardNames.includes('蒜蓉小龙虾'))
})

test('period and discomfort care items do not spend points', () => {
  const careRewards = coupleProfile.rewards.filter((reward) => ['period', 'unwell'].includes(reward.category))
  assert.ok(careRewards.length >= 30)
  assert.ok(careRewards.every((reward) => reward.orderKind === 'care'))
  assert.ok(careRewards.every((reward) => !Object.prototype.hasOwnProperty.call(reward, 'points')))
  assert.ok(careRewards.every((reward) => typeof reward.careHint === 'string' && reward.careHint.length > 0))
})

test('favorite rewards are aggregated by the duck favorite tag', () => {
  const favoriteRewards = coupleProfile.rewards.filter((reward) => reward.tags.includes('鸭鸭爱吃'))
  const favoriteNames = favoriteRewards.map((reward) => reward.name)
  assert.ok(favoriteNames.includes('巧克力'))
  assert.ok(favoriteNames.includes('蒜蓉小龙虾'))
  assert.ok(favoriteNames.includes('宜宾燃面'))
})

test('status labels use product language rather than implementation language', () => {
  assert.equal(TASK_STATUS.SUBMITTED, 'submitted')
  assert.equal(REWARD_ORDER_STATUS.PENDING, 'pending')
  assert.equal(labels.rewardReservedPoints, '待兑现')
  assert.equal(labels.bonusEntry, '今天夸夸 TA')
  assert.equal(labels.ourPoints, '我们的积分')
})
