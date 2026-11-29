import { useCallback, useEffect, useMemo, useState } from 'react'
import { Player, type TakenClip } from './Player'
import { SENSE_ORDER, type TapeCtx } from './story'
import { clearAll, fmtDate, loadTapes, loadVoice, newId, pickReturn, saveTapes, saveVoice, TEST, type Clip, type Tape } from './lib/store'

type Screen = { name: 'home' } | { name: 'play'; ctx: TapeCtx } | { name: 'done'; tape: Tape } | { name: 'tapes'; open?: string }

export function App() {
  const [tapes, setTapes] = useState<Tape[]>(loadTapes)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })

  const startTape = () => {
    const index = tapes.length + 1
    setScreen({
      name: 'play',
      ctx: { index, now: new Date(), sense: SENSE_ORDER[(index - 1) % SENSE_ORDER.length], returning: pickReturn(tapes) },
    })
  }

  const onEnd = useCallback(
    async (taken: TakenClip[]) => {
      if (screen.name !== 'play') return
      const { ctx } = screen
      const clips: Clip[] = []
      for (const c of taken) {
        const id = newId()
        if (await saveVoice(id, c.blob)) clips.push({ id, kind: c.kind, prompt: c.label, sec: c.sec })
      }
      const now = new Date().toISOString()
      const tape: Tape = { id: newId(), at: now, index: ctx.index, sense: ctx.sense, clips }
      const next = [...tapes.map((t) => (t.id === ctx.returning?.id ? { ...t, returnedAt: now } : t)), tape]
      setTapes(next)
      saveTapes(next)
      setScreen({ name: 'done', tape })
    },
    [screen, tapes],
  )

  return (
    <main className={`app${TEST ? ' has-badge' : ''}`}>
      {TEST && <p className="test-badge">確認用（記録は別の場所に保存し、開くたびに空になります）</p>}
      {screen.name === 'home' && <Home count={tapes.length} onPlay={startTape} onTapes={() => setScreen({ name: 'tapes' })} />}
      {screen.name === 'play' && <Player ctx={screen.ctx} onEject={onEnd} />}
      {screen.name === 'done' && <Done tape={screen.tape} onHome={() => setScreen({ name: 'home' })} />}
      {screen.name === 'tapes' && (
        <Tapes
          tapes={tapes}
          initial={screen.open}
          onBack={() => setScreen({ name: 'home' })}
          onClear={() => {
            clearAll()
            setTapes([])
          }}
        />
      )}
    </main>
  )
}

/** 夜の机の上の、古いラジカセ（手で描いたような、少し傾いた線） */
function Radio() {
  return (
    <svg className="radio" viewBox="0 0 320 210" aria-hidden="true">
      <defs>
        <radialGradient id="lamp" cx="50%" cy="40%" r="60%">
          <stop offset="0" stopColor="#f6d68a" stopOpacity=".35" />
          <stop offset="1" stopColor="#f6d68a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="110" rx="170" ry="110" fill="url(#lamp)" />
      <path d="M96 52 Q98 22 160 21 Q222 22 225 52" stroke="#8d8576" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M22 56 Q160 47 299 55 L297 186 Q160 192 24 187 Z" fill="#3a3644" stroke="#5a5466" strokeWidth="2" />
      <circle cx="70" cy="122" r="40" fill="#2a2731" />
      <circle cx="250" cy="122" r="40" fill="#2a2731" />
      {[0, 1, 2, 3, 4].flatMap((r) =>
        [0, 1, 2, 3, 4].map((c) => <circle key={`l${r}${c}`} cx={50 + c * 10} cy={102 + r * 10} r="2.2" fill="#4c4757" />),
      )}
      {[0, 1, 2, 3, 4].flatMap((r) =>
        [0, 1, 2, 3, 4].map((c) => <circle key={`r${r}${c}`} cx={230 + c * 10} cy={102 + r * 10} r="2.2" fill="#4c4757" />),
      )}
      <rect x="121" y="96" width="78" height="52" rx="5" fill="#1d1b22" stroke="#6a6377" strokeWidth="2" />
      <rect x="130" y="102" width="60" height="11" rx="2" fill="#efe5cc" />
      <circle cx="145" cy="130" r="8" fill="none" stroke="#c9bfb1" strokeWidth="3" strokeDasharray="4 3" />
      <circle cx="175" cy="130" r="8" fill="none" stroke="#c9bfb1" strokeWidth="3" strokeDasharray="4 3" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={124 + i * 15} y="160" width="12" height="9" rx="2" fill={i === 3 ? '#b0533a' : '#8d8576'} />
      ))}
      <circle cx="280" cy="68" r="3" fill="#d9614a" opacity=".8" />
    </svg>
  )
}

function Home({ count, onPlay, onTapes }: { count: number; onPlay: () => void; onTapes: () => void }) {
  return (
    <section className="scene home">
      <div className="stars" aria-hidden="true" />
      <div className="home-text">
        <h1 className="title">みらいテープ</h1>
        <p className="lead">
          {count === 0 ? (
            <>
              ある夜、机の上に、
              <br />
              見覚えのないラジカセがあった。
              <br />
              中のテープのラベルには、
              <br />
              自分の字で「10年後」とだけ書いてある。
            </>
          ) : (
            <>
              今日も、机の上に、あのラジカセがある。
              <br />
              中には、新しいテープが一本。
            </>
          )}
        </p>
      </div>
      <Radio />
      <div className="home-actions">
        <button type="button" className="btn primary" onClick={onPlay}>
          ▶　再生する
        </button>
        <p className="fine">声を出せる場所で、どうぞ。（2〜3分・音が出ます）</p>
        <button type="button" className="text-btn light" onClick={onTapes} disabled={count === 0}>
          {count === 0 ? 'テープの束（まだありません）' : `テープの束（${count}本）`}
        </button>
        <p className="fine">録音した声は、この端末の中だけに保存します。</p>
      </div>
    </section>
  )
}

/** テープ1本：その日に録った声を、問いごとに聞ける */
function TapeView({ tape }: { tape: Tape }) {
  return (
    <div className="tape">
      <div className="tape-head">
        <span className="cassette small" aria-hidden="true">
          <span />
          <span />
        </span>
        <div>
          <p className="tape-date">{fmtDate(tape.at)}</p>
          <p className="tape-sub">
            {tape.index}本目のテープ{tape.returnedAt ? `　／ ${fmtDate(tape.returnedAt)} に巻き戻して聞いた` : ''}
          </p>
        </div>
      </div>
      {tape.clips.length === 0 ? (
        <p className="tape-empty">この日は、何も録音しなかった。……テープの音だけが、入っている。</p>
      ) : (
        <ul className="clips">
          {tape.clips.map((c) => (
            <ClipRow key={c.id} clip={c} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ClipRow({ clip }: { clip: Clip }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let u: string | null = null
    void loadVoice(clip.id).then((b) => {
      if (b) setUrl((u = URL.createObjectURL(b)))
    })
    return () => {
      if (u) URL.revokeObjectURL(u)
    }
  }, [clip])
  return (
    <li className="clip">
      <p className="clip-label">「{clip.prompt}」</p>
      {url ? <audio src={url} controls /> : <p className="tape-empty">読みこんでいます…</p>}
    </li>
  )
}

function Done({ tape, onHome }: { tape: Tape; onHome: () => void }) {
  return (
    <section className="scene done">
      <p className="done-lead">テープを取り出すと、ラベルに今日の日付が書いてあった。</p>
      <TapeView tape={tape} />
      <div className="home-actions">
        <button type="button" className="btn primary" onClick={onHome}>
          テープを束にしまう
        </button>
      </div>
    </section>
  )
}

function Tapes({ tapes, initial, onBack, onClear }: { tapes: Tape[]; initial?: string; onBack: () => void; onClear: () => void }) {
  const sorted = useMemo(() => [...tapes].reverse(), [tapes])
  const [open, setOpen] = useState<string | undefined>(initial)
  const current = sorted.find((t) => t.id === open)
  return (
    <section className="scene tapes">
      <header className="cards-head">
        <button type="button" className="text-btn light" onClick={current ? () => setOpen(undefined) : onBack}>
          ← もどる
        </button>
        <h2>テープの束</h2>
      </header>
      {current ? (
        <TapeView key={current.id} tape={current} />
      ) : (
        <>
          <ul className="stack">
            {sorted.map((t, i) => (
              <li key={t.id} style={{ ['--i' as string]: i % 4 }}>
                <button type="button" className="stack-tape" onClick={() => setOpen(t.id)}>
                  <span className="cassette small" aria-hidden="true">
                    <span />
                    <span />
                  </span>
                  <span className="stack-text">
                    <span className="tape-date">{fmtDate(t.at)}</span>
                    <span className="tape-sub">
                      {t.clips.length > 0 ? `声 ${t.clips.length}つ・${Math.round(t.clips.reduce((s, c) => s + c.sec, 0))}秒` : '声なし'}
                      {t.returnedAt ? '・巻き戻した' : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {tapes.length > 0 && (
            <button
              type="button"
              className="text-btn light danger"
              onClick={() => {
                if (confirm('すべてのテープと声を消します。元に戻せません。消しますか？')) {
                  onClear()
                  onBack()
                }
              }}
            >
              すべての記録を消す
            </button>
          )}
        </>
      )}
    </section>
  )
}
