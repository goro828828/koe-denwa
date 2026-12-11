/**
 * ラジカセの音（その場で合成する）と、取扱説明書の紙をめくる音（録音。public/manual/page*.mp3）
 * - ボタンを押す「ガチャ」、テープが回るあいだのかすかなノイズ、巻き戻しの「キュルキュル」
 * 自分の声を録っているあいだは、ノイズを止める（声に混ざらないように）。
 */
let ctx: AudioContext | null = null
let hiss: { src: AudioBufferSourceNode; gain: GainNode } | null = null
const HISS = 0.022

function ac(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** ほかの音（まわりの音）と、同じ AudioContext を使う。wake=false なら、まだ無いときは作らない */
export function audioCtx(wake = true): AudioContext | null {
  return wake ? ac() : ctx
}

/** 音を出せるようにしておく（iPhone は、タップの中で一度起こしておかないと、あとで鳴らない） */
let unlocked = false
export function wakeAudio() {
  // iPhone：音は「まわりの音」として扱う（マナーモードなら鳴らさない・ほかのアプリの音楽を止めない）
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (s && s.type !== 'ambient') s.type = 'ambient'
  } catch {}
  const c = ac()
  if (c && !unlocked) {
    unlocked = true
    // 無音を一瞬だけ流して、出口を確実に開けておく
    try {
      const src = c.createBufferSource()
      src.buffer = c.createBuffer(1, 1, 22050)
      src.connect(c.destination)
      src.start(0)
    } catch {}
  }
  if (c && c.state !== 'running') void c.resume()
}

function noiseBuffer(c: AudioContext, sec: number, shape: (i: number, n: number) => number) {
  const n = Math.floor(c.sampleRate * sec)
  const buf = c.createBuffer(1, n, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i, n)
  return buf
}

/** ボタンを押す「ガチャ」（短い打音を2つ重ねる） */
export function clunk() {
  const c = ac()
  if (!c) return
  for (const [at, vol, len] of [
    [0, 0.35, 0.04],
    [0.05, 0.2, 0.07],
  ] as const) {
    const s = c.createBufferSource()
    s.buffer = noiseBuffer(c, len, (i, n) => Math.pow(1 - i / n, 4))
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 1400
    const g = c.createGain()
    g.gain.value = vol
    s.connect(f).connect(g).connect(c.destination)
    s.start(c.currentTime + at)
  }
}

/** テープが回っているあいだの、かすかなノイズ */
export function startHiss() {
  const c = ac()
  if (!c || hiss) return
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c, 2, () => 1)
  src.loop = true
  const band = c.createBiquadFilter()
  band.type = 'highpass'
  band.frequency.value = 2500
  const gain = c.createGain()
  gain.gain.value = 0
  gain.gain.linearRampToValueAtTime(HISS, c.currentTime + 0.6)
  src.connect(band).connect(gain).connect(c.destination)
  src.start()
  hiss = { src, gain }
}

export function setHiss(on: boolean) {
  const c = ac()
  if (!c || !hiss) return
  hiss.gain.gain.cancelScheduledValues(c.currentTime)
  hiss.gain.gain.linearRampToValueAtTime(on ? HISS : 0, c.currentTime + 0.2)
}

export function stopHiss() {
  if (!hiss || !ctx) return
  const h = hiss
  hiss = null
  h.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3)
  window.setTimeout(() => h.src.stop(), 400)
}

/** 巻き戻しの「キュルキュル」（音の高さを上げながら、少しのあいだ） */
export function rewind(sec = 1.4) {
  const c = ac()
  if (!c) return
  const o = c.createOscillator()
  o.type = 'sawtooth'
  o.frequency.setValueAtTime(180, c.currentTime)
  o.frequency.linearRampToValueAtTime(900, c.currentTime + sec)
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 1200
  f.Q.value = 2
  const g = c.createGain()
  g.gain.setValueAtTime(0, c.currentTime)
  g.gain.linearRampToValueAtTime(0.03, c.currentTime + 0.1)
  g.gain.setValueAtTime(0.03, c.currentTime + sec - 0.1)
  g.gain.linearRampToValueAtTime(0, c.currentTime + sec)
  o.connect(f).connect(g).connect(c.destination)
  o.start()
  o.stop(c.currentTime + sec + 0.05)
}

/** 取扱説明書の紙をめくる音（録音を2つ。毎回どちらかを、少し高さを変えて鳴らす） */
let flips: Promise<AudioBuffer | null>[] | null = null
export function loadPageTurn() {
  const c = ac()
  if (!c || flips) return
  flips = ['manual/page1.mp3', 'manual/page2.mp3'].map((u) =>
    fetch(u)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((a) => c.decodeAudioData(a))
      .catch(() => null),
  )
}
export function pageTurn() {
  const c = ac()
  if (!c) return
  loadPageTurn()
  const p = flips?.[Math.floor(Math.random() * flips.length)]
  void p?.then((b) => {
    if (!b) return
    const s = c.createBufferSource()
    s.buffer = b
    s.playbackRate.value = 0.94 + Math.random() * 0.12
    const g = c.createGain()
    g.gain.value = 0.6
    s.connect(g)
    g.connect(c.destination)
    s.start()
  })
}

/** 短い録音を鳴らす（屋根裏の物にふれたときなど）。一度読んだら覚えておく */
const clips = new Map<string, Promise<AudioBuffer | null>>()
export function playClip(url: string, gain = 0.5) {
  const c = ac()
  if (!c) return
  let p = clips.get(url)
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((a) => c.decodeAudioData(a))
      .catch(() => {
        clips.delete(url)
        return null
      })
    clips.set(url, p)
  }
  void p.then((b) => {
    if (!b) return
    const s = c.createBufferSource()
    s.buffer = b
    s.playbackRate.value = 0.96 + Math.random() * 0.08
    const g = c.createGain()
    g.gain.value = gain
    s.connect(g)
    g.connect(c.destination)
    s.start()
  })
}
