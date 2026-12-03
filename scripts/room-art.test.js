const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function art() {
  let definition
  const file = path.join(__dirname, '../miniprogram/homeScenes/components/room-art/index.js')
  assert.ok(fs.existsSync(file), 'room artwork must load from its own subpackage component')
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Component: value => { definition = value } })
  const events = []
  const component = { ...definition.methods, data: { ...definition.data, src: '' },
    setData(value) { Object.assign(this.data, value) },
    triggerEvent(type, detail) { events.push({ type, detail }) },
  }
  return { component, events }
}

test('room art resolves every local scene and overlay inside its own subpackage', () => {
  const { component } = art()
  for (const [source, file] of [['/homeScenes/images/window.jpg', 'window.jpg'], ['entry', 'entry.jpg'],
    ['bedroom', 'bedroom.jpg'], ['pillow', 'pillow.png'], ['cat-atlas', 'cat-atlas.png']]) {
    component.updateSource(source)
    assert.equal(component.data.imageSrc, '/homeScenes/images/' + file)
    assert.ok(fs.existsSync(path.join(__dirname, '../miniprogram', component.data.imageSrc)))
  }
})

test('room art forwards real image load and failure events for the page retry lifecycle', () => {
  const { component, events } = art()
  component.data.src = '/homeScenes/images/window.jpg'
  component.data.requestId = 4
  component.loaded({ detail: { width: 1086, height: 1448 } })
  component.failed({ detail: { errMsg: 'image resource unavailable' } })
  assert.equal(events[0].type, 'load')
  assert.equal(events[0].detail.src, component.data.src)
  assert.equal(events[0].detail.width, 1086)
  assert.equal(events[0].detail.height, 1448)
  assert.equal(events[0].detail.requestId, 4)
  assert.equal(events[1].type, 'error')
  assert.equal(events[1].detail.errMsg, 'image resource unavailable')
  assert.equal(events[1].detail.requestId, 4)
  component.updateSource('https://example.com/private.jpg')
  assert.equal(component.data.imageSrc, '')
  assert.equal(events[2].type, 'error')
})
