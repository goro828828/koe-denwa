/**
 * 電話の音（すべてその場で合成する。音声ファイルは使わない）
 * - 呼び出し音、受話器をとる音、通話中のかすかな回線ノイズ、録音の合図
 * 自分の声を録っているあいだは、回線ノイズを止める（声に混ざらないように）。
 */
let ctx: AudioContext | null = null
let hiss: { src: AudioBufferSourceNode; gain: GainNode } | null = null

function ac(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(freq: number, start: number, dur: number, vol = 0.08) {
  const c = ac()
  if (!c) return
  const o = c.createOscillator()
  const g = c.createGain()
  o.frequency.value = freq
  g.gain.setValueAtTime(0, c.currentTime + start)
  g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.02)
  g.gain.setValueAtTime(vol, c.currentTime + start + dur - 0.03)
  g.gain.linearRampToValueAtTime(0, c.currentTime + start + dur)
  o.connect(g).connect(c.destination)
  o.start(c.currentTime + start)
  o.stop(c.currentTime + start + dur + 0.05)
}

/** 「プルル……プルル……」（日本の呼び出し音に近い、400Hz を細かく揺らした音）。終わるまでの秒数を返す */
export function ring(times = 2): number {
  for (let i = 0; i < times; i++) {
    for (let k = 0; k < 20; k++) tone(k % 2 ? 380 : 420, i * 3 + k * 0.05, 0.05, 0.05)
  }
  return times * 3 - 1
}

/** 受話器をとる「カチャ」 */
export function click() {
  const c = ac()
  if (!c) return
  const len = Math.floor(c.sampleRate * 0.06)
  const buf = c.createBuffer(1, len, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
  const s = c.createBufferSource()
  const g = c.createGain()
  g.gain.value = 0.25
  s.buffer = buf
  s.connect(g).connect(c.destination)
  s.start()
}

/** 通話中の、かすかな回線ノイズ */
export function startHiss() {
  const c = ac()
  if (!c || hiss) return
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buf
  src.loop = true
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1800
  band.Q.value = 0.6
  const gain = c.createGain()
  gain.gain.value = 0
  gain.gain.linearRampToValueAtTime(0.018, c.currentTime + 0.8)
  src.connect(band).connect(gain).connect(c.destination)
  src.start()
  hiss = { src, gain }
}

export function setHiss(on: boolean) {
  const c = ac()
  if (!c || !hiss) return
  hiss.gain.gain.cancelScheduledValues(c.currentTime)
  hiss.gain.gain.linearRampToValueAtTime(on ? 0.018 : 0, c.currentTime + 0.3)
}

export function stopHiss() {
  if (!hiss || !ctx) return
  const h = hiss
  hiss = null
  h.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5)
  window.setTimeout(() => h.src.stop(), 600)
}

/** 録音のはじまり「ピッ」／おわり「ピピッ」 */
export const beepStart = () => tone(880, 0, 0.12, 0.06)
export const beepEnd = () => {
  tone(660, 0, 0.08, 0.05)
  tone(660, 0.12, 0.08, 0.05)
}
