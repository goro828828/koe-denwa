/**
 * 声を録る（答えは最長10秒、まわりの音は5秒）。マイクは録音のあいだだけ使い、終わったらすぐ止める。
 */
import { micSession } from './sound'
export const MAX_SEC = 10
/** まわりの音を録る長さ（話さずに、じっと待つので短めに） */
export const AMBIENT_SEC = 5

export const canRecord = () =>
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

/** 端末が対応している形式を選ぶ（iPhone の Safari は mp4、ほかは webm が多い） */
function pickType(): string | undefined {
  for (const t of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t
  }
  return undefined
}

export interface Recording {
  stop: () => void
  /** 録り終わると、声と長さ（秒）が届く */
  done: Promise<{ blob: Blob; sec: number }>
}

export async function startRecording(maxSec = MAX_SEC): Promise<Recording> {
  micSession(true)
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (e) {
    micSession(false)
    throw e
  }
  const type = pickType()
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
  const chunks: Blob[] = []
  const started = performance.now()
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const done = new Promise<{ blob: Blob; sec: number }>((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      micSession(false)
      resolve({ blob: new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }), sec: Math.min(maxSec, (performance.now() - started) / 1000) })
    }
  })
  rec.start()
  const timer = window.setTimeout(() => rec.state === 'recording' && rec.stop(), maxSec * 1000)
  return {
    stop: () => {
      window.clearTimeout(timer)
      if (rec.state === 'recording') rec.stop()
    },
    done,
  }
}

/** マイクを使ってよいか、先に聞いておく（許可されたら、すぐにマイクを止める）。使えるなら true */
export async function askMic(): Promise<boolean> {
  if (!canRecord()) return false
  micSession(true)
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((t) => t.stop())
    return true
  } catch {
    return false
  } finally {
    micSession(false)
  }
}
