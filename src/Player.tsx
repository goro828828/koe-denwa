import { useEffect, useRef, useState } from 'react'
import { buildTape, type TapeCtx } from './story'
import { fmtDate, loadVoice, returnClip, type ClipKind, type Tape } from './lib/store'
import { canRecord, MAX_SEC, startRecording, type Recording } from './lib/recorder'
import { clunk, rewind, setHiss, startHiss, stopHiss } from './lib/sound'

export interface TakenClip {
  kind: ClipKind
  label: string
  blob: Blob
  sec: number
}

type Voice = { blob: Blob; sec: number }
/** 録音の結果：声／答えずに進める（null）／マイクが使えない */
type ListenResult = Voice | null | 'nomic'

/**
 * ラジカセの状態
 * playing：再生中（未来の自分の声）／waiting：止まって録音を待つ／recording：録音中
 * cue：巻き戻しを待つ／rewinding：巻き戻し中／past：前のテープを再生中／ended：テープの終わり
 */
type Mode = 'playing' | 'waiting' | 'recording' | 'cue' | 'rewinding' | 'past' | 'ended'

/** 1行を読む間（文字数に合わせる）。早送りのあいだは5倍速 */
const readMs = (t: string) => 900 + [...t].length * 75
const NO_MIC = ['……録音が、うまくできないみたい。', '今日は、聞いてくれるだけでいいよ。']

export function Player({ ctx, onEject }: { ctx: TapeCtx; onEject: (clips: TakenClip[]) => void }) {
  const [lines, setLines] = useState<{ id: number; text: string }[]>([])
  const [mode, setMode] = useState<Mode>('playing')
  const [ambient, setAmbient] = useState(false)
  const [fastOn, setFastOn] = useState(false)
  const [counter, setCounter] = useState(0)
  const [left, setLeft] = useState(MAX_SEC)
  const [pastHint, setPastHint] = useState('')
  const fast = useRef(false)
  // 再生中に ◀◀ が押された（ひとつ前の言葉に巻き戻す）
  const rewindReq = useRef(false)
  const started = useRef(false)
  const clipsRef = useRef<TakenClip[]>([])
  // ボタンが押されるのを待つ（録音・答えずに進める・巻き戻す）
  const waiter = useRef<((v: ListenResult | 'rewind') => void) | null>(null)
  const rec = useRef<Recording | null>(null)
  const pastAudio = useRef<HTMLAudioElement | null>(null)

  // テープカウンター（回っているあいだだけ進む。早送り中は速く）
  useEffect(() => {
    if (mode !== 'playing' && mode !== 'recording' && mode !== 'past' && mode !== 'rewinding') return
    const id = window.setInterval(() => setCounter((n) => (mode === 'rewinding' ? Math.max(0, n - 7) : n + (fast.current ? 5 : 1))), 250)
    return () => window.clearInterval(id)
  }, [mode])

  useEffect(() => {
    if (mode !== 'recording') return
    const t0 = performance.now()
    const id = window.setInterval(() => setLeft(Math.max(0, MAX_SEC - (performance.now() - t0) / 1000)), 100)
    return () => window.clearInterval(id)
  }, [mode])

  useEffect(() => {
    if (started.current) return
    started.current = true
    let n = 0
    // 待つ。早送り中は5倍速。◀◀ が押されたら、途中でやめて true を返す
    const wait = (ms: number, rewindable = false) =>
      new Promise<boolean>((resolve) => {
        let rest = ms
        const tick = () => {
          if (rewindable && rewindReq.current) return resolve(true)
          rest -= fast.current ? 250 : 50
          if (rest <= 0) resolve(false)
          else window.setTimeout(tick, 50)
        }
        window.setTimeout(tick, 50)
      })
    /**
     * テープに入っている言葉（このテープで流れた順）。
     * ◀◀ で戻れるのは、最後に録音したところ（または前のテープを聞いたところ）まで。録音した声は、もう巻き戻せない。
     */
    const seg: string[] = []
    let segStart = 0
    let pos = 0
    // 字幕は、今の一行と、ひとつ前の一行だけ
    const show = () => {
      const prev = pos - 1 >= segStart ? seg[pos - 1] : undefined
      setLines(prev ? [{ id: n++, text: prev }, { id: n++, text: seg[pos] }] : [{ id: n++, text: seg[pos] }])
    }
    const windBack = async (to: number) => {
      rewindReq.current = false
      setMode('rewinding')
      clunk()
      rewind(0.6)
      await wait(700)
      pos = Math.max(segStart, to)
      clunk()
      setMode('playing')
    }
    const playFrom = async () => {
      while (pos < seg.length) {
        show()
        if (await wait(readMs(seg[pos]), true)) {
          await windBack(pos - 1)
          continue
        }
        pos++
      }
    }
    const say = async (ls: string[]) => {
      seg.push(...ls)
      await playFrom()
    }
    const pressed = () => new Promise<ListenResult | 'rewind'>((resolve) => (waiter.current = resolve))
    ;(async () => {
      let micOk = canRecord()
      let toldNoMic = false
      startHiss()
      await wait(1200)
      for (const step of buildTape(ctx)) {
        if (step.kind === 'say') await say(step.lines)
        else if (step.kind === 'listen') {
          if (!micOk) {
            if (!toldNoMic) await say(NO_MIC)
            toldNoMic = true
            continue
          }
          clunk()
          setHiss(false)
          setAmbient(!!step.ambient)
          let r: ListenResult | 'rewind'
          for (;;) {
            setMode('waiting')
            r = await pressed()
            if (r !== 'rewind') break
            // 問いかけを、もう一度聞く（最後の2行を流しなおして、また録音を待つ）
            setHiss(true)
            await windBack(seg.length - 2)
            await playFrom()
            clunk()
            setHiss(false)
          }
          setMode('playing')
          segStart = seg.length
          setHiss(true)
          if (r === 'nomic') {
            micOk = false
            toldNoMic = true
            await say(NO_MIC)
            continue
          }
          if (r) clipsRef.current.push({ kind: step.clip, label: step.label, ...r })
          await wait(700)
          await say(r ? step.ack : step.skipAck)
        } else if (step.kind === 'return') {
          clunk()
          setHiss(false)
          setMode('cue')
          await pressed()
          setMode('rewinding')
          rewind(1.4)
          await wait(1500)
          clunk()
          setMode('past')
          await playPast(step.tape)
          segStart = seg.length
          pos = seg.length
          clunk()
          setMode('playing')
          setHiss(true)
          await wait(600)
        }
      }
      await wait(500)
      stopHiss()
      clunk()
      setLines([])
      setMode('ended')
    })()

    // 前のテープの声を流す（自動で流れないときは、▶ を押してもらう）
    async function playPast(tape: Tape) {
      const clip = returnClip(tape)
      setLines([{ id: n++, text: `（${fmtDate(tape.at)}の、自分の声）` }])
      const blob = await loadVoice(clip.id)
      if (!blob) {
        setPastHint('（このテープは、もう聞けないみたい）')
        await wait(2000)
        setPastHint('')
        return
      }
      const url = URL.createObjectURL(blob)
      const a = new Audio(url)
      pastAudio.current = a
      await new Promise<void>((resolve) => {
        a.onended = () => resolve()
        a.onerror = () => resolve()
        a.play().catch(() => {
          setPastHint('▶ を押すと、流れます')
          waiter.current = () => {
            setPastHint('')
            void a.play().catch(() => resolve())
          }
        })
      })
      URL.revokeObjectURL(url)
      pastAudio.current = null
    }
  }, [ctx])

  // ---- ボタン ----
  const press = (v: ListenResult | 'rewind') => {
    const w = waiter.current
    waiter.current = null
    w?.(v)
  }
  const onRec = async () => {
    if (mode !== 'waiting') return
    try {
      const r = await startRecording()
      clunk()
      rec.current = r
      setLeft(MAX_SEC)
      setMode('recording')
      const v = await r.done
      rec.current = null
      clunk()
      press(v)
    } catch {
      press('nomic')
    }
  }
  const onStop = () => {
    if (mode === 'recording') rec.current?.stop()
  }
  const onPlay = () => {
    if (mode === 'waiting') {
      clunk()
      press(null)
    } else if (mode === 'past' && pastHint) press(null)
  }
  const onRewind = () => {
    if (mode === 'cue' || mode === 'waiting') {
      clunk()
      press('rewind')
    } else if (mode === 'playing') rewindReq.current = true
  }
  const ffDown = () => {
    if (mode !== 'playing') return
    fast.current = true
    setFastOn(true)
  }
  const ffUp = () => {
    fast.current = false
    setFastOn(false)
  }

  const running = mode === 'playing' || mode === 'recording' || mode === 'past' || mode === 'rewinding'
  const hint =
    mode === 'waiting'
      ? ambient
        ? '● 録音を押して、まわりの音を10秒入れる'
        : '● 録音を押して、答える（10秒まで）　◀◀ 聞きなおす'
      : mode === 'recording'
        ? `${ambient ? 'まわりの音を録音中' : '録音中'}……あと ${Math.ceil(left)} 秒（■ 停止で止まる）`
        : mode === 'cue'
          ? '◀◀ 巻き戻しを押す'
          : mode === 'past'
            ? pastHint
            : mode === 'playing'
              ? fastOn
                ? '早送り中…'
                : '◀◀ ひとつ前の言葉にもどる　▶▶ 押しているあいだ早送り'
              : ''

  return (
    <section className="scene player">
      <header className="player-head">
        <span>みらいテープ　{ctx.index}本目</span>
        <span className="counter" aria-label={`テープカウンター ${counter}`}>
          {String(counter % 1000).padStart(3, '0')}
        </span>
      </header>

      <div className={`deck${running ? ' running' : ''}${mode === 'rewinding' ? ' back' : ''}${fastOn ? ' fast' : ''}`}>
        <div className="window">
          <span className="reel" />
          <span className="tape-bridge" />
          <span className="reel" />
        </div>
        <p className="deck-label">10年後</p>
        <span className={`rec-lamp${mode === 'recording' ? ' on' : mode === 'waiting' ? ' blink' : ''}`} aria-hidden="true" />
      </div>

      <div
        className="subs"
        aria-live="polite"
        onPointerDown={ffDown}
        onPointerUp={ffUp}
        onPointerLeave={ffUp}
        onPointerCancel={ffUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {lines.map((l, i) => (
          <p key={l.id} className={`sub${i === lines.length - 1 ? ' now' : ' prev'}`}>
            {l.text}
          </p>
        ))}
        {mode === 'ended' && <p className="sub now">……カチッ。テープが、終わった。</p>}
      </div>

      <p className="key-hint" aria-live="polite">
        {hint}
      </p>

      {mode === 'ended' ? (
        <div className="keys">
          <button type="button" className="key wide" onClick={() => (clunk(), onEject(clipsRef.current))}>
            <span className="key-icon">⏏︎</span>
            <span className="key-label">テープを取り出す</span>
          </button>
        </div>
      ) : (
        <div className="keys" role="group" aria-label="ラジカセのボタン">
          <button type="button" className={`key${mode === 'cue' ? ' ready' : ''}`} onClick={onRewind} disabled={mode !== 'cue' && mode !== 'playing' && mode !== 'waiting'}>
            <span className="key-icon">◀◀</span>
            <span className="key-label">巻き戻し</span>
          </button>
          <button type="button" className={`key${mode === 'waiting' || (mode === 'past' && pastHint) ? ' ready' : ''}`} onClick={onPlay} disabled={!(mode === 'waiting' || (mode === 'past' && pastHint))}>
            <span className="key-icon">▶</span>
            <span className="key-label">{mode === 'waiting' ? '答えずに進む' : '再生'}</span>
          </button>
          <button
            type="button"
            className={`key${fastOn ? ' down' : ''}`}
            onPointerDown={ffDown}
            onPointerUp={ffUp}
            onPointerLeave={ffUp}
            onPointerCancel={ffUp}
            onContextMenu={(e) => e.preventDefault()}
            disabled={mode !== 'playing'}
          >
            <span className="key-icon">▶▶</span>
            <span className="key-label">早送り</span>
          </button>
          <button type="button" className={`key rec${mode === 'waiting' ? ' ready' : ''}${mode === 'recording' ? ' down' : ''}`} onClick={() => void onRec()} disabled={mode !== 'waiting'}>
            <span className="key-icon">●</span>
            <span className="key-label">録音</span>
          </button>
          <button type="button" className={`key${mode === 'recording' ? ' ready' : ''}`} onClick={onStop} disabled={mode !== 'recording'}>
            <span className="key-icon">■</span>
            <span className="key-label">停止</span>
          </button>
        </div>
      )}
    </section>
  )
}
