import { useCallback, useEffect, useMemo, useState } from 'react'
import { Call, type TakenClip } from './Call'
import { SENSE_ORDER, type CallCtx } from './story'
import { clearAll, fmtDate, loadTapes, loadVoice, newId, pickReturn, saveTapes, saveVoice, TEST, type Clip, type Tape } from './lib/store'

type Screen = { name: 'home' } | { name: 'call'; ctx: CallCtx } | { name: 'done'; tape: Tape } | { name: 'tapes'; open?: string }

export function App() {
  const [tapes, setTapes] = useState<Tape[]>(loadTapes)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })

  const startCall = () => {
    const index = tapes.length + 1
    setScreen({
      name: 'call',
      ctx: { index, hour: new Date().getHours(), sense: SENSE_ORDER[(index - 1) % SENSE_ORDER.length], returning: pickReturn(tapes) },
    })
  }

  const onEnd = useCallback(
    async (taken: TakenClip[]) => {
      if (screen.name !== 'call') return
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
      {screen.name === 'home' && <Home count={tapes.length} onCall={startCall} onTapes={() => setScreen({ name: 'tapes' })} />}
      {screen.name === 'call' && <Call ctx={screen.ctx} onEnd={onEnd} />}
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

/** 夜道に、明かりのついた電話ボックスが一つ */
function Booth() {
  return (
    <svg className="booth" viewBox="0 0 200 260" aria-hidden="true">
      <defs>
        <radialGradient id="glow" cx="50%" cy="45%" r="55%">
          <stop offset="0" stopColor="#f6d68a" stopOpacity=".45" />
          <stop offset="1" stopColor="#f6d68a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="120" rx="100" ry="120" fill="url(#glow)" />
      <ellipse cx="100" cy="236" rx="62" ry="7" fill="#000" opacity=".35" />
      <path d="M58 40 Q100 30 142 40 L141 232 Q100 236 59 232 Z" fill="#2c4a3f" />
      <path d="M52 34 Q100 22 148 34 L148 46 Q100 38 52 46 Z" fill="#3d6555" />
      <rect x="84" y="30" width="32" height="9" rx="2" fill="#fff4cf" opacity=".9" />
      <path d="M66 54 L134 53 L133 224 L67 225 Z" fill="#f3dc9e" opacity=".95" />
      <path d="M100 53 L100.6 225" stroke="#2c4a3f" strokeWidth="3" />
      <path d="M67 132 L133 131" stroke="#2c4a3f" strokeWidth="3" />
      <rect x="74" y="78" width="20" height="30" rx="3" fill="#4f8a69" />
      <path d="M77 74 q7 -5 14 0" stroke="#3c6b51" strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  )
}

function Home({ count, onCall, onTapes }: { count: number; onCall: () => void; onTapes: () => void }) {
  return (
    <section className="scene home">
      <div className="stars" aria-hidden="true" />
      <div className="home-text">
        <h1 className="title">こえ電話</h1>
        <p className="lead">
          誰にも見せない今日を、
          <br />
          10年後の自分にだけ、声で話す。
        </p>
      </div>
      <Booth />
      <div className="home-actions">
        <button type="button" className="btn primary" onClick={onCall}>
          受話器をとる
        </button>
        <p className="fine">声を出せる場所で、どうぞ。（2〜3分・音が出ます）</p>
        <button type="button" className="text-btn light" onClick={onTapes} disabled={count === 0}>
          {count === 0 ? 'テープの束（まだありません）' : `テープの束（${count}本）`}
        </button>
        <p className="fine">声は、この端末の中だけに保存します。</p>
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
            {tape.index}回目の電話{tape.returnedAt ? `　／ ${fmtDate(tape.returnedAt)} の電話で返ってきた` : ''}
          </p>
        </div>
      </div>
      {tape.clips.length === 0 ? (
        <p className="tape-empty">この日は、声を残さなかった。</p>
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
      <p className="done-lead">受話器を置くと、テープが一本、残っていた。</p>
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
                      {t.returnedAt ? '・返ってきた' : ''}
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
