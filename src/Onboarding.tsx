import { useCallback, useEffect, useRef, useState } from 'react'
import { Room } from './Room'
import { wakeAudio } from './lib/sound'
import { startAmbient, stopAmbient, type AmbientPlan } from './lib/ambient'
import { canRecord } from './lib/recorder'
import type { InputMode } from './lib/store'

/**
 * はじめのムービー（はじめて開いたときと、テープの束の「はじめの話」から）
 *
 * SCENE 01 何気ない日常：放課後の教室 →「昔の写真を見て、」／実家のリビング →「あの頃に戻りたいと思うことがある。」／
 *          いつもの帰り道 →「あの頃は、なんでもない毎日だったはずなのに。」（3枚で約12秒。写真はゆっくり近づき、クロスフェードでつなぐ）
 * SCENE 02 カセットを拾う：足もとにテープが落ちている（字幕なし）。テープ（画面のどこでも）にふれると、拾い上げるようにカメラが寄る。
 *          少し待っても気づかないときだけ、テープのそばに小さく「拾う」
 * SCENE 03 不思議なテープ：ラベルへゆっくり寄りながら「見覚えはない。」「なのに、ラベルは自分の字で『いつか』とだけ。」
 * SCENE 04 いったん暗くなり「気がつくと、古い屋根裏にいた。」で部屋が浮かび上がる（まわりの音も、外の風から部屋の音へ）
 * SCENE 05 字幕なしで、部屋全体から机のラジカセへ、ゆっくり寄っていく
 * SCENE 06「……拾ったカセットを、入れてみる？」と「入れてみる」ボタン（2回目以降に見返したときは「もどる」）
 * なぜ屋根裏にいるのか、なぜ自分の字なのかは言わない。不思議さは、テープに任せる。
 * 画面をタップすると次の場面へ。右上のスキップで、いつでも飛ばせる。
 */
type Photo = 'park' | 'class' | 'living' | 'phone' | 'street'
interface Shot {
  text: string
  /** 日常の写真（公園・教室・リビング・スマホの思い出・帰り道） */
  photo?: Photo
  /** 拾う（落ちているテープにふれるまで待つ） */
  pick?: boolean
  /** 拾ったテープのラベルへ寄る */
  close?: boolean
  /** 部屋を見せるか（false は真っ暗） */
  room?: boolean
  /** 部屋の暗さ（0〜1）と、ラジカセへの寄り（0〜1） */
  dim?: number
  push?: number
  accent?: boolean
  /** 表示する長さ（ミリ秒。なければ文の長さから） */
  ms?: number
}
const SHOTS: Shot[] = [
  { text: '昔の写真を見て、', photo: 'park', ms: 2800 },
  // 教室は、すべり終えて少ししたら（2枚目のなかほどで）次の字幕を出し、リビングでもそのまま続ける
  { text: '', photo: 'class', ms: 1100 },
  { text: 'あの頃に戻りたいと思うことがある。', photo: 'class', ms: 1200 },
  { text: 'あの頃に戻りたいと思うことがある。', photo: 'living', ms: 3600 },
  // 帰り道で、スマホの思い出（さっきのリビングの写真）を見ていた。字幕はなし
  { text: '', photo: 'phone', ms: 3200 },
  { text: 'あの頃は、\nなんでもない毎日だったはずなのに。', photo: 'street', ms: 4500 },
  // 足もとのテープに気づく（この字幕が出てから、少しして「拾う」）
  { text: '……ん？', pick: true },
  { text: '見覚えはない。', close: true, ms: 2400 },
  { text: 'なのに、ラベルは自分の字で\n「いつか」とだけ。', close: true, accent: true },
  { text: '気がつくと、古い屋根裏にいた。', room: true, dim: 0.6, push: 0, ms: 3600 },
  { text: '', room: true, dim: 0.45, push: 0.55, ms: 2600 },
  { text: '……拾ったカセットを、\n入れてみる？', room: true, dim: 0.5, push: 0.85, accent: true },
]
const PHOTOS: Photo[] = ['park', 'class', 'living', 'phone', 'street']
const PRELOAD = ['movie/park.jpg', 'movie/class.jpg', 'movie/living.jpg', 'movie/phone.jpg', 'movie/street.jpg', 'movie/tape-itsuka.jpg', 'movie/tape-close.jpg']
const readMs = (line: string) => 2800 + [...line].length * 85
const shotMs = (s: Shot) => s.ms ?? readMs(s.text)
/** タップで進めるときも、字幕は浮かび終えて（1.4秒）読めるまでは出しておく */
const minShowMs = (line: string) => Math.min(readMs(line), 1800 + [...line].length * 70)
/** 落ちているテープの写真（864×1536）の中で、テープのまんなか */
const TAPE_AT = { x: 437, y: 1057, w: 864, h: 1536, posY: 0.7 }
/** ラベルの「いつか」のまんなかと、くっきりした寄りの写真（tape-close.jpg）が、もとの写真のどこにあたるか */
const LABEL_AT = { x: 458, y: 996 }
const HI = { x: 130, y: 760, w: 620, h: 600 }
/** 外の風だけ（写真の場面）。部屋に入ったら、屋根裏の音にかえる */
const OUTSIDE: AmbientPlan = { wind: 0.35, gale: false, rain: false, snow: false, birds: 0, cicada: 0, higurashi: false, insects: 0 }

/** first：はじめて開いたとき。最後の「入れてみる？」で、ボタン「入れてみる」を押すと、そのままラジカセ（1本目のテープ）へ */
export function Intro({ onDone, weather, first = false, sound, attic }: { onDone: () => void; weather?: string | null; first?: boolean; sound?: boolean; attic?: AmbientPlan }) {
  const [shown, setShown] = useState(1)
  const ready = shown >= SHOTS.length
  const shot = SHOTS[shown - 1]
  const [leaving, setLeaving] = useState(false)
  const leave = useCallback(() => {
    wakeAudio()
    setLeaving(true)
    window.setTimeout(onDone, 900)
  }, [onDone])
  // 拾う：ふれたら、カメラがテープへ寄っていく（1.4秒）→ ラベルの場面へ
  const [picked, setPicked] = useState(false)
  const [pickHint, setPickHint] = useState(false)
  // 「画面をタップすると次へ」は、はじめは出さず、一度タップしてから出す
  const [tapped, setTapped] = useState(false)
  const downIn = useRef(false)
  const next = useCallback(() => setShown((n) => Math.min(SHOTS.length, n + 1)), [])
  // 字幕が出た時刻（同じ字幕が続く場面では、最初に出たとき）。タップが早すぎたら、読めるまで待ってから進む
  const textAt = useRef({ text: '', at: 0 })
  useEffect(() => {
    if (shot.text !== textAt.current.text) textAt.current = { text: shot.text, at: performance.now() }
  }, [shot.text])
  const queued = useRef(false)
  useEffect(() => {
    queued.current = false
  }, [shown])
  const tapNext = useCallback(() => {
    const wait = shot.text ? minShowMs(shot.text) - (performance.now() - textAt.current.at) : 0
    if (wait <= 0) return next()
    if (queued.current) return
    queued.current = true
    const at = shown
    window.setTimeout(() => setShown((n) => (n === at ? Math.min(SHOTS.length, n + 1) : n)), wait)
  }, [shot.text, shown, next])
  const pick = useCallback(() => {
    if (picked) return
    wakeAudio()
    setPicked(true)
    setPickHint(false)
    window.setTimeout(next, 1400)
  }, [picked, next])
  useEffect(() => {
    if (ready || shot.pick) return
    const t = window.setTimeout(next, shotMs(shot))
    return () => window.clearTimeout(t)
  }, [shown, ready, shot, next])
  // 拾う場面：少し待っても、ふれないときだけ「拾う」を出す
  useEffect(() => {
    if (!shot.pick || picked) return
    const t = window.setTimeout(() => setPickHint(true), 2200)
    return () => window.clearTimeout(t)
  }, [shot, picked])
  // テープの位置（画面の大きさで、写真の切れ方が変わるので、測りなおす）
  const [tapeAt, setTapeAt] = useState({ x: 0, y: 0, s: 1, ox: 0, oy: 0 })
  useEffect(() => {
    const measure = () => {
      const W = window.innerWidth
      const H = window.innerHeight
      const s = Math.max(W / TAPE_AT.w, H / TAPE_AT.h)
      const ox = (W - TAPE_AT.w * s) / 2
      const oy = (H - TAPE_AT.h * s) * TAPE_AT.posY
      setTapeAt({ x: ox + TAPE_AT.x * s, y: oy + TAPE_AT.y * s, s, ox, oy })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  // まわりの音：写真のあいだは外の風、部屋に入ったら屋根裏の音（音を止めている設定なら、鳴らさない）
  const inRoom = !!shot.room
  useEffect(() => {
    if (!sound) return
    startAmbient(inRoom && attic ? attic : OUTSIDE, 2.2)
  }, [sound, inRoom, attic])
  useEffect(() => () => stopAmbient(), [])
  // 部屋は、一度出たら出したまま（暗さと寄りだけを変える）
  const roomOn = SHOTS.slice(0, shown).some((x) => x.room)
  // もう見おわった写真（回想の 公園 → 教室 → リビングだけは、横にすべって切りかえる）
  const seen = new Set(SHOTS.slice(0, shown - 1).map((x) => x.photo))
  const pickOn = !!shot.pick
  const closeOn = !!shot.close
  const k = tapeAt.s
  // 写真は先に読み込んでおく
  useEffect(() => {
    PRELOAD.forEach((p) => (new Image().src = `./${p}`))
  }, [])
  return (
    <section
      className={`scene intro movie${leaving ? ' leaving' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
      // タップで次の場面へ（拾う場面では、ふれると拾う）。長押しの早送りはしない（物語を急がせないように）
      // ムービーの上で指が触れたタップだけを数える（スマホで、前の画面の「わかった」のタップがムービーにも届くことがあるので）
      onPointerDown={() => (downIn.current = true)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return
        if (!downIn.current) return
        downIn.current = false
        setTapped(true)
        if (shot.pick) pick()
        else if (!ready) tapNext()
      }}
    >
      {PHOTOS.map((p) => (
        <div
          key={p}
          className={`movie-photo ${p}${shot.photo === p ? ' on' : seen.has(p) ? ' past' : ''}`}
          style={{ backgroundImage: `url(./movie/${p}.jpg)` }}
          aria-hidden="true"
        />
      ))}
      {/* 拾う：足もとに落ちているテープ。ふれると、テープへ寄っていく。
          寄ったら、同じ位置に、くっきりした寄りの写真を重ねて、そのままラベルへ、ゆっくり寄っていく */}
      <div className={`movie-pick${pickOn || closeOn ? ' on' : ''}${picked ? ' picked' : ''}`} style={{ transformOrigin: `${tapeAt.x}px ${tapeAt.y}px` }} aria-hidden="true">
        <div
          className={`movie-pick-photo${closeOn ? ' closeup' : ''}`}
          style={{ left: tapeAt.ox, top: tapeAt.oy, width: TAPE_AT.w * k, height: TAPE_AT.h * k, backgroundImage: 'url(./movie/tape-itsuka.jpg)', transformOrigin: `${LABEL_AT.x * k}px ${LABEL_AT.y * k}px` }}
        >
          <div className="movie-pick-hi" style={{ left: HI.x * k, top: HI.y * k, width: HI.w * k, height: HI.h * k, backgroundImage: 'url(./movie/tape-close.jpg)' }} />
        </div>
      </div>
      {pickOn && !picked && (
        <button
          type="button"
          className="pick-spot"
          style={{ left: tapeAt.x, top: tapeAt.y, width: Math.max(150, 440 * tapeAt.s), height: Math.max(90, 230 * tapeAt.s) }}
          onClick={(e) => (e.stopPropagation(), pick())}
          aria-label="落ちているカセットテープを拾う"
        >
          <span className={`pick-hint${pickHint ? ' on' : ''}`}>拾う</span>
        </button>
      )}
      <div className={`movie-room${roomOn ? ' on' : ''}`} aria-hidden="true">
        <Room weather={weather} dim={shot.dim ?? 1} push={leaving ? 1 : (shot.push ?? 0)} />
      </div>
      {/* 控えめなフィルムの粒 */}
      <div className="movie-grain" aria-hidden="true" />
      <button type="button" className="text-btn light skip" onClick={(e) => (e.stopPropagation(), wakeAudio(), onDone())}>
        スキップ
      </button>
      {/* 字幕：今の一文だけを、映画の字幕のように */}
      {/* 「拾う」が出たら、「……ん？」は消す（スマホによっては、テープの下の「拾う」と重なるので）。拾ったあとも出さない */}
      <div className={`movie-lines${pickOn && (pickHint || picked) ? ' hush' : ''}`} aria-live="polite">
        {shot.text && (
          <p key={`${shot.text}-${SHOTS.findIndex((x) => x.text === shot.text)}`} className={`movie-line${shot.accent ? ' accent' : ''}`}>
            {shot.text.split('\n').map((part, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {part}
              </span>
            ))}
          </p>
        )}
      </div>
      <div className="intro-foot">
        {ready && first ? (
          <button type="button" className="btn primary" onClick={leave} disabled={leaving}>
            入れてみる
          </button>
        ) : ready ? (
          <button type="button" className="btn primary" onClick={onDone}>
            もどる
          </button>
        ) : (
          <p className={`fine movie-tap${pickOn || !tapped ? ' hide' : ''}`}>画面をタップすると次へ</p>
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
  const lines: { text: string; lead?: boolean }[] = [
    { text: 'はじめる前に。', lead: true },
    { text: 'このアプリでは、テープに向かって\n話した声を、録音して残します。' },
    { text: '録音した声や書いた言葉は、\nこの端末の中にだけ保存されます。\nどこにも送られず、\nほかの誰にも届きません。' },
    { text: '声を出しにくいときは、\n文字で答えることもできます。\nテープの途中でも、\nいつでも切り替えられます。' },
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
