import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Room } from './Room'
import { wakeAudio } from './lib/sound'
import { askMic } from './lib/recorder'
import type { InputMode } from './lib/store'

/**
 * はじめのムービー（はじめて開いたときと、ホーム右上の「はじめの話」から）
 *
 * 1. 真っ暗な画面に、このアプリの目的（見せない今日を残す）
 * 2. 帰り道の写真 → 足もとに落ちているカセットテープ（見覚えはないのに、ラベルは自分の字）
 * 3. いったん暗くなり、気がつくと屋根裏部屋（ここから部屋の絵が浮かび上がる）
 * 4. 部屋がゆっくり机のラジカセへ寄っていき、最後の一行（いつかの自分、以外には）
 * なぜ屋根裏にいるのか、なぜ自分の字なのかは言わない。不思議さは、テープに任せる。
 * 引っ越しなど、使う人の暮らしを決めつける出来事は入れない（主人公は、使う人本人）。
 * 画面をタップすると次の文へ。長押ししているあいだは、次々に進む。
 */
type Photo = 'street' | 'tape'
interface Shot {
  text: string
  /** 写真（帰り道・落ちているテープ） */
  photo?: Photo
  /** 部屋を見せるか（false は真っ暗） */
  room?: boolean
  /** 部屋の暗さ（0〜1）と、ラジカセへの寄り（0〜1） */
  dim?: number
  push?: number
  accent?: boolean
}
const SHOTS: Shot[] = [
  { text: '日常は、いつでも誰かに見せられるようになった。' },
  { text: 'でも、素直な気持ちや、\nなんでもない一日は、\n意外と残せていない。' },
  { text: '帰り道、足もとに、\nカセットテープが一本落ちていた。', photo: 'street' },
  { text: '見覚えはない。\nなのに、ラベルは自分の字で\n「いつか」とだけ。', photo: 'tape' },
  { text: '気がつくと、古い屋根裏にいた。', room: true, dim: 0.6, push: 0 },
  { text: '机の上に、古いラジカセが一台。', room: true, dim: 0.45, push: 0.55 },
  { text: '……拾ったカセットを、\n入れてみる？', room: true, dim: 0.5, push: 0.85, accent: true },
]
const PHOTOS: Photo[] = ['street', 'tape']
const readMs = (line: string) => 2800 + [...line].length * 85

/** first：はじめて開いたとき。最後の「入れてみる？」で、ボタン「入れてみる」を押すと、そのままラジカセ（1本目のテープ）へ */
export function Intro({ onDone, weather, first = false }: { onDone: () => void; weather?: string | null; first?: boolean }) {
  const [shown, setShown] = useState(1)
  const ready = shown >= SHOTS.length
  const shot = SHOTS[shown - 1]
  const [leaving, setLeaving] = useState(false)
  const leave = useCallback(() => {
    wakeAudio()
    setLeaving(true)
    window.setTimeout(onDone, 900)
  }, [onDone])
  // 長押し：0.3秒押したら、押しているあいだ 0.45秒ごとに次の文へ（離したあとのタップでは、もう進めない）
  const holdTimer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const [holding, setHolding] = useState(false)
  const stopHold = () => {
    window.clearTimeout(holdTimer.current)
    window.clearInterval(holdTimer.current)
    setHolding(false)
  }
  useEffect(() => {
    if (ready) stopHold()
  }, [ready])
  useEffect(() => stopHold, [])
  useEffect(() => {
    if (ready) return
    const t = window.setTimeout(() => setShown((n) => n + 1), readMs(SHOTS[shown - 1].text))
    return () => window.clearTimeout(t)
  }, [shown, ready])
  // 部屋は、一度出たら出したまま（暗さと寄りだけを変える）
  const roomOn = SHOTS.slice(0, shown).some((x) => x.room)
  // 写真は先に読み込んでおく
  useEffect(() => {
    PHOTOS.forEach((p) => (new Image().src = `./movie/${p}.jpg`))
  }, [])
  return (
    <section
      className={`scene intro movie${leaving ? ' leaving' : ''}`}
      onPointerDown={(e) => {
        if (ready || (e.target as HTMLElement).closest('button')) return
        held.current = false
        holdTimer.current = window.setTimeout(() => {
          held.current = true
          setHolding(true)
          setShown((n) => Math.min(SHOTS.length, n + 1))
          holdTimer.current = window.setInterval(() => setShown((n) => Math.min(SHOTS.length, n + 1)), 450)
        }, 300)
      }}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (held.current) {
          held.current = false
          return
        }
        if (!ready) setShown((n) => n + 1)
      }}
    >
      {PHOTOS.map((p) => (
        <div
          key={p}
          className={`movie-photo ${p}${shot.photo === p ? ' on' : ''}`}
          style={{ backgroundImage: `url(./movie/${p}.jpg)` }}
          aria-hidden="true"
        />
      ))}
      <div className={`movie-room${roomOn ? ' on' : ''}`} aria-hidden="true">
        <Room weather={weather} dim={shot.dim ?? 1} push={leaving ? 1 : (shot.push ?? 0)} />
      </div>
      <button type="button" className="text-btn light skip" onClick={(e) => (e.stopPropagation(), wakeAudio(), onDone())}>
        とばす
      </button>
      {/* 字幕：今の一文だけを、映画の字幕のように */}
      <div className="movie-lines" aria-live="polite">
        <p key={shown} className={`movie-line${shot.accent ? ' accent' : ''}`}>
          {shot.text.split('\n').map((part, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {part}
            </span>
          ))}
        </p>
      </div>
      <div className="intro-foot">
        {ready && first ? (
          <button type="button" className="btn primary" onClick={leave} disabled={leaving}>
            入れてみる
          </button>
        ) : ready ? (
          <button type="button" className="btn primary" onClick={onDone}>
            ホームにもどる
          </button>
        ) : (
          <p className="fine">{holding ? '早送り中…' : '画面をタップすると次へ。長押しで早送り'}</p>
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
  { target: 'weather', title: '天気', text: '窓の外の天気を、位置情報から調べて、テープとカードに入れる。\n押すと、位置情報を使うのをやめられる（位置は保存しない）。' },
  { target: 'intro', title: 'はじめの話', text: 'はじめのムービーを、もう一度見られる。' },
  { target: 'play', title: '▶ 再生する', text: 'ここを押すと、テープが回りはじめる。2〜3分。\n上の「声／文字」で、答え方をいつでも変えられる。' },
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

/**
 * はじめる前に（はじめて開いたとき、ムービーより前に一度だけ）。
 * 暗い画面に文字だけで、声を録ること・保存は端末の中だけなことを伝えて、答え方（声／文字）を選んでもらう。
 * 「わかった」を押したら、その場でマイクの許可を聞く（使えなければ文字にする）。「マイクを使わない」なら文字で。
 * 声で伝えてほしいアプリだけれど、「マイクを使う？」と迫らないように、ボタンは「わかった」にしている。
 */
export function Consent({ onDone }: { onDone: (m: InputMode) => void }) {
  const [state, setState] = useState<'ask' | 'busy' | 'nomic'>('ask')
  const lines: { text: string; lead?: boolean }[] = [
    { text: 'はじめる前に。', lead: true },
    { text: 'このアプリでは、テープに向かって\n話した声を、録音して残します。' },
    { text: '録音した声や書いた言葉は、\nこの端末の中にだけ保存されます。\nどこにも送られず、\nほかの誰にも届きません。' },
    { text: '声を出しにくいときは、\n文字で答えることもできます。\nテープの途中でも、\nいつでも切り替えられます。' },
  ]
  const useMic = async () => {
    wakeAudio()
    setState('busy')
    if (await askMic()) onDone('voice')
    else setState('nomic')
  }
  return (
    <section className="consent" aria-labelledby="consent-title">
      <div className="consent-lines">
        {lines.map((l, i) => (
          <p key={i} id={i === 0 ? 'consent-title' : undefined} className={l.lead ? 'lead' : undefined} style={{ animationDelay: `${0.4 + i * 1.1}s` }}>
            {l.text.split('\n').map((part, k) => (
              <span key={k}>
                {k > 0 && <br />}
                {part}
              </span>
            ))}
          </p>
        ))}
        {state === 'nomic' && (
          <p role="status" style={{ animationDelay: '0s' }}>
            マイクが使えなかったので、文字で答えられるようにしました。
            <br />
            あとから、テープの途中で声に切り替えることもできます。
          </p>
        )}
      </div>
      <div className="consent-foot" style={{ animationDelay: `${0.4 + lines.length * 1.1}s` }}>
        {state === 'nomic' ? (
          <button type="button" className="btn primary" onClick={() => (wakeAudio(), onDone('text'))}>
            はじめる
          </button>
        ) : (
          <>
            <button type="button" className="btn primary" onClick={() => void useMic()} disabled={state === 'busy'}>
              {state === 'busy' ? '……' : 'わかった'}
            </button>
            <button type="button" className="text-btn light" onClick={() => (wakeAudio(), onDone('text'))} disabled={state === 'busy'}>
              マイクを使わない
            </button>
          </>
        )}
      </div>
    </section>
  )
}
