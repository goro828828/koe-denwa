import { useEffect, useRef, useState } from 'react'
import type { ExploreTime } from './scene'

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

  useEffect(() => {
    let dispose: (() => void) | null = null
    let alive = true
    import('./scene')
      .then(({ mount }) => {
        if (!alive || !hostRef.current) return
        dispose = mount(hostRef.current, {
          time,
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
      {ready && <p className="explore-hint">指でまわす・ふたつの指で寄る</p>}
    </section>
  )
}
