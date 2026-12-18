import { audioCtx, wakeAudio } from '../lib/sound'

/**
 * 扇風機の音：カチッ（スイッチ）と、羽根の音。合成音ではなく、Freesound の CC0 の録音
 * 「Old Metal Table Fan Switch On & Off」（Sagnik_Basu）から切り出したもの
 *  - click.mp3：頭のスイッチの音（0.4秒）
 *  - blades.mp3：回っている音から止まるまで（8秒。頭を1.2秒でふくらませ、回りだすように）
 */
let bufs: Promise<(AudioBuffer | null)[]> | null = null
export function loadFanSound(base: string) {
  const c = audioCtx(false) ?? audioCtx()
  if (!c || bufs) return
  bufs = Promise.all(
    ['click', 'blades'].map((n) =>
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
