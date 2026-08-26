const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const { validateRedesign } = require('./validate-couple-points-redesign')

function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'couple-points-redesign-'))
  fs.mkdirSync(path.join(root, 'miniprogram'), { recursive: true })
  fs.mkdirSync(path.join(root, 'cloudfunctions', 'coupleApi'), { recursive: true })
  fs.writeFileSync(path.join(root, 'miniprogram', 'app.json'), JSON.stringify({
    pages: ['pages/Entry/index', 'pages/Today/index', 'pages/Tasks/index', 'pages/Rewards/index', 'pages/Us/index'],
    tabBar: {
      list: [
        { pagePath: 'pages/Today/index', text: '今日' },
        { pagePath: 'pages/Tasks/index', text: '任务' },
        { pagePath: 'pages/Rewards/index', text: '奖励' },
        { pagePath: 'pages/Us/index', text: '我们' },
      ],
    },
  }))
  fs.writeFileSync(path.join(root, 'cloudfunctions', 'coupleApi', 'package.json'), '{}')
  return root
}

test('accepts redesigned navigation and coupleApi cloud function', () => {
  const root = createFixture()
  const result = validateRedesign(root)
  assert.deepEqual(result.errors, [])
})

test('rejects old market and storage tab labels', () => {
  const root = createFixture()
  fs.writeFileSync(path.join(root, 'miniprogram', 'app.json'), JSON.stringify({
    pages: ['pages/MainPage/index'],
    tabBar: {
      list: [
        { pagePath: 'pages/Market/index', text: '商城' },
        { pagePath: 'pages/Account/index', text: '仓库' },
      ],
    },
  }))

  const result = validateRedesign(root)

  assert.ok(result.errors.some((error) => error.includes('商城')))
  assert.ok(result.errors.some((error) => error.includes('仓库')))
})
