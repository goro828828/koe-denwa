import { useEffect, useLayoutEffect, useState } from 'react'

/**
 * はじめの話：このアプリの目的と約束だけを伝える（テープの仕組みは言わない。不思議さは、テープに任せる）。
 * はじめて開いたときと、ホーム右上の「はじめの話」から流れる。画面をタップすると次の文へ。
 */
const INTRO = [
  '日常は、いつでも誰かに見せられるようになった。',
  'でも、素直な気持ちや、\nなんでもない一日は、\n意外と残せていない。',
  'このラジカセに残した声は、\n誰にも届かない。',
  '……いつかの自分、以外には。',
]
const readMs = (line: string) => 2600 + [...line].length * 80

export function Intro({ onDone }: { onDone: () => void }) {
  const [shown, setShown] = useState(1)
  const ready = shown >= INTRO.length
  useEffect(() => {
    if (ready) return
    const t = window.setTimeout(() => setShown((n) => n + 1), readMs(INTRO[shown - 1]))
    return () => window.clearTimeout(t)
  }, [shown, ready])
  return (
    <section className="scene intro" onClick={() => !ready && setShown((n) => n + 1)}>
      <button type="button" className="text-btn light skip" onClick={(e) => (e.stopPropagation(), onDone())}>
        とばす
      </button>
      <div className="intro-lines" aria-live="polite">
        {INTRO.slice(0, shown).map((l) => (
          <p key={l} className="intro-line">
            {l.split('\n').map((part, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {part}
              </span>
            ))}
          </p>
        ))}
      </div>
      <div className="intro-foot">
        {ready ? (
          <button type="button" className="btn primary" onClick={onDone}>
            ラジカセを見る
          </button>
        ) : (
          <p className="fine">画面をタップすると、次へ進みます</p>
        )}
      </div>
    </section>
  )
}

/**
 * ホームのボタンの解説（はじめて開いたときだけ）。
 * 説明するボタンを明るく残して、まわりを暗くする。data-tour の名前でボタンを探す。
 */
// 画面の上から順に（右上の天気 → はじめの話 → 下の再生する → テープの束）
const STEPS: { target: string; title: string; text: string }[] = [
  { target: 'weather', title: '天気', text: '押すと、窓の外の天気を、テープとラベルに入れておける。\n位置情報はそのときだけ使い、保存しない。' },
  { target: 'intro', title: 'はじめの話', text: 'さっきの話を、もう一度見られる。' },
  { target: 'play', title: '▶ 再生する', text: 'ここを押すと、テープが回りはじめる。\n声を出せる場所で、2〜3分。' },
  { target: 'tapes', title: 'テープの束', text: '録った声は、ここにたまる。\n声も記録も、この端末の外には出ない。' },
]

export function Tour({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const step = STEPS[i]
  useLayoutEffect(() => {
    const measure = () => setRect(document.querySelector(`[data-tour="${step.target}"]`)?.getBoundingClientRect() ?? null)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [step])
  const last = i === STEPS.length - 1
  const pad = 8
  // 説明の吹き出しは、ボタンが画面の上半分なら下に、下半分なら上に出す
  const below = rect ? rect.top + rect.height / 2 < window.innerHeight / 2 : true
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="ボタンの説明">
      {rect && (
        <span
          className="tour-hole"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
          aria-hidden="true"
        />
      )}
      <div
        className="tour-card"
        style={rect ? (below ? { top: rect.bottom + pad + 14 } : { bottom: window.innerHeight - rect.top + pad + 14 }) : { top: '40%' }}
      >
        <p className="tour-count">
          {i + 1} / {STEPS.length}
        </p>
        <p className="tour-title">{step.title}</p>
        <p className="tour-text">
          {step.text.split('\n').map((part, k) => (
            <span key={k}>
              {k > 0 && <br />}
              {part}
            </span>
          ))}
        </p>
        <div className="tour-row">
          <button type="button" className="text-btn" onClick={onDone}>
            とばす
          </button>
          <button type="button" className="note-btn main" onClick={() => (last ? onDone() : setI(i + 1))}>
            {last ? 'はじめる' : 'つぎへ'}
          </button>
        </div>
      </div>
    </div>
  )
}
