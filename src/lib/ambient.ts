/**
 * 屋根裏の窓の外から聞こえる音（BGM ではなく、まわりの音）。
 * 実際に録られた音（Freesound の録音。public/ambient/。出どころとライセンスは README と取扱説明書のいちばん下）を、つなぎ目なく繰り返す。
 * 天気・時間帯・季節で、鳴るものが変わる：
 * - 雨：雨音（風が強い日は、強い風も）／雪：くぐもった、かすかな風
 * - 朝：小鳥のさえずり（夏は、遠くでセミも）
 * - 昼：夏はセミ（東京・赤坂の神社）。それ以外は、ときどき小鳥と、そよ風
 * - 夕方：夏の終わりまでは、夕方のセミ（東京の公園の夕暮れ）。それ以外は、そよ風と、遠くの小鳥
 * - 夜：夏から秋は、虫の声（千葉・柏の秋の夜）。それ以外は、静かな夜風
 * - 風が強い日：部屋の窓からうなる強い風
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

const FILES = {
  rain: 'ambient/rain.mp3',
  breeze: 'ambient/breeze.mp3',
  gale: 'ambient/gale.mp3',
  birds: 'ambient/birds.mp3',
  cicada: 'ambient/cicada.mp3',
  higurashi: 'ambient/higurashi.mp3',
  insects: 'ambient/insects.mp3',
} as const
type Clip = keyof typeof FILES

// 読みこんだファイルは、覚えておく（ロード画面のあいだに先に読んでおける）
const raws = new Map<Clip, Promise<ArrayBuffer>>()
function fetchClip(k: Clip) {
  let r = raws.get(k)
  if (!r) {
    r = fetch(FILES[k]).then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(res.status)))
    r.catch(() => raws.delete(k))
    raws.set(k, r)
  }
  return r
}

/** その音の組み合わせで使うファイル */
function clipsOf(plan: AmbientPlan): Clip[] {
  const ks: Clip[] = []
  if (plan.snow || plan.wind > 0) ks.push('breeze')
  if (plan.gale) ks.push('gale')
  if (plan.rain) ks.push('rain')
  if (plan.birds > 0) ks.push('birds')
  if (plan.cicada > 0) ks.push('cicada')
  if (plan.higurashi) ks.push('higurashi')
  if (plan.insects > 0) ks.push('insects')
  return ks
}

/** 先に読んでおく（音はまだ出さない。失敗しても気にしない） */
export function preloadAmbient(plan: AmbientPlan, onEach?: () => void) {
  return Promise.all(clipsOf(plan).map((k) => fetchClip(k).catch(() => null).then(() => onEach?.()))).then(() => undefined)
}

/** 先に読むファイルの数 */
export function preloadCount(plan: AmbientPlan) {
  return clipsOf(plan).length
}

// 一度ほどいた音は、覚えておく
const bufs = new Map<Clip, Promise<AudioBuffer | null>>()
function load(c: AudioContext, k: Clip) {
  let b = bufs.get(k)
  if (!b) {
    b = fetchClip(k)
      .then((a) => c.decodeAudioData(a.slice(0)))
      .catch(() => {
        bufs.delete(k)
        return null
      })
    bufs.set(k, b)
  }
  return b
}

let master: GainNode | null = null
let stops: (() => void)[] = []
let current = ''

/** 1つの音を、つなぎ目なく繰り返す（ゆっくり大きくなる。始まる位置は毎回ちがう） */
function layer(c: AudioContext, out: GainNode, k: Clip, vol: number, lowpass?: number) {
  let alive = true
  let src: AudioBufferSourceNode | null = null
  stops.push(() => {
    alive = false
    try {
      src?.stop()
    } catch {
      /* もう止まっている */
    }
    src?.disconnect()
  })
  void load(c, k).then((buf) => {
    if (!alive || !buf) return
    const s = c.createBufferSource()
    s.buffer = buf
    s.loop = true
    // mp3 の頭と終わりにつく、ごく短い無音を飛ばす
    s.loopStart = 0.06
    s.loopEnd = buf.duration - 0.06
    const g = c.createGain()
    g.gain.value = 0
    g.gain.setTargetAtTime(vol, c.currentTime + 0.1, 1.2)
    let node: AudioNode = s
    if (lowpass) {
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = lowpass
      s.connect(f)
      node = f
    }
    node.connect(g)
    g.connect(out)
    s.start(0, 0.06 + Math.random() * (buf.duration - 0.2))
    src = s
  })
}

/** 全体の大きさ（1＝ふつう）。取扱説明書を読んでいるあいだは、少し下げる */
let level = 1
export function setAmbientLevel(k: number) {
  if (k === level) return
  level = k
  const c = audioCtx(false)
  if (master && c) {
    master.gain.cancelScheduledValues(c.currentTime)
    master.gain.setTargetAtTime(0.9 * level, c.currentTime, 0.5)
  }
}

/** 鳴らしはじめる（同じ内容なら、そのまま）。fade：立ち上がりの長さ（大きいほど、ゆっくり戻る） */
export function startAmbient(plan: AmbientPlan, fade = 1.4) {
  const key = JSON.stringify(plan)
  if (master && key === current) return
  stopAmbient()
  const c = audioCtx()
  if (!c) return
  current = key
  const m = c.createGain()
  m.gain.value = 0
  m.gain.setTargetAtTime(0.9 * level, c.currentTime + 0.3, fade)
  m.connect(c.destination)
  master = m
  if (plan.snow) layer(c, m, 'breeze', 0.35, 700)
  else if (plan.wind > 0) layer(c, m, 'breeze', plan.wind * 1.3)
  if (plan.gale) layer(c, m, 'gale', 0.75)
  if (plan.rain) layer(c, m, 'rain', 0.85)
  if (plan.birds > 0) layer(c, m, 'birds', plan.birds * 0.8)
  if (plan.cicada > 0) layer(c, m, 'cicada', plan.cicada * 0.6)
  if (plan.higurashi) layer(c, m, 'higurashi', 0.5)
  if (plan.insects > 0) layer(c, m, 'insects', plan.insects * 0.7)
}

/** ゆっくり消す */
export function stopAmbient() {
  const c = audioCtx(false)
  const m = master
  const s = stops
  master = null
  stops = []
  current = ''
  // 消えきってから、音を止める
  window.setTimeout(() => s.forEach((f) => f()), 1800)
  if (m && c) {
    m.gain.cancelScheduledValues(c.currentTime)
    m.gain.setTargetAtTime(0, c.currentTime, 0.4)
    window.setTimeout(() => m.disconnect(), 2000)
  }
}
