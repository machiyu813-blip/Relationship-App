const test = require('node:test')
const assert = require('node:assert/strict')
const { coupleProfile } = require('../cloudfunctions/coupleApi/coupleProfile')
const world = require('../cloudfunctions/coupleWorld/partners.json')
const notifications = require('../cloudfunctions/information/partners')
const { _private: api } = require('../cloudfunctions/coupleApi')

test('the partner-confirmed WeChat identity is consistent across private services', () => {
  const confirmedId = 'EXAMPLE_OPENID_TA'
  for (const partners of [coupleProfile.partners, world, notifications]) {
    assert.equal(partners.find(partner => partner.role === 'ta').openId, confirmedId)
    assert.equal(new Set(partners.map(partner => partner.openId)).size, 2)
  }
  assert.equal(api.getPartnerByOpenId(confirmedId).role, 'ta')
  const differentId = confirmedId.slice(0, 3) + 'I' + confirmedId.slice(4)
  assert.equal(api.getPartnerByOpenId(differentId), null)
})
