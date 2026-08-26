const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const root = path.resolve(__dirname, '..')

function readProjectFile(filePath) {
  return fs.readFileSync(path.join(root, filePath), 'utf8')
}

test('reward browser avoids native button sizing in dense grid controls', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')

  assert.equal(/<button[^>]*class="[^"]*category-item/.test(wxml), false)
  assert.equal(/<button[^>]*class="[^"]*filter-chip/.test(wxml), false)
  assert.equal(/<button[^>]*class="[^"]*want-button/.test(wxml), false)
})

test('reward page uses the approved cute menu structure without overflowing card actions', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.ok(wxml.includes('鸭鸭的小菜单'))
  assert.ok(wxml.includes('想吃的、想喝的、想被照顾的，都可以慢慢挑。'))
  assert.ok(wxml.includes('class="menu-shell"'))
  assert.ok(wxml.includes('class="menu-note-sheet"'))
  assert.ok(wxml.includes('wx:if="{{orderingReward.showDrinkFields}}"'))
  assert.ok(wxml.includes('wx:if="{{orderingReward.showMealFields}}"'))
  assert.ok(wxml.includes('wx:if="{{orderingReward.isCare}}"'))

  assert.match(wxss, /\.menu-shell\s*{[^}]*grid-template-columns:\s*132rpx minmax\(0,\s*1fr\)/s)
  assert.match(wxss, /\.reward-grid\s*{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s)
  assert.match(wxss, /\.reward-card\s*{[^}]*overflow:\s*hidden/s)
  assert.match(wxss, /\.want-button\s*{[^}]*margin-top:\s*auto/s)
  assert.equal(/\.want-button\s*{[^}]*position:\s*absolute/s.test(wxss), false)

  assert.ok(js.includes('showDrinkFields'))
  assert.ok(js.includes('showMealFields'))
  assert.ok(js.includes('submitText'))
})

test('reward page applies the watercolor menu skin rather than the old pink catalog skin', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')

  assert.ok(wxml.includes('class="watercolor-menu-card"'))
  assert.ok(wxml.includes('class="menu-mascot-scene"'))
  assert.ok(wxml.includes('class="paper-card-edge"'))
  assert.ok(wxml.includes('class="button-shine"'))
  assert.ok(wxss.includes('--menu-accent: #df8a72'))
  assert.ok(wxss.includes('repeating-linear-gradient'))
  assert.ok(wxss.includes('.watercolor-menu-card'))
  assert.ok(wxss.includes('.menu-mascot-scene'))
  assert.ok(wxss.includes('.paper-card-edge'))
  assert.equal(wxss.includes('#f77b9f'), false)
})

test('reward cards use an illustrated menu-card layout instead of text-only markers', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')
  const js = readProjectFile('miniprogram/pages/Rewards/index.js')

  assert.ok(wxml.includes('class="reward-illustration {{item.visualClass}}"'))
  assert.ok(wxml.includes('class="reward-info"'))
  assert.ok(wxss.includes('.reward-illustration'))
  assert.ok(wxss.includes('.reward-info'))
  assert.ok(wxss.includes('grid-template-columns: 96rpx minmax(0, 1fr)'))
  assert.ok(js.includes('visualClassByRewardKey'))
  assert.ok(js.includes('getRewardVisualClass'))
  assert.ok(wxss.includes('.visual-milk-tea'))
  assert.ok(wxss.includes('.visual-crayfish'))
  assert.ok(wxss.includes('.visual-ran-noodle'))
})

test('reward menu keeps the rail height as the scroll frame for the reward list', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')

  assert.equal(wxml.includes('<scroll-view class="category-rail" scroll-y'), false)
  assert.ok(wxml.includes('<view class="category-rail">'))
  assert.ok(wxml.includes('<scroll-view class="reward-scroll" scroll-y'))
  assert.match(wxss, /\.menu-shell\s*{[^}]*grid-template-columns:\s*132rpx minmax\(0,\s*1fr\)/s)
  assert.match(wxss, /\.category-rail\s*{[^}]*height:\s*760rpx/s)
  assert.match(wxss, /\.reward-scroll\s*{[^}]*height:\s*760rpx/s)
  assert.match(wxss, /\.filter-row-wrap\s*{[^}]*position:\s*sticky/s)
  assert.equal(wxss.includes('.mascot-sticker'), false)
})

test('reward header keeps the approved watercolor menu background and clear plush scene', () => {
  const wxml = readProjectFile('miniprogram/pages/Rewards/index.wxml')
  const wxss = readProjectFile('miniprogram/pages/Rewards/index.wxss')

  assert.ok(wxml.includes('class="plush-scene"'))
  assert.ok(wxml.includes('class="plush-bunny"'))
  assert.ok(wxml.includes('class="plush-duck"'))
  assert.ok(wxml.includes('class="scene-heart"'))
  assert.equal(wxml.includes('<view class="plush-duck">鸭</view>'), false)
  assert.equal(wxml.includes('<view class="plush-bunny">兔</view>'), false)
  assert.ok(wxss.includes('.plush-scene'))
  assert.ok(wxss.includes('.plush-bunny'))
  assert.ok(wxss.includes('.plush-duck'))
  assert.ok(wxss.includes('.duck-wing'))
  assert.ok(wxss.includes('.bunny-ear'))
  assert.equal(wxss.includes('font-size: 44rpx'), false)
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
  assert.match(wxss, /\.rewards-page\s*{[^}]*padding:[^;}]*220rpx/s)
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

test('today task shortcuts switch to the Tasks tab instead of navigating to a tab page', () => {
  const todayJs = readProjectFile('miniprogram/pages/Today/index.js')
  const tasksJs = readProjectFile('miniprogram/pages/Tasks/index.js')

  assert.equal(todayJs.includes("wx.navigateTo({ url: '/pages/Tasks/index"), false)
  assert.ok(todayJs.includes("wx.switchTab({ url: '/pages/Tasks/index' })"))
  assert.ok(todayJs.includes('nextTasksMode'))
  assert.ok(tasksJs.includes('nextTasksMode'))
})

test('today page uses the selected watercolor background and confirmed home layout', () => {
  const todayWxml = readProjectFile('miniprogram/pages/Today/index.wxml')
  const todayJs = readProjectFile('miniprogram/pages/Today/index.js')
  const imagePath = path.join(root, 'miniprogram/images/today-watercolor-bg.jpg')

  assert.equal(fs.existsSync(imagePath), true)
  assert.ok(todayWxml.includes('/images/today-watercolor-bg.jpg'))
  assert.equal(todayWxml.includes('class="hero cp-card"'), false)
  assert.ok(todayWxml.includes('今天也好好陪着彼此'))
  assert.ok(todayWxml.includes('这个阶段的小期待'))
  assert.ok(todayWxml.includes('夸夸 TA'))
  assert.ok(todayWxml.includes('发小任务'))
  assert.ok(todayWxml.includes('换奖励'))
  assert.ok(todayJs.includes('wishCards'))
})
