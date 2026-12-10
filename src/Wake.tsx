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

/** デフォルメしたカセット。リールが回る */
function LoadingTape({ done }: { done: boolean }) {
  const reel = (cx: number) => (
    <g className="lt-reel" style={{ transformOrigin: `${cx}px 29px` }}>
      <circle cx={cx} cy="29" r="7.5" fill="#2a2420" stroke="#e9dcc4" strokeWidth="1.6" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <rect key={a} x={cx - 0.9} y="22.6" width="1.8" height="3.6" rx="0.6" fill="#e9dcc4" transform={`rotate(${a} ${cx} 29)`} />
      ))}
      <circle cx={cx} cy="29" r="2.4" fill="#e9dcc4" />
    </g>
  )
  return (
    <div className={`lt-box ${done ? 'done' : ''}`} role="status" aria-live="polite">
      <svg className="lt" viewBox="0 0 84 54" aria-hidden="true">
        {/* 本体 */}
        <rect x="2" y="2" width="80" height="50" rx="7" fill="#d8c7a6" stroke="#3a302a" strokeWidth="2" />
        {/* ラベル */}
        <rect x="9" y="8" width="66" height="30" rx="4" fill="#f3ead8" stroke="#3a302a" strokeWidth="1.4" />
        <rect x="9" y="8" width="66" height="6" rx="3" fill="#c96f4a" />
        {/* 窓 */}
        <rect x="20" y="20" width="44" height="18" rx="9" fill="#2a2420" stroke="#3a302a" strokeWidth="1.4" />
        <path d="M30 36.5 H54" stroke="#6b4a36" strokeWidth="3" />
        {reel(30)}
        {reel(54)}
        {/* 下の台形 */}
        <path d="M20 52 L24 43 H60 L64 52" fill="#cbb995" stroke="#3a302a" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="32" cy="48" r="1.6" fill="#3a302a" />
        <circle cx="52" cy="48" r="1.6" fill="#3a302a" />
      </svg>
      <p className="lt-text">
        ロード中<span className="lt-dot">.</span>
        <span className="lt-dot">.</span>
        <span className="lt-dot">.</span>
      </p>
    </div>
  )
}

/**
 * 【試作】開いたときの入口。ここで一度ふれてもらうと、ホームで窓の外の音が鳴らせる（ブラウザは、ふれる前は音を出せない）。
 * 自分で屋根裏に上がるのではなく、「気がつくと、また屋根裏にいる」ように。
 * - eyes：まぶたを閉じた暗さ。ふれると、一度まばたきして、ゆっくり目が開き、屋根裏が見えてくる
 * - tape：暗がりに、あの日拾ったテープだけが見えている。ふれると、テープが光って、気がつくと屋根裏
 */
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
