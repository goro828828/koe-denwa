import { useCallback, useEffect, useState } from 'react'
import { Room } from './Room'
import { wakeAudio } from './lib/sound'
import { canRecord } from './lib/recorder'
import type { InputMode } from './lib/store'

/**
 * はじめのムービー（はじめて開いたときと、ホーム右上の「はじめの話」から）
 *
 * 1. 真っ暗な画面に、このアプリの目的（見せない今日を残す）
 * 2. 帰り道の写真 → 足もとに落ちているカセットテープ（見覚えはないのに、ラベルは自分の字）
 * 3. いったん暗くなり、気がつくと屋根裏部屋（ここから部屋の絵が浮かび上がる）
 * 4. 部屋がゆっくり机のラジカセへ寄っていく（字幕なし）。はじめてのときは、そのままラジカセへ（▶ を押すと、1本目がはじまる）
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
// 映像で分かることは、映像に任せる（帰り道の写真・落ちているテープ・ラジカセへの寄り）。文は、物語に要るものだけ
const SHOTS: Shot[] = [
  { text: '昔の写真を見て、\nあの頃に戻りたいと思うことがある。' },
  { text: 'なんでもない毎日だったはずなのに。' },
  { text: '帰り道。', photo: 'street' },
  { text: '見覚えのないテープ。\nラベルは、自分の字だった。', photo: 'tape' },
  { text: '気がつくと、古い屋根裏にいた。', room: true, dim: 0.6, push: 0 },
  // 字幕なし：部屋が、机のラジカセへ寄っていくだけ
  { text: '', room: true, dim: 0.45, push: 0.85 },
]
const PHOTOS: Photo[] = ['street', 'tape']
const readMs = (line: string) => (line ? 2800 + [...line].length * 85 : 2400)

/** first：はじめて開いたとき。最後の寄りが終わると、ボタンを待たずに、そのままラジカセ（1本目のテープ）へ */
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
  useEffect(() => {
    // はじめてのときは、最後の寄りが終わったら、そのままラジカセへ（ボタンを待たない）
    if (ready && first) {
      const t = window.setTimeout(leave, readMs(SHOTS[SHOTS.length - 1].text))
      return () => window.clearTimeout(t)
    }
    if (ready) return
    const t = window.setTimeout(() => setShown((n) => n + 1), readMs(SHOTS[shown - 1].text))
    return () => window.clearTimeout(t)
  }, [shown, ready, first, leave])
  // 部屋は、一度出たら出したまま（暗さと寄りだけを変える）
  const roomOn = SHOTS.slice(0, shown).some((x) => x.room)
  // 写真は先に読み込んでおく
  useEffect(() => {
    PHOTOS.forEach((p) => (new Image().src = `./movie/${p}.jpg`))
  }, [])
  return (
    <section
      className={`scene intro movie${leaving ? ' leaving' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
      // タップで次の一文へ（長押しの早送りはしない。物語を急がせないように）
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return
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
        スキップ
      </button>
      {/* 字幕：今の一文だけを、映画の字幕のように */}
      <div className="movie-lines" aria-live="polite">
        {shot.text && <p key={shown} className={`movie-line${shot.accent ? ' accent' : ''}`}>
          {shot.text.split('\n').map((part, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {part}
            </span>
          ))}
        </p>}
      </div>
      <div className="intro-foot">
        {ready && first ? null : ready ? (
          <button type="button" className="btn primary" onClick={onDone}>
            もどる
          </button>
        ) : (
          shown <= 2 && <p className="fine movie-tap">画面をタップすると次へ</p>
        )}
      </div>
    </section>
  )
}

/**
 * はじめる前に（はじめて開いたとき、ムービーより前に一度だけ）。
 * 暗い画面に文字だけで、声を録ること・保存は端末の中だけなことを伝えて、答え方（声／文字）を選んでもらう。
 * ボタンは「わかった」だけ（ここではマイクを使うかどうかを選ばせない）。押すと、声で答える形のまま先へ進む。
 * マイクの許可は、テープの中ではじめて録音を押したときに聞く（許可されなかったら、そこで文字に切り替えて伝える）。
 * マイクのない端末だけは、はじめから文字にする
 */
export function Consent({ onDone }: { onDone: (m: InputMode) => void }) {
  // 物語に入る前に要るのは、残したものがどこへ行くかだけ。録音のしかた・声と文字の切り替えは、テープの中で、使うときに
  const lines: { text: string; lead?: boolean }[] = [
    { text: 'はじめる前に。', lead: true },
    { text: '録音した声や書いた言葉は、\nこの端末の中にだけ残ります。\nどこにも送られません。' },
  ]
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
      </div>
      <div className="consent-foot" style={{ animationDelay: `${0.4 + lines.length * 1.1}s` }}>
        <button type="button" className="btn primary" onClick={() => (wakeAudio(), onDone(canRecord() ? 'voice' : 'text'))}>
          わかった
        </button>
      </div>
    </section>
  )
}
