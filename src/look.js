// 视线的缓动，取自 Lookama 的 engine/pair-look.ts（去掉了表情、眨眼和空闲动作）。
// 眼珠像人眼一样快速跳到新目标（扫视，大跳时略微冲过头再回来），头部稍慢地跟过去。

import { between, clamp, distance, mix, pt } from './math.js'

const out = (u) => 1 - (1 - clamp(u)) ** 3
const inOut = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2)

export class Look {
  headFrom = pt()
  headTo = pt()
  headAt = -10
  eyeFrom = pt()
  eyeTo = pt()
  eyeAt = -10
  fast = false
  fixation = null
  lastUpdate = 0

  head(t) {
    return between(this.headFrom, this.headTo, 1 - (1 - clamp((t - this.headAt) / 0.24)) ** 5)
  }

  eyes(t) {
    const age = t - this.eyeAt
    const u = this.fast
      ? age < 0.07
        ? 1.08 * out(age / 0.07)
        : age < 0.12
          ? 1.08 - 0.08 * inOut((age - 0.07) / 0.05)
          : 1
      : out(age / 0.12)
    return between(this.eyeFrom, this.eyeTo, u)
  }

  // target：想看的方向，x 向右、y 向下，大致在 -1 到 1 之间；t：秒。
  update(target, t) {
    const head = pt(clamp(target.x, -1, 1), clamp(target.y, -1, 1))
    if (distance(head, this.headTo) > 0) {
      this.headFrom = this.head(t)
      this.headTo = head
      this.headAt = t
    }
    const next = target.fixation
    if (next && this.fixation) {
      const u = 1 - Math.exp(-Math.max(0, t - this.lastUpdate) / 0.045)
      this.fixation = { ...between(this.fixation, next, u), z: mix(this.fixation.z, next.z, u) }
    } else {
      this.fixation = next ?? null
    }
    this.lastUpdate = t
    const eye = target.eyeDirection ?? head
    const x = clamp(eye.x, -1, 1), y = clamp(eye.y, -1, 1)
    const length = Math.max(1, Math.hypot(x, y))
    const to = pt(x / length, y / length)
    if (distance(to, this.eyeTo) > 0) {
      this.eyeFrom = this.eyes(t)
      this.fast = distance(to, this.eyeFrom) > 1 / 3
      this.eyeTo = to
      this.eyeAt = t
    }
    return { look: this.eyes(t), head: this.head(t), fixation: this.fixation }
  }
}
