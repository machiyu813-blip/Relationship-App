const fs = require('node:fs')
const path = require('node:path')

const requiredTabLabels = ['小屋', '一起', '菜单', '我们']
const requiredPages = ['pages/Entry/index', 'pages/Today/index', 'pages/Tasks/index', 'pages/Together/index', 'pages/Rewards/index', 'pages/Us/index', 'pages/Compose/index', 'pages/ActivityDetail/index', 'pages/Memories/index', 'pages/ReminderSettings/index']
const bannedPrimaryLabels = [
  '商城',
  '仓库',
  '积分榜',
  '随便哄哄',
  '鍟嗗煄',
  '浠撳簱',
  '绉垎姒',
  '闅忎究鍝勫搫',
]

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function validateRedesign(rootDir = process.cwd()) {
  const errors = []
  const appJsonPath = path.join(rootDir, 'miniprogram', 'app.json')

  if (!fs.existsSync(appJsonPath)) {
    errors.push('missing miniprogram/app.json')
    return { errors }
  }

  const appJson = readJson(appJsonPath)
  const tabs = appJson.tabBar && Array.isArray(appJson.tabBar.list) ? appJson.tabBar.list : []
  const labels = tabs.map((tab) => tab.text)

  for (const label of requiredTabLabels) {
    if (!labels.includes(label)) errors.push(`missing tab label: ${label}`)
  }
  if (tabs.some((tab) => tab.pagePath === 'pages/Tasks/index')) errors.push('Tasks must remain a reachable subpage, not a tab')

  for (const banned of bannedPrimaryLabels) {
    if (labels.includes(banned)) errors.push(`banned primary navigation label remains: ${banned}`)
  }

  const pages = Array.isArray(appJson.pages) ? appJson.pages : []
  for (const page of requiredPages) {
    if (!pages.includes(page)) errors.push(`missing page: ${page}`)
  }

  if (!fs.existsSync(path.join(rootDir, 'cloudfunctions', 'coupleApi', 'package.json'))) {
    errors.push('missing cloudfunctions/coupleApi/package.json')
  }

  return { errors }
}

if (require.main === module) {
  const result = validateRedesign(process.argv[2] || process.cwd())
  if (result.errors.length > 0) {
    console.error('Couple Points redesign validation failed:')
    for (const error of result.errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.log('Couple Points redesign validation passed.')
  }
}

module.exports = { validateRedesign }
