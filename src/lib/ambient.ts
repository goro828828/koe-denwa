/**
 * 屋根裏の窓の外から聞こえる音（BGM ではなく、まわりの音）。すべてその場で合成する（音声ファイルは使わない）。
 * 天気・時間帯・季節で、鳴るものが変わる：
 * - 雨：雨音（風が強い日は、強い風も）／雪：くぐもった、かすかな風
 * - 朝：小鳥のさえずり（夏は、遠くでセミも）
 * - 昼：夏はセミ（ジリジリと、ミーンミンミン）。それ以外は、ときどき小鳥と、そよ風
 * - 夕方：夏の終わりまでは、ヒグラシ（カナカナカナ）。それ以外は、そよ風と、遠くの小鳥
 * - 夜：夏から秋は、虫の声（スズムシ・コオロギ）。それ以外は、静かな夜風
 * - 風が強い日：ゴーッという強い風と、すきま風の笛のような音
 * ホームを開いているあいだだけ鳴らし、テープを回すときは止める。
 */
import { audioCtx } from './sound'

export type TimeOfDay = 'morning' | 'noon' | 'evening' | 'night'

export interface AmbientPlan {
  /** そよ風の大きさ（0〜1） */
  wind: number
  /** 強い風（ゴーッ・すきま風） */
  gale: boolean
  /** 雨音 */
  rain: boolean
  /** 雪の日（音がくぐもる） */
  snow: boolean
  /** 小鳥のさえずりの多さ（0〜1） */
  birds: number
  /** セミ（ジリジリ・ミーンミンミン）の多さ（0〜1） */
  cicada: number
  /** ヒグラシ（カナカナカナ） */
  higurashi: boolean
  /** 虫の声（スズムシ・コオロギ）の多さ（0〜1） */
  insects: number
}

/** 確認用：?month=8 で季節を、?wind=strong で強い風を決められる */
const params = new URLSearchParams(location.search)
const FORCE_MONTH = Number(params.get('month')) || null
const FORCE_WIND = params.get('wind')

export function ambientPlan(sky: string | null, time: TimeOfDay, monthIn: number, windyIn: boolean): AmbientPlan {
  const month = FORCE_MONTH ?? monthIn
  const windy = FORCE_WIND ? FORCE_WIND === 'strong' : windyIn
  const plan: AmbientPlan = { wind: 0.35, gale: windy, rain: false, snow: false, birds: 0, cicada: 0, higurashi: false, insects: 0 }
  if (sky === '雨') return { ...plan, rain: true, wind: windy ? 0.3 : 0.15 }
  if (sky === '雪') return { ...plan, snow: true, wind: 0.25, gale: false }
  const cloudy = sky === 'くもり'
  const summer = month === 7 || month === 8
  const lateSummer = month >= 7 && month <= 9
  const insectSeason = month >= 6 && month <= 10
  if (time === 'morning') {
    plan.birds = cloudy ? 0.55 : 1
    if (summer) plan.cicada = 0.35
    plan.wind = 0.25
  } else if (time === 'noon') {
    if (summer) {
      plan.cicada = cloudy ? 0.6 : 1
      plan.birds = 0.1
    } else {
      plan.birds = cloudy ? 0.25 : 0.4
      plan.wind = 0.4
    }
  } else if (time === 'evening') {
    if (lateSummer) plan.higurashi = true
    plan.birds = 0.15
    plan.wind = 0.35
  } else {
    plan.insects = insectSeason ? (month >= 8 ? 1 : 0.5) : 0
    plan.wind = insectSeason ? 0.15 : 0.3
  }
  if (windy) {
    plan.birds *= 0.3
    plan.cicada *= 0.5
    plan.insects *= 0.4
  }
  return plan
}

// ---------- 鳴らす ----------

let master: GainNode | null = null
let stops: (() => void)[] = []
let current = ''

let noiseBuf: AudioBuffer | null = null
function noise(c: AudioContext) {
  if (!noiseBuf) {
    const n = c.sampleRate * 6
    noiseBuf = c.createBuffer(1, n, c.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  }
  const s = c.createBufferSource()
  s.buffer = noiseBuf
  s.loop = true
  s.start(0, Math.random() * 5)
  return s
}
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pan = (c: AudioContext, p: number) => {
  const n = c.createStereoPanner?.()
  if (n) n.pan.value = p
  return n
}

/** setTimeout の繰り返し（止めたら、それきり）。音の出ない状態（タップ前など）では、鳴らさずに待つ */
function loop(c: AudioContext, next: () => number, fire: (t: number) => void) {
  let alive = true
  let id = 0
  const tick = () => {
    if (!alive) return
    if (c.state === 'running') fire(c.currentTime + 0.05)
    id = window.setTimeout(tick, next() * 1000)
  }
  id = window.setTimeout(tick, next() * 500)
  stops.push(() => {
    alive = false
    window.clearTimeout(id)
  })
}

/** 短い音（正弦波）。高さの変わり方と大きさの山を指定する */
function tone(c: AudioContext, out: AudioNode, t: number, dur: number, f0: number, f1: number, vol: number, p = 0, am = 0) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 30), t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur / 3))
  g.gain.setValueAtTime(vol, t + dur * 0.6)
  g.gain.linearRampToValueAtTime(0, t + dur)
  let node: AudioNode = o
  // 震え（セミや虫のジーという手ざわり）
  if (am > 0) {
    const tr = c.createGain()
    tr.gain.value = 0.5
    const lfo = c.createOscillator()
    lfo.frequency.value = am
    const depth = c.createGain()
    depth.gain.value = 0.5
    lfo.connect(depth).connect(tr.gain)
    lfo.start(t)
    lfo.stop(t + dur + 0.05)
    o.connect(tr)
    node = tr
  }
  const pn = pan(c, p)
  if (pn) node.connect(g).connect(pn).connect(out)
  else node.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.05)
}

/** そよ風／強い風。ゆっくり強くなったり弱くなったりする */
function wind(c: AudioContext, out: AudioNode, level: number, gale: boolean, muffled: boolean) {
  const src = noise(c)
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = muffled ? 260 : 500
  lp.Q.value = 0.6
  const g = c.createGain()
  g.gain.value = 0
  src.connect(lp).connect(g).connect(out)
  // すきま風の笛（強い風のときだけ）
  let wg: GainNode | null = null
  let bp: BiquadFilterNode | null = null
  if (gale) {
    bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 700
    bp.Q.value = 14
    wg = c.createGain()
    wg.gain.value = 0
    src.connect(bp).connect(wg).connect(out)
  }
  const base = (gale ? 0.16 : 0.07) * level * (gale ? 2 : 1)
  loop(
    c,
    () => rand(2.5, gale ? 4 : 6),
    (t) => {
      const k = gale ? rand(0.35, 1.7) : rand(0.4, 1.1)
      g.gain.setTargetAtTime(base * k, t, gale ? 0.9 : 1.6)
      lp.frequency.setTargetAtTime((muffled ? 200 : gale ? 380 : 320) + k * (muffled ? 120 : gale ? 900 : 380), t, 1.2)
      if (wg && bp) {
        wg.gain.setTargetAtTime(k > 1.2 ? 0.02 * (k - 1.1) : 0, t, 0.8)
        bp.frequency.setTargetAtTime(600 + k * 260, t, 1)
      }
    },
  )
  g.gain.setTargetAtTime(base * 0.7, c.currentTime, 1.5)
  stops.push(() => src.stop())
}

/** 雨：ザーッという地の音と、窓や屋根に当たる粒 */
function rain(c: AudioContext, out: AudioNode) {
  const src = noise(c)
  const hp = c.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 700
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 6500
  const g = c.createGain()
  g.gain.value = 0.07
  src.connect(hp).connect(lp).connect(g).connect(out)
  // 低いところの、こもった雨音
  const lo = c.createBiquadFilter()
  lo.type = 'lowpass'
  lo.frequency.value = 280
  const g2 = c.createGain()
  g2.gain.value = 0.06
  src.connect(lo).connect(g2).connect(out)
  // 粒（短い、ぽつっという音）
  const drop = c.createBuffer(1, Math.floor(c.sampleRate * 0.03), c.sampleRate)
  const d = drop.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6)
  loop(
    c,
    () => rand(0.03, 0.16),
    (t) => {
      const s = c.createBufferSource()
      s.buffer = drop
      const f = c.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = rand(1500, 5000)
      f.Q.value = 3
      const v = c.createGain()
      v.gain.value = rand(0.02, 0.09)
      const pn = pan(c, rand(-0.8, 0.8))
      s.connect(f).connect(v)
      if (pn) v.connect(pn).connect(out)
      else v.connect(out)
      s.start(t)
    },
  )
  stops.push(() => src.stop())
}

/** 小鳥：チュンチュン、ピーチュ、チリリ…を、ときどき、あちこちから */
function birds(c: AudioContext, out: AudioNode, density: number) {
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 7000
  lp.connect(out)
  loop(
    c,
    () => rand(1.5, 6) / Math.max(density, 0.1),
    (t) => {
      const p = rand(-0.85, 0.85)
      const v = rand(0.018, 0.045)
      const kind = Math.random()
      if (kind < 0.45) {
        // チュンチュン（スズメ）
        const n = 2 + Math.floor(rand(0, 3))
        for (let i = 0; i < n; i++) tone(c, lp, t + i * rand(0.13, 0.2), 0.07, rand(4300, 4800), rand(3000, 3400), v, p)
      } else if (kind < 0.8) {
        // ピーチュ、ピーチュ（ほかの小鳥）
        const n = 1 + Math.floor(rand(0, 3))
        for (let i = 0; i < n; i++) {
          const s = t + i * 0.42
          tone(c, lp, s, 0.2, rand(2600, 2900), rand(3500, 3900), v * 0.9, p)
          tone(c, lp, s + 0.22, 0.12, rand(3400, 3700), rand(2400, 2700), v * 0.8, p)
        }
      } else {
        // チリリリ
        const f = rand(4800, 5600)
        for (let i = 0; i < 9; i++) tone(c, lp, t + i * 0.045, 0.035, f, f * 0.94, v * 0.7, p)
      }
    },
  )
}

/** セミ：ジリジリ（アブラゼミ）の地の音と、ときどきミーンミンミン */
function cicada(c: AudioContext, out: AudioNode, amount: number) {
  // ジリジリ：ノイズを細い帯にして、細かく震わせる。鳴いたり止んだりを、左右に2匹
  for (const p of [-0.55, 0.5]) {
    const src = noise(c)
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = rand(4200, 5200)
    bp.Q.value = 2.2
    const tr = c.createGain()
    tr.gain.value = 0.5
    const lfo = c.createOscillator()
    lfo.type = 'square'
    lfo.frequency.value = rand(70, 95)
    const depth = c.createGain()
    depth.gain.value = 0.45
    lfo.connect(depth).connect(tr.gain)
    lfo.start()
    const g = c.createGain()
    g.gain.value = 0
    const pn = pan(c, p)
    src.connect(bp).connect(tr).connect(g)
    if (pn) g.connect(pn).connect(out)
    else g.connect(out)
    loop(
      c,
      () => rand(4, 12),
      (t) => g.gain.setTargetAtTime(Math.random() < 0.75 ? 0.05 * amount * rand(0.6, 1) : 0, t, 1.5),
    )
    stops.push(() => {
      src.stop()
      lfo.stop()
    })
  }
  // ミーンミンミン（ミンミンゼミ）
  loop(
    c,
    () => rand(10, 22) / Math.max(amount, 0.2),
    (t) => {
      const p = rand(-0.7, 0.7)
      const n = 6 + Math.floor(rand(0, 5))
      for (let i = 0; i < n; i++) {
        const s = t + i * 0.55
        tone(c, out, s, 0.42, 3500, 4300, 0.022 * amount, p, 140)
      }
      tone(c, out, t + n * 0.55, 1.2, 4200, 3600, 0.018 * amount, p, 140)
    },
  )
}

/** ヒグラシ：カナカナカナ…（高く始まって、だんだん下がって、消えていく） */
function higurashi(c: AudioContext, out: AudioNode) {
  loop(
    c,
    () => rand(7, 14),
    (t) => {
      const p = rand(-0.8, 0.8)
      const n = 16 + Math.floor(rand(0, 8))
      for (let i = 0; i < n; i++) {
        const k = i / n
        const f = 4600 - k * 700
        const v = 0.03 * Math.sin(Math.PI * Math.min(1, k * 1.4 + 0.1))
        tone(c, out, t + i * 0.11, 0.07, f, f * 0.97, Math.max(v, 0.004), p, 210)
      }
    },
  )
}

/** 虫の声：スズムシ（リーン）とコオロギ（コロコロコロ）。何匹か、遠くと近くで */
function insects(c: AudioContext, out: AudioNode, amount: number) {
  const n = amount >= 1 ? 3 : 2
  for (let k = 0; k < n; k++) {
    const p = rand(-0.8, 0.8)
    const far = rand(0.4, 1)
    if (k % 2 === 0) {
      // スズムシ：リーン、リーン
      const f = rand(4300, 4700)
      loop(
        c,
        () => rand(1.1, 2.2),
        (t) => tone(c, out, t, rand(0.35, 0.55), f, f * 0.99, 0.014 * far * amount, p, 45),
      )
    } else {
      // コオロギ：コロコロコロ、リー
      const f = rand(2700, 3200)
      loop(
        c,
        () => rand(0.9, 2.5),
        (t) => {
          const m = 3 + Math.floor(rand(0, 3))
          for (let i = 0; i < m; i++) tone(c, out, t + i * 0.075, 0.045, f, f, 0.016 * far * amount, p, 30)
        },
      )
    }
  }
}

/** 鳴らしはじめる（同じ内容なら、そのまま） */
export function startAmbient(plan: AmbientPlan) {
  const key = JSON.stringify(plan)
  if (master && key === current) return
  stopAmbient()
  const c = audioCtx()
  if (!c) return
  current = key
  const m = c.createGain()
  m.gain.value = 0
  m.gain.setTargetAtTime(0.9, c.currentTime + 0.3, 1.4)
  m.connect(c.destination)
  master = m
  if (plan.wind > 0 || plan.gale) wind(c, m, Math.max(plan.wind, 0.3), plan.gale, plan.snow)
  if (plan.rain) rain(c, m)
  if (plan.birds > 0) birds(c, m, plan.birds)
  if (plan.cicada > 0) cicada(c, m, plan.cicada)
  if (plan.higurashi) higurashi(c, m)
  if (plan.insects > 0) insects(c, m, plan.insects)
}

/** ゆっくり消す */
export function stopAmbient() {
  const c = audioCtx(false)
  const m = master
  const s = stops
  master = null
  stops = []
  current = ''
  // 消えきってから、音とタイマーを止める
  window.setTimeout(() => s.forEach((f) => f()), 1800)
  if (m && c) {
    m.gain.cancelScheduledValues(c.currentTime)
    m.gain.setTargetAtTime(0, c.currentTime, 0.4)
    window.setTimeout(() => m.disconnect(), 2000)
  }
}
