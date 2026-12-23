import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ITEMS, type Item } from './finds'
import { ItemPic, picKind } from './ItemIcon'
import { labelDate, loadFinds } from './lib/store'

/** たたんだ帯の高さと、帯どうしのすき間（スクロール1段ぶん = BAR + GAP） */
const BAR = 52
const GAP = 8
/** まんなかに来て広がったときの高さ（写真・平たい紙は大きく） */
const OPEN_H = (it: Item) => (picKind(it) === 'photo' ? 380 : picKind(it) === 'thing' ? 300 : 250)
/** 0〜1 をなめらかに（広がりはじめと終わりを、ゆっくり） */
const ease = (x: number) => x * x * (3 - 2 * x)
/** たたんだ紙の、手で重ねたようなずれ（傾き・横ずれ）。毎回同じになるよう、順番で決める */
const TILT = [-0.7, 0.5, -0.3, 0.8, -0.5, 0.3, -0.9, 0.6]
const SLIDE = [-6, 4, -2, 7, -5, 2, 5, -3]

/**
 * 拾った物：見つけた順に、たたんだ帯が縦に並ぶ。
 * 指で送って、まんなかに来た1つだけが広がり、絵と、見つけたときの言葉が見える。
 * スクロールは1段ずつ止まる（scroll-snap）。帯にふれると、その物がまんなかへ来る。
 * 広がり方はスクロール量から毎回計算するので、送っているあいだも、なめらかに開いたり閉じたりする。
 */
export function FoundList() {
  const f = useMemo(() => loadFinds(), [])
  const got = useMemo(() => ITEMS.filter((it) => f.found[it.id]).sort((a, b) => f.found[a.id].localeCompare(f.found[b.id])), [f])
  const left = ITEMS.length - got.length
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(0)
  const [vh, setVh] = useState(0)
  const step = BAR + GAP

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => setPos(el.scrollTop / step))
    }
    const ro = new ResizeObserver(() => setVh(el.clientHeight))
    ro.observe(el)
    setVh(el.clientHeight)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      ro.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [step])

  // はじめは、いちばん新しく拾った物を、まんなかに
  const started = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !vh || started.current || !got.length) return
    started.current = true
    el.scrollTop = (got.length - 1) * step
    setPos(got.length - 1)
  }, [vh, got.length, step])

  const goTo = (i: number) => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ref.current?.scrollTo({ top: i * step, behavior: reduce ? 'auto' : 'smooth' })
  }

  if (!got.length) return <p className="finds-empty">まだ、何も拾っていない。……屋根裏を、探してみよう。</p>

  // それぞれの開きぐあい（まんなかで1、1段はなれると0）と高さ・上からの位置
  const open = got.map((_, i) => ease(Math.max(0, 1 - Math.abs(i - pos))))
  const hs = got.map((it, i) => BAR + (OPEN_H(it) - BAR) * open[i])
  const tops: number[] = []
  hs.reduce((y, h, i) => ((tops[i] = y), y + h + GAP), 0)
  // いまの位置（小数）の物の中心を、画面のまんなかに合わせる
  const k = Math.min(Math.max(Math.floor(pos), 0), got.length - 1)
  const t = Math.min(Math.max(pos - k, 0), 1)
  const center = (i: number) => tops[i] + hs[i] / 2
  const anchor = center(k) + (k + 1 < got.length ? (center(k + 1) - center(k)) * t : 0)
  const shift = vh / 2 - anchor
  const now = Math.min(Math.max(Math.round(pos), 0), got.length - 1)

  return (
    <div className="finds">
      <div ref={ref} className="finds-reel" tabIndex={0} aria-label="拾った物（上下に送る）">
        <div className="finds-track" style={{ height: vh + (got.length - 1) * step }}>
          {got.map((it, i) => (
            <span key={it.id} className="finds-mark" style={{ top: i * step }} />
          ))}
          <ul className="finds-stage" style={{ height: vh }}>
            {got.map((it, i) => {
              const o = open[i]
              return (
                <li
                  key={it.id}
                  className={`finds-card${picKind(it) ? ' ' + picKind(it) : ''}${it.paper ? ' paper' : ''}${i === now ? ' now' : ''}`}
                  style={{ top: tops[i] + shift, height: hs[i], width: `${86 + 14 * o}%`, zIndex: i === now ? 50 : i, ['--o' as string]: o, ['--r' as string]: `${TILT[i % TILT.length]}deg`, ['--x' as string]: `${SLIDE[i % SLIDE.length]}px` }}
                  aria-current={i === now ? 'true' : undefined}
                >
                  <button type="button" className="finds-bar" onClick={() => goTo(i)} tabIndex={i === now ? -1 : 0}>
                    <span className="finds-no">No.{i + 1}</span>
                    <span className="finds-name">{it.name}</span>
                    <span className="finds-date">{labelDate(f.found[it.id]).day}</span>
                  </button>
                  <div className="finds-body" aria-hidden={i !== now}>
                    <ItemPic item={it} />
                    {it.found.map((l, j) => (
                      <p key={j} className="finds-line">
                        {l}
                      </p>
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      {left > 0 && <p className="finds-left">屋根裏には、まだ {left} つ、眠っている物がある。</p>}
    </div>
  )
}
