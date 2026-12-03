const images = {
  entry: '/homeScenes/images/entry.jpg',
  window: '/homeScenes/images/window.jpg',
  bedroom: '/homeScenes/images/bedroom.jpg',
  pillow: '/homeScenes/images/pillow.png',
  'cat-atlas': '/homeScenes/images/cat-atlas.png',
  'window-clean': '/homeScenes/images/window-clean.jpg',
  'bedroom-clean': '/homeScenes/images/bedroom-clean.jpg',
  'props-atlas': '/homeScenes/images/props-atlas.png',
}

Component({
  properties: {
    src: { type: String, value: '', observer: 'updateSource' },
    mode: { type: String, value: 'scaleToFill' },
    requestId: { type: Number, value: 0 },
  },
  data: { imageSrc: '' },
  methods: {
    updateSource(src) {
      const key = src.replace(/^\/homeScenes\/images\//, '').replace(/\.(jpg|png)$/, '')
      const file = Object.prototype.hasOwnProperty.call(images, key) ? images[key] : ''
      this.setData({ imageSrc: file })
      if (src && !file) this.triggerEvent('error', { src, requestId: this.data.requestId, errMsg: 'Unknown room artwork' })
    },
    loaded(event) {
      this.triggerEvent('load', { ...event.detail, src: this.data.src, requestId: this.data.requestId })
    },
    failed(event) {
      this.triggerEvent('error', { ...event.detail, src: this.data.src, requestId: this.data.requestId })
    },
  },
})
