# Couple Points Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the running WeChat Mini Program into a private two-person long-distance couple points app with tasks, confirmations, rewards, point history, and warm cute UI.

**Architecture:** Keep the existing WeChat Mini Program and Cloud Development environment, but replace the template concepts with a new domain model. Use one deep cloud function, `coupleApi`, whose public interface is business actions such as `getTodayHub`, `createTask`, and `createRewardOrder`; do not keep the old pattern where pages pass arbitrary collection names. Frontend pages call a small service wrapper, and all point balance mutations happen inside `coupleApi`.

**Tech Stack:** WeChat Mini Program JavaScript/WXML/WXSS, WeChat Cloud Development, `wx-server-sdk`, CommonJS modules, Node's built-in `node:test` for local pure logic checks.

**Spec:** `docs/superpowers/specs/2026-08-24-couple-points-redesign.md`

## Global Constraints

- Use AppID `wx6113077be4b2ef03`.
- Use cloud env `rainbow-cats-dev-d7ez3c8aa1c59ef`.
- Product is private to exactly two Partners; do not build invitations, registration, groups, or multi-couple support.
- User-facing navigation is exactly `今日`, `任务`, `奖励`, `我们`.
- User-facing point overview is `我们的积分`, not `积分榜`.
- User-facing Bonus Entry is `今天夸夸 TA`, not `补记`.
- Reward pending spend is shown as `待兑现`, not `冻结积分`.
- First version uses in-app reminders only; do not block on WeChat subscription messages.
- First version uses unified cute reward illustrations; do not depend on brand logos.
- First version does not implement image uploads, stock limits, automatic recurring tasks, real Meituan/Ele.me checkout, or penalties.
- Tone must fit working adult long-distance partners; avoid learning, homework, exam, student tracker, manager, reviewer, merchant, warehouse, and admin dashboard language.
- Shell commands in this workspace must be prefixed with `rtk`.
- The downloaded folder is not currently a git repository. If execution needs commits, initialize git deliberately first; otherwise replace commit steps with a changed-file summary.

## Current Setup Snapshot

- Workspace: `E:\codex\Rainbow-Cats-Personal-WeChat-MiniProgram-main\Rainbow-Cats-Personal-WeChat-MiniProgram-main`
- Existing cloud functions have been uploaded once for the template app.
- Existing cloud database collections created during setup: `MarketList`, `MissionList`, `StorageList`, `UserList`.
- New implementation should introduce new semantic collections and stop depending on old collection names.
- Existing local tests pass before redesign with `rtk node --test scripts/*.test.js`.

## Files And Responsibilities

Create:

- `miniprogram/config/coupleProfile.js`: display-side code-maintained profile for nicknames, known preferences, reward categories, task templates, and special dates.
- `miniprogram/services/coupleApi.js`: only frontend module that calls `wx.cloud.callFunction({ name: 'coupleApi' })`.
- `miniprogram/domain/status.js`: shared frontend constants for task/order status labels and user-facing copy.
- `miniprogram/pages/Entry/*`: Warm Entry and Private Gate.
- `miniprogram/pages/Today/*`: Today Hub.
- `miniprogram/pages/Tasks/*`: task list, task creation, submit, confirm.
- `miniprogram/pages/Rewards/*`: reward category browser, order form, pending fulfillment.
- `miniprogram/pages/Us/*`: point history, special dates, preferences.
- `cloudfunctions/coupleApi/index.js`: cloud action router and business mutations.
- `cloudfunctions/coupleApi/coupleProfile.js`: backend profile and seed data.
- `cloudfunctions/coupleApi/package.json`: package metadata and `wx-server-sdk`.
- `scripts/validate-couple-points-redesign.js`: verifies new files, new collections, and no banned old UI labels remain.
- `scripts/couple-points-domain.test.js`: local tests for status labels and profile invariants.
- `scripts/couple-points-cloud-contract.test.js`: local tests for `coupleApi` action contracts that do not require a live cloud DB.

Modify:

- `miniprogram/app.json`: replace pages and tabBar with Entry, Today, Tasks, Rewards, Us.
- `miniprogram/app.js`: initialize cloud env and expose app-level partner/profile state without old collection name globals.
- `miniprogram/app.wxss`: global warm cute style tokens.
- `scripts/validate-deployment-config.js`: either update for the new redesign or keep old validator and add the new redesign validator; do not make old validator the only source of truth.
- `project.config.json`: keep AppID and root settings unchanged unless DevTools requires generated metadata.

Deprecate from first-version flow:

- `miniprogram/pages/MainPage/*`
- `miniprogram/pages/Mission*/*`
- `miniprogram/pages/Market*/*`
- `miniprogram/pages/Account/*`
- `miniprogram/pages/ItemDetail/*`
- old cloud functions such as `addElement`, `editCredit`, and `getList`

Do not delete old pages/functions until the new flow previews successfully. Remove or archive them after verification.

---

## New Conversation Handoff

Read these files first:

1. `CONTEXT.md`
2. `docs/superpowers/specs/2026-08-24-couple-points-redesign.md`
3. `docs/superpowers/plans/2026-08-24-couple-points-redesign-implementation.md`

Implementation stance:

- Execute this plan task by task.
- Prefer TDD for pure domain code and cloud action contracts.
- Use WeChat DevTools preview after major UI tasks.
- Deploy `coupleApi` and create the new database collections before phone verification.
- Do not ask the user to repeat product decisions already captured in the spec and context.

Known product decisions:

- Two-person private app only.
- OpenID binding, no invite flow.
- Points are separate per Partner.
- Task Performer earns points only after Task Confirmer confirms.
- `今天夸夸 TA` gives positive points directly to the other Partner.
- Rewards use pending/accepted/completed/canceled order status.
- Reward spend is reserved as `待兑现` until completion or cancellation.
- `暖心补给` is a category; `随便哄哄` is banned.
- Reward category UI should resemble a polished category browser with left category rail, top filters, and cute visual cards.
- Partner preference highlights: sweet foods, chocolate, garlic crayfish, zhajiang noodles, double-pepper beef noodles, dry chicken-gizzard noodles, Yibin ran noodles; avoids cilantro and houttuynia.
- Special dates: birthday January 5, first flower delivery August 15 2026, Qixi annually.

---

### Task 1: Domain Profile And Constants

**Files:**
- Create: `miniprogram/config/coupleProfile.js`
- Create: `miniprogram/domain/status.js`
- Create: `scripts/couple-points-domain.test.js`

**Interfaces:**
- Produces: `coupleProfile` object with `partners`, `preferences`, `taskTemplates`, `rewardCategories`, `rewards`, `specialDates`.
- Produces: `TASK_STATUS`, `REWARD_ORDER_STATUS`, `POINT_EVENT_TYPE`, `labels`.
- Consumes: no prior tasks.

- [ ] **Step 1: Write failing domain tests**

Create `scripts/couple-points-domain.test.js`:

```js
const assert = require('node:assert/strict')
const test = require('node:test')

const { coupleProfile } = require('../miniprogram/config/coupleProfile')
const { TASK_STATUS, REWARD_ORDER_STATUS, labels } = require('../miniprogram/domain/status')

test('couple profile is intentionally two-person only', () => {
  assert.equal(coupleProfile.partners.length, 2)
  assert.deepEqual(coupleProfile.partners.map((partner) => partner.role), ['me', 'ta'])
})

test('partner preferences prioritize known favorites and avoid disliked foods', () => {
  assert.ok(coupleProfile.preferences.ta.likes.includes('巧克力'))
  assert.ok(coupleProfile.preferences.ta.likes.includes('蒜蓉小龙虾'))
  assert.ok(coupleProfile.preferences.ta.dislikes.includes('香菜'))
  assert.ok(coupleProfile.preferences.ta.dislikes.includes('折耳根'))
})

test('reward categories include warm custom language and avoid careless wording', () => {
  const categoryNames = coupleProfile.rewardCategories.map((category) => category.name)
  assert.ok(categoryNames.includes('暖心补给'))
  assert.equal(categoryNames.includes('随便哄哄'), false)
})

test('status labels use product language rather than implementation language', () => {
  assert.equal(TASK_STATUS.SUBMITTED, 'submitted')
  assert.equal(REWARD_ORDER_STATUS.PENDING, 'pending')
  assert.equal(labels.rewardReservedPoints, '待兑现')
  assert.equal(labels.bonusEntry, '今天夸夸 TA')
  assert.equal(labels.ourPoints, '我们的积分')
})
```

- [ ] **Step 2: Run test and verify it fails**

Run:

```powershell
rtk node --test scripts/couple-points-domain.test.js
```

Expected: fail because the new files do not exist.

- [ ] **Step 3: Implement profile and constants**

Create `miniprogram/config/coupleProfile.js`:

```js
const coupleProfile = {
  partners: [
    { role: 'me', name: '我', openId: '' },
    { role: 'ta', name: 'TA', openId: '' },
  ],
  preferences: {
    ta: {
      likes: ['甜食', '巧克力', '蒜蓉小龙虾', '炸酱面', '双椒牛肉面', '干板鸡杂面', '宜宾燃面'],
      dislikes: ['香菜', '折耳根'],
    },
    me: {
      likes: [],
      dislikes: [],
    },
  },
  deliveryWindows: ['尽快', '下班后', '晚饭前', '晚饭后', '17:00 左右', '18:00 左右', '19:00 左右', '今天都可以', '明天再安排'],
  taskPointPresets: [
    { label: '小任务', points: 10 },
    { label: '中任务', points: 30 },
    { label: '大任务', points: 80 },
  ],
  bonusPointPresets: [
    { label: '小小开心', points: 10 },
    { label: '很贴心', points: 20 },
    { label: '今天被照顾到了', points: 30 },
    { label: '真的很加分', points: 50 },
    { label: '超级值得夸', points: 80 },
  ],
  taskTemplates: [
    { title: '早点休息', description: '今天别硬撑，早点睡会让我放心。', points: 10 },
    { title: '分享今天的一件小事', description: '告诉 TA 今天发生的一件小事。', points: 10 },
    { title: '下班后好好吃饭', description: '忙完也要认真吃饭。', points: 20 },
    { title: '今晚语音一下', description: '留一点时间给彼此。', points: 30 },
    { title: '给对方一个认真夸夸', description: '认真说一句今天喜欢 TA 的地方。', points: 30 },
  ],
  rewardCategories: [
    { key: 'favorites', name: '她爱吃的', filters: ['全部', '甜食', '面条', '小龙虾', '不踩雷'] },
    { key: 'sweet', name: '甜甜的', filters: ['全部', '蛋糕', '巧克力', '冰淇淋', '奶茶'] },
    { key: 'care', name: '暖心补给', filters: ['全部', '饮品', '零食', '水果', '热饮'] },
    { key: 'meal', name: '正餐夜宵', filters: ['全部', '拌饭', '面条', '烧烤'] },
    { key: 'bold', name: '重口味快乐', filters: ['全部', '小龙虾', '辣味', '面条'] },
    { key: 'big', name: '花花礼物', filters: ['全部', '花', '礼物', '约会基金'] },
    { key: 'special', name: '纪念日', filters: ['全部', '生日', '七夕', '送花'] },
    { key: 'custom', name: '自定义', filters: ['全部'] },
  ],
  rewards: [
    { key: 'milk-tea', name: '奶茶', category: 'care', points: 80, visual: 'milk-tea', tags: ['饮品', '甜甜的'], fulfillerRole: 'me' },
    { key: 'chocolate-cake', name: '巧克力小蛋糕', category: 'sweet', points: 90, visual: 'cake', tags: ['甜食', '巧克力'], fulfillerRole: 'me' },
    { key: 'garlic-crayfish', name: '蒜蓉小龙虾', category: 'bold', points: 180, visual: 'crayfish', tags: ['小龙虾', '她爱吃的'], fulfillerRole: 'me' },
    { key: 'zhajiang-noodle', name: '炸酱面', category: 'meal', points: 100, visual: 'noodles', tags: ['面条', '她爱吃的'], fulfillerRole: 'me' },
    { key: 'double-pepper-beef-noodle', name: '双椒牛肉面', category: 'meal', points: 110, visual: 'noodles-spicy', tags: ['面条', '重口味快乐'], fulfillerRole: 'me' },
    { key: 'yibin-ran-noodle', name: '宜宾燃面', category: 'meal', points: 100, visual: 'ran-noodle', tags: ['面条', '她爱吃的'], fulfillerRole: 'me' },
    { key: 'flowers', name: '一束花', category: 'big', points: 600, visual: 'flowers', tags: ['花花礼物', '纪念日'], fulfillerRole: 'me' },
  ],
  specialDates: [
    { key: 'birthday-ta', name: '她的生日', type: 'solar', month: 1, day: 5 },
    { key: 'first-flowers', name: '第一次送花', type: 'solar', date: '2026-08-15' },
    { key: 'qixi', name: '七夕', type: 'lunar', month: 7, day: 7 },
  ],
}

module.exports = { coupleProfile }
```

Create `miniprogram/domain/status.js`:

```js
const TASK_STATUS = {
  OPEN: 'open',
  SUBMITTED: 'submitted',
  CONFIRMED: 'confirmed',
  CANCELED: 'canceled',
}

const REWARD_ORDER_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  COMPLETED: 'completed',
  CANCELED: 'canceled',
}

const POINT_EVENT_TYPE = {
  TASK_CONFIRMED: 'task_confirmed',
  BONUS_ENTRY: 'bonus_entry',
  REWARD_RESERVED: 'reward_reserved',
  REWARD_COMPLETED: 'reward_completed',
  REWARD_CANCELED: 'reward_canceled',
}

const labels = {
  bonusEntry: '今天夸夸 TA',
  ourPoints: '我们的积分',
  rewardReservedPoints: '待兑现',
}

module.exports = {
  TASK_STATUS,
  REWARD_ORDER_STATUS,
  POINT_EVENT_TYPE,
  labels,
}
```

- [ ] **Step 4: Run test and verify it passes**

Run:

```powershell
rtk node --test scripts/couple-points-domain.test.js
```

Expected: pass.

- [ ] **Step 5: Commit or record changes**

If this workspace has git:

```powershell
rtk git add miniprogram/config/coupleProfile.js miniprogram/domain/status.js scripts/couple-points-domain.test.js
rtk git commit -m "feat: add couple points domain profile"
```

If there is no `.git`, record changed files in the new conversation summary.

---

### Task 2: Frontend Cloud API Wrapper

**Files:**
- Create: `miniprogram/services/coupleApi.js`
- Create: `scripts/couple-api-wrapper.test.js`

**Interfaces:**
- Consumes: `coupleApi` action names from the spec.
- Produces: frontend functions `callCoupleApi`, `getTodayHub`, `createTask`, `submitTask`, `confirmTask`, `createBonusEntry`, `listRewards`, `createRewardOrder`, `acceptRewardOrder`, `completeRewardOrder`, `cancelRewardOrder`, `getPointHistory`, `getCoupleProfile`.

- [ ] **Step 1: Write failing wrapper test**

Create `scripts/couple-api-wrapper.test.js`:

```js
const assert = require('node:assert/strict')
const test = require('node:test')

const api = require('../miniprogram/services/coupleApi')

test('exports business-named frontend API methods', () => {
  for (const name of [
    'callCoupleApi',
    'getTodayHub',
    'createTask',
    'submitTask',
    'confirmTask',
    'createBonusEntry',
    'listRewards',
    'createRewardOrder',
    'acceptRewardOrder',
    'completeRewardOrder',
    'cancelRewardOrder',
    'getPointHistory',
    'getCoupleProfile',
  ]) {
    assert.equal(typeof api[name], 'function', `${name} should be a function`)
  }
})

test('callCoupleApi forwards action and payload to wx.cloud.callFunction', async () => {
  const calls = []
  global.wx = {
    cloud: {
      callFunction(input) {
        calls.push(input)
        return Promise.resolve({ result: { ok: true, input } })
      },
    },
  }

  const result = await api.callCoupleApi('getTodayHub', { compact: true })

  assert.equal(result.ok, true)
  assert.deepEqual(calls, [{
    name: 'coupleApi',
    data: { action: 'getTodayHub', payload: { compact: true } },
  }])

  delete global.wx
})
```

- [ ] **Step 2: Run test and verify it fails**

Run:

```powershell
rtk node --test scripts/couple-api-wrapper.test.js
```

Expected: fail because `miniprogram/services/coupleApi.js` does not exist.

- [ ] **Step 3: Implement wrapper**

Create `miniprogram/services/coupleApi.js`:

```js
function requireCloud() {
  if (!global.wx || !wx.cloud || typeof wx.cloud.callFunction !== 'function') {
    throw new Error('wx.cloud.callFunction is unavailable')
  }
  return wx.cloud
}

async function callCoupleApi(action, payload = {}) {
  const response = await requireCloud().callFunction({
    name: 'coupleApi',
    data: { action, payload },
  })
  return response.result
}

const getTodayHub = () => callCoupleApi('getTodayHub')
const createTask = (payload) => callCoupleApi('createTask', payload)
const submitTask = (payload) => callCoupleApi('submitTask', payload)
const confirmTask = (payload) => callCoupleApi('confirmTask', payload)
const createBonusEntry = (payload) => callCoupleApi('createBonusEntry', payload)
const listRewards = (payload) => callCoupleApi('listRewards', payload)
const createRewardOrder = (payload) => callCoupleApi('createRewardOrder', payload)
const acceptRewardOrder = (payload) => callCoupleApi('acceptRewardOrder', payload)
const completeRewardOrder = (payload) => callCoupleApi('completeRewardOrder', payload)
const cancelRewardOrder = (payload) => callCoupleApi('cancelRewardOrder', payload)
const getPointHistory = (payload) => callCoupleApi('getPointHistory', payload)
const getCoupleProfile = () => callCoupleApi('getCoupleProfile')

module.exports = {
  callCoupleApi,
  getTodayHub,
  createTask,
  submitTask,
  confirmTask,
  createBonusEntry,
  listRewards,
  createRewardOrder,
  acceptRewardOrder,
  completeRewardOrder,
  cancelRewardOrder,
  getPointHistory,
  getCoupleProfile,
}
```

- [ ] **Step 4: Run test and verify it passes**

Run:

```powershell
rtk node --test scripts/couple-api-wrapper.test.js
```

Expected: pass.

- [ ] **Step 5: Commit or record changes**

If git is available:

```powershell
rtk git add miniprogram/services/coupleApi.js scripts/couple-api-wrapper.test.js
rtk git commit -m "feat: add couple API frontend wrapper"
```

---

### Task 3: Cloud Function Contract And Profile Copy

**Files:**
- Create: `cloudfunctions/coupleApi/package.json`
- Create: `cloudfunctions/coupleApi/coupleProfile.js`
- Create: `cloudfunctions/coupleApi/index.js`
- Create: `scripts/couple-points-cloud-contract.test.js`

**Interfaces:**
- Consumes: `coupleProfile` shape from Task 1.
- Produces: `exports.main(event)` supporting `getCoupleProfile`, `getCurrentPartner`, `getTodayHub`, `listRewards`.
- Produces: action dispatch helpers that later tasks extend for mutations.

- [ ] **Step 1: Write failing cloud contract tests**

Create `scripts/couple-points-cloud-contract.test.js`:

```js
const assert = require('node:assert/strict')
const test = require('node:test')

const cloudFunction = require('../cloudfunctions/coupleApi/index')

test('getCoupleProfile returns public profile data without secret fields', async () => {
  const result = await cloudFunction.main({ action: 'getCoupleProfile', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, true)
  assert.equal(result.data.partners.length, 2)
  assert.equal(result.data.rewardCategories.some((category) => category.name === '暖心补给'), true)
  assert.equal(Object.prototype.hasOwnProperty.call(result.data.partners[0], 'openId'), false)
})

test('unknown action returns a structured error', async () => {
  const result = await cloudFunction.main({ action: 'notReal', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'UNKNOWN_ACTION')
})
```

- [ ] **Step 2: Run test and verify it fails**

Run:

```powershell
rtk node --test scripts/couple-points-cloud-contract.test.js
```

Expected: fail because `cloudfunctions/coupleApi/index.js` does not exist.

- [ ] **Step 3: Create backend profile**

Create `cloudfunctions/coupleApi/coupleProfile.js` with the same values as `miniprogram/config/coupleProfile.js`. Keep `openId` fields present here because backend uses them for Partner Binding. Do not import from `miniprogram/config/coupleProfile.js` inside the cloud function, because WeChat cloud function upload packages the cloud function directory and may not include parent project files.

Use this export:

```js
const coupleProfile = {
  partners: [
    { role: 'me', name: '我', openId: '', avatar: '🌙' },
    { role: 'ta', name: 'TA', openId: '', avatar: '☀️' }
  ],
  preferences: {
    taLikes: ['甜食', '巧克力', '蒜蓉小龙虾', '炸酱面', '双椒牛肉面', '干板鸡杂面', '宜宾燃面'],
    taDislikes: ['香菜', '折耳根'],
    defaultFoodNote: '不加香菜，不加折耳根'
  },
  deliveryWindows: [
    '尽快',
    '下班后',
    '晚饭前',
    '晚饭后',
    '17:00 左右',
    '18:00 左右',
    '19:00 左右',
    '今天都可以',
    '明天再安排'
  ],
  pointPresets: {
    tiny: { label: '小小心意', points: 5 },
    small: { label: '暖心小事', points: 10 },
    medium: { label: '认真完成', points: 20 },
    big: { label: '很重要的事', points: 50 },
    special: { label: '特别值得记住', points: 100 }
  },
  taskTemplates: [
    { key: 'rest_early', title: '早点休息', description: '忙完后早点睡，第二天舒服一点。', points: 10, size: 'small' },
    { key: 'send_goodnight', title: '认真说晚安', description: '睡前好好说一句晚安，不敷衍。', points: 5, size: 'tiny' },
    { key: 'meal_reminder', title: '好好吃饭', description: '提醒对方认真吃一顿饭。', points: 10, size: 'small' },
    { key: 'warm_call', title: '留一段专属时间', description: '再忙也留一点时间认真说说话。', points: 20, size: 'medium' },
    { key: 'surprise_care', title: '准备一个小惊喜', description: '给对方准备一点不提前剧透的小开心。', points: 50, size: 'big' }
  ],
  rewardCategories: [
    { key: 'care', name: '暖心补给', icon: '🧃' },
    { key: 'sweet', name: '甜甜补给', icon: '🍰' },
    { key: 'meal', name: '好好吃饭', icon: '🍜' },
    { key: 'snack', name: '零食快乐', icon: '🍫' },
    { key: 'flower', name: '花和惊喜', icon: '💐' },
    { key: 'special', name: '大件心愿', icon: '🎁' }
  ],
  rewards: [
    { key: 'milk_tea', categoryKey: 'care', name: '奶茶', points: 30, tags: ['优先展示', '可选甜度冰量'], illustration: '🧋' },
    { key: 'coffee', categoryKey: 'care', name: '咖啡', points: 25, tags: ['提神', '下班后'], illustration: '☕' },
    { key: 'cake', categoryKey: 'sweet', name: '小蛋糕', points: 45, tags: ['甜食'], illustration: '🍰' },
    { key: 'chocolate', categoryKey: 'sweet', name: '巧克力', points: 35, tags: ['她喜欢'], illustration: '🍫' },
    { key: 'ice_cream', categoryKey: 'sweet', name: '冰淇淋', points: 35, tags: ['甜食'], illustration: '🍦' },
    { key: 'garlic_crayfish', categoryKey: 'meal', name: '蒜蓉小龙虾', points: 120, tags: ['她喜欢', '不加香菜折耳根'], illustration: '🦞' },
    { key: 'zha_jiang_mian', categoryKey: 'meal', name: '炸酱面', points: 40, tags: ['她喜欢', '不加香菜折耳根'], illustration: '🍜' },
    { key: 'double_pepper_beef_noodle', categoryKey: 'meal', name: '双椒牛肉面', points: 45, tags: ['她喜欢', '不加香菜折耳根'], illustration: '🍜' },
    { key: 'ganban_jiza_noodle', categoryKey: 'meal', name: '干板鸡杂面', points: 45, tags: ['她喜欢', '不加香菜折耳根'], illustration: '🍜' },
    { key: 'yibin_ranmian', categoryKey: 'meal', name: '宜宾燃面', points: 45, tags: ['她喜欢', '不加香菜折耳根'], illustration: '🍜' },
    { key: 'barbecue', categoryKey: 'meal', name: '烧烤', points: 80, tags: ['夜宵', '备注口味'], illustration: '🍢' },
    { key: 'flowers', categoryKey: 'flower', name: '一束花', points: 180, tags: ['纪念日优先'], illustration: '💐' },
    { key: 'anniversary_surprise', categoryKey: 'special', name: '纪念日惊喜基金', points: 520, tags: ['大心愿'], illustration: '🎁' }
  ],
  specialDates: [
    { key: 'ta_birthday', name: '她的生日', date: '01-05', type: 'annual' },
    { key: 'first_flowers', name: '第一次送花', date: '2026-08-15', type: 'fixed' },
    { key: 'qixi', name: '七夕', date: 'lunar-07-07', type: 'lunarAnnual' }
  ]
}

module.exports = { coupleProfile }
```

- [ ] **Step 4: Create package metadata**

Create `cloudfunctions/coupleApi/package.json`:

```json
{
  "name": "coupleApi",
  "version": "1.0.0",
  "main": "index.js",
  "dependencies": {
    "wx-server-sdk": "latest"
  }
}
```

- [ ] **Step 5: Implement read-only cloud contract**

Create `cloudfunctions/coupleApi/index.js`:

```js
let cloud

try {
  cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
} catch (error) {
  cloud = null
}

const { coupleProfile } = require('./coupleProfile')

function ok(data) {
  return { ok: true, data }
}

function fail(code, message) {
  return { ok: false, error: { code, message } }
}

function getOpenId(context) {
  if (context && context.OPENID) return context.OPENID
  if (cloud && typeof cloud.getWXContext === 'function') return cloud.getWXContext().OPENID
  return ''
}

function publicProfile() {
  return {
    partners: coupleProfile.partners.map(({ role, name }) => ({ role, name })),
    preferences: coupleProfile.preferences,
    deliveryWindows: coupleProfile.deliveryWindows,
    taskPointPresets: coupleProfile.taskPointPresets,
    bonusPointPresets: coupleProfile.bonusPointPresets,
    taskTemplates: coupleProfile.taskTemplates,
    rewardCategories: coupleProfile.rewardCategories,
    rewards: coupleProfile.rewards,
    specialDates: coupleProfile.specialDates,
  }
}

function getPartnerByOpenId(openId) {
  return coupleProfile.partners.find((partner) => partner.openId && partner.openId === openId) || null
}

async function main(event = {}, context = {}) {
  const action = event.action
  const openId = getOpenId(context)
  const currentPartner = getPartnerByOpenId(openId)

  if (action === 'getCoupleProfile') return ok(publicProfile())
  if (action === 'getCurrentPartner') return ok({ partner: currentPartner, openId, bound: Boolean(currentPartner) })
  if (action === 'getTodayHub') return ok({ profile: publicProfile(), currentPartner, openId, bound: Boolean(currentPartner), reminders: [] })
  if (action === 'listRewards') return ok({ rewards: coupleProfile.rewards, categories: coupleProfile.rewardCategories })

  return fail('UNKNOWN_ACTION', `Unknown coupleApi action: ${action}`)
}

exports.main = main
exports._private = { publicProfile, getPartnerByOpenId, ok, fail }
```

- [ ] **Step 6: Run contract tests**

Run:

```powershell
rtk node --test scripts/couple-points-cloud-contract.test.js
```

Expected: pass.

- [ ] **Step 7: Commit or record changes**

If git is available:

```powershell
rtk git add cloudfunctions/coupleApi scripts/couple-points-cloud-contract.test.js
rtk git commit -m "feat: add couple API cloud contract"
```

---

### Task 4: Validation Script For Redesign

**Files:**
- Create: `scripts/validate-couple-points-redesign.js`
- Create: `scripts/validate-couple-points-redesign.test.js`

**Interfaces:**
- Consumes: file structure produced by Tasks 1-3.
- Produces: CLI validator that verifies new pages, new cloud function, product language, and banned old labels.

- [ ] **Step 1: Write failing validator tests**

Create `scripts/validate-couple-points-redesign.test.js`:

```js
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const { validateRedesign } = require('./validate-couple-points-redesign')

function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'couple-points-redesign-'))
  fs.mkdirSync(path.join(root, 'miniprogram', 'pages', 'Today'), { recursive: true })
  fs.mkdirSync(path.join(root, 'cloudfunctions', 'coupleApi'), { recursive: true })
  fs.writeFileSync(path.join(root, 'miniprogram', 'app.json'), JSON.stringify({
    pages: ['pages/Entry/index', 'pages/Today/index', 'pages/Tasks/index', 'pages/Rewards/index', 'pages/Us/index'],
    tabBar: { list: [
      { pagePath: 'pages/Today/index', text: '今日' },
      { pagePath: 'pages/Tasks/index', text: '任务' },
      { pagePath: 'pages/Rewards/index', text: '奖励' },
      { pagePath: 'pages/Us/index', text: '我们' },
    ] },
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
    tabBar: { list: [
      { pagePath: 'pages/Market/index', text: '商城' },
      { pagePath: 'pages/Account/index', text: '仓库' },
    ] },
  }))

  const result = validateRedesign(root)

  assert.ok(result.errors.some((error) => error.includes('商城')))
  assert.ok(result.errors.some((error) => error.includes('仓库')))
})
```

- [ ] **Step 2: Run test and verify it fails**

Run:

```powershell
rtk node --test scripts/validate-couple-points-redesign.test.js
```

Expected: fail because validator does not exist.

- [ ] **Step 3: Implement validator**

Create `scripts/validate-couple-points-redesign.js`:

```js
const fs = require('node:fs')
const path = require('node:path')

const requiredTabLabels = ['今日', '任务', '奖励', '我们']
const bannedPrimaryLabels = ['商城', '仓库', '积分榜', '随便哄哄']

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

  for (const banned of bannedPrimaryLabels) {
    if (labels.includes(banned)) errors.push(`banned primary navigation label remains: ${banned}`)
  }

  const pages = Array.isArray(appJson.pages) ? appJson.pages : []
  for (const page of ['pages/Entry/index', 'pages/Today/index', 'pages/Tasks/index', 'pages/Rewards/index', 'pages/Us/index']) {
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
```

- [ ] **Step 4: Run validator tests**

Run:

```powershell
rtk node --test scripts/validate-couple-points-redesign.test.js
```

Expected: pass.

- [ ] **Step 5: Run all current script tests**

Run:

```powershell
rtk node --test scripts/*.test.js
```

Expected: pass.

---

### Task 5: App Shell, Warm Entry, And Private Gate

**Files:**
- Modify: `miniprogram/app.json`
- Modify: `miniprogram/app.js`
- Modify: `miniprogram/app.wxss`
- Create: `miniprogram/pages/Entry/index.js`
- Create: `miniprogram/pages/Entry/index.wxml`
- Create: `miniprogram/pages/Entry/index.wxss`
- Create: `miniprogram/pages/Entry/index.json`

**Interfaces:**
- Consumes: `getCurrentPartner` and `getTodayHub` via `miniprogram/services/coupleApi.js`.
- Produces: navigation shell where unknown OpenID sees Private Gate and bound Partner can enter `pages/Today/index`.

- [ ] **Step 1: Update app.json pages and tabBar**

Set `miniprogram/app.json` pages to include new pages first:

```json
{
  "pages": [
    "pages/Entry/index",
    "pages/Today/index",
    "pages/Tasks/index",
    "pages/Rewards/index",
    "pages/Us/index"
  ],
  "window": {
    "backgroundColor": "#fff7f8",
    "backgroundTextStyle": "light",
    "navigationBarBackgroundColor": "#ffd6df",
    "navigationBarTitleText": "我们的小世界",
    "navigationBarTextStyle": "black"
  },
  "tabBar": {
    "color": "#5c4b51",
    "selectedColor": "#ff6f91",
    "backgroundColor": "#fffafa",
    "borderStyle": "white",
    "list": [
      { "pagePath": "pages/Today/index", "text": "今日", "iconPath": "images/TabBar/HomeIconGrey.jpg", "selectedIconPath": "images/TabBar/HomeIconColor.jpg" },
      { "pagePath": "pages/Tasks/index", "text": "任务", "iconPath": "images/TabBar/MissionIconGrey.jpg", "selectedIconPath": "images/TabBar/MissionIconColor.jpg" },
      { "pagePath": "pages/Rewards/index", "text": "奖励", "iconPath": "images/TabBar/MarketIconGrey.jpg", "selectedIconPath": "images/TabBar/MarketIconColor.jpg" },
      { "pagePath": "pages/Us/index", "text": "我们", "iconPath": "images/TabBar/AccountIconGrey.jpg", "selectedIconPath": "images/TabBar/AccountIconColor.jpg" }
    ]
  },
  "lazyCodeLoading": "requiredComponents",
  "cloud": true,
  "sitemapLocation": "sitemap.json",
  "style": "v2"
}
```

- [ ] **Step 2: Update app.js globals**

Keep env init but remove old collection globals from active app state:

```js
const { envList } = require('./envList')

App({
  globalData: {
    currentPartner: null,
    currentOpenId: '',
    isBoundPartner: false,
  },

  onLaunch() {
    this.initCloud()
  },

  initCloud() {
    if (Array.isArray(envList) && envList[0] && envList[0].envId) {
      wx.cloud.init({
        traceUser: true,
        env: envList[0].envId,
      })
      return
    }

    wx.showModal({
      content: '还没有配置云开发环境',
      showCancel: false,
    })
  },
})
```

- [ ] **Step 3: Add global style tokens**

In `miniprogram/app.wxss`, add:

```css
page {
  background: #fff7f8;
  color: #3f3035;
  font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif;
}

.cp-card {
  background: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 16rpx 40rpx rgba(255, 143, 171, 0.16);
}

.cp-primary-button {
  background: linear-gradient(135deg, #ff8fab, #ffb3c6);
  color: #ffffff;
  border-radius: 999rpx;
  font-weight: 600;
}
```

- [ ] **Step 4: Create Entry page**

`miniprogram/pages/Entry/index.json`:

```json
{
  "navigationBarTitleText": "我们的小世界"
}
```

`miniprogram/pages/Entry/index.js`:

```js
const { callCoupleApi } = require('../../services/coupleApi')

Page({
  data: {
    loading: true,
    bound: false,
    openId: '',
    partnerName: '',
  },

  async onShow() {
    try {
      const result = await callCoupleApi('getCurrentPartner')
      const data = result.data || {}
      getApp().globalData.currentPartner = data.partner
      getApp().globalData.currentOpenId = data.openId
      getApp().globalData.isBoundPartner = Boolean(data.bound)
      this.setData({
        loading: false,
        bound: Boolean(data.bound),
        openId: data.openId || '',
        partnerName: data.partner ? data.partner.name : '',
      })
    } catch (error) {
      this.setData({ loading: false, bound: false, openId: '读取失败' })
    }
  },

  enterHome() {
    wx.switchTab({ url: '/pages/Today/index' })
  },
})
```

`miniprogram/pages/Entry/index.wxml`:

```xml
<view class="entry-page">
  <view class="entry-card cp-card">
    <view class="entry-title">我们的小世界</view>
    <view class="entry-subtitle" wx:if="{{bound}}">欢迎回来，{{partnerName}}</view>
    <view class="entry-subtitle" wx:elif="{{loading}}">正在确认你的身份...</view>
    <view class="private-gate" wx:else>
      <view class="private-title">这里是我们的小世界</view>
      <view class="private-copy">我还没有认出你是谁。如果你是主人，把下面的身份码绑定上就可以进来。</view>
      <view class="openid-box">{{openId}}</view>
    </view>
    <button wx:if="{{bound}}" class="cp-primary-button enter-button" bindtap="enterHome">进入我们的小世界</button>
  </view>
</view>
```

`miniprogram/pages/Entry/index.wxss`:

```css
.entry-page {
  min-height: 100vh;
  padding: 96rpx 40rpx;
  box-sizing: border-box;
  background: linear-gradient(180deg, #ffe1ea 0%, #fff7f8 58%, #fff 100%);
}

.entry-card {
  margin-top: 120rpx;
  padding: 56rpx 40rpx;
  text-align: center;
}

.entry-title {
  font-size: 52rpx;
  font-weight: 700;
  color: #3f3035;
}

.entry-subtitle,
.private-copy {
  margin-top: 24rpx;
  font-size: 30rpx;
  line-height: 1.6;
  color: #7d6670;
}

.private-title {
  margin-top: 28rpx;
  font-size: 36rpx;
  font-weight: 700;
}

.openid-box {
  margin-top: 28rpx;
  padding: 20rpx;
  border-radius: 16rpx;
  background: #fff1f5;
  color: #9c5164;
  word-break: break-all;
}

.enter-button {
  margin-top: 48rpx;
}
```

- [ ] **Step 5: Create placeholder tab pages**

Create `pages/Today`, `pages/Tasks`, `pages/Rewards`, `pages/Us` with minimal `index.js`, `index.wxml`, `index.wxss`, and `index.json` so tabBar can compile. Each page should show its title and no broken imports.

- [ ] **Step 6: Run local checks**

Run:

```powershell
rtk node --test scripts/*.test.js
rtk node scripts/validate-couple-points-redesign.js
```

Expected: tests pass and redesign validator passes after placeholder tab pages exist.

---

### Task 6: Today Hub

**Files:**
- Modify: `miniprogram/pages/Today/index.js`
- Modify: `miniprogram/pages/Today/index.wxml`
- Modify: `miniprogram/pages/Today/index.wxss`
- Modify: `miniprogram/pages/Today/index.json`

**Interfaces:**
- Consumes: `getTodayHub` result `{ bound, openId, currentPartner, profile, reminders }`.
- Produces: display sections for `我们的积分`, reminders, `今天夸夸 TA`, `发布一个小任务`, `想换点奖励`.

- [ ] **Step 1: Implement Today data loading**

`miniprogram/pages/Today/index.js`:

```js
const { getTodayHub } = require('../../services/coupleApi')

Page({
  data: {
    loading: true,
    bound: false,
    points: [],
    reminders: [],
    specialDateReminder: null,
  },

  async onShow() {
    const result = await getTodayHub()
    const data = result.data || {}
    this.setData({
      loading: false,
      bound: Boolean(data.bound),
      points: data.points || [],
      reminders: data.reminders || [],
      specialDateReminder: data.specialDateReminder || null,
    })
  },

  goBonus() {
    wx.navigateTo({ url: '/pages/Tasks/index?mode=bonus' })
  },

  goTaskCreate() {
    wx.navigateTo({ url: '/pages/Tasks/index?mode=create' })
  },

  goRewards() {
    wx.switchTab({ url: '/pages/Rewards/index' })
  },
})
```

- [ ] **Step 2: Implement Today WXML**

Use:

```xml
<view class="today-page">
  <view class="hero cp-card">
    <view class="eyebrow">今日</view>
    <view class="title">今天也认真喜欢彼此</view>
    <view class="date-reminder" wx:if="{{specialDateReminder}}">{{specialDateReminder.text}}</view>
  </view>

  <view class="section-title">我们的积分</view>
  <view class="points-grid">
    <view class="point-card cp-card" wx:for="{{points}}" wx:key="role">
      <view class="point-name">{{item.name}}</view>
      <view class="point-value">{{item.availablePoints}} 分</view>
      <view class="point-reserved">待兑现 {{item.reservedPoints}} 分</view>
    </view>
  </view>

  <view class="quick-actions">
    <button class="action-card cp-card" bindtap="goBonus">今天夸夸 TA</button>
    <button class="action-card cp-card" bindtap="goTaskCreate">发布一个小任务</button>
    <button class="action-card cp-card" bindtap="goRewards">想换点奖励</button>
  </view>

  <view class="section-title">待处理的小事</view>
  <view class="empty cp-card" wx:if="{{reminders.length === 0}}">现在没有待处理，轻轻松松。</view>
  <view class="reminder cp-card" wx:for="{{reminders}}" wx:key="id">{{item.text}}</view>
</view>
```

- [ ] **Step 3: Style Today**

Create a warm card layout with readable spacing. Do not use large blank technical placeholders.

- [ ] **Step 4: Preview in DevTools**

Run:

```powershell
rtk pwsh -NoProfile -Command "& 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat' preview --project 'E:\codex\Rainbow-Cats-Personal-WeChat-MiniProgram-main\Rainbow-Cats-Personal-WeChat-MiniProgram-main' --qr-format image --qr-output 'preview-qrcode.png' --info-output 'preview-info.json' --lang zh"
```

Expected: preview succeeds. If `coupleApi` has not been deployed, simulator may show cloud call errors; page should still compile.

---

### Task 7: Cloud Mutations For Points, Tasks, Bonus Entries, And Reward Orders

**Files:**
- Modify: `cloudfunctions/coupleApi/index.js`
- Add tests to: `scripts/couple-points-cloud-contract.test.js`

**Interfaces:**
- Consumes: collections `Partners`, `PointAccounts`, `PointHistory`, `Tasks`, `RewardOrders`, `BonusEntries`.
- Produces actions `createTask`, `submitTask`, `confirmTask`, `createBonusEntry`, `createRewardOrder`, `acceptRewardOrder`, `completeRewardOrder`, `cancelRewardOrder`, `getPointHistory`.

- [ ] **Step 1: Add contract tests for action validation**

Append to `scripts/couple-points-cloud-contract.test.js`:

```js
test('createTask rejects missing performerRole and title', async () => {
  const result = await cloudFunction.main({ action: 'createTask', payload: { points: 10 } }, { OPENID: 'unknown-openid' })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('createBonusEntry rejects non-positive points', async () => {
  const result = await cloudFunction.main({ action: 'createBonusEntry', payload: { toRole: 'ta', points: 0, reason: 'test' } }, { OPENID: 'unknown-openid' })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('createRewardOrder rejects missing reward key', async () => {
  const result = await cloudFunction.main({ action: 'createRewardOrder', payload: {} }, { OPENID: 'unknown-openid' })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})
```

- [ ] **Step 2: Run tests and verify failures**

Run:

```powershell
rtk node --test scripts/couple-points-cloud-contract.test.js
```

Expected: fail until validation handlers exist.

- [ ] **Step 3: Implement validation helpers**

Add to `cloudfunctions/coupleApi/index.js`:

```js
function requireString(payload, field) {
  if (!payload || typeof payload[field] !== 'string' || payload[field].trim() === '') {
    return `${field} is required`
  }
  return ''
}

function requirePositiveNumber(payload, field) {
  if (!payload || typeof payload[field] !== 'number' || payload[field] <= 0) {
    return `${field} must be positive`
  }
  return ''
}

function validationError(message) {
  return fail('VALIDATION_ERROR', message)
}
```

Implement action branches that return validation errors locally. Then implement database writes behind `if (cloud)` using `cloud.database()`. Keep local tests independent of live cloud DB by returning `DATABASE_UNAVAILABLE` only after validation passes and there is no live `cloud`.

- [ ] **Step 4: Define exact point mutation rules**

Inside `coupleApi`, centralize point changes in functions named:

```js
async function addPoints({ partnerRole, points, eventType, sourceId, reason }) {}
async function reservePoints({ partnerRole, points, orderId, reason }) {}
async function completeReservedPoints({ partnerRole, points, orderId, reason }) {}
async function releaseReservedPoints({ partnerRole, points, orderId, reason }) {}
```

Each function must:

- update `PointAccounts`
- insert one `PointHistory` record
- include `createdAt: db.serverDate()`

- [ ] **Step 5: Run local tests**

Run:

```powershell
rtk node --test scripts/couple-points-cloud-contract.test.js
```

Expected: pass for validation and read-only contracts.

- [ ] **Step 6: Deploy coupleApi**

Run:

```powershell
rtk pwsh -NoProfile -Command "& 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat' cloud functions deploy --env rainbow-cats-dev-d7ez3c8aa1c59ef --names coupleApi --project 'E:\codex\Rainbow-Cats-Personal-WeChat-MiniProgram-main\Rainbow-Cats-Personal-WeChat-MiniProgram-main' --remote-npm-install --lang zh"
```

Expected: deploy succeeds.

---

### Task 8: Tasks Page

**Files:**
- Modify: `miniprogram/pages/Tasks/index.js`
- Modify: `miniprogram/pages/Tasks/index.wxml`
- Modify: `miniprogram/pages/Tasks/index.wxss`
- Modify: `miniprogram/pages/Tasks/index.json`

**Interfaces:**
- Consumes: `createTask`, `submitTask`, `confirmTask`, `createBonusEntry`, `getTodayHub`.
- Produces: task list, create-task panel, submit button, confirm button, and `今天夸夸 TA` panel.

- [ ] **Step 1: Implement page modes**

Read `options.mode` in `onLoad`:

```js
onLoad(options) {
  this.setData({ mode: options.mode || 'list' })
}
```

Modes:

- `list`
- `create`
- `bonus`

- [ ] **Step 2: Implement create task form**

Fields:

- `performerRole`: `me` or `ta`
- `title`
- `description`
- `points`

Validation:

- title required
- points must be positive
- performerRole must be `me` or `ta`

- [ ] **Step 3: Implement submit and confirm actions**

Use service wrapper:

```js
await submitTask({ taskId })
await confirmTask({ taskId })
```

After success, reload list and show `任务已提交` or `积分已到账`.

- [ ] **Step 4: Implement Bonus Entry form**

Fields:

- reason
- points from preset

Submit:

```js
await createBonusEntry({ toRole: 'ta', points: this.data.bonusPoints, reason: this.data.bonusReason })
```

When current partner is `ta`, target role should be `me`. Compute target as the other Partner.

- [ ] **Step 5: Preview and manual check**

Expected:

- `今日` quick action opens the right mode.
- `今天夸夸 TA` copy appears.
- No `一定要有积分` toast remains.

---

### Task 9: Rewards Page And Category Browser

**Files:**
- Modify: `miniprogram/pages/Rewards/index.js`
- Modify: `miniprogram/pages/Rewards/index.wxml`
- Modify: `miniprogram/pages/Rewards/index.wxss`
- Modify: `miniprogram/pages/Rewards/index.json`

**Interfaces:**
- Consumes: `listRewards`, `createRewardOrder`, `acceptRewardOrder`, `completeRewardOrder`, `cancelRewardOrder`.
- Produces: left primary category rail, top filter tabs, reward card grid, reward order form, pending fulfillment panel.

- [ ] **Step 1: Load rewards and categories**

Use:

```js
const result = await listRewards()
this.setData({
  rewards: result.data.rewards,
  categories: result.data.categories,
  activeCategory: result.data.categories[0].key,
  activeFilter: '全部',
})
```

- [ ] **Step 2: Implement category filtering**

Rules:

- Left rail selects `activeCategory`.
- Top filter selects `activeFilter`.
- Right grid shows rewards whose category matches or whose tags match current filter.
- `她爱吃的` should prioritize rewards tagged with known preferences.

- [ ] **Step 3: Implement reward cards**

Each card displays:

- cute illustration marker from `visual`
- reward name
- point price
- tags
- `想要这个` button

Do not show brand logos.

- [ ] **Step 4: Implement order form**

Fields:

- item detail
- brand/store
- size
- sweetness
- ice level
- notes
- deliveryWindow

Default notes for TA's food preferences include:

```txt
不加香菜，不加折耳根
```

- [ ] **Step 5: Implement order state actions**

Buttons:

- pending order for fulfiller: `接单`
- accepted order for fulfiller: `已完成`
- pending/accepted order: `取消`

Show canceled orders in history, not active pending fulfillment.

- [ ] **Step 6: Manual preview**

Expected:

- `暖心补给` exists.
- `随便哄哄` does not appear.
- Category layout is not a flat text-only list.

---

### Task 10: Us Page, Point History, Preferences, And Special Dates

**Files:**
- Modify: `miniprogram/pages/Us/index.js`
- Modify: `miniprogram/pages/Us/index.wxml`
- Modify: `miniprogram/pages/Us/index.wxss`
- Modify: `miniprogram/pages/Us/index.json`

**Interfaces:**
- Consumes: `getPointHistory`, `getCoupleProfile`, `getTodayHub`.
- Produces: `我们的积分`, `积分明细`, preferences, dislikes, special dates, light countdowns.

- [ ] **Step 1: Load profile and history**

Use:

```js
const [profile, history] = await Promise.all([
  getCoupleProfile(),
  getPointHistory({ limit: 50 }),
])
```

- [ ] **Step 2: Render point history**

Rows:

- `+30 今天夸夸 TA：给我点了奶茶`
- `+80 完成任务：早点休息`
- `-80 兑换奖励：奶茶`
- `退回 80 订单取消：今天不方便`

Use event type from `PointHistory` to choose sign and label.

- [ ] **Step 3: Render preferences**

Show:

- 喜欢：甜食、巧克力、蒜蓉小龙虾、炸酱面、双椒牛肉面、干板鸡杂面、宜宾燃面
- 不吃：香菜、折耳根

- [ ] **Step 4: Render special dates**

Show:

- 她的生日：1 月 5 日
- 第一次送花：2026 年 8 月 15 日
- 七夕：每年七夕

Use simple countdown for solar dates. If lunar conversion is not implemented in first pass, display 七夕 as a named annual reminder without countdown; do not pretend to compute it.

---

### Task 11: Cloud Database Collections And Deployment

**Files:**
- Modify: `scripts/validate-couple-points-redesign.js` if collection validation is added.
- No code changes are required for manual cloud collection creation.

**Interfaces:**
- Consumes: cloud env `rainbow-cats-dev-d7ez3c8aa1c59ef`.
- Produces: cloud collections needed by `coupleApi`.

- [ ] **Step 1: Create semantic collections in CloudBase console**

Create:

- `Partners`
- `PointAccounts`
- `PointHistory`
- `Tasks`
- `TaskTemplates`
- `Rewards`
- `RewardOrders`
- `BonusEntries`
- `SpecialDates`

Recommended permission type for first pass: all user read, creator write, because cloud functions operate with admin privileges. If stricter rules are configured, verify every `coupleApi` action still works from the Mini Program.

- [ ] **Step 2: Deploy coupleApi**

Run:

```powershell
rtk pwsh -NoProfile -Command "& 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat' cloud functions deploy --env rainbow-cats-dev-d7ez3c8aa1c59ef --names coupleApi --project 'E:\codex\Rainbow-Cats-Personal-WeChat-MiniProgram-main\Rainbow-Cats-Personal-WeChat-MiniProgram-main' --remote-npm-install --lang zh"
```

- [ ] **Step 3: Generate preview QR**

Run:

```powershell
rtk pwsh -NoProfile -Command "& 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat' preview --project 'E:\codex\Rainbow-Cats-Personal-WeChat-MiniProgram-main\Rainbow-Cats-Personal-WeChat-MiniProgram-main' --qr-format image --qr-output 'preview-qrcode.png' --info-output 'preview-info.json' --lang zh"
```

- [ ] **Step 4: Bind OpenIDs**

Manual flow:

1. User scans preview QR.
2. Private Gate displays current OpenID.
3. Put that OpenID into the `me` Partner in `miniprogram/config/coupleProfile.js` and `cloudfunctions/coupleApi/coupleProfile.js`.
4. Partner scans preview QR.
5. Put partner OpenID into the `ta` Partner.
6. Redeploy `coupleApi`.
7. Preview again.

Keep nicknames as `我` and `TA` until user provides final names.

---

### Task 12: End-To-End Verification

**Files:**
- Modify only files required by defects found during verification.

**Interfaces:**
- Consumes: all prior tasks.
- Produces: a verified preview build ready for user and partner testing.

- [ ] **Step 1: Run local tests**

Run:

```powershell
rtk node --test scripts/*.test.js
rtk node scripts/validate-couple-points-redesign.js
```

Expected: all tests pass and redesign validator passes.

- [ ] **Step 2: Preview QR**

Run preview command from Task 11.

Expected: `preview-qrcode.png` exists and `preview-info.json` reports package size.

- [ ] **Step 3: Phone checks**

Check on phone:

- bound user enters Warm Entry and can reach `今日`
- unknown user sees Private Gate
- `今日 / 任务 / 奖励 / 我们` tabs open
- `今天夸夸 TA` creates a positive entry for the other Partner
- created task enters待完成
- submitted task enters待确认
- confirmed task adds points only to Task Performer
- reward order enters待接单 and points show待兑现
- canceled order releases待兑现 points
- completed reward order deducts points and appears in积分明细

- [ ] **Step 4: Update handoff summary**

At the end of implementation, summarize:

- changed files
- cloud collections created
- cloud functions deployed
- preview QR location
- tests run and results
- remaining decisions from the user
