import { useCallback, useEffect, useMemo, useState } from 'react'
import { Call, type CallResult } from './Call'
import { SENSE_ORDER, type CallCtx } from './story'
import { loadProfile, loadRecords, loadVoice, newId, pickReturn, saveProfile, saveRecords, saveVoice, TEST, type CallRecord, type Profile } from './lib/store'

type Screen = { name: 'home' } | { name: 'setup' } | { name: 'call'; ctx: CallCtx } | { name: 'done'; record: CallRecord } | { name: 'cards'; open?: string }

export function App() {
  const [profile, setProfile] = useState<Profile | null>(loadProfile)
  const [records, setRecords] = useState<CallRecord[]>(loadRecords)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })

  const startCall = (p: Profile) => {
    const index = records.length + 1
    setScreen({
      name: 'call',
      ctx: { profile: p, index, hour: new Date().getHours(), sense: SENSE_ORDER[(index - 1) % SENSE_ORDER.length], returning: pickReturn(records) },
    })
  }

  const onEnd = useCallback(
    async (r: CallResult) => {
      if (screen.name !== 'call') return
      const { ctx } = screen
      const id = newId()
      const voiceSaved = r.voice ? await saveVoice(id, r.voice.blob) : false
      const now = new Date().toISOString()
      const rec: CallRecord = {
        id,
        at: now,
        index: ctx.index,
        futureLine: r.futureLine,
        note: r.note,
        voice: voiceSaved,
        voiceSec: voiceSaved ? r.voice?.sec : undefined,
        day: r.answers.day ?? 'usual',
        sense: ctx.sense,
      }
      const next = [...records.map((x) => (x.id === ctx.returning?.id ? { ...x, returnedAt: now } : x)), rec]
      setRecords(next)
      saveRecords(next)
      setScreen({ name: 'done', record: rec })
    },
    [screen, records],
  )

  return (
    <main className={`app${TEST ? ' has-badge' : ''}`}>
      {TEST && <p className="test-badge">確認用（記録は別の場所に保存し、開くたびに空になります）</p>}
      {screen.name === 'home' && (
        <Home
          count={records.length}
          onCall={() => (profile ? startCall(profile) : setScreen({ name: 'setup' }))}
          onCards={() => setScreen({ name: 'cards' })}
        />
      )}
      {screen.name === 'setup' && (
        <Setup
          onDone={(p) => {
            saveProfile(p)
            setProfile(p)
            startCall(p)
          }}
          onBack={() => setScreen({ name: 'home' })}
        />
      )}
      {screen.name === 'call' && <Call ctx={screen.ctx} onEnd={onEnd} />}
      {screen.name === 'done' && <Done record={screen.record} name={profile?.name ?? ''} onHome={() => setScreen({ name: 'home' })} onCards={() => setScreen({ name: 'cards', open: screen.record.id })} />}
      {screen.name === 'cards' && (
        <Cards
          records={records}
          name={profile?.name ?? ''}
          initial={screen.open}
          onBack={() => setScreen({ name: 'home' })}
          onClear={() => {
            saveRecords([])
            setRecords([])
            indexedDB.deleteDatabase(TEST ? 'koe-denwa-test' : 'koe-denwa')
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
          <stop offset="0" stopColor="#f6d68a" stopOpacity=".55" />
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

function Home({ count, onCall, onCards }: { count: number; onCall: () => void; onCards: () => void }) {
  return (
    <section className="scene home">
      <div className="stars" aria-hidden="true" />
      <div className="home-text">
        <h1 className="title">こえ電話</h1>
        <p className="lead">
          誰にも見せない今日を、
          <br />
          10年後の自分にだけ、話す。
        </p>
      </div>
      <Booth />
      <div className="home-actions">
        <button type="button" className="btn primary" onClick={onCall}>
          電話をかける
        </button>
        <button type="button" className="text-btn light" onClick={onCards} disabled={count === 0}>
          {count === 0 ? 'カードの束（まだありません）' : `カードの束（${count}枚）`}
        </button>
        <p className="fine">声と記録は、この端末の中だけに保存します。</p>
      </div>
    </section>
  )
}

function Setup({ onDone, onBack }: { onDone: (p: Profile) => void; onBack: () => void }) {
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const ok = name.trim() && Number(age) >= 10 && Number(age) <= 90
  return (
    <section className="scene setup">
      <p className="setup-lead">電話をかける前に、ふたつだけ。</p>
      <form
        className="setup-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) onDone({ name: name.trim(), age: Number(age) })
        }}
      >
        <label className="field">
          <span>未来の自分に、なんて呼ばれたい？</span>
          <input value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="例：はる" autoComplete="nickname" />
        </label>
        <label className="field">
          <span>いま、何歳？</span>
          <select value={age} onChange={(e) => setAge(e.target.value)}>
            <option value="">選ぶ</option>
            {Array.from({ length: 81 }, (_, i) => i + 10).map((a) => (
              <option key={a} value={a}>
                {a}歳
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn primary" disabled={!ok}>
          電話をかける
        </button>
        <button type="button" className="text-btn light" onClick={onBack}>
          もどる
        </button>
      </form>
    </section>
  )
}

const fmtDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`
}

/** カード1枚（表：未来の自分の一行／裏：自分の声と言葉） */
function Card({ record, name }: { record: CallRecord; name: string }) {
  const [back, setBack] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let u: string | null = null
    if (back && record.voice && !url)
      void loadVoice(record.id).then((b) => {
        if (b) setUrl((u = URL.createObjectURL(b)))
      })
    return () => {
      if (u) URL.revokeObjectURL(u)
    }
  }, [back, record, url])
  return (
    <div className={`card${back ? ' back' : ''}`}>
      {!back ? (
        <div className="card-face">
          <p className="card-meta">
            {fmtDate(record.at)}　{record.index}回目の電話
          </p>
          <p className="card-from">10年後の {name} より</p>
          <p className="card-line">{record.futureLine}</p>
        </div>
      ) : (
        <div className="card-face">
          <p className="card-meta">{fmtDate(record.at)}　自分が残したもの</p>
          {record.note && <p className="card-note">「{record.note}」</p>}
          {record.voice && (url ? <audio src={url} controls /> : <p className="card-note sub">声を読みこんでいます…</p>)}
          {!record.note && !record.voice && <p className="card-note sub">この日は、何も残さなかった。</p>}
          {record.returnedAt && <p className="card-meta">{fmtDate(record.returnedAt)} の電話で、返ってきた</p>}
        </div>
      )}
      <button type="button" className="text-btn" onClick={() => setBack((b) => !b)}>
        {back ? '表を見る' : '裏を見る（自分の声と言葉）'}
      </button>
    </div>
  )
}

function Done({ record, name, onHome, onCards }: { record: CallRecord; name: string; onHome: () => void; onCards: () => void }) {
  return (
    <section className="scene done">
      <p className="done-lead">受話器を置くと、カードが一枚、出てきた。</p>
      <Card record={record} name={name} />
      <div className="home-actions">
        <button type="button" className="btn primary" onClick={onHome}>
          カードを束にしまう
        </button>
        <button type="button" className="text-btn light" onClick={onCards}>
          カードの束を見る
        </button>
      </div>
    </section>
  )
}

function Cards({ records, name, initial, onBack, onClear }: { records: CallRecord[]; name: string; initial?: string; onBack: () => void; onClear: () => void }) {
  const sorted = useMemo(() => [...records].reverse(), [records])
  const [open, setOpen] = useState<string | undefined>(initial)
  const current = sorted.find((r) => r.id === open)
  return (
    <section className="scene cards">
      <header className="cards-head">
        <button type="button" className="text-btn light" onClick={current ? () => setOpen(undefined) : onBack}>
          ← もどる
        </button>
        <h2>カードの束</h2>
      </header>
      {current ? (
        <Card key={current.id} record={current} name={name} />
      ) : (
        <>
          <ul className="stack">
            {sorted.map((r, i) => (
              <li key={r.id} style={{ ['--i' as string]: i % 4 }}>
                <button type="button" className="stack-card" onClick={() => setOpen(r.id)}>
                  <span className="card-meta">
                    {fmtDate(r.at)}　{r.index}回目
                    {r.voice ? '　● 声' : r.note ? '　✎ 言葉' : ''}
                  </span>
                  <span className="stack-line">{r.futureLine}</span>
                </button>
              </li>
            ))}
          </ul>
          {records.length > 0 && (
            <button
              type="button"
              className="text-btn light danger"
              onClick={() => {
                if (confirm('すべてのカードと声を消します。元に戻せません。消しますか？')) {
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
