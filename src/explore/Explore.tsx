import { useEffect, useRef, useState } from 'react'
import { fanOn, loadFanSound, radioOn } from './fanSound'
import type { ExploreTime, Mounted, Thing } from './scene'
import { findable, type Item } from '../finds'
import { loadFinds, saveFinds } from '../lib/store'

/** ふれたときの言葉。1行目は作り手の文、2行目は試作で足したもの（回ったあとに出る） */
const LINES: Record<Thing, string[]> = {
  fan: ['コードが繋がってない古い扇風機。', '……少しだけ、回った。'],
  radio: [],
  cup: [],
}
/** ラジカセにふれて、カチャ・サーーのあとに出す問い（の出るまでの間、ミリ秒） */
const ASK_AFTER = 1400
/** 次の行までの間と、最後の行を出しておく長さ（ミリ秒） */
const LINE_GAP = 2600
const LINE_STAY = 3200

/**
 * 探索する（試作）：屋根裏の断面模型を、指でまわして見る3Dの空間。
 * three.js とモデルは、この画面を開いたときにだけ読みこむ。光と窓の外は、ホームと同じ時間帯。
 */
export function Explore({
  time,
  onBack,
  onTape,
  onProgress,
  onReady,
}: {
  time: ExploreTime
  onBack: () => void
  /** ラジカセで「はい」：いつものテープの画面へ。この探索でふれた物を渡す（テープの声が、そのことにふれる） */
  onTape?: (touched: Thing[]) => void
  onProgress?: (p: number) => void
  onReady?: () => void
}) {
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
  /** stay：最後の行を消さずに残す（見つけた小物のカードを閉じるまで） */
  const say = (lines: string[], stay = false) => {
    timers.current.forEach(clearTimeout)
    const key = Date.now()
    setSaid({ key, lines, shown: 1, out: false })
    const at = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms))
    lines.slice(1).forEach((_, i) => at(LINE_GAP * (i + 1), () => setSaid((v) => (v && v.key === key ? { ...v, shown: i + 2 } : v))))
    if (stay) return
    const end = LINE_GAP * (lines.length - 1) + LINE_STAY
    at(end, () => setSaid((v) => (v && v.key === key ? { ...v, out: true } : v)))
    at(end + 1000, () => setSaid((v) => (v && v.key === key ? null : v)))
  }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  // この探索でふれた物（テープの声が、そのことにふれる）
  const touched = useRef<Thing[]>([])
  // ラジカセ：カチャ・サーー（砂嵐）→「カセットテープを入れてみる？」
  const [ask, setAsk] = useState<'off' | 'wait' | 'on'>('off')
  const askRef = useRef(ask)
  askRef.current = ask
  const stopNoise = useRef<((fade?: number) => void) | null>(null)
  useEffect(() => () => stopNoise.current?.(0.2), [])
  const answer = (yes: boolean) => {
    stopNoise.current?.(yes ? 0.4 : 0.8)
    stopNoise.current = null
    setAsk('off')
    if (yes) onTape?.([...touched.current])
  }
  // 見つけた小物（ふれた場所に入っていたもの）
  const [found, setFound] = useState<Item | null>(null)
  const closeFound = () => {
    setFound(null)
    timers.current.forEach(clearTimeout)
    setSaid(null)
    scene.current?.unfocus()
  }
  const onTouch = (thing: Thing) => {
    if (!touched.current.includes(thing)) touched.current.push(thing)
    const item = findable(loadFinds()).find((it) => it.place === thing)
    if (item) {
      const f = loadFinds()
      saveFinds({ ...f, found: { ...f.found, [item.id]: new Date().toISOString() } })
      scene.current?.setEnabled(thing, false)
      setFound(item)
      say(item.found, true)
      return
    }
    if (thing === 'radio') {
      if (askRef.current !== 'off') return
      timers.current.forEach(clearTimeout)
      setSaid(null)
      stopNoise.current = radioOn(import.meta.env.BASE_URL)
      setAsk('wait')
      timers.current.push(window.setTimeout(() => setAsk((a) => (a === 'wait' ? 'on' : a)), ASK_AFTER))
      return
    }
    if (askRef.current !== 'off') return
    if (thing === 'fan') {
      fanOn(import.meta.env.BASE_URL)
      say(LINES.fan)
    }
  }
  // カメラが物に寄っているか（寄っているときの「もどる」は、カメラを引くだけ）
  const [focus, setFocus] = useState<Thing | null>(null)
  const scene = useRef<Mounted | null>(null)
  const touchRef = useRef(onTouch)
  touchRef.current = onTouch

  useEffect(() => {
    let alive = true
    import('./scene')
      .then(({ mount }) => {
        if (!alive || !hostRef.current) return
        loadFanSound(import.meta.env.BASE_URL)
        scene.current = mount(hostRef.current, {
          time,
          onFocus: (t) => alive && setFocus(t),
          // ふれられる物：扇風機・ラジカセと、いま小物が入っている場所
          enabled: ['fan', 'radio', ...findable(loadFinds()).map((it) => it.place)],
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
      scene.current?.dispose()
      scene.current = null
    }
  }, [time])

  return (
    <section className={`scene explore${ask !== 'off' ? ' asking' : ''}`}>
      <div ref={hostRef} className="explore-host" />
      <div className="explore-vignette" />
      <header className="explore-head">
        <button type="button" className="back-btn" onClick={() => (focus ? scene.current?.unfocus() : onBack())} aria-label="もどる" title="もどる">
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
      {found && (
        <div className="explore-found" role="dialog" aria-label={`${found.name}を見つけた`}>
          <div className="explore-found-card">
            <ItemIcon id={found.id} />
            <p className="explore-found-name">{found.name}</p>
          </div>
          <button type="button" className="btn explore" onClick={closeFound}>
            しまう
          </button>
        </div>
      )}
      {ask === 'on' && (
        <div className="explore-ask" role="dialog" aria-label="カセットテープを入れてみる？">
          <p className="explore-line now">カセットテープを入れてみる？</p>
          <div className="explore-ask-btns">
            <button type="button" className="btn explore" onClick={() => answer(false)}>
              いいえ
            </button>
            <button type="button" className="btn primary" onClick={() => answer(true)}>
              はい
            </button>
          </div>
        </div>
      )}
      {ready && <p className="explore-hint">{focus ? 'なにもないところにふれると、引いてもどる' : '指でまわす・ふたつの指で寄る・吹き出しや物にふれる'}</p>}
    </section>
  )
}

/** 見つけた小物の絵（線で描いた、小さな印） */
function ItemIcon({ id }: { id: Item['id'] }) {
  if (id === 'key')
    return (
      <svg className="explore-found-icon" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="20" cy="22" r="10" />
        <circle cx="20" cy="22" r="4" />
        <path d="M27 29 L50 52 M42 44 L47 39 M46 48 L50 44" />
      </svg>
    )
  return null
}
