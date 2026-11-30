import { useCallback, useEffect, useMemo, useState } from 'react'
import { Player, type TakenClip } from './Player'
import { Intro, Tour } from './Onboarding'
import { labelLine, SENSE_ORDER, type TapeCtx } from './story'
import { clearAll, eventFor, fmtDate, labelDate, loadSeenIntro, loadTapes, loadVoice, loadWeatherOn, newId, pickReturn, saveSeenIntro, saveTapes, saveVoice, saveWeatherOn, TEST, type Clip, type Tape } from './lib/store'
import { WEATHERS, weatherHere } from './lib/weather'

type Screen = { name: 'intro'; first: boolean } | { name: 'home' } | { name: 'play'; ctx: TapeCtx } | { name: 'done'; tape: Tape } | { name: 'tapes'; open?: string }

export function App() {
  const [tapes, setTapes] = useState<Tape[]>(loadTapes)
  // はじめて開いたときは、はじめの話 → ボタンの解説 → ホーム
  const [screen, setScreen] = useState<Screen>(() => (loadSeenIntro() ? { name: 'home' } : { name: 'intro', first: true }))
  const [touring, setTouring] = useState(false)
  // 天気：ホーム右上のボタンで許可したら、次からは開くたびに自動で調べる（位置は保存しない）
  const [weatherOn, setWeatherOn] = useState(loadWeatherOn)
  const [weather, setWeather] = useState<string | null>(null)
  const [weatherState, setWeatherState] = useState<'idle' | 'busy' | 'fail'>('idle')
  const lookWeather = useCallback(async () => {
    setWeatherState('busy')
    const w = await weatherHere()
    setWeather(w)
    setWeatherState(w ? 'idle' : 'fail')
    return w
  }, [])
  useEffect(() => {
    if (weatherOn) void lookWeather()
  }, [weatherOn, lookWeather])
  const toggleWeather = async () => {
    if (weatherOn) {
      saveWeatherOn(false)
      setWeatherOn(false)
      setWeather(null)
      setWeatherState('idle')
      return
    }
    const w = await lookWeather()
    if (w) {
      saveWeatherOn(true)
      setWeatherOn(true)
    }
  }

  const startTape = () => {
    const index = tapes.length + 1
    const now = new Date()
    setScreen({
      name: 'play',
      ctx: {
        index,
        now,
        sense: SENSE_ORDER[(index - 1) % SENSE_ORDER.length],
        returning: pickReturn(tapes, now),
        event: eventFor(tapes, now),
        lastAt: tapes[tapes.length - 1]?.at,
        weather: weatherOn && weather ? weather : undefined,
      },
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
      const tape: Tape = {
        id: newId(),
        at: now,
        index: ctx.index,
        sense: ctx.sense,
        clips,
        event: ctx.event,
        weather: ctx.weather,
        line: labelLine(ctx, clips.map((c) => c.kind)),
      }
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
      {screen.name === 'intro' && (
        <Intro
          onDone={() => {
            setScreen({ name: 'home' })
            if (screen.first) {
              saveSeenIntro()
              setTouring(true)
            }
          }}
        />
      )}
      {screen.name === 'home' && (
        <Home
          count={tapes.length}
          onPlay={startTape}
          onTapes={() => setScreen({ name: 'tapes' })}
          onIntro={() => setScreen({ name: 'intro', first: false })}
          weatherOn={weatherOn}
          weather={weather}
          weatherState={weatherState}
          onWeather={() => void toggleWeather()}
        />
      )}
      {touring && screen.name === 'home' && <Tour onDone={() => setTouring(false)} />}
      {screen.name === 'play' && <Player ctx={screen.ctx} onEject={onEnd} />}
      {screen.name === 'done' && (
        <Done
          tape={screen.tape}
          onSave={(label) => {
            const next = tapes.map((t) => (t.id === screen.tape.id ? { ...t, ...label } : t))
            setTapes(next)
            saveTapes(next)
            setScreen({ name: 'home' })
          }}
        />
      )}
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

interface HomeProps {
  count: number
  onPlay: () => void
  onTapes: () => void
  onIntro: () => void
  weatherOn: boolean
  weather: string | null
  weatherState: 'idle' | 'busy' | 'fail'
  onWeather: () => void
}

function Home({ count, onPlay, onTapes, onIntro, weatherOn, weather, weatherState, onWeather }: HomeProps) {
  const weatherLabel = !weatherOn
    ? weatherState === 'busy'
      ? '天気を調べています'
      : '天気をテープとラベルに入れる（位置情報をそのときだけ使い、保存しません）'
    : weather
      ? `天気：${weather}（押すと、入れないようにする）`
      : '天気を入れる設定（押すと、入れないようにする）'
  return (
    <section className="scene home">
      <div className="stars" aria-hidden="true" />
      <div className="corner">
        <button type="button" className={`corner-btn${weatherOn ? ' on' : ''}`} data-tour="weather" onClick={onWeather} disabled={weatherState === 'busy'} aria-label={weatherLabel} title={weatherLabel}>
          <WeatherIcon kind={weatherOn ? weather : null} busy={weatherState === 'busy'} />
        </button>
        <button type="button" className="corner-btn" data-tour="intro" onClick={onIntro} aria-label="はじめの話を見る" title="はじめの話を見る">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 9h18M3 15h18M7 5v4M12 5v4M17 5v4M7 15v4M12 15v4M17 15v4" />
          </svg>
        </button>
      </div>
      {weatherState === 'fail' && <p className="corner-note">天気が分かりませんでした。位置情報の許可を確かめてください。</p>}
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
        <button type="button" className="btn primary" data-tour="play" onClick={onPlay}>
          ▶　再生する
        </button>
        <p className="fine">声を出せる場所で、どうぞ。（2〜3分・音が出ます）</p>
        <button type="button" className="text-btn light" data-tour="tapes" onClick={onTapes} disabled={count === 0}>
          {count === 0 ? 'テープの束（まだありません）' : `テープの束（${count}本）`}
        </button>
        <p className="fine">録音した声は、この端末の中だけに保存します。</p>
        <p className="fine credit">
          ラベルの字：
          <a href="http://ahito.com/" target="_blank" rel="noopener noreferrer">
            モギハ・ペン字（ahito.com）
          </a>
        </p>
      </div>
    </section>
  )
}

/** 天気の印（入れない設定のときは、線だけの雲） */
function WeatherIcon({ kind, busy }: { kind: string | null; busy: boolean }) {
  if (busy) return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" strokeDasharray="4 3" className="spin" /></svg>
  if (kind === '晴れ')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
      </svg>
    )
  if (kind === '雨')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 12a8 8 0 0 1 16 0Z" />
        <path d="M12 12v7a2 2 0 0 1-4 0" />
      </svg>
    )
  if (kind === '雪')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" />
      </svg>
    )
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={kind ? '' : 'off'}>
      <path d="M7 18h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 18Z" />
    </svg>
  )
}

/** カセットのラベル（インデックスカード）。日付・時間帯・天気・自分のひとこと・10年後の自分の一行 */
function Label({ tape, weather, note }: { tape: Tape; weather?: string; note?: string }) {
  const d = labelDate(tape.at)
  const w = weather ?? tape.weather
  const n = note ?? tape.note
  return (
    <div className="label">
      <div className="label-top">
        <span className="label-no">No.{tape.index}</span>
        <span className="label-date">
          {d.year}　{d.day}　{d.time}
          {w ? `　${w}` : ''}
        </span>
      </div>
      <p className={`label-note${n ? '' : ' empty'}`}>{n || '　'}</p>
      {tape.line && (
        <p className="label-line">
          <span className="label-line-from">10年後の自分の字で：</span>
          {tape.line}
        </p>
      )}
    </div>
  )
}

/** テープ1本：ラベルと、その日に録った声 */
function TapeView({ tape }: { tape: Tape }) {
  return (
    <div className="tape">
      <Label tape={tape} />
      {tape.returnedAt && <p className="tape-sub">{fmtDate(tape.returnedAt)} に、巻き戻して聞いた</p>}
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

/** テープを取り出して、ラベルを書く（天気とひとことは、書かなくてもいい） */
function Done({ tape, onSave }: { tape: Tape; onSave: (label: { weather?: string; note?: string }) => void }) {
  const [weather, setWeather] = useState<string | undefined>(tape.weather)
  const [note, setNote] = useState('')
  const [finding, setFinding] = useState<'idle' | 'busy' | 'fail'>('idle')
  return (
    <section className="scene done">
      <p className="done-lead">
        テープを取り出すと、ラベルに、見覚えのある字で一行だけ書いてあった。
        <br />
        残りは、自分で書く。
      </p>
      <Label tape={tape} weather={weather} note={note.trim()} />
      <div className="label-form">
        <p className="field-title">今日の天気</p>
        <div className="chips" role="group" aria-label="今日の天気">
          {WEATHERS.map((w) => (
            <button key={w} type="button" className={`chip${weather === w ? ' on' : ''}`} aria-pressed={weather === w} onClick={() => setWeather(weather === w ? undefined : w)}>
              {w}
            </button>
          ))}
          <button
            type="button"
            className="text-btn light small"
            disabled={finding === 'busy'}
            onClick={async () => {
              setFinding('busy')
              const w = await weatherHere()
              if (w) {
                setWeather(w)
                setFinding('idle')
              } else setFinding('fail')
            }}
          >
            {finding === 'busy' ? '調べています…' : '現在地の天気を書く'}
          </button>
        </div>
        {finding === 'fail' && <p className="fine">天気が分かりませんでした。自分で選んでください。</p>}
        <label className="field-title" htmlFor="note">
          ラベルに、ひとこと（書かなくてもいい）
        </label>
        <input id="note" className="note-input" value={note} maxLength={20} onChange={(e) => setNote(e.target.value)} placeholder="例：バイト帰り、雨の音" autoComplete="off" />
        <p className="fine right">{[...note].length}/20</p>
      </div>
      <button type="button" className="btn primary" onClick={() => onSave({ weather, note: note.trim() || undefined })}>
        ラベルを貼って、しまう
      </button>
    </section>
  )
}

/** テープの束：カセットの背（日付とひとこと）が並ぶ棚 */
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
          <ul className="shelf">
            {sorted.map((t, i) => {
              const d = labelDate(t.at)
              return (
                <li key={t.id} style={{ ['--i' as string]: i % 5 }}>
                  <button type="button" className="spine" onClick={() => setOpen(t.id)}>
                    <span className="spine-date">
                      {d.day}
                      {t.weather ? `　${t.weather}` : ''}
                    </span>
                    <span className={`spine-note${t.note ? '' : ' future'}`}>{t.note || t.line || '　'}</span>
                    <span className="spine-meta">
                      {t.clips.length > 0 ? `声 ${t.clips.length}` : '声なし'}
                      {t.returnedAt ? '・巻き戻した' : ''}
                    </span>
                  </button>
                </li>
              )
            })}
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
