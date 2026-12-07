// 摄像头人脸检测：MediaPipe Face Detector，模型和运行库都在 vendor/ 里，不需要联网下载。
// 每帧返回检测到的人脸，坐标已归一化到 0–1（以画面左上角为原点，未镜像）。

import { FaceDetector, FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs'
import { handGesture, IndexClick } from './contact.js'
import { AirKnock } from './air-knock.js'
import { rad } from './math.js'

// 针孔近似：以用户瞳距为长度单位，原点对齐角色双眼中央，z 朝向用户。
const focalWidth = 0.5 / Math.tan(32 * rad) // 假定水平视场为 64°

export function faceGaze(fixation, aspect) {
  const x = fixation.x / fixation.z, y = fixation.y / fixation.z
  // 头部沿实际视角转动，眼珠沿用原版按取景框宽高归一化的 1.6 倍跟随幅度。
  const gain = 2 * 1.6 * focalWidth
  return { x, y, fixation, eyeDirection: { x: x * gain, y: y * gain * aspect } }
}

function viewerPosition(detection, w, h) {
  const [a, b] = detection.keypoints ?? []
  const box = detection.boundingBox
  let x = box.originX + box.width / 2
  let y = box.originY + box.height * 0.4
  let span = box.width * 0.4
  if (a && b) {
    const eyeSpan = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h)
    if (eyeSpan > 1) {
      x = (a.x + b.x) * w / 2
      y = (a.y + b.y) * h / 2
      span = eyeSpan
    }
  }
  span = Math.max(1, span)
  return { x: (w / 2 - x) / span, y: (y - h / 2) / span, z: w * focalWidth / span }
}

export class Camera {
  video = document.createElement('video')
  detector = null
  faces = [] // [{ x, y, width, height, score }]，x、y 是人脸框中心
  lastTime = -1

  handDetector = null
  palm = null
  finger = null
  airKnock = new AirKnock()
  fingerButton = new IndexClick()
  indexClick = null
  knock = null
  handTime = -Infinity
  handError = false

  async start() {
    this.handError = false
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false
      })
      this.video.srcObject = stream
      this.video.muted = true
      this.video.playsInline = true
      await this.video.play()
      const vision = await FilesetResolver.forVisionTasks(
        new URL('../vendor/mediapipe/wasm', import.meta.url).href
      )
      this.detector = await FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: new URL(
            '../vendor/mediapipe/models/blaze_face_short_range.tflite',
            import.meta.url
          ).href
        },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.5
      })
      try {
        this.handDetector = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: new URL('../vendor/mediapipe/models/hand_landmarker.task', import.meta.url).href
          },
          runningMode: 'VIDEO',
          numHands: 1
        })
      } catch { this.handError = true }
    } catch (error) {
      this.stop()
      throw error
    }
  }

  get running() {
    return this.detector !== null
  }

  // 在每一帧调用。视频没有新画面时沿用上一次的结果。
  detect(now = performance.now()) {
    this.knock = null
    this.indexClick = null
    if (!this.detector || this.video.readyState < 2) return this.faces
    const time = this.video.currentTime
    if (time === this.lastTime) return this.faces
    this.lastTime = time
    const w = this.video.videoWidth,
      h = this.video.videoHeight
    if (this.handDetector && now - this.handTime >= 85) {
      this.handTime = now
      try {
        const hands = this.handDetector.detectForVideo(this.video, now)
        const marks = hands.landmarks[0]
        const hand = handGesture(marks, w / h)
        this.knock = this.airKnock.update(marks, hand, w / h, now / 1000)
        this.indexClick = this.fingerButton.update(marks, hand, w / h, now / 1000) ?? this.airKnock.indexHit
        this.palm = hand?.kind === 'palm' ? hand.point : null
        this.finger = hand?.kind === 'point' ? hand.point : null
      } catch {
        this.handDetector.close()
        this.handDetector = null
        this.handError = true
        this.palm = null
        this.finger = null
      }
    }
    const result = this.detector.detectForVideo(this.video, now)
    this.faces = result.detections.map((d) => {
      const b = d.boundingBox
      return {
        x: (b.originX + b.width / 2) / w,
        y: (b.originY + b.height / 2) / h,
        width: b.width / w,
        height: b.height / h,
        viewer: viewerPosition(d, w, h),
        score: d.categories[0]?.score ?? 0
      }
    })
    return this.faces
  }

  stop() {
    this.fingerButton = new IndexClick()
    this.indexClick = null
    this.airKnock.reset()
    this.knock = null
    this.video.srcObject?.getTracks().forEach((track) => track.stop())
    this.video.pause()
    this.video.srcObject = null
    this.lastTime = -1
    this.handTime = -Infinity
    this.handDetector?.close()
    this.handDetector = null
    this.palm = null
    this.finger = null
    this.detector?.close()
    this.detector = null
    this.faces = []
  }
}
