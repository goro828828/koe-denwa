import { useEffect, useRef, useState } from 'react'
import { buildCall, type CallCtx } from './story'
import { fmtDate, loadVoice, returnClip, type ClipKind, type Tape } from './lib/store'
import { canRecord, MAX_SEC, startRecording, type Recording } from './lib/recorder'
import { beepEnd, beepStart, click, ring, setHiss, startHiss, stopHiss } from './lib/sound'

export interface TakenClip {
  kind: ClipKind
  label: string
  blob: Blob
  sec: number
}

type Voice = { blob: Blob; sec: number }
/** 声で答えた結果：声／今は話せない（null）／マイクが使えない */
type ListenResult = Voice | null | 'nomic'

/** 1行を読む間（文字数に合わせる）。画面を長押ししているあいだは早送り */
const readMs = (t: string) => 900 + [...t].length * 75

type Pending =
  | { kind: 'listen'; ambient?: boolean; resolve: (r: ListenResult) => void }
  | { kind: 'return'; tape: Tape; resolve: () => void }

const NO_MIC = ['……マイクが使えないみたい。', '今日は、聞いてくれるだけでいいよ。']

export function Call({ ctx, onEnd }: { ctx: CallCtx; onEnd: (clips: TakenClip[]) => void }) {
  const [lines, setLines] = useState<{ id: number; text: string }[]>([])
  const [status, setStatus] = useState<'ringing' | 'talking' | 'ended'>('ringing')
  const [pending, setPending] = useState<Pending | null>(null)
  const [fastOn, setFastOn] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const fast = useRef(false)
  const holdTimer = useRef<number | undefined>(undefined)
  const started = useRef(false)

  useEffect(() => {
    if (status !== 'talking') return
    const t0 = Date.now()
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => window.clearInterval(id)
  }, [status])

  useEffect(() => {
    if (started.current) return
    started.current = true
    let n = 0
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
    // 字幕は、今の一行と、ひとつ前の一行だけ
    const say = async (ls: string[]) => {
      for (const text of ls) {
        setLines((l) => [...l.slice(-1), { id: n++, text }])
        await wait(readMs(text))
      }
    }
    ;(async () => {
      const clips: TakenClip[] = []
      let micOk = canRecord()
      let toldNoMic = false
      await wait(ring(2) * 1000)
      click()
      startHiss()
      setStatus('talking')
      await wait(900)
      for (const step of buildCall(ctx)) {
        if (step.kind === 'say') await say(step.lines)
        else if (step.kind === 'listen') {
          if (!micOk) {
            if (!toldNoMic) await say(NO_MIC)
            toldNoMic = true
            continue
          }
          const r = await new Promise<ListenResult>((resolve) => setPending({ kind: 'listen', ambient: step.ambient, resolve }))
          setPending(null)
          if (r === 'nomic') {
            micOk = false
            toldNoMic = true
            await say(NO_MIC)
            continue
          }
          if (r) clips.push({ kind: step.clip, label: step.label, ...r })
          await wait(500)
          await say(r ? step.ack : step.skipAck)
        } else if (step.kind === 'return') {
          setHiss(false)
          await new Promise<void>((resolve) => setPending({ kind: 'return', tape: step.tape, resolve }))
          setPending(null)
          setHiss(true)
          await wait(400)
        }
      }
      await wait(600)
      stopHiss()
      click()
      setStatus('ended')
      setLines([])
      await wait(1800)
      onEnd(clips)
    })()
  }, [ctx, onEnd])

  const stopFast = () => {
    window.clearTimeout(holdTimer.current)
    fast.current = false
    setFastOn(false)
  }
  const mm = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`

  return (
    <section
      className={`scene call ${status}`}
      onPointerDown={(e) => {
        // ボタンを押したときは早送りしない
        if ((e.target as HTMLElement).closest('button, audio')) return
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
        <span>{status === 'ringing' ? '呼び出し中……' : status === 'ended' ? '通話終了' : `通話中　${mm}`}</span>
        <span>10年後の きみ</span>
      </header>
      <div className="voice-area" aria-live="polite">
        {status === 'ringing' && <p className="voice-line ring-text">プルルル……</p>}
        {lines.map((l, i) => (
          <p key={l.id} className={`voice-line${i === lines.length - 1 ? ' now' : ' prev'}`}>
            {l.text}
          </p>
        ))}
      </div>
      <div className="call-controls">
        {pending?.kind === 'listen' && <Listen ambient={pending.ambient} onDone={pending.resolve} />}
        {pending?.kind === 'return' && <ReturnTape tape={pending.tape} onDone={pending.resolve} />}
        {!pending && status === 'talking' && <p className="hold-hint">{fastOn ? '早送り中…' : '画面を長押しすると、早く進みます'}</p>}
      </div>
    </section>
  )
}

/** 声で答える（10秒まで。録りなおしはしない） */
function Listen({ ambient, onDone }: { ambient?: boolean; onDone: (r: ListenResult) => void }) {
  const [rec, setRec] = useState<Recording | null>(null)
  const [left, setLeft] = useState(MAX_SEC)
  const busy = useRef(false)

  useEffect(() => {
    if (!rec) return
    const t0 = performance.now()
    const id = window.setInterval(() => setLeft(Math.max(0, MAX_SEC - (performance.now() - t0) / 1000)), 100)
    return () => window.clearInterval(id)
  }, [rec])

  const start = async () => {
    if (busy.current) return
    busy.current = true
    try {
      setHiss(false)
      const r = await startRecording()
      beepStart()
      setRec(r)
      const v = await r.done
      beepEnd()
      setRec(null)
      setHiss(true)
      onDone(v)
    } catch {
      setHiss(true)
      onDone('nomic')
    }
  }

  const pct = rec ? (left / MAX_SEC) * 100 : 100
  return (
    <div className="listen">
      <button
        type="button"
        className={`talk-btn${rec ? ' on' : ''}`}
        style={{ ['--p' as string]: `${pct}%` }}
        onClick={() => (rec ? rec.stop() : void start())}
        aria-label={rec ? '話し終える' : ambient ? 'まわりの音を録る' : '話す'}
      >
        <span className="talk-inner">{rec ? `${Math.ceil(left)}` : ambient ? '音を録る' : '話す'}</span>
      </button>
      <p className="listen-hint" aria-live="polite">
        {rec ? (ambient ? 'まわりの音を録っています……（押すと止まります）' : '話してください……（押すと止まります）') : '押すと、10秒だけ録音します'}
      </p>
      {!rec && (
        <button type="button" className="text-btn" onClick={() => onDone(null)}>
          今は話せない
        </button>
      )}
    </div>
  )
}

/** 前のテープを、一緒に聞く */
function ReturnTape({ tape, onDone }: { tape: Tape; onDone: () => void }) {
  const clip = returnClip(tape)
  const [url, setUrl] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'playing' | 'paused' | 'ended' | 'missing'>('loading')
  const audio = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    let u: string | null = null
    void loadVoice(clip.id).then((b) => {
      if (!b) return setState('missing')
      setUrl((u = URL.createObjectURL(b)))
    })
    return () => {
      if (u) URL.revokeObjectURL(u)
    }
  }, [clip])
  useEffect(() => {
    if (!url || !audio.current) return
    audio.current.play().then(
      () => setState('playing'),
      () => setState('paused'),
    )
  }, [url])
  return (
    <div className="tape-play">
      <div className={`cassette${state === 'playing' ? ' spin' : ''}`} aria-hidden="true">
        <span />
        <span />
      </div>
      <p className="tape-label">
        {fmtDate(tape.at)}　「{clip.prompt}」
      </p>
      {url && <audio ref={audio} src={url} onPlay={() => setState('playing')} onPause={() => setState((s) => (s === 'ended' ? s : 'paused'))} onEnded={() => setState('ended')} />}
      {state === 'missing' && <p className="listen-hint">（テープが見つかりませんでした）</p>}
      <div className="tape-row">
        {(state === 'paused' || state === 'ended') && (
          <button type="button" className="text-btn" onClick={() => void audio.current?.play()}>
            {state === 'ended' ? 'もう一度聞く' : '再生する'}
          </button>
        )}
        {state !== 'loading' && state !== 'playing' && (
          <button type="button" className="text-btn" onClick={onDone}>
            つづける
          </button>
        )}
      </div>
    </div>
  )
}
