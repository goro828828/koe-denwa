import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Step } from './story'
import { fmtDate, loadVoice, returnClip, type Clip, type ClipKind, type InputMode, type Tape } from './lib/store'
import { AMBIENT_SEC, askMic, canRecord, MAX_SEC, micHelp, startRecording, type Recording } from './lib/recorder'
import { clunk, rewind, setHiss, startHiss, stopHiss } from './lib/sound'
import { hintLine } from './hint'

export interface TakenClip {
  kind: ClipKind
  label: string
  /** 声で答えたとき */
  blob?: Blob
  /** 文字で答えたとき */
  text?: string
  sec: number
  /** まわりの音を声で録ったとき */
  ambient?: boolean
  /** 台本の何番目の問いへの答えか（聴きなおすとき、同じところで流す） */
  step: number
  /** 途中で取り出したときに、もう保存した声（IndexedDB の id） */
  savedId?: string
}

type Voice = { blob: Blob; sec: number }
type Heard = 'voice' | 'text' | 'sound' | 'fail'
/** まわりの音を録ったものか（前の版では、問いの見出しで見分ける） */
const isSound = (c: Clip) => !!c.ambient || /(10|5)秒）/.test(c.prompt)
type Written = { text: string }
/** 答えの結果：声／文字／答えずに進める（null）／マイクが使えない */
type ListenResult = Voice | Written | null | 'nomic'
/** 文字で答えるときの長さの上限 */
const TEXT_MAX = 140

/**
 * ラジカセの状態
 * playing：再生中（未来の自分の声）／waiting：止まって録音を待つ／recording：録音中
 * cue：巻き戻しを待つ／rewinding：巻き戻し中／past：前のテープを再生中／ended：テープの終わり
 */
/** 字幕の一行。role：gone（上へ消える）／prev（ひとつ前）／now（今）／after・after2（巻き戻したときの、この先の言葉） */
type Line = { id: number; text: string; hint?: boolean; role?: 'gone' | 'prev' | 'now' | 'after' | 'after2' }

type Side = 'left' | 'right'
/** 色が一周して満ちるまでの時間（早送りは固定になる・巻き戻しは効きはじめる） */
const HOLD_MS = 1000

type Mode = 'ready' | 'playing' | 'waiting' | 'recording' | 'cue' | 'rewinding' | 'past' | 'paused' | 'ended'

/**
 * 1行を読む間（文字数に合わせる）。ゆっくり読めるように、ひと呼吸ぶん長めに。
 * 早送りのあいだは2倍速（前の版のふつうの速さより、少し速いくらい）
 */
const readMs = (t: string) => 1300 + [...t].length * 105
/**
 * テープの残り時間の目安（秒）。言葉は読む長さ、録音・前のテープは STOP_SEC、間はその長さで数える。
 * 前のテープのあとの言葉は、いちばん長い言い方で見積もる（足りなくて、先に 0:00 にならないように）
 */
const STOP_SEC = 8
const lineSec = (t: string) => readMs(t) / 1000
const sumSec = (ls: string[]) => ls.reduce((n, t) => n + lineSec(t), 0)
function tapeLength(steps: Step[]) {
  return steps.reduce((n, st) => {
    if (st.kind === 'say') return n + sumSec(st.lines)
    if (st.kind === 'pause') return n + st.ms / 1000
    if (st.kind === 'return') return n + STOP_SEC + (st.after ? Math.max(...Object.values(st.after).map(sumSec)) : 0)
    return n + STOP_SEC + sumSec(st.ack)
  }, 0)
}
const FF_RATE = 2
// マイクが使えないときは、文字で答えられるように切り替える
const NO_MIC = ['あれ、録音がうまくできないみたい。', '文字でも大丈夫だから、下に書いてみて。']

/**
 * armed：はじめてのとき（ムービーの「入れてみる」から来る）。カセットがラジカセに差し込まれて、カチッと鳴ってから、ひとりでに回りはじめる
 */
export function Player({
  steps,
  index,
  start = 0,
  initialClips = [],
  replay,
  onEject,
  onSuspend,
  armed = false,
  input,
  onInput,
  onStopped,
}: {
  /** このテープの台本（同じテープなら、いつも同じ） */
  steps: Step[]
  /** 何本目のテープか */
  index: number
  /** 途中で取り出したテープの続き：台本の何番目から流すか */
  start?: number
  /** 途中で取り出すまでに、残した答え */
  initialClips?: TakenClip[]
  /** 聴きなおし：そのときに残した声や文字（問いのところで、答えのかわりに流す。何も保存しない） */
  replay?: Clip[]
  onEject: (clips: TakenClip[]) => void
  /** 途中で取り出す（答えと、どこまで流したかを残して、ホームへ） */
  onSuspend?: (clips: TakenClip[], step: number) => void
  armed?: boolean
  /** 答え方（声／文字）。テープの途中でも、上の切り替えで変えられる */
  input: InputMode
  onInput: (m: InputMode) => void
  /** テープが最後まで回って止まり、砂嵐が消えたあと（ひと呼吸おいて）。屋根裏のまわりの音を戻す */
  onStopped?: () => void
}) {
  const onStoppedRef = useRef(onStopped)
  useEffect(() => {
    onStoppedRef.current = onStopped
  }, [onStopped])
  const inputRef = useRef(input)
  useEffect(() => {
    inputRef.current = input
  }, [input])
  const onInputRef = useRef(onInput)
  useEffect(() => {
    onInputRef.current = onInput
  }, [onInput])
  const [answer, setAnswer] = useState('')
  // カメラワーク：答え方を教えるとき、ラジカセのボタンに寄る
  const [focus, setFocus] = useState<'rec' | 'toggle' | null>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const [cam, setCam] = useState<{ t: string; x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const sec = sectionRef.current
    if (!focus || !sec) {
      setCam(null)
      return
    }
    const el = sec.querySelector<HTMLElement>(focus === 'rec' ? '.key.rec' : '.input-toggle')
    if (!el) return
    // 寄る前の位置で測る（section の左上を原点に）。
    // 前の寄りから引いている途中でも正しく測れるように、今の拡大率で割り戻す
    const sr = sec.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const m = new DOMMatrixReadOnly(getComputedStyle(sec).transform === 'none' ? undefined : getComputedStyle(sec).transform)
    const k = m.a || 1
    const px = (r.left + r.width / 2 - sr.left) / k
    const py = (r.top + r.height / 2 - sr.top) / k
    const W = sec.offsetWidth
    const H = sec.offsetHeight
    const L = sr.left - m.e
    const T = sr.top - m.f
    const s = focus === 'rec' ? 2.1 : 2.4
    // 寄ったあと、ボタンが画面のどこに来るか（字幕は、その反対側に出す）
    const cx = W / 2
    const cy = H * (focus === 'rec' ? 0.42 : 0.34)
    setCam({ t: `translate(${cx - s * px}px, ${cy - s * py}px) scale(${s})`, x: cx + L, y: cy + T })
  }, [focus])
  const [switchNote, setSwitchNote] = useState('')
  // 録音できなかったわけと、どうすれば声で話せるか（文字で書いているあいだ、下に出しておく）
  const [micNote, setMicNote] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [mode, setModeRaw] = useState<Mode>(armed ? 'ready' : 'playing')
  // 一時停止：止めているあいだにテープの中で変わった状態は、再開したときに反映する
  const pausedRef = useRef(false)
  const resumeTo = useRef<Mode>('playing')
  const hissWant = useRef(true)
  const setMode = useCallback((m: Mode) => {
    if (pausedRef.current && m !== 'paused') resumeTo.current = m
    else setModeRaw(m)
  }, [])
  const hiss = useCallback((on: boolean) => {
    hissWant.current = on
    if (!pausedRef.current) setHiss(on)
  }, [])
  // 画面を離れたら（途中で取り出したとき）、テープの中の処理を止める
  const dead = useRef(false)
  const [go, setGo] = useState(!armed)
  useEffect(() => {
    if (!armed) return
    const a = window.setTimeout(() => clunk(), 1100)
    const b = window.setTimeout(() => {
      setMode('playing')
      setGo(true)
    }, 2000)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
    }
  }, [armed])
  const [ambient, setAmbient] = useState(false)
  const [fastOn, setFastOn] = useState(false)
  const [left, setLeft] = useState(MAX_SEC)
  // 今の録音の長さの上限（まわりの音は短い）
  const recMax = useRef(MAX_SEC)
  // テープの進み具合（done / total）。言葉1行＝1、録音・前のテープ＝3 として数える
  const [tapeDone, setTapeDone] = useState(0)
  const [tapeTotal] = useState(() => tapeLength(steps))
  const [pastHint, setPastHint] = useState('')
  const fast = useRef(false)
  // 再生中に ◀◀ が押された（ひとつ前の言葉に巻き戻す）
  const rewindReq = useRef(false)
  // 画面の左を長押ししているあいだは、巻き戻し続ける
  const holdRewind = useRef(false)
  // 画面の左右の長押し：charge＝ボタンの中心から、時計の針のように色が広がっているところ／hold＝一周して、効いているところ
  const [charge, setCharge] = useState<Side | null>(null)
  const [hold, setHold] = useState<Side | null>(null)
  const holdTimer = useRef<number | undefined>(undefined)
  const modeRef = useRef<Mode>(armed ? 'ready' : 'playing')
  const started = useRef(false)
  const clipsRef = useRef<TakenClip[]>(initialClips)
  // 途中で取り出したとき、次にどこから流すか（台本の何番目）
  const resumeAt = useRef(start)
  // ボタンが押されるのを待つ（録音・答えずに進める・巻き戻す）
  const waiter = useRef<((v: ListenResult | 'rewind') => void) | null>(null)
  const rec = useRef<Recording | null>(null)
  const pastAudio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  useEffect(() => {
    if (mode !== 'recording') return
    const t0 = performance.now()
    const id = window.setInterval(() => setLeft(Math.max(0, recMax.current - (performance.now() - t0) / 1000)), 100)
    return () => window.clearInterval(id)
  }, [mode])

  useEffect(() => {
    if (!go || started.current) return
    started.current = true
    let n = 100000
    // 待つ。早送り中は FF_RATE 倍速。◀◀ が押されたら、途中でやめて true を返す
    const wait = (ms: number, rewindable = false) =>
      new Promise<boolean>((resolve) => {
        let rest = ms
        const tick = () => {
          if (dead.current) return
          if (pausedRef.current) return void window.setTimeout(tick, 50)
          if (rewindable && rewindReq.current) return resolve(true)
          rest -= fast.current ? 50 * FF_RATE : 50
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
    // いちばん先まで流れた位置（巻き戻したあと、この先の言葉をぼんやり残すため）
    let maxPos = 0
    // 録音・前のテープを聞いた分
    let extra = 0
    // 字幕は、今の一行と、ひとつ前の一行だけ
    // 同じ言葉は同じ id のまま（字幕が入れ替わらずに、上へ流れていくように）
    const show = () => {
      maxPos = Math.max(maxPos, pos)
      const out: Line[] = []
      for (let i = Math.max(segStart, pos - 2); i <= pos; i++) out.push({ id: i, ...hintLine(seg[i]), role: i === pos ? 'now' : i === pos - 1 ? 'prev' : 'gone' })
      // 巻き戻したときは、もう聞いたこの先の言葉を、下にぼんやり残す
      for (let i = pos + 1; i <= Math.min(maxPos, pos + 2); i++) out.push({ id: i, ...hintLine(seg[i]), role: i === pos + 1 ? 'after' : 'after2' })
      setLines(out)
      setTapeDone(sumSec(seg.slice(0, pos)) + extra)
    }
    // 巻き戻し：字幕がそのまま下へ流れて、ひとつ前の言葉に戻る。巻き戻し中にもう一度押すと、さらに戻る
    const windBack = async (to: number) => {
      rewindReq.current = false
      setMode('rewinding')
      clunk()
      for (;;) {
        pos = Math.max(segStart, to)
        show()
        rewind(0.8)
        await wait(850)
        if (!(rewindReq.current || holdRewind.current) || pos <= segStart) break
        rewindReq.current = false
        to = pos - 1
      }
      rewindReq.current = false
      await wait(250)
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
      const tapeTotalRef = tapeLength(steps)
      let toldNoMic = false
      // 続きから：それまでの分だけ、テープが進んでいる
      extra = tapeLength(steps.slice(0, start))
      setTapeDone(extra)
      startHiss()
      await wait(1200)
      for (let si = start; si < steps.length; si++) {
        const step = steps[si]
        if (step.kind === 'say') {
          resumeAt.current = si
          // カメラが、そのボタンへ寄る（言い終わったら、引く）
          if (step.focus) {
            setFocus(step.focus)
            await wait(900)
          }
          // 答え方が文字のときは、文字向けの言い方にする（「録って」と頼まない）
          await say(inputRef.current === 'text' && step.textLines ? step.textLines : step.lines)
          if (step.focus) {
            await wait(400)
            setFocus(null)
            // 引ききってから、次へ（次にまた寄るときに、引いている途中の位置で測らないように）
            await wait(1300)
          }
        }
        else if (step.kind === 'listen') {
          // 聴きなおし：問いのところで、そのときに残した答え（声・文字）を流す。何も録らない
          if (replay) {
            const clip = replay.find((c) => c.step === si)
            let heard: Heard | null = null
            if (clip) {
              clunk()
              hiss(false)
              setMode('past')
              heard = await playClip(clip, clip.text ? '（そのとき、自分が書いたこと）' : `（そのときの、${isSound(clip) ? 'まわりの音' : '自分の声'}）`)
              segStart = seg.length
              pos = seg.length
              clunk()
              setMode('playing')
              hiss(true)
              await wait(600)
            }
            extra += STOP_SEC
            setTapeDone(sumSec(seg.slice(0, pos)) + extra)
            await say(!clip ? step.skipAck : heard === 'text' && step.ackText ? step.ackText : step.ack)
            continue
          }
          // 途中で取り出したら、問いかけのところから
          resumeAt.current = si > 0 && steps[si - 1].kind === 'say' ? si - 1 : si
          // 声で答えるつもりでも、マイクが使えないなら、文字に切り替える
          if (!canRecord() && inputRef.current === 'voice') {
            setMicNote(micHelp())
            onInputRef.current('text')
            inputRef.current = 'text'
            if (!toldNoMic) await say(NO_MIC)
            toldNoMic = true
          }
          clunk()
          hiss(false)
          setAmbient(!!step.ambient)
          let r: ListenResult | 'rewind'
          for (;;) {
            setAnswer('')
            setMode('waiting')
            // 答えるあいだは、答えてほしい問いかけだけを、はっきり出したままにする（消さない）
            showQuestion(inputRef.current === 'text' && step.labelText ? step.labelText : step.label)
            r = await pressed()
            if (r === 'nomic') {
              // 録音しようとしたら、マイクが使えなかった：文字に切り替えて、もう一度待つ
              onInputRef.current('text')
              inputRef.current = 'text'
              setMode('playing')
              hiss(true)
              if (!toldNoMic) await say(NO_MIC)
              toldNoMic = true
              clunk()
              hiss(false)
              continue
            }
            if (r !== 'rewind') break
            // 問いかけを、もう一度聞く（最後の2行を流しなおして、また録音を待つ）
            hiss(true)
            await windBack(seg.length - 2)
            await playFrom()
            clunk()
            hiss(false)
          }
          setMode('playing')
          segStart = seg.length
          hiss(true)
          extra += STOP_SEC
          setTapeDone(sumSec(seg.slice(0, pos)) + extra)
          if (r && 'text' in r) clipsRef.current.push({ kind: step.clip, label: step.labelText ?? step.label, text: r.text, sec: 0, step: si })
          else if (r) clipsRef.current.push({ kind: step.clip, label: step.label, ...r, ...(step.ambient ? { ambient: true } : {}), step: si })
          // 答えたあとに取り出したら、次の話から
          resumeAt.current = si + 1
          await wait(700)
          await say(!r ? step.skipAck : 'text' in r && step.ackText ? step.ackText : step.ack)
        } else if (step.kind === 'return') {
          resumeAt.current = si > 0 && steps[si - 1].kind === 'say' ? si - 1 : si
          clunk()
          hiss(false)
          // ふつうは ◀◀ を押してもらう。聴きなおしのときは、ひとりでに巻き戻る
          if (!replay) {
            setMode('cue')
            await pressed()
          }
          setMode('rewinding')
          rewind(1.4)
          await wait(1500)
          clunk()
          setMode('past')
          const heard = await playPast(step.tape)
          segStart = seg.length
          pos = seg.length
          extra += STOP_SEC
          setTapeDone(sumSec(seg.slice(0, pos)) + extra)
          resumeAt.current = si + 1
          clunk()
          setMode('playing')
          hiss(true)
          await wait(600)
          // 実際に流れたもの（声・文字・まわりの音・聞けなかった）に合わせて、ひとこと
          if (step.after) await say(step.after[heard])
        } else if (step.kind === 'pause') {
          resumeAt.current = si
          await wait(step.ms)
          extra += step.ms / 1000
          setTapeDone(sumSec(seg.slice(0, pos)) + extra)
        }
      }
      // 最後の言葉 → テープが止まって「カチッ」→ 砂嵐が消える → ひと呼吸の静けさ → 窓の外の音が戻る
      // （取り出すのは、いつでもいい。待たなくても押せる）
      await wait(500)
      clunk()
      stopHiss()
      setLines([])
      setTapeDone(tapeTotalRef)
      setMode('ended')
      window.setTimeout(() => !dead.current && onStoppedRef.current?.(), 1400)
    })()

    /** 答えを待つあいだに出す問いかけ：この話の中で、最後に「？」で終わる言葉（なければ、問いの見出し） */
    function showQuestion(fallback: string) {
      let qi = -1
      for (let i = seg.length - 1; i >= segStart; i--) {
        if (/[？?]/.test(seg[i])) {
          qi = i
          break
        }
      }
      setLines(qi >= 0 ? [{ id: qi, ...hintLine(seg[qi]), role: 'now' }] : [{ id: n++, text: `「${fallback}」`, role: 'now' }])
    }

    // 前のテープの答えを流す
    async function playPast(tape: Tape): Promise<Heard> {
      const clip = returnClip(tape)
      if (!clip) return 'fail'
      return playClip(clip, clip.text ? `（${fmtDate(tape.at)}に、自分が書いたこと）` : `（${fmtDate(tape.at)}の、${isSound(clip) ? 'まわりの音' : '自分の声'}）`)
    }

    // 残した声や文字を流す（自動で流れないときは、▶ を押してもらう）
    async function playClip(clip: Clip, head: string): Promise<Heard> {
      if (clip.text) {
        // 文字で残したものは、その言葉を、字幕のように読む
        setLines([{ id: n++, text: head }])
        await wait(1800)
        setLines([{ id: n++, text: clip.text }])
        await wait(readMs(clip.text) + 800)
        return 'text'
      }
      const sound = isSound(clip)
      setLines([{ id: n++, text: head }])
      const blob = await loadVoice(clip.id)
      if (!blob) {
        setPastHint('（このテープは、もう聞けないみたい）')
        await wait(2000)
        setPastHint('')
        return 'fail'
      }
      let ok = true
      const url = URL.createObjectURL(blob)
      const a = new Audio(url)
      pastAudio.current = a
      await new Promise<void>((resolve) => {
        a.onended = () => resolve()
        a.onerror = () => {
          ok = false
          resolve()
        }
        a.play().catch(() => {
          setPastHint('▶ を押すと、流れます')
          waiter.current = () => {
            setPastHint('')
            void a.play().catch(() => {
              ok = false
              resolve()
            })
          }
        })
      })
      URL.revokeObjectURL(url)
      pastAudio.current = null
      return !ok ? 'fail' : sound ? 'sound' : 'voice'
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go])

  // ---- ボタン ----
  const press = (v: ListenResult | 'rewind') => {
    const w = waiter.current
    waiter.current = null
    w?.(v)
  }
  const onRec = async () => {
    if (mode !== 'waiting') return
    try {
      // まわりの音は5秒、答えは10秒まで
      recMax.current = ambient ? AMBIENT_SEC : MAX_SEC
      const r = await startRecording(recMax.current)
      clunk()
      rec.current = r
      setLeft(recMax.current)
      setMode('recording')
      const v = await r.done
      rec.current = null
      clunk()
      press(v)
    } catch (e) {
      setMicNote(micHelp(e))
      press('nomic')
    }
  }
  // 文字で答える
  const sendText = () => {
    const t = answer.trim()
    if (mode !== 'waiting' || !t) return
    clunk()
    press({ text: t.slice(0, TEXT_MAX) })
  }
  // 答え方を切り替える。押したらすぐ切り替わる（声にするときのマイクの許可は、そのあとで聞く。
  // 許可を待ってから切り替えると、iPhone では返事が来ないまま、文字から戻れないことがあった）。
  // マイクがない端末だけは、文字のまま。許可されなかったときは、録音を押したところで文字に戻して、そう伝える
  const toggleInput = () => {
    if (mode === 'recording') return
    if (input === 'voice') {
      onInput('text')
      setSwitchNote('')
      return
    }
    if (!canRecord()) {
      setSwitchNote('この端末ではマイクが使えないので、文字のままにしています')
      return
    }
    onInput('voice')
    setSwitchNote('')
    setMicNote('')
    void askMic()
  }
  useEffect(() => {
    if (!switchNote) return
    const t = window.setTimeout(() => setSwitchNote(''), 4000)
    return () => window.clearTimeout(t)
  }, [switchNote])
  // ■：録音中は録音を止める。それ以外（回っている・答えを待っている）は、一時停止
  const canPause = (m: Mode) => m === 'playing' || m === 'past' || m === 'waiting' || m === 'cue' || m === 'rewinding'
  const onStop = () => {
    if (mode === 'recording') rec.current?.stop()
    else if (canPause(mode)) {
      clunk()
      resumeTo.current = mode
      pausedRef.current = true
      setModeRaw('paused')
      setHiss(false)
      pastAudio.current?.pause()
    }
  }
  // ▶：一時停止したところから、続きを流す
  const onResume = () => {
    if (mode !== 'paused') return
    clunk()
    pausedRef.current = false
    setModeRaw(resumeTo.current)
    setHiss(hissWant.current)
    void pastAudio.current?.play().catch(() => {})
  }
  // ⏏：途中で取り出す（ふつうのテープは、答えとどこまで流したかを残す。聴きなおしは、そのままもどる）
  const onEjectMid = () => {
    clunk()
    if (replay || !onSuspend) onEject(clipsRef.current)
    else onSuspend(clipsRef.current, resumeAt.current)
  }
  // 画面を離れたら、音と録音を止める
  useEffect(
    () => () => {
      dead.current = true
      stopHiss()
      pastAudio.current?.pause()
      rec.current?.stop()
    },
    [],
  )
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
    } else if (mode === 'playing' || mode === 'rewinding') rewindReq.current = true
  }
  // ---- 早送り（▶▶ ボタン、または画面の右を押す） ----
  // 押した瞬間から早送り。そのまま 1 秒押していると、色が一周して「早送り固定」になる（離しても続く）。
  // 固定中にもう一度押すと、解除。
  const [ffLock, setFfLock] = useState(false)
  const ffLockRef = useRef(false)
  const ffTimer = useRef<number | undefined>(undefined)
  const ffUnlocking = useRef(false)
  const stopFast = () => {
    window.clearTimeout(ffTimer.current)
    ffLockRef.current = false
    setFfLock(false)
    fast.current = false
    setFastOn(false)
    setCharge((c) => (c === 'right' ? null : c))
  }
  const ffDown = () => {
    if (ffLockRef.current) {
      // 固定を解除する押し方（離したときには何もしない）
      ffUnlocking.current = true
      clunk()
      stopFast()
      return
    }
    if (modeRef.current !== 'playing') return
    fast.current = true
    setFastOn(true)
    setCharge('right')
    window.clearTimeout(ffTimer.current)
    ffTimer.current = window.setTimeout(() => {
      setCharge(null)
      if (modeRef.current !== 'playing' || !fast.current) return
      ffLockRef.current = true
      setFfLock(true)
      clunk()
    }, HOLD_MS)
  }
  const ffUp = () => {
    if (ffUnlocking.current) {
      ffUnlocking.current = false
      return
    }
    window.clearTimeout(ffTimer.current)
    setCharge((c) => (c === 'right' ? null : c))
    if (ffLockRef.current) return
    fast.current = false
    setFastOn(false)
  }
  // 早送りの固定は、録音・文字の書きこみ・前のテープを挟んでも続ける（また回りだしたら、そのまま早送り）。
  // テープが終わったときだけ解く
  useEffect(() => {
    if (mode === 'ended') stopFast()
  }, [mode])

  // ---- 画面の左右：右は早送り（上と同じ）、左は長押しで巻き戻し ----
  const canRewindHold = (m: Mode) => m === 'playing' || m === 'rewinding' || m === 'waiting'
  const holdDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    const side: Side = e.clientX < r.left + r.width / 2 ? 'left' : 'right'
    if (side === 'right') return ffDown()
    if (!canRewindHold(mode)) return
    setCharge('left')
    window.clearTimeout(holdTimer.current)
    holdTimer.current = window.setTimeout(() => {
      setCharge(null)
      const m = modeRef.current
      if (!canRewindHold(m)) return
      setHold('left')
      clunk()
      if (m === 'waiting') press('rewind')
      else {
        holdRewind.current = true
        rewindReq.current = true
      }
    }, HOLD_MS)
  }
  const holdUp = () => {
    window.clearTimeout(holdTimer.current)
    setCharge((c) => (c === 'left' ? null : c))
    setHold(null)
    holdRewind.current = false
    ffUp()
  }

  // 録音しているあいだも、テープは少しずつ進む
  const progress = Math.min(1, (tapeDone + (mode === 'recording' ? ((recMax.current - left) / recMax.current) * STOP_SEC : 0)) / Math.max(1, tapeTotal))

  // 残り時間：実際の秒数ではなく、テープ全体を3分とみなして、進み具合から出す（1/3 進むと、1分減る）。
  // 表示は、目標の秒数まで1秒ずつ数えて近づける（ぱっと飛ばず、カウンターが回っていく感じ）
  // テープが止まるまでは 0:00 にしない（止まった瞬間に 0:00）
  const remainTarget = mode === 'ended' ? 0 : Math.max(1, Math.round((1 - progress) * TAPE_SEC))
  const [remain, setRemain] = useState(TAPE_SEC)
  // 止まった瞬間に 0:00（カチッと同時に）
  useEffect(() => {
    if (mode === 'ended') setRemain(0)
  }, [mode])
  useEffect(() => {
    if (remain === remainTarget) return
    const diff = remainTarget - remain
    const step = Math.sign(diff) * Math.max(1, Math.round(Math.abs(diff) / 12))
    const t = window.setTimeout(() => setRemain((r) => (Math.abs(remainTarget - r) <= Math.abs(step) ? remainTarget : r + step)), 70)
    return () => window.clearTimeout(t)
  }, [remain, remainTarget])

  const running = mode === 'playing' || mode === 'recording' || mode === 'past' || mode === 'rewinding'
  const writing = mode === 'waiting' && input === 'text'
  const hint = switchNote
    ? switchNote
    : mode === 'ready'
      ? ''
      : mode === 'paused'
        ? replay
          ? '一時停止中。▶ で続きから'
          : '一時停止中。▶ で続きから。取り出しても、あとで続きから聴ける'
      : writing
        ? micNote || '書いたら「届ける」。書かずに進むなら ▶'
      : mode === 'waiting'
      ? ambient
        ? '● 録音を押して、まわりの音を5秒入れる'
        : '● 録音を押して、答える（10秒まで）　◀◀ 聞きなおす'
      : mode === 'recording'
        ? `${ambient ? 'まわりの音を録音中' : '録音中'}……あと ${Math.ceil(left)} 秒（■ 停止で止まる）`
        : mode === 'cue'
          ? '◀◀ 巻き戻しを押す'
          : mode === 'past'
            ? pastHint
            : mode === 'playing'
              ? ffLock
                ? '早送り固定中……もう一度押すと、解除'
                : fastOn
                  ? '早送り中……そのまま押していると、固定'
                  : charge === 'left'
                    ? 'そのまま押していて……'
                    : '左を長押しで巻き戻し・右で早送り・■ で一時停止'
              : ''

  const nowText = lines.find((l) => l.role === 'now')?.text ?? lines[lines.length - 1]?.text ?? ''
  return (
    <>
    {/* 寄ったときに、大きくなった画面がはみ出してページごと広がらないように、枠で切りとる */}
    <div className="player-frame">
    <section ref={sectionRef} className={`scene player real${cam ? ' zoomed' : ''}`} style={cam ? { transform: cam.t } : undefined}>
      <header className="player-head">
        <span className="head-left">
        <span>ECHO　{index}本目{replay ? '（聴きなおし）' : ''}</span>
        {/* 答え方の切り替え（声／文字）。いつでも押せる（録音中だけは押せない）。聴きなおしでは答えないので出さない */}
        {!replay && (
        <button
          type="button"
          className={`input-toggle ${input}`}
          onClick={toggleInput}
          disabled={mode === 'recording'}
          aria-label={input === 'voice' ? '答え方：声。押すと、文字で答える' : '答え方：文字。押すと、声で答える'}
          title={input === 'voice' ? '押すと、文字で答える' : '押すと、声で答える'}
        >
          <InputIcon kind={input} />
          <span className="input-toggle-label">{input === 'voice' ? '声' : '文字'}</span>
        </button>
        )}
        </span>
        <span className="remain" aria-label={`テープの残り、${Math.floor(remain / 60)}分${remain % 60}秒`}>
          <small aria-hidden="true">残り</small>
          <span className="counter" aria-hidden="true">
            {Math.floor(remain / 60)}:{String(remain % 60).padStart(2, '0')}
          </span>
        </span>
      </header>

      <div className={`deck${armed ? ' insert' : ''}${running ? ' running' : ''}${mode === 'rewinding' ? ' back' : ''}${fastOn ? ' fast' : ''}${progress >= 0.9 ? ' leader' : ''}`}>
        {/* 左のリールのテープが減って、右が増えていく（あと、どのくらいか）。終わり際は、透明なリーダーになる */}
        <div className="window" role="img" aria-label={`テープの残り、およそ${Math.round((1 - progress) * 100)}パーセント`}>
          <span className="reel-wrap">
            <span className="pack" style={{ ['--d' as string]: `${packD(1 - progress)}px`, ['--a' as string]: Math.max(0, Math.min(1, 1 - progress)) }} />
            <span className="reel" />
          </span>
          <span className="tape-bridge" />
          <span className="reel-wrap">
            <span className="pack" style={{ ['--d' as string]: `${packD(progress)}px`, ['--a' as string]: Math.max(0, Math.min(1, progress)) }} />
            <span className="reel" />
          </span>
        </div>
        <p className="deck-label">いつか</p>
        <span className={`rec-lamp${mode === 'recording' ? ' on' : mode === 'waiting' ? ' blink' : ''}`} aria-hidden="true" />
      </div>

      <div
        className="subs"
        aria-live="polite"
        onPointerDown={holdDown}
        onPointerUp={holdUp}
        onPointerLeave={holdUp}
        onPointerCancel={holdUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className={`edge left${charge === 'left' || hold === 'left' ? ' show' : ''}`} aria-hidden="true">
          ◀◀
        </span>
        <span className={`edge right${fastOn && mode === 'playing' ? ' show' : ''}`} aria-hidden="true">
          ▶▶
        </span>
        <Subtitles lines={mode === 'ended' ? [{ id: -1, text: '……カチッ。テープが、終わった。' }] : lines} />
      </div>

      {writing && (
        <form
          className="text-answer"
          onSubmit={(e) => {
            e.preventDefault()
            sendText()
          }}
        >
          <label className="sr-only" htmlFor="answer">
            文字で答える
          </label>
          <textarea
            id="answer"
            value={answer}
            maxLength={TEXT_MAX}
            rows={2}
            placeholder="ここに書く"
            onChange={(e) => setAnswer(e.target.value)}
          />
          <button type="submit" className="note-btn main" disabled={!answer.trim()}>
            届ける
          </button>
        </form>
      )}

      <p className="key-hint" aria-live="polite">
        {hint}
      </p>

      {mode === 'ended' ? (
        <div className="keys">
          <button type="button" className="key wide" onClick={() => (clunk(), onEject(clipsRef.current))}>
            <span className="key-icon">⏏︎</span>
            <span className="key-label">{replay ? 'テープの束にもどる' : 'テープを取り出す'}</span>
          </button>
        </div>
      ) : mode === 'paused' ? (
        <div className="keys" role="group" aria-label="ラジカセのボタン">
          <button type="button" className="key wide" onClick={onEjectMid}>
            <span className="key-icon">⏏︎</span>
            <span className="key-label">{replay ? 'やめて、もどる' : '取り出して、あとで'}</span>
          </button>
          <button type="button" className="key wide ready" onClick={onResume}>
            <span className="key-icon">▶</span>
            <span className="key-label">続きを再生</span>
          </button>
        </div>
      ) : (
        <div className="keys" role="group" aria-label="ラジカセのボタン">
          <button type="button" className={`key${mode === 'cue' ? ' ready' : ''}${charge === 'left' ? ' charge' : ''}${hold === 'left' ? ' down held' : ''}`} onClick={onRewind} disabled={mode !== 'cue' && mode !== 'playing' && mode !== 'waiting' && mode !== 'rewinding'}>
<svg className="sweep" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <circle cx="50" cy="50" r="36" pathLength="100" transform="rotate(-90 50 50)" />
            </svg>
            <span className="key-icon">◀◀</span>
            <span className="key-label">巻き戻し</span>
          </button>
          <button type="button" className={`key${mode === 'waiting' || (mode === 'past' && pastHint) ? ' ready' : ''}`} onClick={onPlay} disabled={!(mode === 'waiting' || (mode === 'past' && pastHint))}>
            <span className="key-icon">▶</span>
            <span className="key-label">{mode === 'waiting' ? '答えずに進む' : '再生'}</span>
          </button>
          <button
            type="button"
            className={`key${fastOn ? ' down' : ''}${charge === 'right' ? ' charge' : ''}${ffLock ? ' held' : ''}`}
            onPointerDown={ffDown}
            onPointerUp={ffUp}
            onPointerLeave={ffUp}
            onPointerCancel={ffUp}
            onContextMenu={(e) => e.preventDefault()}
            disabled={mode !== 'playing' && !ffLock}
          >
<svg className="sweep" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <circle cx="50" cy="50" r="36" pathLength="100" transform="rotate(-90 50 50)" />
            </svg>
            <span className="key-icon">▶▶</span>
            <span className="key-label">早送り</span>
          </button>
          <button type="button" className={`key rec${mode === 'waiting' && !writing ? ' ready' : ''}${mode === 'recording' ? ' down' : ''}`} onClick={() => void onRec()} disabled={mode !== 'waiting' || writing}>
            <span className="key-icon">●</span>
            <span className="key-label">録音</span>
          </button>
          <button type="button" className={`key${mode === 'recording' ? ' ready' : ''}`} onClick={onStop} disabled={mode !== 'recording' && !canPause(mode)} aria-label={mode === 'recording' ? '停止（録音を止める）' : '停止（一時停止）'}>
            <span className="key-icon">■</span>
            <span className="key-label">停止</span>
          </button>
        </div>
      )}
    </section>
    </div>
    {/* 寄っているあいだ：まわりを暗くして、ボタンのところだけ明るく。言葉は、寄った画面の上に字幕で */}
    <div
      className={`focus-dim${cam ? ' on' : ''}`}
      style={cam ? { background: `radial-gradient(circle at ${cam.x}px ${cam.y}px, transparent 0, transparent ${focus === 'rec' ? 70 : 64}px, rgba(5, 5, 8, 0.72) ${focus === 'rec' ? 130 : 118}px)` } : undefined}
      aria-hidden="true"
    />
    {cam && (
      <p key={nowText} className="focus-caption" style={{ top: focus === 'rec' ? '64%' : '56%' }} aria-hidden="true">
        {nowText}
      </p>
    )}
    </>
  )
}

/**
 * 字幕：今の一行は大きく、ひとつ前は小さく薄く、さらに前の一行は上へ流れて消える。
 * 行が入れ替わるたびに、それぞれの行の前の位置から新しい位置まで、なめらかに動かす（FLIP）。
 * 巻き戻すと、同じ動きが逆向きになり、もう聞いたこの先の言葉は、下にぼんやり残る（遡っていることが分かるように）。
 */
function Subtitles({ lines }: { lines: Line[] }) {
  const els = useRef(new Map<number, HTMLElement>())
  // それぞれの行が、前に画面のどこに見えていたか（字幕の枠の上端から）
  const seen = useRef(new Map<number, number>())
  const stack = useRef<HTMLDivElement>(null)
  const nowId = (() => {
    const i = lines.findIndex((l) => l.role === 'now')
    return lines[i >= 0 ? i : lines.length - 1]?.id
  })()
  /**
   * 今の一行が、いつも字幕の枠のまんなかに来るように、行の束を置く（束そのものは動かさず、その場で置きなおす）。
   * 動きは、行ごとにつける：前に見えていた位置から、新しい位置へ（FLIP）。新しく出てきた行は、かならず少し下から浮かぶ。
   * （束ごと動かすと、消える行が長くて次の行が短いとき、束が下へ動いて、新しい行が上から降ってくるように見えてしまう）
   */
  const place = useCallback(() => {
    const st = stack.current
    const box = st?.parentElement
    const now = nowId === undefined ? undefined : els.current.get(nowId)
    if (!st || !box || !now) return null
    const y = Math.round(box.clientHeight / 2 - (now.offsetTop + now.offsetHeight / 2))
    st.style.transform = `translateY(${y}px)`
    return y
  }, [nowId])
  useLayoutEffect(() => {
    const y = place() ?? 0
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const next = new Map<number, number>()
    const ease = 'cubic-bezier(0.22, 0.8, 0.3, 1)'
    els.current.forEach((el, id) => {
      const at = y + el.offsetTop
      next.set(id, at)
      const before = seen.current.get(id)
      if (reduce) return
      if (before === undefined) {
        // 新しく出てきた行は、少し下から浮かんでくる
        const t = el.firstElementChild as HTMLElement | null
        t?.animate(
          [
            { opacity: 0, transform: 'translateY(14px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 900, easing: ease },
        )
        return
      }
      if (before === at) return
      // 前に見えていた位置から、新しい位置へ
      el.animate([{ transform: `translateY(${before - at}px)` }, { transform: 'translateY(0)' }], { duration: 900, easing: ease })
    })
    seen.current = next
  }, [lines, place])
  // 画面の大きさが変わったら、動かさずに置き直す
  useEffect(() => {
    const st = stack.current
    const box = st?.parentElement
    if (!st || !box) return
    const ro = new ResizeObserver(() => {
      const y = place()
      if (y === null) return
      const next = new Map<number, number>()
      els.current.forEach((el, id) => next.set(id, y + el.offsetTop))
      seen.current = next
    })
    ro.observe(box)
    return () => ro.disconnect()
  }, [place])
  return (
    <div className="sub-stack" ref={stack}>
      {lines.map((l, i) => {
        const role = l.role ?? (i === lines.length - 1 ? 'now' : i === lines.length - 2 ? 'prev' : 'gone')
        return (
          <p
            key={l.id}
            ref={(el) => {
              if (el) els.current.set(l.id, el)
              else els.current.delete(l.id)
            }}
            className={`sub ${role}${l.hint ? ' hint' : ''}`}
            aria-hidden={role !== 'now' || undefined}
          >
            <span className="sub-text">{l.text}</span>
          </p>
        )
      })}
    </div>
  )
}

/** 答え方のしるし：声はマイク、文字はペン */
function InputIcon({ kind }: { kind: InputMode }) {
  return kind === 'voice' ? (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l1-4L16 5l3 3L8 19z" />
      <path d="M14 7l3 3" />
    </svg>
  )
}

/** リールに巻かれたテープの直径（空のときは芯だけ・満ちると大きく） */
/** 残り時間の表示で、テープ全体とみなす長さ（秒） */
const TAPE_SEC = 180
const packD = (amount: number) => Math.round(50 + 34 * Math.max(0, Math.min(1, amount)))
