import { useEffect, useRef, useState } from 'react'
import { fanOn, loadFanSound } from './fanSound'
import type { ExploreTime, Thing } from './scene'

/** ふれたときの言葉。1行目は作り手の文、2行目は試作で足したもの（回ったあとに出る） */
const LINES: Record<Thing, string[]> = {
  fan: ['コードが繋がってない古い扇風機。', '……少しだけ、回った。'],
}
/** 次の行までの間と、最後の行を出しておく長さ（ミリ秒） */
const LINE_GAP = 2600
const LINE_STAY = 3200

/**
 * 探索する（試作）：屋根裏の断面模型を、指でまわして見る3Dの空間。
 * three.js とモデルは、この画面を開いたときにだけ読みこむ。光と窓の外は、ホームと同じ時間帯。
 */
export function Explore({ time, onBack, onProgress, onReady }: { time: ExploreTime; onBack: () => void; onProgress?: (p: number) => void; onReady?: () => void }) {
  // 読みこみの進み具合は、いつものロード画面にも知らせる（テープの巻きが進む）
  const cb = useRef({ onProgress, onReady })
  cb.current = { onProgress, onReady }
  const hostRef = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState(0)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  // ふれたときの言葉（ふだんの字幕と同じように、まん中に1行ずつ出て、前の行は小さく薄くなって上へ流れる）
  const [said, setSaid] = useState<{ key: number; lines: string[]; shown: number; out: boolean } | null>(null)
  const timers = useRef<number[]>([])
  const say = (lines: string[]) => {
    timers.current.forEach(clearTimeout)
    const key = Date.now()
    setSaid({ key, lines, shown: 1, out: false })
    const at = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms))
    lines.slice(1).forEach((_, i) => at(LINE_GAP * (i + 1), () => setSaid((v) => (v && v.key === key ? { ...v, shown: i + 2 } : v))))
    const end = LINE_GAP * (lines.length - 1) + LINE_STAY
    at(end, () => setSaid((v) => (v && v.key === key ? { ...v, out: true } : v)))
    at(end + 1000, () => setSaid((v) => (v && v.key === key ? null : v)))
  }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const onTouch = (thing: Thing) => {
    if (thing === 'fan') {
      fanOn(import.meta.env.BASE_URL)
      say(LINES.fan)
    }
  }
  const touchRef = useRef(onTouch)
  touchRef.current = onTouch

  useEffect(() => {
    let dispose: (() => void) | null = null
    let alive = true
    import('./scene')
      .then(({ mount }) => {
        if (!alive || !hostRef.current) return
        loadFanSound(import.meta.env.BASE_URL)
        dispose = mount(hostRef.current, {
          time,
          onTouch: (t) => touchRef.current(t),
          base: import.meta.env.BASE_URL,
          onProgress: (p) => {
            if (!alive) return
            setProgress(p)
            cb.current.onProgress?.(p)
          },
          onReady: () => {
            if (!alive) return
            setReady(true)
            cb.current.onReady?.()
          },
        })
      })
      .catch(() => {
        if (!alive) return
        setFailed(true)
        cb.current.onReady?.()
      })
    return () => {
      alive = false
      dispose?.()
    }
  }, [time])

  return (
    <section className="scene explore">
      <div ref={hostRef} className="explore-host" />
      <div className="explore-vignette" />
      <header className="explore-head">
        <button type="button" className="back-btn" onClick={onBack} aria-label="もどる" title="もどる">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
      </header>
      {!ready && <p className="explore-load">{failed ? '屋根裏を、うまく開けませんでした。' : `屋根裏を見わたす準備をしています…　${Math.round(progress * 100)}%`}</p>}
      {said && (
        <div key={said.key} className={`explore-say${said.out ? ' out' : ''}`} aria-live="polite">
          {said.lines.slice(0, said.shown).map((l, i) => {
            const role = i === said.shown - 1 ? 'now' : i === said.shown - 2 ? 'prev' : 'gone'
            return (
              <p key={i} className={`explore-line ${role}`}>
                {l}
              </p>
            )
          })}
        </div>
      )}
      {ready && <p className="explore-hint">指でまわす・ふたつの指で寄る・光っている物にふれる</p>}
    </section>
  )
}
