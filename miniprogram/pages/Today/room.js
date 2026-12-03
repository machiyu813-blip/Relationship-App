const { worldRequest, newRequestId } = require('../Together/shared')

// Percent coordinates use the uncropped 3:4 scene; paths stay on the visible floor.
const scenes = [
  { id: 'window', name: '客厅', image: '/homeScenes/images/window.jpg', cat: { x: 74, y: 94.5, scale: .60 },
    path: [[74, 94.5, .60], [88, 94.5, .60]],
    foreground: [{ id: 'near-bookcase', patch: [71.5, 17, 13.7, 54.3] }],
    spots: [
      { id: 'window-chair', name: '小坐垫下面', x: 55, y: 79, effect: 'cushion', patch: [44, 75, 22, 8], response: '把小坐垫挪开一点，看看下面。' },
      { id: 'window-desk', name: '电脑木桌旁', x: 36, y: 37, effect: 'drawer', patch: [31, 36, 12, 3], response: '在电脑木桌边找一找。' },
    ] },
  { id: 'entry', name: '展示柜前', image: '/homeScenes/images/entry.jpg', cat: { x: 58, y: 91, scale: .60 }, path: [[58, 91, .60], [78, 91, .60]],
    spots: [
      { id: 'entry-shelf', name: '展示柜', x: 28, y: 35, effect: 'cabinet', patch: [15, 29, 25, 14], response: '轻轻看看展示柜，找找熟悉的小物。' },
      { id: 'entry-bowl', name: '猫碗旁', x: 25, y: 83, effect: 'bowl', patch: [16, 79, 19, 8], response: '碰了碰猫碗，小猫看了过来。' },
    ] },
  { id: 'bedroom', name: '卧室一角', image: '/homeScenes/images/bedroom.jpg', cat: { x: 42, y: 95.5, scale: .60 }, path: [[42, 95.5, .60], [65, 95.5, .60]],
    spots: [
      { id: 'bedroom-pillow', name: '枕头下面', x: 62.5, y: 38.5, effect: 'pillow', patch: [50, 35, 25, 7], response: '掀起枕头，看看下面藏着什么。' },
      { id: 'bedroom-drawer', name: '床头柜', x: 46, y: 39, effect: 'drawer', patch: [40, 36, 13, 5], response: '轻轻拉开床头柜。' },
    ] },
]
const locations = scenes.flatMap(scene => scene.spots.map(spot => ({ id: spot.id, name: scene.name + ' · ' + spot.name })))
const locate = id => locations.find(item => item.id === id)
const sceneFor = id => scenes.find(scene => scene.id === id) || scenes[0]
const current = (page, epoch) => page.visible && page.roomActive && page.roomEpoch === epoch
const canTouch = page => page.visible && page.roomActive && page.roomSceneVisible !== false && page.data.roomAssetsReady && !page.data.homePanel
const canWalk = page => canTouch(page) && page.data.roomMotion && !page.data.roomBookOpen && !page.data.roomFrameOpen && !page.data.roomCatPaused
const catPosition = page => [page.data.roomCatX, page.data.roomCatY, page.data.roomCatScale]
const rounded = value => Math.round(value * 1000) / 1000
// Measured solid-paw baselines in the 384px cells of the current atlas.
const catFeet = [[337, 344, 337, 345], [351, 347, 347, 337]]
const catContact = [[[17.19,86.72],[16.67,84.9],[14.84,85.16],[17.71,92.19]],[[12.76,73.44],[17.19,68.49],[17.97,71.09],[14.32,86.98]]]
function catPose(pose, frame = 0, facing = 1) {
  const row = pose === 'walk' ? 0 : 1
  const col = pose === 'sleep' ? 3 : pose === 'pet' ? 1 : pose === 'nuzzle' ? 2 : pose === 'walk' ? frame % 4 : 0
  const [left, right] = catContact[row][col]
  return { roomCatPose: pose, roomCatFrameX: col ? -col * 210 : 0, roomCatFrameY: row ? -210 : 0,
    roomCatFootOffset: rounded((384 - catFeet[row][col]) * 210 / 384),
    roomCatShadowLeft: rounded((facing < 0 ? 100 - right : left) - 2), roomCatShadowWidth: rounded(right - left + 4) }
}
function foregroundStyles(scene) {
  return (scene.foreground || []).map(item => ({ ...item,
    patchStyle: `left:${item.patch[0]}%;top:${item.patch[1]}%;width:${item.patch[2]}%;height:${item.patch[3]}%`,
    imageStyle: `left:${-item.patch[0] * 7.5}rpx;top:${-item.patch[1] * 10}rpx`,
  }))
}
function propPatches(scene) {
  const patches = scene.id === 'window' ? [
    { id: 'cabinet', image: 'window-clean', patch: [16, 64.5, 8.7, 9.4] },
    { id: 'book', image: 'window-clean', patch: [75.1, 43.2, 2, 5.3] },
  ] : scene.id === 'bedroom' ? [
    { id: 'pillow', image: 'bedroom-clean', patch: [49.2, 34.9, 27, 7.6] },
    { id: 'drawer-front', image: 'bedroom', patch: [41.1, 38.2, 12, 4.6] },
  ] : []
  return patches.map(item => ({ ...item,
    patchStyle: `left:${item.patch[0]}%;top:${item.patch[1]}%;width:${item.patch[2]}%;height:${item.patch[3]}%`,
    imageStyle: `left:${-item.patch[0] * 7.5}rpx;top:${-item.patch[1] * 10}rpx`,
  }))
}
function decorate(item) {
  return { ...item, locationName: (locate(item.locationId) || {}).name || '小屋里',
    dateLabel: item.createdAt ? new Date(item.createdAt + 28800000).toISOString().slice(0, 10).replace(/-/g, '.') : '',
    authorName: item.authorRole === 'me' ? '小马' : '鸭鸭',
  }
}
function spotStyles(scene) {
  return scene.spots.map(spot => ({ ...spot,
    patchStyle: `left:${spot.patch[0]}%;top:${spot.patch[1]}%;width:${spot.patch[2]}%;height:${spot.patch[3]}%`,
    imageStyle: `left:${-spot.patch[0] * 7.5}rpx;top:${-spot.patch[1] * 10}rpx`,
  }))
}
const roomData = {
  roomScenes: scenes.map(({ id, name }) => ({ id, name })),
  roomSceneId: scenes[0].id, roomImage: scenes[0].image, roomSpots: spotStyles(scenes[0]), roomForeground: foregroundStyles(scenes[0]),
  roomPropPatches: propPatches(scenes[0]),
  roomLocations: locations, roomDraftLocation: locations[0].id, roomLocationIndex: 0,
  roomAssetsReady: false, roomAssetsRequested: false, roomAssetAttempt: 0, roomAssetsLoading: false, roomAssetError: '', roomBound: false,
  roomMotion: true, roomHints: false, roomCurtainOpen: true, roomLampOn: true,
  roomCatX: 74, roomCatY: 94.5, roomCatScale: .60, ...catPose('sit'), roomCatFacing: 1,
  roomCatWalking: false, roomCatPetted: false, roomCatPaused: false, roomObject: '', roomFeedback: '',
  roomBookOpen: false, roomBookPage: 0, roomFrameOpen: false, roomCabinetOpen: false, roomDrawerOpen: false,
  roomPillowNote: false, roomCushionLifted: false, roomCushionNote: false,
  roomInbox: [], roomInboxCursor: '', roomInboxLoading: false, roomInboxError: '',
  roomHistoryTabId: '', roomHistory: [], roomHistoryCursor: '', roomHistoryLoading: false, roomHistoryError: '',
  roomFormOpen: false, roomDraftHint: '', roomDraftText: '', roomBusy: false, roomError: '', roomReader: null,
}
const roomMethods = {
  roomStart() {
    if (!this.visible) return
    if (this.roomActive) return this.loadRoomInbox()
    this.roomActive = true
    this.roomEpoch = (this.roomEpoch || 0) + 1
    if (!Number.isInteger(this.roomWalkIndex)) this.roomWalkIndex = sceneFor(this.data.roomSceneId).startIndex || 0
    let disabled = false, hintsOn = false
    try { disabled = wx.getStorageSync('room-motion-disabled') === true; hintsOn = wx.getStorageSync('room-hints-disabled') === false } catch (_) {}
    this.setData({ roomBound: true, roomMotion: !disabled, roomHints: hintsOn, roomCatPaused: false })
    this.roomSceneVisible = true
    if (wx.createIntersectionObserver) {
      const epoch = this.roomEpoch
      this.roomObserver = wx.createIntersectionObserver(this, { thresholds: [0] })
      this.roomObserver.relativeToViewport().observe('.home-scene', result => {
        if (!current(this, epoch)) return
        this.roomSceneVisible = result.intersectionRatio > 0
        if (this.roomSceneVisible) this.resumeRoomCat()
        else {
          this.pauseRoomCat()
          clearTimeout(this.roomObjectTimer); this.roomObjectTimer = null
          this.setData({ roomObject: '', roomCushionLifted: false })
        }
      })
    }
    this.loadRoomAssets()
    return this.loadRoomInbox()
  },
  roomStop() {
    this.roomActive = false
    this.roomEpoch = (this.roomEpoch || 0) + 1
    this.stopRoomTimers()
    clearTimeout(this.roomAssetTimer); this.roomAssetTimer = null
    clearTimeout(this.roomAssetMountTimer); this.roomAssetMountTimer = null
    if (this.roomObserver) { this.roomObserver.disconnect(); this.roomObserver = null }
    this.roomInboxPending = false
    this.roomHistoryVersion = (this.roomHistoryVersion || 0) + 1
    this.roomPendingWrite = null
    this.setData({ roomBound: false, roomAssetsReady: false, roomAssetsRequested: false, roomAssetsLoading: false, roomCatWalking: false, roomCatPetted: false,
      roomObject: '', roomFeedback: '', roomInbox: [], roomInboxCursor: '', roomInboxLoading: false,
      roomPillowNote: false, roomCushionNote: false, roomCushionLifted: false,
      roomBookOpen: false, roomFrameOpen: false, roomCabinetOpen: false, roomDrawerOpen: false,
      roomHistory: [], roomHistoryCursor: '', roomHistoryTabId: '', roomHistoryLoading: false,
      roomReader: null, roomFormOpen: false, roomDraftHint: '', roomDraftText: '', roomBusy: false, roomError: '',
    })
  },
  stopRoomTimers() {
    this.pauseRoomCat()
    for (const key of ['roomCatTimer', 'roomFrameTimer', 'roomPetTimer', 'roomObjectTimer']) {
      clearTimeout(this[key]); this[key] = null
    }
  },
  loadRoomAssets() {
    if (!this.roomActive || !this.visible || !this.data.roomBound) return
    clearTimeout(this.roomAssetTimer); this.roomAssetTimer = null
    clearTimeout(this.roomAssetMountTimer); this.roomAssetMountTimer = null
    this.pauseRoomCat()
    const epoch = this.roomEpoch, requestId = this.data.roomAssetAttempt + 1, src = this.data.roomImage
    // The async component loads its own subpackage. A mounted placeholder is not image readiness.
    this.setData({ roomAssetAttempt: requestId, roomAssetsRequested: false, roomAssetsReady: false, roomAssetsLoading: true, roomAssetError: '' }, () => {
      const mount = () => {
        this.roomAssetMountTimer = null
        if (!current(this, epoch) || this.data.roomAssetAttempt !== requestId) return
        this.roomAssetTimer = setTimeout(() => this.roomImageError({ detail: { src, requestId } }), 12000)
        this.setData({ roomAssetsRequested: true })
      }
      if (typeof wx.nextTick === 'function') wx.nextTick(mount)
      else this.roomAssetMountTimer = setTimeout(mount, 0)
    })
  },
  roomImageLoaded(e) {
    const detail = e && e.detail || {}
    if (!this.roomActive || !this.visible || !this.data.roomAssetsRequested || detail.src !== this.data.roomImage || detail.requestId !== this.data.roomAssetAttempt) return
    clearTimeout(this.roomAssetTimer); this.roomAssetTimer = null
    this.setData({ roomAssetsReady: true, roomAssetsLoading: false, roomAssetError: '' })
    this.resumeRoomCat()
  },
  roomImageError(e) {
    const detail = e && e.detail || {}
    if (!this.roomActive || !this.visible || !this.data.roomAssetsRequested || detail.src !== this.data.roomImage || detail.requestId !== this.data.roomAssetAttempt) return
    clearTimeout(this.roomAssetTimer); this.roomAssetTimer = null
    this.stopRoomTimers()
    this.setData({ roomAssetsReady: false, roomAssetsRequested: false, roomAssetsLoading: false, roomAssetError: '这幅小屋画面没能打开，点这里重试。' })
  },
  switchRoom(e) {
    const scene = sceneFor(e.currentTarget.dataset.scene)
    if (scene.id === this.data.roomSceneId) return
    this.stopRoomTimers()
    this.roomWalkIndex = scene.startIndex || 0
    this.roomCatJourney = null
    if (this.closeHomePanel) this.closeHomePanel()
    this.setData({ roomSceneId: scene.id, roomImage: scene.image, roomSpots: spotStyles(scene),
      roomForeground: foregroundStyles(scene), roomCushionLifted: false, roomCatPaused: false,
      roomPropPatches: propPatches(scene),
      roomBookOpen: false, roomFrameOpen: false, roomCabinetOpen: false, roomDrawerOpen: false,
      roomObject: '', roomFeedback: '', roomCatX: scene.cat.x, roomCatY: scene.cat.y,
      roomCatScale: scene.cat.scale || 1,
      roomCatWalking: false, roomCatPetted: false, roomCatFacing: 1, ...catPose('sit'),
      roomCurtainOpen: true, roomLampOn: true,
    })
    this.loadRoomAssets()
  },
  toggleRoomMotion() {
    const roomMotion = !this.data.roomMotion
    this.stopRoomTimers()
    this.setData({ roomMotion, roomCatWalking: false, roomCatPetted: false, roomCatPaused: !roomMotion, roomObject: '', ...catPose('sit', 0, this.data.roomCatFacing) })
    try { wx.setStorageSync('room-motion-disabled', !roomMotion) } catch (_) {}
    if (roomMotion) this.startRoomCat()
  },
  toggleRoomHints() {
    const roomHints = !this.data.roomHints
    this.setData({ roomHints })
    try { wx.setStorageSync('room-hints-disabled', !roomHints) } catch (_) {}
  },
  pauseRoomCat() {
    for (const key of ['roomCatTimer', 'roomFrameTimer', 'roomPetTimer']) {
      clearTimeout(this[key]); this[key] = null
    }
    // Coordinates already match the displayed frame: no CSS position tween to jump ahead.
    this.setData({ roomCatPaused: true, roomCatWalking: false, roomCatPetted: false,
      ...catPose('sit', 0, this.data.roomCatFacing) })
  },
  resumeRoomCat() {
    this.setData({ roomCatPaused: false })
    this.startRoomCat(600)
  },
  startRoomCat(delay = 1200) {
    clearTimeout(this.roomCatTimer)
    this.roomCatTimer = null
    if (!canWalk(this) || this.data.roomCatPetted || this.roomFrameTimer) return
    const epoch = this.roomEpoch
    this.roomCatTimer = setTimeout(() => {
      this.roomCatTimer = null
      if (!current(this, epoch) || !canWalk(this)) return
      const scene = sceneFor(this.data.roomSceneId)
      const nextIndex = this.roomCatJourney ? this.roomCatJourney.index : ((this.roomWalkIndex || 0) + 1) % scene.path.length
      const [x, y, scale = 1] = scene.path[nextIndex]
      const from = catPosition(this), to = [x, y, scale]
      const distance = Math.hypot((x - from[0]) * .75, y - from[1])
      const duration = Math.max(600, distance / (4.5 * (scale + from[2]) / 2) * 1000)
      const journey = { index: nextIndex, from, to, startedAt: Date.now(), duration }
      this.roomCatJourney = journey
      const facing = x < from[0] ? -1 : 1
      this.setData({ roomCatFacing: facing, roomCatWalking: true, ...catPose('walk', 0, facing) })
      const animate = () => {
        this.roomFrameTimer = null
        if (!current(this, epoch) || !canWalk(this) || this.roomCatJourney !== journey) return
        const progress = Math.min(1, (Date.now() - journey.startedAt) / duration)
        const position = from.map((value, i) => rounded(value + (to[i] - value) * progress))
        this.setData({ roomCatX: position[0], roomCatY: position[1], roomCatScale: position[2],
          ...catPose('walk', Math.floor((Date.now() - journey.startedAt) / 160), facing) })
        if (progress >= 1) {
          this.roomWalkIndex = nextIndex
          this.roomCatJourney = null
          this.roomRestCount = (this.roomRestCount || 0) + 1
          const sleeping = this.roomRestCount % 3 === 2
          this.setData({ roomCatWalking: false, ...catPose(sleeping ? 'sleep' : 'sit', 0, facing) })
          this.startRoomCat(sleeping ? 11000 : this.roomRestCount % 2 ? 4200 : 6200); return
        }
        this.roomFrameTimer = setTimeout(animate, 66)
      }
      animate()
    }, delay)
  },
  petRoomCat() {
    if (!canTouch(this) || this.data.roomBookOpen || this.data.roomFrameOpen || this.data.roomCatPetted) return false
    this.pauseRoomCat()
    this.setData({ roomCatPaused: false, roomCatWalking: false, roomCatPetted: true, ...catPose('pet', 0, this.data.roomCatFacing),
      roomFeedback: `${this.data.space && this.data.space.catName || '小猫'}舒服地眯起了眼。`,
    })
    const epoch = this.roomEpoch
    if (this.data.roomMotion) this.roomFrameTimer = setTimeout(() => {
      this.roomFrameTimer = null
      if (current(this, epoch) && !this.data.homePanel && this.roomSceneVisible !== false) this.setData(catPose('nuzzle', 0, this.data.roomCatFacing))
    }, 650)
    this.roomPetTimer = setTimeout(() => {
      if (!current(this, epoch)) return
      this.setData({ roomCatPetted: false, ...catPose('sit', 0, this.data.roomCatFacing), roomFeedback: '' })
      this.startRoomCat(600)
    }, 1800)
    return true
  },
  toggleRoomBook() {
    if (!canTouch(this) || this.data.roomSceneId !== 'window' || this.data.roomFrameOpen) return
    if (this.data.roomBookOpen) { this.closeRoomBook(); return }
    this.pauseRoomCat()
    this.setData({ roomBookOpen: true, roomBookPage: 0 })
  },
  turnRoomBookPage() {
    if (canTouch(this) && this.data.roomBookOpen) this.setData({ roomBookPage: this.data.roomBookPage ? 0 : 1 })
  },
  closeRoomBook() {
    this.setData({ roomBookOpen: false, roomBookPage: 0 })
    if (canTouch(this)) this.resumeRoomCat()
  },
  toggleRoomCabinet() {
    if (!canTouch(this) || this.data.roomSceneId !== 'window' || this.data.roomBookOpen || this.data.roomFrameOpen) return
    this.setData({ roomCabinetOpen: !this.data.roomCabinetOpen })
  },
  toggleRoomDrawer() {
    if (!canTouch(this) || this.data.roomSceneId !== 'bedroom') return
    const open = !this.data.roomDrawerOpen
    this.setData({ roomDrawerOpen: open, roomObject: open ? 'bedroom-drawer' : '' })
    const note = open && this.data.roomInbox.find(item => item.locationId === 'bedroom-drawer')
    if (note) this.discoverRoomSurprise({ currentTarget: { dataset: { id: note.id } } })
  },
  openRoomFrame() {
    if (!canTouch(this) || this.data.roomBookOpen) return
    this.pauseRoomCat()
    this.setData({ roomFrameOpen: true })
  },
  closeRoomFrame() {
    this.setData({ roomFrameOpen: false })
    if (canTouch(this)) this.resumeRoomCat()
  },
  writeAtCushion() {
    if (!canTouch(this) || this.data.roomSceneId !== 'window' || !this.data.roomCushionLifted || this.data.roomBookOpen || this.data.roomFrameOpen) return
    this.setData({ homePanel: 'actions', homePanelAnchor: 'home-room-form', roomReader: null, roomFormOpen: true,
      roomDraftLocation: 'window-chair', roomLocationIndex: locations.findIndex(item => item.id === 'window-chair'), roomFeedback: '' })
    this.pauseRoomCat()
  },
  touchRoomObject(e) {
    if (!canTouch(this) || this.data.roomBookOpen || this.data.roomFrameOpen) return
    const spot = sceneFor(this.data.roomSceneId).spots.find(item => item.id === e.currentTarget.dataset.location)
    if (!spot) return
    clearTimeout(this.roomObjectTimer)
    if (spot.id === 'window-chair') {
      const lifted = !this.data.roomCushionLifted
      this.setData({ roomCushionLifted: lifted, roomObject: lifted ? spot.id : '', roomFeedback: spot.response })
      if (!lifted) return
      const hidden = this.data.roomInbox.find(item => item.locationId === spot.id)
      if (hidden) { this.discoverRoomSurprise({ currentTarget: { dataset: { id: hidden.id } } }); return }
      return
    }
    this.setData({ roomObject: this.data.roomObject === spot.id ? '' : spot.id, roomFeedback: spot.response,
      ...(spot.effect === 'pillow' ? { roomDrawerOpen: false } : {}) })
    if (spot.effect !== 'pillow') {
      const epoch = this.roomEpoch
      this.roomObjectTimer = setTimeout(() => {
        if (current(this, epoch)) this.setData({ roomObject: '', roomFeedback: '' })
      }, 2400)
    }
    const hidden = this.data.roomInbox.find(item => item.locationId === spot.id)
    if (hidden) this.discoverRoomSurprise({ currentTarget: { dataset: { id: hidden.id } } })
  },
  toggleRoomCurtain() {
    if (!canTouch(this) || this.data.roomSceneId !== 'window') return
    this.setData({ roomCurtainOpen: !this.data.roomCurtainOpen, roomFeedback: this.data.roomCurtainOpen ? '把窗边的光收柔一点。' : '让窗边亮起来。' })
  },
  toggleRoomLamp() {
    if (!canTouch(this) || this.data.roomSceneId !== 'bedroom') return
    this.setData({ roomLampOn: !this.data.roomLampOn, roomFeedback: this.data.roomLampOn ? '关好床边的小灯。' : '留一盏暖暖的小灯。' })
  },
  async loadRoomInbox(more = false) {
    if (!this.roomActive || this.roomInboxPending) return
    const epoch = this.roomEpoch
    this.roomInboxPending = true
    this.setData({ roomInboxLoading: true, roomInboxError: '' })
    try {
      const result = await worldRequest('getRoomSurprises', { tab: 'inbox', ...(more && this.data.roomInboxCursor ? { cursor: this.data.roomInboxCursor } : {}) })
      if (!current(this, epoch)) return
      const rows = (more ? this.data.roomInbox : []).concat((result.items || []).map(decorate))
      this.setData({ roomInbox: rows.filter((row, i) => rows.findIndex(x => x.id === row.id) === i), roomInboxCursor: result.nextCursor || '',
        roomPillowNote: rows.some(row => row.locationId === 'bedroom-pillow'),
        roomCushionNote: rows.some(row => row.locationId === 'window-chair'),
      })
      if (this.refreshHomeMessage) this.refreshHomeMessage()
    } catch (error) {
      if (current(this, epoch)) this.setData({ roomInboxError: error.message || '提示暂时没取到，可以再试一次。' })
    } finally {
      if (current(this, epoch)) { this.roomInboxPending = false; this.setData({ roomInboxLoading: false }) }
    }
  },
  moreRoomInbox() { return this.loadRoomInbox(Boolean(this.data.roomInboxCursor)) },
  showRoomHint(e) {
    const item = this.data.roomInbox.find(row => row.id === e.currentTarget.dataset.id)
    if (!item) return
    if (this.closeHomePanel) this.closeHomePanel()
    else { this.setData({ homePanel: '', homePanelAnchor: '' }); this.resumeRoomCat() }
    this.switchRoom({ currentTarget: { dataset: { scene: item.locationId.split('-')[0] } } })
    this.setData({ roomFeedback: item.hint, roomHints: true })
  },
  toggleRoomForm() {
    this.setData({ roomFormOpen: !this.data.roomFormOpen, roomError: '', roomReader: null })
  },
  roomDraftField(e) {
    const key = e.currentTarget.dataset.key
    if (['roomDraftHint', 'roomDraftText'].includes(key) && !this.data.roomBusy) this.setData({ [key]: e.detail.value })
  },
  chooseRoomLocation(e) {
    const index = Number(e.detail.value)
    if (locations[index]) this.setData({ roomLocationIndex: index, roomDraftLocation: locations[index].id })
  },
  async roomWrite(action, payload) {
    if (!this.roomActive || this.data.roomBusy) return null
    const epoch = this.roomEpoch, key = JSON.stringify([action, payload])
    if (!this.roomPendingWrite || this.roomPendingWrite.key !== key) this.roomPendingWrite = { key, requestId: newRequestId() }
    this.setData({ roomBusy: true, roomError: '' })
    try {
      const result = await worldRequest(action, { ...payload, requestId: this.roomPendingWrite.requestId })
      if (!current(this, epoch)) return null
      this.roomPendingWrite = null
      return result
    } catch (error) {
      if (current(this, epoch)) this.setData({ roomError: error.message || '没能收好，请再试一次。',
        ...(action === 'discoverSurprise' ? { roomFeedback: '这次没找到纸条，请再点这里试一次。' } : {}),
      })
      return null
    } finally {
      if (current(this, epoch)) this.setData({ roomBusy: false })
    }
  },
  async saveRoomSurprise() {
    const hint = this.data.roomDraftHint.trim(), text = this.data.roomDraftText.trim()
    if (!locate(this.data.roomDraftLocation) || !hint || !text || [...hint].length > 80 || [...text].length > 1000) {
      this.setData({ roomError: '选好位置，写下提示（最多 80 字）和纸条（最多 1000 字）。' }); return
    }
    const locationId = this.data.roomDraftLocation
    const result = await this.roomWrite('hideSurprise', { locationId, hint, text })
    if (!result) return
    if (locationId === 'window-chair') this.setData({ roomCushionLifted: false, roomObject: '' })
    this.setData({ roomDraftHint: '', roomDraftText: '', roomFormOpen: false, roomFeedback: '纸条已藏好，对方可以循着提示来找。' })
    await this.roomHistoryTab({ currentTarget: { dataset: { tab: 'mine' } } })
  },
  async discoverRoomSurprise(e) {
    const item = this.data.roomInbox.find(row => row.id === e.currentTarget.dataset.id)
    if (!item || this.data.roomBusy) return
    this.setData({ roomFeedback: '看看这里有没有给你的纸条…' })
    const result = await this.roomWrite('discoverSurprise', { id: item.id, locationId: item.locationId })
    if (!result) return
    const remaining = this.data.roomInbox.filter(row => row.id !== item.id)
    this.setData({ roomInbox: remaining, roomPillowNote: remaining.some(row => row.locationId === 'bedroom-pillow'),
      roomCushionNote: remaining.some(row => row.locationId === 'window-chair'),
      roomReader: result.canRead ? decorate(result) : null, roomFeedback: '找到一张留给你的纸条。',
      homePanel: 'inbox', homePanelAnchor: 'home-room-reader',
    })
    this.pauseRoomCat()
    if (this.refreshHomeMessage) this.refreshHomeMessage()
    if (this.data.roomHistoryTabId === 'found') this.roomHistoryTab({ currentTarget: { dataset: { tab: 'found' } } })
  },
  roomHistoryTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (!['found', 'mine'].includes(tab) || !this.roomActive) return
    this.roomHistoryVersion = (this.roomHistoryVersion || 0) + 1
    this.setData({ roomHistoryTabId: tab, roomHistory: [], roomHistoryCursor: '', roomHistoryLoading: false, roomHistoryError: '' })
    return this.loadRoomHistory(false)
  },
  async loadRoomHistory(more) {
    if (!this.roomActive || this.data.roomHistoryLoading || !this.data.roomHistoryTabId) return
    const epoch = this.roomEpoch, version = this.roomHistoryVersion
    this.setData({ roomHistoryLoading: true, roomHistoryError: '' })
    try {
      const result = await worldRequest('getRoomSurprises', { tab: this.data.roomHistoryTabId, ...(more && this.data.roomHistoryCursor ? { cursor: this.data.roomHistoryCursor } : {}) })
      if (!current(this, epoch) || version !== this.roomHistoryVersion) return
      const rows = (more ? this.data.roomHistory : []).concat((result.items || []).map(decorate))
      this.setData({ roomHistory: rows.filter((row, i) => rows.findIndex(x => x.id === row.id) === i), roomHistoryCursor: result.nextCursor || '' })
    } catch (error) {
      if (current(this, epoch) && version === this.roomHistoryVersion) this.setData({ roomHistoryError: error.message || '旧纸条没加载好，请再试一次。' })
    } finally {
      if (current(this, epoch) && version === this.roomHistoryVersion) this.setData({ roomHistoryLoading: false })
    }
  },
  moreRoomHistory() { return this.loadRoomHistory(Boolean(this.data.roomHistoryCursor)) },
  readRoomHistory(e) {
    const item = this.data.roomHistory.find(row => row.id === e.currentTarget.dataset.id)
    if (item && item.canRead) {
      this.setData({ roomReader: item, homePanel: 'actions', homePanelAnchor: 'home-room-reader' })
      this.pauseRoomCat()
    }
  },
  closeRoomReader() { this.setData({ roomReader: null }) },
}
module.exports = { roomData, roomMethods }
