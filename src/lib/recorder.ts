/**
 * 声を録る（答えは最長10秒、まわりの音は5秒）。マイクは録音のあいだだけ使い、終わったらすぐ止める。
 */
import { micSession } from './sound'
export const MAX_SEC = 10
/** まわりの音を録る長さ（話さずに、じっと待つので短めに） */
export const AMBIENT_SEC = 5

export const canRecord = () =>
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

/** LINE・Instagram などのアプリの中のブラウザ（マイクを使わせないことが多い）なら、その名前 */
export function inAppBrowser(ua = navigator.userAgent): string | null {
  const list: [RegExp, string][] = [
    [/\bLine\//i, 'LINE'],
    [/Instagram/i, 'Instagram'],
    [/FBAN|FBAV|FB_IAB/i, 'Facebook'],
    [/Twitter/i, 'X'],
    [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'],
    [/MicroMessenger/i, 'WeChat'],
  ]
  return list.find(([re]) => re.test(ua))?.[1] ?? null
}

/** 録音できなかったとき、どうすれば声で話せるかの案内（画面の下に小さく出す） */
export function micHelp(err?: unknown): string {
  const app = inAppBrowser()
  if (app) return `${app}の中では、録音できないことがあります。Safari や Chrome で開くと、声で話せます`
  if (!canRecord()) return 'このブラウザでは録音ができません。Safari や Chrome で開くと、声で話せます'
  const name = (err as { name?: string } | undefined)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'マイクが許可されていません。ブラウザの設定で、このページのマイクを許可すると、声で話せます'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'マイクが見つかりませんでした。マイクのある端末なら、声で話せます'
  return '録音をはじめられませんでした。Safari や Chrome で開きなおすと、声で話せることがあります'
}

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
