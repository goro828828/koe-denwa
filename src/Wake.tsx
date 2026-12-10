import { useEffect, useRef, useState } from 'react'
import { ambientPlan, preloadAmbient } from './lib/ambient'
import { wakeAudio } from './lib/sound'
import { FORCE_SKY, FORCE_TIME, timeOfDay } from './Room'

/** ロードは、あえて少し見せる（すぐ消えると、ただのチラつきになる） */
const LOAD_MIN = 3000
/** 回線が遅くても、これ以上は待たせない */
const LOAD_MAX = 9000

/** 部屋の絵・文字・窓の外の音を、先に読んでおく */
function preload() {
  const now = new Date()
  const time = FORCE_TIME ?? timeOfDay(now.getHours())
  const img = new Promise<void>((ok) => {
    const i = new Image()
    i.onload = i.onerror = () => ok()
    i.src = `${import.meta.env.BASE_URL}rooms/${time}.jpg`
  })
  const fonts = document.fonts?.ready.then(() => undefined) ?? Promise.resolve()
  const sound = preloadAmbient(ambientPlan(FORCE_SKY ?? null, time, now.getMonth() + 1, false))
  return Promise.all([img, fonts, sound])
}

/** デフォルメしたカセット（あの日拾った「いつか」のテープ）。字は入れない。白いハブが回る */
function LoadingTape({ done }: { done: boolean }) {
  const hub = (cx: number) => (
    <g className="lt-reel" style={{ transformOrigin: `${cx}px 37px` }}>
      <circle cx={cx} cy="37" r="7.2" fill="#ece8df" stroke="#b9b3a6" strokeWidth="0.6" />
      <circle cx={cx} cy="37" r="4.4" fill="#2b2b2b" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <rect key={a} x={cx - 0.8} y="32.2" width="1.6" height="2.4" rx="0.3" fill="#ece8df" transform={`rotate(${a} ${cx} 37)`} />
      ))}
      <circle cx={cx} cy="37" r="1.5" fill="#9a9a96" />
    </g>
  )
  return (
    <div className={`lt-box ${done ? 'done' : ''}`} role="status" aria-live="polite">
      <svg className="lt" viewBox="0 0 100 64" aria-hidden="true">
        {/* 透明なケース（うすい灰色に、白っぽいふち） */}
        <rect x="2" y="2" width="96" height="60" rx="8" fill="rgba(150,150,146,0.28)" stroke="rgba(230,226,216,0.8)" strokeWidth="2" />
        {/* 中の灰色の板 */}
        <rect x="12" y="20" width="76" height="27" rx="5" fill="#4b4b4a" />
        {/* 左に、たくさん巻かれた茶色のテープ */}
        <circle cx="32" cy="37" r="12.5" fill="#6a4530" stroke="#8a5d40" strokeWidth="0.6" />
        <circle cx="68" cy="37" r="9" fill="#5a3b2a" />
        {hub(32)}
        {hub(68)}
        {/* ラベル（字は書かない） */}
        <rect x="12" y="7" width="76" height="11" rx="3" fill="#e9e3d3" />
        {/* 下の台形と、穴 */}
        <path d="M24 62 L28 50 H72 L76 62" fill="rgba(120,120,116,0.45)" stroke="rgba(230,226,216,0.6)" strokeWidth="1" strokeLinejoin="round" />
        <circle cx="36" cy="57" r="1.7" fill="#1a1a1a" />
        <circle cx="64" cy="57" r="1.7" fill="#1a1a1a" />
        <rect x="43" y="55.4" width="3" height="3" rx="0.6" fill="#1a1a1a" />
        <rect x="54" y="55.4" width="3" height="3" rx="0.6" fill="#1a1a1a" />
        <circle cx="50" cy="52.5" r="1.3" fill="rgba(230,226,216,0.6)" />
        {/* すみのネジ */}
        <circle cx="13" cy="55" r="2.2" fill="none" stroke="rgba(230,226,216,0.5)" strokeWidth="0.8" />
        <circle cx="87" cy="55" r="2.2" fill="none" stroke="rgba(230,226,216,0.5)" strokeWidth="0.8" />
        {/* ケースの光 */}
        <path d="M6 6 Q8 4 12 4" stroke="rgba(255,255,255,0.7)" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </svg>
      <p className="lt-text">
        ロード中<span className="lt-dot">.</span>
        <span className="lt-dot">.</span>
        <span className="lt-dot">.</span>
      </p>
    </div>
  )
}

export type WakeKind = 'eyes' | 'tape'

export function Wake({ kind, onDone }: { kind: WakeKind; onDone: () => void }) {
  // eyes は、まずロード（目を閉じた暗がりで、右下のテープが回る）→ 終わったら「目を、開ける」
  const [phase, setPhase] = useState<'loading' | 'closed' | 'opening' | 'gone'>(kind === 'eyes' ? 'loading' : 'closed')
  const [loaded, setLoaded] = useState(kind !== 'eyes')
  // ロード中にふれていたら、ロードが終わりしだい目を開ける
  const queued = useRef(false)
  const start = () => {
    setPhase('opening')
    window.setTimeout(() => {
      setPhase('gone')
      onDone()
    }, kind === 'eyes' ? 2600 : 2400)
  }
  useEffect(() => {
    if (kind !== 'eyes') return
    let live = true
    const min = new Promise((ok) => window.setTimeout(ok, LOAD_MIN))
    const max = new Promise((ok) => window.setTimeout(ok, LOAD_MAX))
    void Promise.race([Promise.all([min, preload()]), max]).then(() => {
      if (!live) return
      setLoaded(true)
      // テープが止まるのを見せてから
      window.setTimeout(() => {
        if (!live) return
        if (queued.current) start()
        else setPhase('closed')
      }, 700)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const open = () => {
    wakeAudio()
    if (phase === 'loading') {
      queued.current = true
      return
    }
    if (phase !== 'closed') return
    start()
  }
  if (phase === 'gone') return null
  if (kind === 'tape') {
    return (
      <div className={`wake wake-tape ${phase}`}>
        <div className="wake-photo" style={{ backgroundImage: 'url(./movie/tape.jpg)' }}>
          <button type="button" className="wake-tape-hit" onClick={open} aria-label="拾ったテープにふれる" />
        </div>
        <p className="wake-line">あの日、拾ったテープ。</p>
        <div className="wake-flash" />
      </div>
    )
  }
  return (
    <div className={`wake wake-eyes ${phase}`} onClick={open} role="button" tabIndex={0} aria-label="目を開ける" onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open()}>
      <div className="wake-blur" />
      {/* まぶた：暗い幕に、目の形（ふちのぼやけた横長のだ円）の穴。だ円の高さで、開き具合を変える */}
      <svg className="wake-lids" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <filter id="wake-soft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.5" />
          </filter>
          <mask id="wake-eye" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill="#fff" />
            <ellipse className="wake-eye" cx="50" cy="50" rx="62" ry="40" fill="#000" filter="url(#wake-soft)" />
          </mask>
        </defs>
        <rect width="100" height="100" fill="#050407" mask="url(#wake-eye)" />
      </svg>
      <p className="wake-hint">目を、開ける</p>
      {phase === 'loading' && <LoadingTape done={loaded} />}
    </div>
  )
}
