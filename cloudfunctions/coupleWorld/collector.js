const DAY = 86400000
const ledger = 'WorldMediaUploads'

async function sweep(cloud, db, { get, put, acts, assets }) {
  const now = Date.now()
  const { data } = await db
    .collection(ledger)
    .where({ dueAt: db.command.lte(now) })
    .orderBy('dueAt', 'asc')
    .limit(50)
    .get()
  let removed = 0
  for (const candidate of data) {
    const fileID = await db.runTransaction(async (tx) => {
      const rec = await get(tx, ledger, candidate.id)
      if (!rec || rec.dueAt > now) return null
      if (rec.state === 'chunk') {
        await tx.collection(ledger).doc(rec.id).remove()
        return { chunk: true }
      }
      const asset = await get(tx, assets, rec.assetId)
      if (asset && asset.fileID === rec.fileID) {
        const source = asset.sourceId && (await get(tx, acts, asset.sourceId))
        const referenced =
          source &&
          !['canceled', 'retracted'].includes(source.status) &&
          (source.mediaId === asset.id ||
            Object.values(source.photos || {}).includes(asset.id))
        if (referenced) {
          await put(tx, ledger, rec.id, { ...rec, dueAt: now + DAY })
          return null
        }
        await put(tx, assets, asset.id, { ...asset, status: 'expired' })
      }
      await put(tx, ledger, rec.id, {
        ...rec,
        state: 'deleting',
        dueAt: now + 1800000,
      })
      return rec.fileID
    })
    if (fileID?.chunk) { removed++; continue }
    if (!fileID) continue
    const result = await cloud.deleteFile({ fileList: [fileID] })
    const status = result.fileList?.[0]
    if (
      status &&
      (status.status === 0 || /not exist|not found/i.test(status.errMsg || ''))
    ) {
      await db.collection(ledger).doc(candidate.id).remove()
      removed++
    }
  }
  const expired = await db
    .collection(assets)
    .where({ status: 'reserved', expiresAt: db.command.lte(now) })
    .limit(50)
    .get()
  for (const m of expired.data) {
    await db.runTransaction(async (tx) => {
      const current = await get(tx, assets, m.id)
      if (current?.status === 'reserved' && current.expiresAt <= now)
        await put(tx, assets, m.id, { ...current, status: 'expired' })
    })
  }
  return { removed }
}
module.exports = { DAY, ledger, sweep }
