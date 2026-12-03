const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

function home() {
  let page
  vm.runInNewContext(fs.readFileSync('miniprogram/pages/Today/index.js', 'utf8'), {
    Page: value => { page = value },
    require(name) {
      if (name.endsWith('/shared')) return { live: () => ({}) }
      if (name === './room') return { roomData: { roomBound: false }, roomMethods: {} }
      return {}
    },
  })
  page.setData = value => Object.assign(page.data, value)
  page.pauseRoomCat = () => { page.paused = true }
  page.resumeRoomCat = () => { page.paused = false }
  return page
}

test('the home background fills the usable viewport without cropping or stretching the room', () => {
  for (const [width, height] of [[390,671],[320,420],[430,780],[667,320]]) {
    const page = home()
    page.sizeHomeScene({ windowWidth: width, windowHeight: height })
    assert.equal(page.data.homeSceneHeight, height)
    const roomHeight = width * 4 / 3 * page.data.homeSceneScale
    const roomWidth = width * page.data.homeSceneScale
    assert.ok(roomHeight <= height + .01 && roomWidth <= width + .01)
    assert.ok(Math.abs(roomHeight / roomWidth - 4 / 3) < .0001)
    assert.ok(page.data.homeSceneOffset >= 0)
    assert.ok(page.data.homeSceneOffset + roomHeight <= height + .01)
  }
})

test('the direct note entry requires identity and opening or closing the panel controls cat motion', () => {
  const page = home()
  assert.equal(typeof page.openHomeNote, 'function')
  page.openHomeNote()
  assert.equal(page.data.homePanel, '')
  page.data.roomBound = true
  page.openHomeNote()
  assert.equal(page.data.homePanel, 'actions')
  assert.equal(page.data.roomFormOpen, true)
  assert.equal(page.data.homePanelAnchor, 'home-room-form')
  assert.equal(page.paused, true)
  page.closeHomePanel()
  assert.equal(page.data.homePanel, '')
  assert.equal(page.paused, false)
})

test('home load failures keep a short retry message instead of rendering raw diagnostics', () => {
  const template = fs.readFileSync('miniprogram/pages/Today/index.wxml', 'utf8')
  assert.doesNotMatch(template, />\s*{{\s*error\s*}}/)
  assert.equal((template.match(/小屋暂时没连上/g) || []).length, 2)
  assert.match(template, /class="home-outside-error" bindtap="retry">小屋暂时没连上/)
})
