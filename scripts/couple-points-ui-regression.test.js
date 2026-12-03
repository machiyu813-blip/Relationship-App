const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const root = path.resolve(__dirname, '..')

function readProjectFile(filePath) {
  return fs.readFileSync(path.join(root, filePath), 'utf8')
}

function readRewardImageMap() {
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')
  const match = js.match(/const visualImageByRewardKey = (\{[\s\S]*?\})\r?\n\r?\nconst categoryTone/)

  assert.ok(match, 'the complete reward image map should be declared before category tones')
  return Function(`return (${match[1]})`)()
}

test('reward browser avoids native button sizing in dense grid controls', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')

  assert.equal(/<button[^>]*class="[^"]*category-item/.test(wxml), false)
  assert.equal(/<button[^>]*class="[^"]*filter-chip/.test(wxml), false)
  assert.equal(/<button[^>]*class="[^"]*want-button/.test(wxml), false)
})

test('reward page keeps ordering fields and full-width card actions in the photography layout', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.ok(wxml.includes('鸭鸭的小菜单'))
  assert.ok(wxml.includes('想吃的、想喝的、想被照顾的，都可以慢慢挑。'))
  assert.ok(wxml.includes('class="menu-shell" id="menu-catalog"'))
  assert.ok(wxml.includes('class="menu-note-sheet"'))
  assert.ok(wxml.includes('wx:if="{{orderingReward.showDrinkFields}}"'))
  assert.ok(wxml.includes('wx:if="{{orderingReward.showMealFields}}"'))
  assert.ok(wxml.includes('wx:if="{{orderingReward.isCare}}"'))

  assert.match(wxss, /\.reward-grid\s*{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s)
  assert.match(wxss, /\.reward-card\s*{[^}]*overflow:\s*hidden/s)
  assert.match(wxss, /\.want-button\s*{[^}]*margin-top:\s*auto/s)
  assert.equal(/\.want-button\s*{[^}]*position:\s*absolute/s.test(wxss), false)

  assert.ok(js.includes('showDrinkFields'))
  assert.ok(js.includes('showMealFields'))
  assert.ok(js.includes('submitText'))
})

test('reward page retains its couple header around the new food photography', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')

  assert.ok(wxml.includes('src="/images/rewards-menu-hero-horse-duck.jpg"'))
  assert.ok(wxml.includes('class="reward-menu-hero"'))
  assert.ok(wxml.includes('reward-card-action'))
  assert.ok(wxss.includes('.reward-menu-hero'))
  assert.ok(wxss.includes('.hero-art'))
  assert.ok(wxss.includes('.reward-card-action'))
  assert.equal(wxss.includes('#f77b9f'), false)
})

test('reward cards show square photography with retained nonfood illustrations', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.ok(wxml.includes('class="reward-illustration {{item.visualClass}}"'))
  assert.ok(wxml.includes('src="{{item.photo.src}}"'))
  assert.match(wxss, /\.reward-photo-frame\s*{[^}]*padding-bottom:\s*100%[^}]*overflow:\s*hidden/s)
  assert.ok(wxml.includes('class="reward-info"'))
  assert.ok(wxss.includes('.reward-illustration'))
  assert.ok(wxss.includes('.reward-info'))
  assert.equal(wxss.includes('grid-template-columns: 96rpx minmax(0, 1fr)'), false)
  assert.match(wxss, /\.reward-card\s*{[^}]*display:\s*flex[^}]*flex-direction:\s*column/s)
  assert.ok(js.includes('visualClassByRewardKey'))
  assert.ok(js.includes('getRewardVisualClass'))
  assert.ok(wxss.includes('.visual-milk-tea'))
  assert.ok(wxss.includes('.visual-crayfish'))
  assert.ok(wxss.includes('.visual-ran-noodle'))
})

test('reward cards and repeat orders use the common photograph lookup', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')
  const imageNames = [
    'reward-dessert-egg-tart.jpg',
    'reward-drink-milk-tea.jpg',
    'reward-night-bbq.jpg',
    'reward-gift-flowers.jpg',
  ]

  assert.ok(wxml.includes('src="{{lastOrder.photo.src}}"'))
  assert.ok(wxml.includes('src="{{orderingReward.photo.src}}"'))
  assert.ok(wxml.includes('class="reward-image"'))
  assert.ok(wxml.includes('wx:if="{{item.visualImage}}"'))
  assert.equal(wxml.includes('wx:elif="{{item.visualImage}}"'), false)
  assert.ok(js.includes('visualImageByRewardKey'))
  assert.ok(js.includes('photo: getMenuPhoto(reward.key)'))
  assert.ok(js.includes('photo: getMenuPhoto(order.rewardKey)'))
  for (const name of imageNames) {
    assert.equal(fs.existsSync(path.join(root, 'miniprogram/images', name)), true)
    assert.ok(js.includes(name))
  }
})

test('every reward retains an available fallback image', () => {
  const { coupleProfile } = require(path.join(root, 'cloudfunctions/coupleApi/coupleProfile'))
  const imageMap = readRewardImageMap()
  const rewardKeys = coupleProfile.rewards.map((item) => item.key)
  const files = new Set()

  assert.deepEqual(Object.keys(imageMap).sort(), rewardKeys.sort())
  for (const rewardKey of rewardKeys) {
    const imagePath = imageMap[rewardKey]
    assert.match(imagePath, /^\/images\/reward-[a-z0-9-]+\.jpg$/)
    assert.equal(fs.existsSync(path.join(root, 'miniprogram', imagePath)), true)
    files.add(imagePath)
  }

  assert.equal(files.size, rewardKeys.length, 'each reward must have its own illustration file')
  assert.notEqual(imageMap['drink-hot-milk'], imageMap['period-hot-milk'])
  assert.notEqual(imageMap['drink-red-date-tea'], imageMap['period-red-date-tea'])
})

test('corrected reward illustrations keep their dedicated direct image files', () => {
  const imageMap = readRewardImageMap()
  const correctedKeys = {
    'dessert-cookie': '/images/reward-dessert-cookie.jpg',
    'dessert-chocolate': '/images/reward-dessert-chocolate.jpg',
    'night-grilled-cold-noodle': '/images/reward-night-grilled-cold-noodle.jpg',
    'fruit-cherry': '/images/reward-fruit-cherry.jpg',
  }

  for (const [rewardKey, imagePath] of Object.entries(correctedKeys)) {
    assert.equal(imageMap[rewardKey], imagePath)
    assert.equal(fs.existsSync(path.join(root, 'miniprogram', imagePath)), true)
  }

  assert.notDeepEqual(
    fs.readFileSync(path.join(root, 'miniprogram/images/reward-dessert-cookie.jpg')),
    fs.readFileSync(path.join(root, 'miniprogram/images/reward-dessert-chocolate.jpg')),
  )
})

test('bonus publishing checks a structured cloud failure before showing success', () => {
  const js = readProjectFile('miniprogram/pages/Tasks/index.js')

  assert.match(js, /const result = await createBonusEntry\(/)
  assert.match(js, /if \(!result \|\| !result\.ok\)/)
  assert.match(js, /catch \(error\)/)
})

test('reward menu uses native full-page scrolling with reachable horizontal categories', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')

  assert.equal(wxml.includes('<scroll-view class="category-rail" scroll-y'), false)
  assert.ok(wxml.includes('<scroll-view class="category-rail" scroll-x'))
  assert.equal(wxml.includes('class="reward-scroll"'), false)
  assert.equal(wxml.includes('menuFrameHeight'), false)
  assert.equal(wxss.includes('height: 760rpx'), false)
  assert.ok(wxss.includes('position: sticky'))

  const filterRowIndex = wxml.indexOf('class="filter-row-wrap"')
  const rewardScrollIndex = wxml.indexOf('class="reward-grid"')
  assert.ok(filterRowIndex > -1)
  assert.ok(rewardScrollIndex > -1)
  assert.ok(filterRowIndex < rewardScrollIndex, 'filters appear before the scrollable page content')
  assert.equal(wxss.includes('.mascot-sticker'), false)
})

test('reward menu renders the pending drawer only when an active arrangement exists', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')

  assert.match(wxml, /<view class="pending-drawer[^>]*" wx:if="\{\{activePendingCount > 0\}\}">/)
  assert.equal(wxml.includes('UI-0827A'), false)
})

test('reward header uses the selected little-horse and duck watercolor asset instead of CSS mascot stickers', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const heroPath = path.join(root, 'miniprogram/images/rewards-menu-hero-horse-duck.jpg')

  assert.equal(fs.existsSync(heroPath), true)
  assert.ok(wxml.includes('class="hero-art"'))
  assert.ok(wxml.includes('class="hero-copy"'))
  assert.equal(wxml.includes('plush-bunny'), false)
  assert.equal(wxml.includes('bunny-ear'), false)
  assert.equal(wxss.includes('.plush-bunny'), false)
  assert.equal(wxss.includes('.bunny-ear'), false)
})

test('reward order note sheet includes selectable drink and meal preference chips', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.ok(wxml.includes('填写订单备注'))
  assert.ok(wxml.includes('饮品口味备注'))
  assert.ok(wxml.includes('正餐口味备注'))
  assert.ok(wxml.includes('preference-chip'))
  assert.ok(wxml.includes('bindtap="selectPreferenceChip"'))
  assert.ok(wxml.includes('wx:for="{{drinkPreferenceGroups}}"'))
  assert.ok(wxml.includes('wx:for="{{mealPreferenceGroups}}"'))
  assert.ok(wxss.includes('.note-option-card'))
  assert.ok(wxss.includes('.preference-chip'))
  assert.ok(js.includes('drinkPreferenceGroups'))
  assert.ok(js.includes('mealPreferenceGroups'))
  assert.ok(js.includes('selectPreferenceChip'))
  for (const text of ['正常甜', '七分甜', '半糖', '微糖', '无糖', '正常冰', '少冰', '去冰', '常温', '热']) {
    assert.ok(js.includes(text), `${text} chip should exist`)
  }
  for (const text of ['不辣', '微辣', '中辣', '重辣', '小份', '标准', '加大']) {
    assert.ok(js.includes(text), `${text} chip should exist`)
  }
})

test('pending arrangements use a bottom drawer that does not consume or cover the reward scroll frame', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.ok(wxml.includes('class="pending-drawer'))
  assert.ok(wxml.includes('bindtap="togglePendingDrawer"'))
  assert.ok(wxml.includes('wx:if="{{pendingDrawerOpen}}"'))
  assert.equal(wxml.includes('<view class="section-title">待安排</view>'), false)
  assert.match(wxss, /\.pending-drawer\s*{[^}]*position:\s*fixed/s)
  assert.ok(wxml.includes('wx:if="{{activePendingCount > 0}}"'))
  assert.ok(js.includes('pendingDrawerOpen'))
  assert.ok(js.includes('activePendingCount'))
})

test('reward note defaults carry duck avoid reminders without showing a warning panel', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.equal(wxml.includes('忌口警示'), false)
  assert.ok(js.includes('buildAvoidNote'))
  assert.ok(js.includes('香菜、折耳根不要加'))
  assert.ok(js.includes('避开不喜欢的水果'))
  assert.ok(js.includes('菜叶和配料按鸭鸭忌口避开'))
})

test('today quick actions use lightweight tappable views', () => {
  const wxml = readProjectFile('miniprogram/pages/Today/index.wxml')

  assert.equal(/<button[^>]*class="[^"]*action-card/.test(wxml), false)
})

test('today task shortcuts navigate to the registered Tasks subpage', () => {
  const todayJs = readProjectFile('miniprogram/pages/Today/index.js')
  const tasksJs = readProjectFile('miniprogram/pages/Tasks/index.js')

  const app = JSON.parse(readProjectFile('miniprogram/app.json'))
  assert.ok(app.pages.includes('pages/Tasks/index'))
  assert.equal(app.tabBar.list.some(tab => tab.pagePath === 'pages/Tasks/index'), false)
  assert.ok(todayJs.includes("wx.navigateTo({ url: '/pages/Tasks/index' })"))
  assert.ok(todayJs.includes('nextTasksMode'))
  assert.ok(tasksJs.includes('nextTasksMode'))
})

test('home uses a single floating message entry while the existing tabs retain practical features', () => {
  const todayWxml = readProjectFile('miniprogram/pages/Today/index.wxml')
  const together = readProjectFile('miniprogram/pages/Together/index.wxml')
  const us = readProjectFile('miniprogram/pages/Us/index.wxml')
  assert.equal((todayWxml.match(/bindtap="openHomeInbox"/g) || []).length, 1)
  assert.ok(todayWxml.includes('class="home-message-float"'))
  assert.equal(/home-scene-toolbar|home-envelope|room-shortcuts|points-grid/.test(todayWxml), false)
  assert.ok(todayWxml.includes('data-scene="bedroom"'))
  assert.ok(todayWxml.includes('data-scene="entry"'))
  assert.ok(together.includes('data-page="Tasks"'))
  assert.ok(together.includes('data-page="Compose"'))
  assert.ok(together.includes('data-type="letter"'))
  assert.ok(us.includes('/pages/PraiseBook/index'))
  assert.ok(us.includes('/pages/ReminderSettings/index'))
  assert.ok(us.includes('points-summary'))
  assert.ok(us.includes('wishCards'))
  assert.ok(us.includes('roomMotion'))
})

test('tasks and us pages use the selected watercolor layouts without generic pink skins', () => {
  const tasksWxml = readProjectFile('miniprogram/pages/Tasks/index.wxml')
  const tasksWxss = readProjectFile('miniprogram/pages/Tasks/index.wxss')
  const usWxml = readProjectFile('miniprogram/pages/Us/index.wxml')
  const usWxss = readProjectFile('miniprogram/pages/Us/index.wxss')

  assert.ok(tasksWxml.includes('/images/tasks-night-promise-hero.jpg'))
  assert.ok(tasksWxml.includes('class="task-hero"'))
  assert.ok(tasksWxml.includes('class="task-lane"'))
  assert.ok(tasksWxml.includes('class="task-quick-action"'))
  assert.equal(tasksWxss.includes('#ff6f91'), false)

  assert.ok(usWxml.includes('/images/us-window-hero.jpg'))
  assert.ok(usWxml.includes('class="us-hero"'))
  assert.ok(usWxml.includes('class="points-summary"'))
  assert.ok(usWxml.includes('class="expand-row"'))
  assert.equal(usWxss.includes('linear-gradient'), false)
})

test('task publishing uses named assignees and each card identifies completion ownership', () => {
  const tasksWxml = readProjectFile('miniprogram/pages/Tasks/index.wxml')

  assert.ok(tasksWxml.includes('{{item.performerName}}完成'))
  assert.ok(tasksWxml.includes('{{item.confirmerName}}确认'))
  assert.ok(tasksWxml.includes('wx:for="{{performerChoices}}"'))
  assert.equal(tasksWxml.includes('TA 来完成'), false)
})
