const { mutate, worldRequest, newRequestId } = require('../Together/shared')
const { ensureIdentity } = require('../../services/worldUi')
const {
  choosePhoto,
  uploadVoice,
  readMedia,
} = require('../../services/worldMedia')
function acceptsAttachment(kind, mediaKind) {
  return (kind === 'timed' && ['image', 'voice'].includes(mediaKind)) ||
    (kind === 'voice' && mediaKind === 'voice')
}
function textError(kind, text) {
  const limit = kind === 'timed' ? 2000 : 300
  return [...text].length > limit ? `当前类型最多 ${limit} 字，正文已保留，请缩短后再保存或寄出。` : ''
}
Page({
  data: {
    type: 'letter',
    kind: 'note',
    text: '',
    textCount: 0,
    theme: '',
    title: '',
    optionRows: [{ id: 1, value: '' }, { id: 2, value: '' }],
    date: '',
    time: '20:00',
    busy: false,
  },
  onLoad(q) {
    this.query = q
    const type = ['letter', 'photo', 'decision'].includes(q.type) ? q.type : 'letter'
    this.query = { ...q, type }
    this.setData({ type, blocked: true })
    wx.setNavigationBarTitle?.({ title: { letter: '写给你', photo: '双人合拍', decision: '一起决定' }[type] })
  },
  async authorize(q, epoch) {
    this.setData({ type: q.type || 'letter', blocked: true })
    try {
      const partner = await ensureIdentity()
      if (this.epoch !== epoch) return
      if (this.owner && this.owner !== partner.role)
        throw Error('身份已变化，请重新打开')
      this.owner = partner.role
      this.setData({ recipient: partner.role === 'me' ? '鸭鸭' : '小马' })
      if (this.initialized) {
        this.setData({ blocked: false })
        return
      }
      if (q.id && q.type === 'decision') {
        const d = await worldRequest('getActivity', {
          id: q.id,
          type: 'decision',
        })
        if (this.epoch !== epoch) return
        this.setData({ title: d.title, optionRows: d.options.map((value, index) => ({ id: index + 1, value })) })
      } else if (q.id) {
        const d = await worldRequest('getActivity', {
          type: 'letter',
          id: q.id,
        })
        if (this.epoch !== epoch) return
        this.setData({
          id: d.id,
          version: d.version,
          text: d.text || '',
          textCount: [...(d.text || '')].length,
          kind: d.kind,
          unlockAt: d.unlockAt || 0,
          mediaId: d.mediaId || '',
          attachmentKind: d.mediaKind || '',
          ...(d.unlockAt
            ? {
                date: new Date(d.unlockAt + 28800000)
                  .toISOString()
                  .slice(0, 10),
                time: new Date(d.unlockAt + 28800000)
                  .toISOString()
                  .slice(11, 16),
              }
            : {}),
        })
        if (d.mediaId && d.mediaKind === 'image') {
          try {
            const photoPath = await readMedia(d.mediaId)
            if (this.epoch !== epoch) return
            this.setData({ photoPath })
          } catch (error) {
            if (this.epoch !== epoch) return
            this.setData({ error: error.message })
          }
        }
      }
      this.initialized = true
      this.setData({ blocked: false })
    } catch (e) {
      if (this.epoch !== epoch) return
      this.initialized = false
      this.attachmentGeneration = (this.attachmentGeneration || 0) + 1
      this.setData({
        error: e.message,
        blocked: true,
        text: '',
        textCount: 0,
        title: '',
        optionRows: [{ id: 1, value: '' }, { id: 2, value: '' }],
        theme: '',
        mediaId: '',
        voicePath: '',
        photoPath: '',
        date: '',
        id: '',
        version: 0,
      })
    }
  },
  field(e) {
    const key = e.currentTarget.dataset.key
    this.setData({ [key]: e.detail.value,
      ...(key === 'text' ? { textCount: [...e.detail.value].length, error: textError(this.data.kind, e.detail.value) } : {}),
    })
  },
  kind(e) {
    if (this.data.blocked || this.data.busy || this.data.uploading || this.data.recording) return
    const kind = e.currentTarget.dataset.kind
    if (!['note', 'voice', 'timed'].includes(kind)) return
    if (!acceptsAttachment(kind, this.data.attachmentKind)) this.discardAttachment()
    this.setData({ kind, textCount: [...this.data.text].length, error: textError(kind, this.data.text) })
  },
  optionInput(e) {
    const id = Number(e.currentTarget.dataset.id)
    this.setData({ optionRows: this.data.optionRows.map(row => row.id === id ? { ...row, value: e.detail.value } : row) })
  },
  addOption() {
    if (this.data.optionRows.length >= 6 || this.data.busy) return
    const id = Math.max(...this.data.optionRows.map(row => row.id)) + 1
    this.setData({ optionRows: [...this.data.optionRows, { id, value: '' }] })
  },
  removeOption(e) {
    if (this.data.optionRows.length <= 2 || this.data.busy) return
    const id = Number(e.currentTarget.dataset.id)
    this.setData({ optionRows: this.data.optionRows.filter(row => row.id !== id) })
  },
  async listen() {
    if (this.data.attachmentKind !== 'voice' || this.data.recording) return
    const generation = this.attachmentGeneration || 0
    try {
      const src = this.data.voicePath || (await readMedia(this.data.mediaId))
      if (!this.visible || generation !== (this.attachmentGeneration || 0)) return
      if (this.player) this.player.destroy()
      this.player = wx.createInnerAudioContext()
      this.player.src = src
      this.player.play()
    } catch (e) {
      this.setData({ error: e.message })
    }
  },
  async photo() {
    if (
      this.data.uploading ||
      this.data.busy ||
      this.data.recording ||
      this.data.blocked
    )
      return
    this.discardAttachment()
    this.setData({ uploading: true, attachmentFailed: true, mediaId: '', photoPath: '' })
    const generation = this.attachmentGeneration || 0
    try {
      const mediaId = await choosePhoto(
        this.data.type === 'letter' ? 'letter' : 'photo',
      )
      if (generation !== (this.attachmentGeneration || 0)) return
      this.unattachedMediaId = mediaId
      this.setData({
        mediaId,
        attachmentKind: 'image',
        attachmentFailed: false,
        voicePath: '',
        error: '',
      })
      const photoPath = await readMedia(mediaId)
      if (generation === (this.attachmentGeneration || 0) && this.data.mediaId === mediaId)
        this.setData({ photoPath })
    } catch (e) {
      this.setData({ error: e.message })
    } finally {
      this.setData({ uploading: false })
    }
  },
  record() {
    if (this.data.uploading || this.data.busy || this.data.blocked) return
    if (this.data.recording) {
      this.rec.stop()
      return
    }
    if (!this.rec) this.initRecorder()
    this.ignoreRecording = false
    this.setData({ recording: true })
    this.rec.start({ duration: 30000, format: 'mp3' })
  },
  initRecorder() {
    this.rec = wx.getRecorderManager()
    this.rec.onError(() => {
      if (this.visible && this.data.recording)
        this.setData({ recording: false, error: '请允许使用麦克风后再试' })
    })
    this.rec.onStop(async (r) => {
      if (!this.data.recording) return
      this.setData({ recording: false })
      if (this.ignoreRecording) return
      this.discardAttachment()
      this.setData({
        mediaId: '',
        attachmentKind: 'voice',
        voicePath: r.tempFilePath,
        duration: r.duration,
      })
      await this.upload()
    })
  },
  async upload() {
    const generation = this.attachmentGeneration || 0
    try {
      this.setData({ uploading: true, attachmentFailed: true })
      const id = await uploadVoice(
        this.data.voicePath,
        this.data.duration,
        'letter',
      )
      if (generation === (this.attachmentGeneration || 0)) {
        this.unattachedMediaId = id
        this.setData({ mediaId: id, error: '', attachmentFailed: false })
      }
    } catch (e) {
      this.setData({ error: e.message })
    } finally {
      this.setData({ uploading: false })
    }
  },
  discardAttachment() {
    if (this.data.uploading) return
    const id = this.data.mediaId
    // A draft or a save with a lost response may already own the asset.
    if (id && id === this.unattachedMediaId) {
      this.unattachedMediaId = ''
      worldRequest('abandonMedia', { id, requestId: newRequestId() }).catch(() => {})
    }
    this.attachmentGeneration = (this.attachmentGeneration || 0) + 1
    if (this.player) {
      this.player.destroy()
      this.player = null
    }
    this.setData({
      mediaId: '',
      voicePath: '',
      photoPath: '',
      duration: 0,
      attachmentKind: '',
      attachmentFailed: false,
      error: '',
    })
  },
  onShow() {
    this.visible = true
    this.epoch = (this.epoch || 0) + 1
    if (this.query) return this.authorize(this.query, this.epoch)
  },
  onHide() {
    this.visible = false
    this.epoch = (this.epoch || 0) + 1
    this.setData({ blocked: true })
    if (this.player) {
      this.player.destroy()
      this.player = null
    }
    if (this.data.recording) {
      this.ignoreRecording = true
      this.rec.stop()
    }
  },
  onUnload() {
    this.onHide()
  },
  async submit(e) {
    const d = this.data
    if (d.blocked || d.busy || d.uploading || d.recording || d.attachmentFailed)
      return
    let action, payload
    if (d.type === 'letter') {
      const error = textError(d.kind, d.text)
      if (error) {
        this.setData({ error })
        return
      }
      action = 'saveLetter'
      payload = {
        kind: d.kind,
        text: d.text,
        send: e.currentTarget.dataset.mode === 'send',
      }
      if (d.id) Object.assign(payload, { id: d.id, version: d.version })
      if (d.mediaId && acceptsAttachment(d.kind, d.attachmentKind)) payload.mediaId = d.mediaId
      if (d.kind === 'voice' && payload.send && !payload.mediaId) {
        this.setData({ error: '请先录一段话，录音上传完成后再寄出。' })
        return
      }
      if (d.kind === 'timed' && !d.date && d.unlockAt)
        payload.unlockAt = d.unlockAt
      if (d.kind === 'timed' && d.date)
        payload.unlockAt = Date.parse(d.date + 'T' + d.time + ':00+08:00')
    } else if (d.type === 'photo') {
      action = 'createPhoto'
      payload = { theme: d.theme }
      if (d.mediaId) payload.mediaId = d.mediaId
    } else {
      action = 'createDecision'
      payload = {
        title: d.title,
        options: d.optionRows
          .map((row) => row.value.trim())
          .filter(Boolean),
      }
    }
    if (d.type === 'photo' && !d.theme.trim()) {
      this.setData({ error: '给这次合拍写个主题吧' })
      return
    }
    if (d.type === 'decision' && (!d.title.trim() || payload.options.length < 2)) {
      this.setData({ error: !d.title.trim() ? '写下想一起决定的事' : '至少写好两个选项' })
      return
    }
    if (payload.mediaId === this.unattachedMediaId) this.unattachedMediaId = ''
    const result = await mutate(this, action, payload)
    if (result)
      wx.redirectTo({
        url:
          '/pages/ActivityDetail/index?type=' +
          d.type +
          '&id=' +
          encodeURIComponent(result.id),
      })
  },
})
