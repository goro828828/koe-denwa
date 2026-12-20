import { audioCtx, wakeAudio } from '../lib/sound'

/**
 * 扇風機の音：カチッ（スイッチ）と、羽根の音。合成音ではなく、Freesound の CC0 の録音
 * 「Old Metal Table Fan Switch On & Off」（Sagnik_Basu）から切り出したもの
 *  - click.mp3：頭のスイッチの音（0.4秒）
 *  - blades.mp3：回っている音から止まるまで（8秒。頭を1.2秒でふくらませ、回りだすように）
 * ラジカセの音も録音：
 *  - radio-click.mp3：カセットのボタンの「カチャ」。Freesound CC0「Boombox cassette buttons」（DSAron）から 0.9秒
 *  - radio-static.mp3：「サーー」という砂嵐。Freesound CC0「Radio static」（clesquir）から 8秒（くり返して鳴らす）
 * トランク・引き出しの音も録音（Freesound CC0）：
 *  - trunk-open.mp3・trunk-close.mp3：「Old_Suitcase_Latch_open／lock」（tmkappelt）
 *  - locked.mp3：鍵のかかった引き出しが、がたっと鳴る「Cajon_Trabado Locked_Drawer」（eldiariosonoro_）から 0.8秒
 *  - drawer-open.mp3・drawer-close.mp3：「Wooden_Drawer_open_close_1」（Rudmer_Rotteveel）の開ける・閉めるところ
 */
let bufs: Promise<(AudioBuffer | null)[]> | null = null
export function loadFanSound(base: string) {
  const c = audioCtx(false) ?? audioCtx()
  if (!c || bufs) return
  bufs = Promise.all(
    ['click', 'blades', 'radio-click', 'radio-static'].map((n) =>
      fetch(`${base}explore/sound/${n}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((a) => c.decodeAudioData(a))
        .catch(() => null),
    ),
  )
}

export function fanOn(base: string) {
  wakeAudio()
  const c = audioCtx()
  if (!c) return
  loadFanSound(base)
  void bufs?.then(([click, blades]) => {
    const t = c.currentTime + 0.02
    const play = (b: AudioBuffer | null, at: number, vol: number) => {
      if (!b) return
      const s = c.createBufferSource()
      s.buffer = b
      const g = c.createGain()
      g.gain.value = vol
      s.connect(g)
      g.connect(c.destination)
      s.start(at)
    }
    play(click, t, 0.9)
    play(blades, t + 0.12, 0.7)
  })
}

/** ラジカセ：カチャ、のあとに砂嵐（サーー）。止めるときは返り値をよぶ（すっと小さくなって消える） */
export function radioOn(base: string): (fade?: number) => void {
  wakeAudio()
  const c = audioCtx()
  if (!c) return () => {}
  loadFanSound(base)
  let stopped = false
  let stopAt: ((fade: number) => void) | null = null
  void bufs?.then(([, , click, noise]) => {
    if (stopped) return
    const t = c.currentTime + 0.02
    if (click) {
      const s = c.createBufferSource()
      s.buffer = click
      const g = c.createGain()
      g.gain.value = 0.9
      s.connect(g).connect(c.destination)
      s.start(t)
    }
    if (!noise) return
    const s = c.createBufferSource()
    s.buffer = noise
    s.loop = true
    const g = c.createGain()
    g.gain.setValueAtTime(0, t + 0.25)
    g.gain.linearRampToValueAtTime(0.55, t + 0.6)
    s.connect(g).connect(c.destination)
    s.start(t + 0.25)
    stopAt = (fade) => {
      const n = c.currentTime
      g.gain.cancelScheduledValues(n)
      g.gain.setValueAtTime(g.gain.value, n)
      g.gain.linearRampToValueAtTime(0, n + fade)
      s.stop(n + fade + 0.05)
    }
  })
  return (fade = 0.6) => {
    if (stopped) return
    stopped = true
    stopAt?.(fade)
  }
}

/** ひとつだけ鳴らす短い音（はじめて鳴らすときに読みこむ） */
const sfx = new Map<string, Promise<AudioBuffer | null>>()
export function playSfx(base: string, name: string, vol = 0.85) {
  wakeAudio()
  const c = audioCtx()
  if (!c) return
  if (!sfx.has(name))
    sfx.set(
      name,
      fetch(`${base}explore/sound/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((a) => c.decodeAudioData(a))
        .catch(() => null),
    )
  void sfx.get(name)!.then((b) => {
    if (!b) return
    const s = c.createBufferSource()
    s.buffer = b
    const g = c.createGain()
    g.gain.value = vol
    s.connect(g).connect(c.destination)
    s.start()
  })
}
