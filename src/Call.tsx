import { useEffect, useRef, useState } from 'react'
import { buildCall, type CallCtx, type Choice, type Step } from './story'
import { loadVoice, type CallRecord } from './lib/store'
import { canRecord, MAX_SEC, startRecording, type Recording } from './lib/recorder'

type Entry = { id: number; who: 'future' | 'me' | 'final' | 'system'; text: string }

export interface CallResult {
  answers: Record<string, string>
  futureLine: string
  voice?: { blob: Blob; sec: number }
  note?: string
}

/** 1行を読む間（文字数に合わせる）。画面を押しているあいだは早送り */
const readMs = (t: string) => 700 + [...t].length * 70

type Pending =
  | { kind: 'choose'; choices: Choice[]; resolve: (c: Choice) => void }
  | { kind: 'return'; record: CallRecord; resolve: () => void }
  | { kind: 'record'; resolve: (r: { keep: 'voice' | 'text' | 'none'; voice?: { blob: Blob; sec: number }; note?: string }) => void }

export function Call({ ctx, onEnd }: { ctx: CallCtx; onEnd: (r: CallResult) => void }) {
  const [log, setLog] = useState<Entry[]>([])
  const [typing, setTyping] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const fast = useRef(false)
  const [fastOn, setFastOn] = useState(false)
  const holdTimer = useRef<number | undefined>(undefined)
  const started = useRef(false)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [log, pending, typing])

  useEffect(() => {
    if (started.current) return
    started.current = true
    let n = 0
    const add = (who: Entry['who'], text: string) => setLog((l) => [...l, { id: n++, who, text }])
    // 長押しのあいだは5倍速。待っている途中で押しても、すぐ速くなる
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        let left = ms
        const tick = () => {
          left -= fast.current ? 250 : 50
          if (left <= 0) resolve()
          else window.setTimeout(tick, 50)
        }
        window.setTimeout(tick, 50)
      })
    const say = async (lines: string[]) => {
      for (const line of lines) {
        setTyping(true)
        await wait(readMs(line) * 0.6)
        setTyping(false)
        add('future', line)
        await wait(readMs(line) * 0.4 + 300)
      }
    }
    ;(async () => {
      const answers: Record<string, string> = {}
      const result: CallResult = { answers, futureLine: '' }
      await wait(600)
      add('system', '── 通話中 ──')
      for (const stepOf of buildCall(ctx)) {
        const step: Step | null = stepOf(answers)
        if (!step) continue
        if (step.kind === 'say') await say(step.lines)
        else if (step.kind === 'choose') {
          const c = await new Promise<Choice>((resolve) => setPending({ kind: 'choose', choices: step.choices, resolve }))
          setPending(null)
          answers[step.key] = c.value
          add('me', c.label)
          await wait(500)
          if (c.reply) await say(c.reply)
        } else if (step.kind === 'return') {
          await new Promise<void>((resolve) => setPending({ kind: 'return', record: step.record, resolve }))
          setPending(null)
          await wait(400)
        } else if (step.kind === 'record') {
          const r = await new Promise<Parameters<Extract<Pending, { kind: 'record' }>['resolve']>[0]>((resolve) => setPending({ kind: 'record', resolve }))
          setPending(null)
          answers.keep = r.keep
          result.voice = r.voice
          result.note = r.note
          add('me', r.keep === 'voice' ? '（声を残した）' : r.keep === 'text' ? `「${r.note}」` : '（今日は残さない）')
          await wait(500)
        } else if (step.kind === 'final') {
          result.futureLine = step.line
          await wait(600)
          add('final', step.line)
          await wait(2200)
        }
      }
      await wait(800)
      add('system', '── 通話終了 ──')
      await wait(1400)
      onEnd(result)
    })()
  }, [ctx, onEnd])

  const stopFast = () => {
    window.clearTimeout(holdTimer.current)
    fast.current = false
    setFastOn(false)
  }

  return (
    <section
      className="scene call"
      onPointerDown={(e) => {
        // ボタンや入力欄を押したときは早送りしない
        if ((e.target as HTMLElement).closest('button, input, audio, form')) return
        holdTimer.current = window.setTimeout(() => {
          fast.current = true
          setFastOn(true)
        }, 300)
      }}
      onPointerUp={stopFast}
      onPointerCancel={stopFast}
      onPointerLeave={stopFast}
      onContextMenu={(e) => e.preventDefault()}
    >
      <header className="call-head">
        <span className="dot" aria-hidden="true" />
        <span>10年後の {ctx.profile.name}</span>
      </header>
      <div className="call-log" ref={logRef} aria-live="polite">
        {log.map((e) => (
          <p key={e.id} className={`line ${e.who}`}>
            {e.who === 'final' && <span className="final-label">10年後の {ctx.profile.name} から、カードに</span>}
            {e.text}
          </p>
        ))}
        {typing && (
          <p className="line future typing" aria-label="話しています">
            <span />
            <span />
            <span />
          </p>
        )}
      </div>
      <div className="call-controls">
        {pending?.kind === 'choose' && (
          <div className="choices" role="group" aria-label="返事を選ぶ">
            {pending.choices.map((c) => (
              <button key={c.value} type="button" className="note-btn" onClick={() => pending.resolve(c)}>
                {c.label}
              </button>
            ))}
          </div>
        )}
        {pending?.kind === 'return' && <ReturnPlayer record={pending.record} onDone={pending.resolve} />}
        {pending?.kind === 'record' && <Recorder onDone={pending.resolve} />}
        {!pending && <p className="hold-hint">{fastOn ? '早送り中…' : '画面を長押しすると、早く進みます'}</p>}
      </div>
    </section>
  )
}

/** 前に残した声（または言葉）を、もう一度聞く */
function ReturnPlayer({ record, onDone }: { record: CallRecord; onDone: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [played, setPlayed] = useState(false)
  useEffect(() => {
    let u: string | null = null
    if (record.voice)
      void loadVoice(record.id).then((b) => {
        if (b) setUrl((u = URL.createObjectURL(b)))
      })
    return () => {
      if (u) URL.revokeObjectURL(u)
    }
  }, [record])
  const date = new Date(record.at)
  return (
    <div className="tape">
      <p className="tape-label">
        {date.getFullYear()}.{date.getMonth() + 1}.{date.getDate()} の、自分から
      </p>
      {record.note && <p className="tape-note">「{record.note}」</p>}
      {url && <audio src={url} controls onPlay={() => setPlayed(true)} />}
      {record.voice && !url && <p className="tape-note">（声が見つかりませんでした）</p>}
      <button type="button" className="note-btn" onClick={onDone}>
        {played || !record.voice ? '（聞いた）' : '（今は聞かない）'}
      </button>
    </div>
  )
}

/** 今日のひとことを、声（10秒まで）か文字で残す */
function Recorder({ onDone }: { onDone: (r: { keep: 'voice' | 'text' | 'none'; voice?: { blob: Blob; sec: number }; note?: string }) => void }) {
  const [mode, setMode] = useState<'voice' | 'text'>(canRecord() ? 'voice' : 'text')
  const [rec, setRec] = useState<Recording | null>(null)
  const [took, setTook] = useState<{ blob: Blob; sec: number; url: string } | null>(null)
  const [left, setLeft] = useState(MAX_SEC)
  const [error, setError] = useState('')
  const [text, setText] = useState('')

  useEffect(() => {
    if (!rec) return
    const t0 = performance.now()
    const id = window.setInterval(() => setLeft(Math.max(0, MAX_SEC - Math.floor((performance.now() - t0) / 1000))), 200)
    return () => window.clearInterval(id)
  }, [rec])
  useEffect(() => {
    return () => {
      if (took) URL.revokeObjectURL(took.url)
    }
  }, [took])

  const start = async () => {
    setError('')
    try {
      const r = await startRecording()
      setRec(r)
      setLeft(MAX_SEC)
      const v = await r.done
      setRec(null)
      setTook({ ...v, url: URL.createObjectURL(v.blob) })
    } catch {
      setError('マイクが使えませんでした。文字で残すこともできます。')
    }
  }

  if (mode === 'text')
    return (
      <form
        className="keep"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) onDone({ keep: 'text', note: text.trim() })
        }}
      >
        <label htmlFor="note" className="keep-label">
          今日のひとこと（40字まで）
        </label>
        <input id="note" className="keep-input" value={text} maxLength={40} onChange={(e) => setText(e.target.value)} placeholder="例：帰り道の月がきれいだった" autoComplete="off" />
        <div className="keep-row">
          <button type="submit" className="note-btn main" disabled={!text.trim()}>
            これで残す
          </button>
        </div>
        <div className="keep-links">
          {canRecord() && (
            <button type="button" className="text-btn" onClick={() => setMode('voice')}>
              声で残す
            </button>
          )}
          <button type="button" className="text-btn" onClick={() => onDone({ keep: 'none' })}>
            今日は残さない
          </button>
        </div>
      </form>
    )

  return (
    <div className="keep">
      {!took ? (
        <>
          <button
            type="button"
            className={`rec-btn${rec ? ' on' : ''}`}
            onClick={() => (rec ? rec.stop() : void start())}
            aria-label={rec ? '録音を止める' : '録音をはじめる'}
          >
            <span className="rec-dot" />
          </button>
          <p className="keep-label center" aria-live="polite">
            {rec ? `話してください……あと ${left} 秒（押すと止まります）` : '押すと録音がはじまります（10秒まで）'}
          </p>
        </>
      ) : (
        <>
          <audio src={took.url} controls />
          <div className="keep-row">
            <button type="button" className="note-btn" onClick={() => setTook(null)}>
              録りなおす
            </button>
            <button type="button" className="note-btn main" onClick={() => onDone({ keep: 'voice', voice: { blob: took.blob, sec: took.sec } })}>
              これで残す
            </button>
          </div>
        </>
      )}
      {error && <p className="keep-error">{error}</p>}
      {!rec && (
        <div className="keep-links">
          <button type="button" className="text-btn" onClick={() => setMode('text')}>
            文字で残す
          </button>
          <button type="button" className="text-btn" onClick={() => onDone({ keep: 'none' })}>
            今日は残さない
          </button>
        </div>
      )}
    </div>
  )
}
