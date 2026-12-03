// WeChat's recorder produces MPEG Layer III. Count frames so the client cannot
// shorten a clip by reporting a different duration.
function mp3Duration(bytes) {
  let offset = 0,
    duration = 0
  if (bytes.toString('ascii', 0, 3) === 'ID3') {
    if (bytes.length < 10 || bytes.subarray(6, 10).some((x) => x >= 128))
      return NaN
    offset =
      10 +
      bytes.subarray(6, 10).reduce((n, x) => n * 128 + x, 0) +
      (bytes[5] & 16 ? 10 : 0)
  }
  while (offset < bytes.length) {
    if (
      bytes.length - offset === 128 &&
      bytes.toString('ascii', offset, offset + 3) === 'TAG'
    )
      break
    if (offset + 4 > bytes.length) return NaN
    const a = bytes[offset + 1],
      b = bytes[offset + 2]
    const version = (a >> 3) & 3,
      sampleIndex = (b >> 2) & 3
    if (
      bytes[offset] !== 255 ||
      (a & 224) !== 224 ||
      ((a >> 1) & 3) !== 1 ||
      version === 1 ||
      sampleIndex === 3
    )
      return NaN
    const rates =
      version === 3
        ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
        : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
    const bitrate = rates[b >> 4],
      frequency =
        [44100, 48000, 32000][sampleIndex] /
        (version === 3 ? 1 : version === 2 ? 2 : 4)
    if (!bitrate) return NaN
    offset +=
      Math.floor(((version === 3 ? 144000 : 72000) * bitrate) / frequency) +
      ((b >> 1) & 1)
    if (offset > bytes.length) return NaN
    duration += ((version === 3 ? 1152 : 576) * 1000) / frequency
  }
  return duration
}
module.exports = { mp3Duration }
