// A single webcam cannot measure a physical impact. During a short forward
// stroke the projected palm grows, peaks, then shrinks as the hand withdraws.
export class AirKnock {
  recent = []
  peak = null
  lastTime = -Infinity
  readyAt = -Infinity
  indexHit = null

  reset() {
    this.recent = []
    this.peak = null
    this.lastTime = this.readyAt = -Infinity
  }

  update(marks, gesture, aspect, t) {
    this.indexHit = null
    if (!marks || (gesture?.kind !== 'fist' && gesture?.kind !== 'point')) {
      this.recent = []
      this.peak = null
      return null
    }
    if (t < this.readyAt) return null
    const distance = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
    const wrist = marks[0], middle = marks[9]
    const size = (distance(marks[5], marks[17]) + distance(wrist, middle)) / 2
    const center = { x: (wrist.x + middle.x) / 2, y: (wrist.y + middle.y) / 2 }
    const sample = { size, center, point: gesture.point, kind: gesture.kind, t }
    if (t - this.lastTime > .4) this.reset()
    this.lastTime = t
    // Measure the rise against the recent minimum. A fixed time window that
    // restarts periodically can split a genuine forward stroke in half.
    this.recent = this.recent.filter(s => t - s.t <= .75 && distance(center, s.center) < s.size * .85)
    this.recent.push(sample)
    if (this.peak && (t - this.peak.t > .75 || distance(center, this.peak.center) > size * .85)) {
      this.peak = null
      this.recent = [sample]
    }
    if (this.peak) {
      if (size > this.peak.size) this.peak = sample
      if (size < this.peak.size * .95) {
        const hit = this.peak.point
        if (this.peak.kind === 'point') this.indexHit = hit
        this.reset()
        this.readyAt = t + .20
        return hit
      }
    } else {
      const smallest = Math.min(...this.recent.map(s => s.size))
      if (smallest >= .025 && size >= smallest * 1.10) this.peak = sample
    }
    return null
  }
}
