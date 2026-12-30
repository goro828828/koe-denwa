import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Player, type TakenClip } from './Player'
import { Consent, Intro } from './Onboarding'
import { Manual } from './Manual'
import { Wake } from './Wake'
import { FORCE_SKY, FORCE_TIME, Room, timeOfDay } from './Room'
import { Explore } from './explore/Explore'
import { preloadExplore } from './explore/preload'
import { ambientPlan, setAmbientLevel, startAmbient, stopAmbient } from './lib/ambient'
import { fromStored, planTape, SENSE_ORDER, toStored, type Step } from './story'
import { afterTape, newSig, nextHint, nextTopic, type Topic } from './finds'
import { clearAll, loadFinds, markTip, tipSeen, saveFinds, eventFor, fmtDate, labelDate, loadInputMode, loadGuideLeft, loadSuspended, saveSuspended, type Suspended, loadSeenGuide, loadSeenGuideExplore, saveGuideLeft, loadSeenIntro, loadTapes, loadVoice, loadAmbientOn, loadWeatherOn, newId, saveAmbientOn, pickReturn, saveInputMode, saveSeenGuide, saveSeenGuideExplore, saveSeenIntro, saveTapes, saveVoice, saveWeatherOn, takeStartDone, TEST, type Clip, type InputMode, type Tape } from './lib/store'
import { audioCtx, wakeAudio } from './lib/sound'
import { WEATHERS, weatherHere, windyNow } from './lib/weather'

/** 今流しているテープ（台本と、聞き終えたときに残すもの） */
type Session = Omit<Suspended, 'step' | 'clips'>
type Screen = { name: 'consent' } | { name: 'intro'; first: boolean } | { name: 'home' } | { name: 'play'; session: Session; steps: Step[]; start: number; clips: TakenClip[]; first?: boolean } | { name: 'replay'; tape: Tape; steps: Step[]; clips: Clip[] } | { name: 'done'; tape: Tape } | { name: 'tapes'; open?: string } | { name: 'manual' } | { name: 'explore' }

const WAKE_PARAMS = new URLSearchParams(location.search)
const WAKE_TEST = TEST && WAKE_PARAMS.has('wake')

export function App() {
  const [tapes, setTapes] = useState<Tape[]>(loadTapes)
  // はじめて開いたときは、はじめる前に → はじめの話 → そのまま1本目のテープ（ひとりでに回る）→ ラベル → ホーム（案内はせず、テープの束を一度だけ光らせる）
  // 物語を途中で切らずに、アプリの使い方は、1本目を聞き終えてから
  // いちばん最初は、暗い画面で「はじめる前に」（声のこと・保存のこと・答え方）→ ムービー
  const [screen, setScreen] = useState<Screen>(() => {
    // 確認用（?test&done=N）：N本目を聞き終えて、取り出したところから
    const seeded = loadTapes()
    // 確認用（?test&wake）：2回目以降に、ふつうに開いたところ（ロード → ホーム）
    if (WAKE_TEST) {
      takeStartDone()
      return { name: 'home' }
    }
    if (takeStartDone() && seeded.length) return { name: 'done', tape: seeded[seeded.length - 1] }
    return loadSeenIntro() ? { name: 'home' } : loadInputMode() ? { name: 'intro', first: true } : { name: 'consent' }
  })
  // 2回目からは、ホームの前にロード（暗がりの右下で、テープが巻かれていく → ひとりでに目が開いて屋根裏）
  const [wake, setWake] = useState(() => screen.name === 'home')
  // 2回目に開いたときから：ホームが落ち着いたら（ロードが終わって2秒後）、探索するの3Dを裏で読んでおく。
  // はじめて開いた人には、使うかわからない約2.5MBを読ませない
  const returning = useRef(screen.name === 'home')
  useEffect(() => {
    if (!returning.current || wake || screen.name !== 'home') return
    const t = setTimeout(() => preloadExplore(import.meta.env.BASE_URL), 2000)
    return () => clearTimeout(t)
  }, [wake, screen.name])
  // 探索する：いつものロード（テープが巻かれて、目が開く）をはさみ、そのあいだに3Dを読みこむ
  const [exploreWake, setExploreWake] = useState(false)
  const exploreLoad = useRef<{ step: (f: number) => void; done: () => void; ready: Promise<void> } | null>(null)
  const openExplore = () => {
    let done = () => {}
    const ready = new Promise<void>((ok) => (done = ok))
    exploreLoad.current = { step: () => {}, done, ready }
    setExploreWake(true)
    setScreen({ name: 'explore' })
  }
  // 答え方（声／文字）。前からの人（選んだことがない）は、声のまま
  const [input, setInputState] = useState<InputMode>(() => loadInputMode() ?? 'voice')
  const setInput = useCallback((m: InputMode) => {
    saveInputMode(m)
    setInputState(m)
  }, [])
  // ホームの案内：1本目をしまってホームに戻っても、画面はそのまま（暗くしない）。
  // 「テープの束」「探索する」「説明書」をやさしく光らせておき、ふれたときに、そのボタンの説明を出す（スキップもできる）
  const [guide, setGuide] = useState<GuideKey[]>(() => {
    const left = loadGuideLeft()
    if (left) return left as GuideKey[]
    if (!loadSeenGuide()) return ['tapes', 'explore', 'manual']
    if (!loadSeenGuideExplore()) return ['explore']
    return []
  })
  const guideDone = useCallback((keys: GuideKey[] | 'all') => {
    setGuide((g) => {
      const next = keys === 'all' ? [] : g.filter((k) => !keys.includes(k))
      saveSeenGuide()
      saveSeenGuideExplore()
      saveGuideLeft(next)
      return next
    })
  }, [])
  // ホームの案内のカメラ：部屋（背景）とホームの中身を、同じように寄せる
  const [cam, setCamState] = useState<Cam | null>(null)
  const [lastCam, setLastCam] = useState<Cam | null>(null)
  const setCam = useCallback((c: Cam | null) => {
    if (c) setLastCam(c)
    setCamState(c)
  }, [])
  // 天気：ホーム右上のボタンで許可したら、次からは開くたびに自動で調べる（位置は保存しない）
  const [weatherOn, setWeatherOn] = useState(loadWeatherOn)
  const [weather, setWeather] = useState<string | null>(null)
  const [weatherState, setWeatherState] = useState<'idle' | 'busy' | 'fail'>('idle')
  const [windy, setWindy] = useState(false)
  // まわりの音（窓の外の音）：屋根裏にいるあいだ（ホーム・テープの束・説明書・探索）だけ。テープを回すときは止める
  const [ambientOn, setAmbientOn] = useState(loadAmbientOn)
  // テープが最後まで回って止まったら、取り出す前から、まわりの音がゆっくり戻ってくる（カードを書くあいだも、ホームへ戻っても、途切れない）
  const [tapeStopped, setTapeStopped] = useState(false)
  // テープをしまってホームに戻ったところ（ホームの文を「テープをしまった。」に）。次のテープを入れるまで
  const [justSaved, setJustSaved] = useState(false)
  const playing = screen.name === 'play' || screen.name === 'replay'
  const inAttic = screen.name === 'home' || screen.name === 'tapes' || screen.name === 'manual' || screen.name === 'explore' || screen.name === 'done' || (playing && tapeStopped)
  const fadeIn = playing ? 3 : 1.4
  // 途中で取り出したテープ（ホームのボタンが「続きから聴く」になる）
  const [suspended, setSuspended] = useState(loadSuspended)
  const sky = FORCE_SKY ?? (weatherOn ? weather : null)
  useEffect(() => {
    if (!inAttic || !ambientOn) {
      stopAmbient()
      return
    }
    const now = new Date()
    const time = FORCE_TIME ?? timeOfDay(now.getHours())
    startAmbient(ambientPlan(sky, time, now.getMonth() + 1, windy), fadeIn)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inAttic, ambientOn, sky, windy])
  // 取扱説明書を読んでいるあいだは、まわりの音を少し小さく
  useEffect(() => setAmbientLevel(screen.name === 'manual' ? 0.3 : 1), [screen.name])
  // 音は、はじめて画面にふれたときから鳴る（ブラウザの決まりで、ふれる前は鳴らせない）
  useEffect(() => {
    // iPhone は pointerdown では起きないことがあるので、touchend / click でも起こす（鳴りだすまで）
    const evs = ['pointerdown', 'touchend', 'click', 'keydown'] as const
    const wake = () => {
      wakeAudio()
      if (audioCtx(false)?.state === 'running') evs.forEach((e) => window.removeEventListener(e, wake, true))
    }
    evs.forEach((e) => window.addEventListener(e, wake, true))
    // ほかのアプリに切りかえたら、止めておく
    const vis = () => {
      const c = audioCtx(false)
      if (!c) return
      if (document.hidden) void c.suspend()
      else void c.resume()
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      evs.forEach((e) => window.removeEventListener(e, wake, true))
      document.removeEventListener('visibilitychange', vis)
    }
  }, [])
  const toggleAmbient = () => {
    wakeAudio()
    saveAmbientOn(!ambientOn)
    setAmbientOn(!ambientOn)
  }
  // 天気：ふだんは自動で調べる（はじめのムービーが終わってから。位置情報の許可を聞くのは、そのとき一度だけ）。
  // ホーム右上のボタンで止められる。止めているあいだは、位置情報を使わない。
  // 自動で調べて分からなかったとき（許可しなかったなど）は、何も言わない。ボタンを押して分からなかったときだけ知らせる
  const lookWeather = useCallback(async (manual = false) => {
    setWeatherState('busy')
    const w = await weatherHere()
    setWeather(w)
    setWindy(w ? windyNow() : false)
    setWeatherState(w || !manual ? 'idle' : 'fail')
    return w
  }, [])
  // はじめの話と、そこから続く1本目のテープのあいだは、位置情報の許可を聞かない（物語を途中で切らないように）
  const inIntro = screen.name === 'consent' || screen.name === 'intro' || (screen.name === 'play' && !!screen.first)
  const looked = useRef(false)
  useEffect(() => {
    if (!weatherOn || inIntro || looked.current) return
    looked.current = true
    void lookWeather()
  }, [weatherOn, inIntro, lookWeather])
  const toggleWeather = async () => {
    if (weatherOn) {
      saveWeatherOn(false)
      setWeatherOn(false)
      setWeather(null)
      setWeatherState('idle')
      return
    }
    looked.current = true
    saveWeatherOn(true)
    setWeatherOn(true)
    await lookWeather(true)
  }

  const startTape = (first = false, explored?: string[]) => {
    // 途中で取り出したテープがあれば、その続きから
    if (suspended) return resumeTape(suspended)
    const index = tapes.length + 1
    const finds = loadFinds()
    const now = new Date()
    const plan = planTape({
      index,
      now,
      sense: SENSE_ORDER[(index - 1) % SENSE_ORDER.length],
      returning: pickReturn(tapes, now),
      event: eventFor(tapes, now),
      lastAt: tapes[tapes.length - 1]?.at,
      tapes,
      weather: weatherOn && weather ? weather : undefined,
      input,
      explored,
      topic: nextTopic(finds),
      hint: nextHint(finds, index),
    })
    const session: Session = {
      index,
      sense: SENSE_ORDER[(index - 1) % SENSE_ORDER.length],
      event: eventFor(tapes, now),
      weather: weatherOn && weather ? weather : undefined,
      at: now.toISOString(),
      script: toStored(plan.steps),
      card: plan.card,
      cards: plan.cards,
      returningId: plan.returning?.id,
      topic: plan.topic,
      hint: plan.hint,
      talk: plan.talk,
    }
    setTapeStopped(false)
    setJustSaved(false)
    setScreen({ name: 'play', session, steps: plan.steps, start: 0, clips: [], first })
  }
  // 続きから聴く：取り出したときの台本と答えのまま、問いかけのところから
  const resumeTape = (sp: Suspended) => {
    const { step, clips, ...session } = sp
    setTapeStopped(false)
    setJustSaved(false)
    setScreen({
      name: 'play',
      session,
      steps: fromStored(sp.script, tapes),
      start: step,
      clips: clips.map((c) => ({ kind: c.kind, label: c.prompt, sec: c.sec, text: c.text, ambient: c.ambient, step: c.step ?? 0, savedId: c.text ? undefined : c.id })),
    })
  }
  // 取り出した答えを、テープに残す形にする（声は IndexedDB へ）
  const keepClips = async (taken: TakenClip[]) => {
    const clips: Clip[] = []
    for (const c of taken) {
      const base = { kind: c.kind, prompt: c.label, step: c.step }
      if (c.savedId) clips.push({ id: c.savedId, ...base, sec: c.sec, ...(c.ambient ? { ambient: true } : {}) })
      else if (c.text) clips.push({ id: newId(), ...base, sec: 0, text: c.text })
      else if (c.blob) {
        const id = newId()
        if (await saveVoice(id, c.blob)) clips.push({ id, ...base, sec: c.sec, ...(c.ambient ? { ambient: true } : {}) })
      }
    }
    return clips
  }
  // 途中で取り出す：答えと、どこまで流したかを残して、ホームへ
  const onSuspend = async (taken: TakenClip[], step: number) => {
    if (screen.name !== 'play') return
    const sp: Suspended = { ...screen.session, step, clips: await keepClips(taken) }
    saveSuspended(sp)
    setSuspended(sp)
    setTapeStopped(false)
    setScreen({ name: 'home' })
  }
  // もう一度、聴く：そのときの台本と答えで流す（何も上書きしない）
  const replayTape = (t: Tape) => {
    let steps: Step[]
    let clips = t.clips
    if (t.script) steps = fromStored(t.script, tapes)
    else {
      // 前の版のテープ：そのときの日時・天気・それまでのテープから、台本を組みなおす（答えは、問いの種類の順に当てる）
      const before = tapes.slice(0, Math.max(0, tapes.findIndex((x) => x.id === t.id)))
      steps = planTape({ index: t.index, now: new Date(t.at), sense: t.sense, tapes: before, lastAt: before.at(-1)?.at, weather: t.weather, event: t.event, input: t.clips.some((c) => c.text) ? 'text' : 'voice' }).steps
      const used = new Set<number>()
      clips = t.clips.map((c) => {
        if (c.step !== undefined) return c
        const si = steps.findIndex((st, i) => st.kind === 'listen' && st.clip === c.kind && !used.has(i))
        if (si >= 0) used.add(si)
        return { ...c, step: si }
      })
    }
    setTapeStopped(false)
    setScreen({ name: 'replay', tape: t, steps, clips })
  }

  const onEnd = useCallback(
    async (taken: TakenClip[]) => {
      if (screen.name !== 'play') return
      const { session } = screen
      const clips = await keepClips(taken)
      const now = new Date().toISOString()
      const tape: Tape = {
        id: newId(),
        at: now,
        index: session.index,
        sense: session.sense,
        clips,
        event: session.event,
        weather: session.weather,
        // 残す言葉：声で答えてくれた日・何も答えなかった日は、そのための言葉に（ないときは、台本の言葉）
        line: (clips.some((k) => !k.text && !k.ambient) && session.cards?.voice) || (clips.length === 0 && session.cards?.quiet) || session.card,
        ...(session.talk ? { talk: session.talk } : {}),
        script: session.script,
      }
      const next = [...tapes.map((t) => (t.id === session.returningId ? { ...t, returnedAt: now } : t)), tape]
      setTapes(next)
      saveTapes(next)
      saveSuspended(null)
      setSuspended(null)
      if (session.topic || session.hint) saveFinds(afterTape(loadFinds(), session.topic as Topic | undefined, session.hint as Topic | undefined))
      setScreen({ name: 'done', tape })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screen, tapes],
  )

  return (
    <main className={`app${TEST ? ' has-badge' : ''}`}>
      {wake && <Wake onDone={() => setWake(false)} />}
      {exploreWake && (
        <Wake
          onDone={() => setExploreWake(false)}
          load={(onStep) => {
            const l = exploreLoad.current
            if (!l) return Promise.resolve()
            l.step = onStep
            return l.ready
          }}
        />
      )}
      {TEST && <p className="test-badge">確認用（記録は別の場所に保存し、開くたびに空になります）　版 {__BUILD__}</p>}
      {/* 屋根裏部屋（はじめの話のあいだは出さない）。テープの再生中やラベルを書くときは、字が読めるように暗くする */}
      {screen.name === 'consent' && (
        <Consent
          onDone={(m) => {
            setInput(m)
            setScreen({ name: 'intro', first: true })
          }}
        />
      )}
      {screen.name !== 'intro' && screen.name !== 'consent' && (
        <div className="cam-layer" style={screen.name === 'home' && lastCam ? camStyle(lastCam, 0, 0, !!cam) : undefined}>
          <Room weather={weatherOn ? weather : null} dim={screen.name === 'home' ? 0 : playing ? 0.62 : 0.78} push={screen.name === 'play' && screen.first ? 1 : 0} />
        </div>
      )}
      {screen.name === 'intro' && (
        <Intro
          weather={weatherOn ? weather : null}
          first={screen.first}
          onDone={() => {
            if (screen.first) {
              saveSeenIntro()
              startTape(true)
            } else setScreen({ name: 'tapes' })
          }}
        />
      )}
      {screen.name === 'home' && (
        <Home
          count={tapes.length}
          resume={!!suspended}
          exploreNew={newSig(loadFinds())}
          justSaved={justSaved}
          onPlay={() => startTape()}
          onTapes={() => setScreen({ name: 'tapes' })}
          weatherOn={weatherOn}
          weather={weather}
          weatherState={weatherState}
          onWeather={() => void toggleWeather()}
          ambientOn={ambientOn}
          onAmbient={toggleAmbient}
          onManual={() => setScreen({ name: 'manual' })}
          onExplore={openExplore}
          glow={tapes.length > 0 ? guide : []}
          onGlowDone={guideDone}
          cam={cam}
          lastCam={lastCam}
          onCam={setCam}
        />
      )}
      {screen.name === 'play' && (
        <Player
          key={`play-${screen.session.at}-${screen.start}`}
          steps={screen.steps}
          index={screen.session.index}
          start={screen.start}
          initialClips={screen.clips}
          onEject={onEnd}
          onSuspend={(c, st) => void onSuspend(c, st)}
          armed={screen.first}
          input={input}
          onInput={setInput}
          onStopped={() => setTapeStopped(true)}
        />
      )}
      {screen.name === 'replay' && (
        <Player
          key={`replay-${screen.tape.id}`}
          steps={screen.steps}
          index={screen.tape.index}
          replay={screen.clips}
          onEject={() => setScreen({ name: 'tapes', open: screen.tape.id })}
          // 聴きなおしは、そのときの答え方の言い回しで流す（今の設定は変えない）
          input={screen.clips.some((c) => c.text) ? 'text' : 'voice'}
          onInput={() => {}}
          onStopped={() => setTapeStopped(true)}
        />
      )}
      {screen.name === 'done' && (
        <Done
          tape={screen.tape}
          weatherOn={weatherOn}
          onSave={(label) => {
            const next = tapes.map((t) => (t.id === screen.tape.id ? { ...t, ...label } : t))
            setTapes(next)
            saveTapes(next)
            setJustSaved(true)
            setScreen({ name: 'home' })
          }}
        />
      )}
      {screen.name === 'manual' && <Manual onBack={() => setScreen({ name: 'home' })} />}
      {screen.name === 'explore' && (
        <Explore
          time={FORCE_TIME ?? timeOfDay(new Date().getHours())}
          sky={sky}
          onProgress={(p) => exploreLoad.current?.step(p)}
          onReady={() => exploreLoad.current?.done()}
          onBack={() => setScreen({ name: 'home' })}
          onTape={(touched) => startTape(false, touched)}
        />
      )}
      {screen.name === 'tapes' && (
        <Tapes
          tapes={tapes}
          initial={screen.open}
          onBack={() => setScreen({ name: 'home' })}
          onIntro={() => setScreen({ name: 'intro', first: false })}
          onReplay={replayTape}
          onClear={() => {
            clearAll()
            setTapes([])
            setSuspended(null)
          }}
        />
      )}
    </main>
  )
}

interface HomeProps {
  ambientOn: boolean
  onAmbient: () => void
  onManual: () => void
  onExplore: () => void
  /** やさしく光らせて、ふれたときに説明するボタン */
  glow: GuideKey[]
  onGlowDone: (keys: GuideKey[] | 'all') => void
  cam: Cam | null
  lastCam: Cam | null
  onCam: (c: Cam | null) => void
  count: number
  onPlay: () => void
  /** テープをしまって戻ってきたところ */
  justSaved: boolean
  /** 途中で取り出したテープがある */
  resume: boolean
  /** 屋根裏に、新しく見つけられる物があるとき、その中身の目印（ないときは空） */
  exploreNew: string
  onTapes: () => void
  weatherOn: boolean
  weather: string | null
  weatherState: 'idle' | 'busy' | 'fail'
  onWeather: () => void
}

/**
 * ロゴの歯車：ホームの何もないところ（ボタンでないところ）にふれると、風車のように勢いよく回り、だんだんゆっくりになって止まる。
 * 続けてふれると、勢いが足される（速さには上限）。案内が出ているあいだと、動きを減らす設定の端末では回さない。
 */
function useGearSpin(refs: React.RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let angle = 0
    let vel = 0 // 度／秒
    let raf = 0
    let last = 0
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      angle = (angle + vel * dt) % 360
      vel *= Math.exp(-dt * 1.1) // 空気の抵抗のように、少しずつ弱まる
      if (vel < 12) vel = 0
      for (const r of refs) if (r.current) r.current.style.transform = `rotate(${angle}deg)`
      raf = vel ? requestAnimationFrame(frame) : 0
    }
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null
      if (!el || el.closest('button, a, input, textarea, [role="dialog"]') || document.querySelector('.guide')) return
      vel = Math.min(2600, vel + 1100)
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      cancelAnimationFrame(raf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/** ホームのボタンに添える、小さな線画（文字と同じ色。屋根裏の雰囲気を崩さないよう控えめに） */
function IconLantern() {
  // 探索：虫めがね
  return (
    <svg className="btn-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" strokeWidth="2.2" />
      <path d="M7.8 8.6a3.2 3.2 0 0 1 2.4-1.6" opacity="0.6" />
    </svg>
  )
}
function IconTapes() {
  // テープの束：重ねたカセット
  return (
    <svg className="btn-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="9" width="18" height="11" rx="1.5" />
      <circle cx="8.5" cy="14" r="1.6" />
      <circle cx="15.5" cy="14" r="1.6" />
      <path d="M10.1 14h3.8" />
      <path d="M5 6.5h14M7 4h10" opacity="0.7" />
    </svg>
  )
}

function Home({ count, justSaved, resume, exploreNew, onPlay, onTapes, onExplore, weatherOn, weather, weatherState, onWeather, onManual, glow, onGlowDone, cam, lastCam, onCam, ambientOn, onAmbient }: HomeProps) {
  const sectionRef = useRef<HTMLElement>(null)
  const shelfRef = useRef<HTMLButtonElement>(null)
  const exploreRef = useRef<HTMLButtonElement>(null)
  const manualRef = useRef<HTMLButtonElement>(null)
  const gearC = useRef<HTMLSpanElement>(null)
  const gearO = useRef<HTMLSpanElement>(null)
  useGearSpin([gearC, gearO])
  // 案内：1本目をしまってホームに戻ったら、会話の余韻のまま少し間をおいてから、ひとりでに案内をはじめる
  // （テープの束 → 探索する → 説明書の順。屋根裏に気づいてもらえるよう、ふれるのを待たない）。
  // 案内を見ないうちにホームを離れたときは、次にホームを開いたときに、残りを案内する
  const [glowOn] = useState(false)
  const [tour, setTour] = useState<GuideKey[] | null>(null)
  useEffect(() => {
    if (!glow.length) return
    // 1本目のあとに寄って案内するのは、屋根裏（探索する）だけ。テープの束は開いたときに、説明書は案内しない（知りたい人が開く）
    const t = window.setTimeout(() => {
      if (glow.includes('explore')) setTour(['explore'])
      else onGlowDone(glow)
    }, 2600)
    return () => window.clearTimeout(t)
  }, [glow.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const [tip, setTip] = useState<GuideKey | null>(null)
  const refs = { tapes: shelfRef, explore: exploreRef, manual: manualRef }
  const glows = (k: GuideKey) => glowOn && glow.includes(k) && tip !== k
  // 光っているボタンにふれたら、今までどおりの案内（カメラが寄って、そこだけ明るく、字幕）。案内のあとは、もう光らない
  const tap = (k: GuideKey, go: () => void) => () => (glows(k) ? setTip(k) : go())
  const weatherLabel =
    weatherState === 'busy'
      ? '天気を調べています'
      : !weatherOn
        ? '天気を入れていません（押すと、また位置情報から天気を入れる）'
        : weather
          ? `天気：${weather}（押すと、位置情報を使うのをやめる）`
          : '天気を入れる設定（押すと、位置情報を使うのをやめる）'
  return (
    <section ref={sectionRef} className={`scene home cam-layer${cam ? ' zoomed' : ''}`} style={lastCam ? camStyle(lastCam, lastCam.secL, lastCam.secT, !!cam) : undefined}>
      <div className="corner left">
        <button type="button" ref={manualRef} className={`corner-btn${glows('manual') ? ' glow' : ''}`} onClick={tap('manual', onManual)} aria-label="ラジカセの取扱説明書" title="取扱説明書">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 4h10l4 4v12H5z" />
            <path d="M15 4v4h4M8 12h8M8 15.5h8M8 9h4" />
          </svg>
        </button>
      </div>
      <div className="corner">
        <button
          type="button"
          className={`corner-btn${ambientOn ? ' on' : ''}`}
          onClick={onAmbient}
          aria-label={ambientOn ? 'まわりの音：鳴らしています（押すと、消す）' : 'まわりの音：消しています（押すと、鳴らす）'}
          title={ambientOn ? 'まわりの音を消す' : 'まわりの音を鳴らす'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
            {ambientOn ? <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.5 7.5 0 0 1 0 10.4" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
          </svg>
        </button>
        <button type="button" className={`corner-btn${weatherOn ? ' on' : ''}`} data-tour="weather" onClick={onWeather} disabled={weatherState === 'busy'} aria-label={weatherLabel} title={weatherLabel}>
          <WeatherIcon kind={weatherOn ? weather : null} busy={weatherState === 'busy'} off={!weatherOn} />
        </button>
      </div>
      {weatherState === 'fail' && <p className="corner-note">天気が分かりませんでした。位置情報の許可を確かめてください。</p>}
      <div className="home-text">
        <h1 className="title">
          {/* ロゴ：CとOの中の歯車（カセットのリールの歯）は別の絵にして、ときどき回す */}
          <span className="title-logo">
            <img className="title-logo-base" src="./logo/echo-base.png" alt="ECHO" width={967} height={275} />
            <span ref={gearC} className="title-gear c">
              <img src="./logo/gear-c.png" alt="" aria-hidden="true" width={112} height={112} />
            </span>
            <span ref={gearO} className="title-gear o">
              <img src="./logo/gear-o.png" alt="" aria-hidden="true" width={112} height={112} />
            </span>
          </span>
        </h1>
        <p className="lead">
          {count === 0 && !resume ? (
            <>
              机の上に、古いラジカセが一台。
              <br />
              拾ったテープを、入れてみる。
            </>
          ) : justSaved ? (
            // 屋根裏からは離れていないので、会話を終えて、何気ない日常に戻ってくる言葉に
            <>
              テープをしまった。
              <br />
              窓の外は、さっきと変わらない。
            </>
          ) : (
            <>
              気がつくと、また屋根裏にいた。
              <br />
              机の上には、あのラジカセ。
            </>
          )}
        </p>
      </div>
      <div className="home-space" />
      <div className="home-actions">
        <button type="button" className="btn primary" data-tour="play" onClick={onPlay}>
          {resume ? '▶　続きから聴く' : count === 0 ? '▶　再生する' : '▶　次のテープを聴く'}
        </button>
        {/* 探索とテープの束は、同じ強さのボタンで左右に並べる */}
        <div className="home-row">
          <button
            type="button"
            ref={exploreRef}
            className={`btn explore${glows('explore') ? ' glow' : ''}`}
            onClick={tap('explore', onExplore)}
            aria-label={exploreNew ? '探索する（新しいものがありそう）' : undefined}
          >
            {/* 屋根裏に、新しく見つけられる物があるとき、小さな灯りがゆっくり明滅する（開けて見つけたら消える） */}
            {exploreNew && <span className="new-mark" aria-hidden="true" />}
            <IconLantern />
            探索する
          </button>
          <button type="button" ref={shelfRef} className={`btn explore${glows('tapes') ? ' glow' : ''}`} data-tour="tapes" onClick={tap('tapes', onTapes)} disabled={count === 0}>
            <IconTapes />
            テープの束<span className="btn-count">{count === 0 ? 'まだなし' : `${count}本`}</span>
          </button>
        </div>
      </div>
      {tour && tour.length > 0 && (
        <Guide
          targets={tour.map((k) => refs[k])}
          steps={tour.map((k) => GUIDE_STEPS[k])}
          sectionRef={sectionRef}
          onCam={onCam}
          onEnd={() => {
            onGlowDone(glow)
            setTour(null)
            onCam(null)
          }}
        />
      )}
      {tip && (
        <Guide
          targets={[refs[tip]]}
          steps={[GUIDE_STEPS[tip]]}
          sectionRef={sectionRef}
          onCam={onCam}
          onEnd={() => {
            onGlowDone([tip])
            setTip(null)
            onCam(null)
          }}
        />
      )}
    </section>
  )
}

/** 天気の印（入れない設定のときは、線だけの雲） */
function WeatherIcon({ kind, busy, off }: { kind: string | null; busy: boolean; off?: boolean }) {
  // 止めているときは、雲に斜めの線
  if (off && !busy)
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="off">
        <path d="M7 18h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 18Z" />
        <path d="M4 4l16 16" className="slash" />
      </svg>
    )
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

/** カセットのラベル（インデックスカード）。日付・時間帯・天気・自分のひとこと・未来の自分の一行 */
/**
 * 取り出したテープ：写真のカセット（ラベルには手書きの日付）と、ケースのインデックスカード。
 * カードの1段目は番号・曜日・時間・天気、そのあとに未来の自分が書いた一行と、自分で書いたひとこと。
 */
function Label({ tape, weather, note }: { tape: Tape; weather?: string; note?: string }) {
  const d = labelDate(tape.at)
  const w = weather ?? tape.weather
  const n = note ?? tape.note
  const wd = d.day.match(/（(.)）/)?.[1]
  return (
    <div className="label">
      <div className="real cassette-still">
        <div className="deck">
          <div className="window" aria-hidden="true">
            <span className="reel-wrap">
              <span className="pack" style={{ ['--a' as string]: 0 }} />
              <span className="reel" />
            </span>
            <span className="reel-wrap">
              <span className="pack" style={{ ['--a' as string]: 1 }} />
              <span className="reel" />
            </span>
          </div>
          <p className="deck-label dated">
            <HandDate iso={tape.at} />
          </p>
        </div>
      </div>
      <div className="index-card">
        <p className="card-head">
          <span className="card-no">No.{tape.index}</span>
          <span className="card-meta">
            {wd}曜・{d.time}
            {w ? `・${w}` : ''}
          </span>
        </p>
        {tape.line && <p className="card-line">{tape.line}</p>}
        <p className={`card-note${n ? '' : ' empty'}`}>{n || '　'}</p>
      </div>
    </div>
  )
}

/** 手書きの数字で書いた日付（例：2026.12.2）。1文字ずつ、少しずつ傾きと高さがずれる */
const JITTER = [
  [-4, -1, 1.02],
  [3, 1, 0.97],
  [-2, 0, 1],
  [5, -2, 1.04],
  [-6, 1, 0.98],
  [2, 2, 1.03],
  [-3, -1, 0.96],
  [4, 1, 1.01],
  [-5, 0, 1.05],
  [1, -2, 0.99],
]
function HandDate({ iso }: { iso: string }) {
  const t = new Date(iso)
  const text = `${t.getFullYear()}.${t.getMonth() + 1}.${t.getDate()}`
  return (
    <span className="hand-date" aria-label={`${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日`}>
      {[...text].map((ch, i) => {
        const [r, y, sc] = JITTER[(i * 7 + t.getDate()) % JITTER.length]
        return (
          <img
            key={i}
            src={`./hand/${ch === '.' ? 'dot' : ch}.png`}
            alt=""
            className={ch === '.' ? 'dot' : undefined}
            style={{ transform: `translateY(${y}px) rotate(${r}deg) scale(${sc})` }}
          />
        )
      })}
    </span>
  )
}

/** テープ1本：ラベルと、その日に録った声 */
function TapeView({ tape, onReplay }: { tape: Tape; onReplay: () => void }) {
  return (
    <div className="tape">
      <Label tape={tape} />
      {/* そのときの未来の自分の言葉と、自分が残した声や文字を、もう一度流す（記録は変えない） */}
      <button type="button" className="btn primary replay-btn" onClick={onReplay}>
        ▶　もう一度、聴く
      </button>
      {tape.returnedAt && <p className="tape-sub">{fmtDate(tape.returnedAt)} に、巻き戻して聞いた</p>}
      {tape.clips.length === 0 ? (
        <p className="tape-empty">この日は、聴くだけの日だった。</p>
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

/**
 * 開いたテープを、左右にめくる（手に持ったカセットを1本ずつ見ていくように）。
 * 左へはらうと、ひとつ前のテープ（束の下のほう）へ。右へはらうと、ひとつ後のテープへ。
 * 縦のスクロールはそのまま。声の再生バーの上では、めくらない
 */
function TapeFlip({ tapes, id, onPick, onReplay }: { tapes: Tape[]; id: string; onPick: (id: string) => void; onReplay: (t: Tape) => void }) {
  const i = tapes.findIndex((t) => t.id === id)
  const tape = tapes[i]
  const older = tapes[i + 1]
  const newer = tapes[i - 1]
  const [dx, setDx] = useState(0)
  // in：めくったあと、反対側から入ってくる
  const [phase, setPhase] = useState<'idle' | 'drag' | 'out' | 'in'>('idle')
  const drag = useRef<{ x: number; y: number; t: number; on: boolean | null; pid: number } | null>(null)
  const go = useCallback(
    (dir: 1 | -1) => {
      const next = dir === 1 ? older : newer
      if (!next || phase === 'out') return
      const w = window.innerWidth
      setPhase('out')
      setDx(-dir * w)
      window.setTimeout(() => {
        onPick(next.id)
        setPhase('in')
        setDx(dir * w * 0.6)
        window.scrollTo({ top: 0 })
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            setPhase('idle')
            setDx(0)
          }),
        )
      }, 220)
    },
    [older, newer, onPick, phase],
  )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go])
  const down = (e: React.PointerEvent) => {
    if (phase === 'out' || (e.target as HTMLElement).closest('audio, button, input, textarea')) return
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), on: null, pid: e.pointerId }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.pid !== e.pointerId) return
    const mx = e.clientX - d.x
    const my = e.clientY - d.y
    if (d.on === null) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return
      d.on = Math.abs(mx) > Math.abs(my) * 1.2
      if (!d.on) return
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      setPhase('drag')
    }
    if (!d.on) return
    // 端のテープは、少しだけ動いて戻る
    const edge = (mx < 0 && !older) || (mx > 0 && !newer)
    setDx(edge ? mx * 0.25 : mx)
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || !d.on) return
    const mx = e.clientX - d.x
    const fast = Math.abs(mx) / Math.max(1, performance.now() - d.t) > 0.5
    if ((Math.abs(mx) > 70 || (fast && Math.abs(mx) > 24)) && (mx < 0 ? older : newer)) go(mx < 0 ? 1 : -1)
    else {
      setPhase('idle')
      setDx(0)
    }
  }
  if (!tape) return null
  return (
    <div className="flip">
      <div
        className={`flip-card ${phase}`}
        style={{ transform: `translateX(${dx}px) rotate(${dx / 90}deg)`, opacity: phase === 'out' || phase === 'in' ? 0.2 : 1 }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <TapeView key={tape.id} tape={tape} onReplay={() => onReplay(tape)} />
      </div>
      {tapes.length > 1 && (
        <nav className="flip-nav" aria-label="ほかのテープ">
          <button type="button" className="flip-btn" onClick={() => go(-1)} disabled={!newer} aria-label="ひとつ後のテープ" title="ひとつ後のテープ">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <span className="flip-pos">
            {i + 1} / {tapes.length}
          </span>
          <button type="button" className="flip-btn" onClick={() => go(1)} disabled={!older} aria-label="ひとつ前のテープ" title="ひとつ前のテープ">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </nav>
      )}
    </div>
  )
}

function ClipRow({ clip }: { clip: Clip }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (clip.text) return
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
      {clip.text ? <p className="clip-text">{clip.text}</p> : url ? <audio src={url} controls /> : <p className="tape-empty">読みこんでいます…</p>}
    </li>
  )
}

/** テープを取り出して、ラベルを書く（天気とひとことは、書かなくてもいい） */
function Done({ tape, weatherOn, onSave }: { tape: Tape; weatherOn: boolean; onSave: (label: { weather?: string; note?: string }) => void }) {
  const [weather, setWeather] = useState<string | undefined>(tape.weather)
  const [note, setNote] = useState('')
  // 今日の天気は、自動で書く（分かっていればそのまま、分からなければ現在地の天気を調べる。違っていたら選びなおせる）
  // （天気を止めているときは、位置情報を使わない。自分で選ぶだけ）
  const [finding, setFinding] = useState<'idle' | 'busy' | 'auto' | 'fail'>(tape.weather ? 'auto' : weatherOn ? 'busy' : 'idle')
  const touched = useRef(false)
  const lookup = useCallback(async () => {
    setFinding('busy')
    const w = await weatherHere()
    if (w) {
      if (!touched.current) setWeather(w)
      setFinding('auto')
    } else setFinding('fail')
  }, [])
  useEffect(() => {
    if (!tape.weather && weatherOn) void lookup()
  }, [tape.weather, weatherOn, lookup])
  const pick = (w: string) => {
    touched.current = true
    setWeather(weather === w ? undefined : w)
  }
  return (
    <section className="scene done">
      <p className="done-lead">
        ラベルに、今日の日付。
        <br />
        カードには、見覚えのある字で一行だけ。
      </p>
      <Label tape={tape} weather={weather} note={note.trim()} />
      <div className="label-form">
        <p className="field-title">
          今日の天気（任意）
          <span className="field-note" aria-live="polite">
            {finding === 'busy' ? '　調べています…' : ''}
          </span>
        </p>
        <div className="chips" role="group" aria-label="今日の天気">
          {WEATHERS.map((w) => (
            <button key={w} type="button" className={`chip${weather === w ? ' on' : ''}`} aria-pressed={weather === w} onClick={() => pick(w)}>
              {w}
            </button>
          ))}
          {finding === 'fail' && (
            <button type="button" className="text-btn light small" onClick={() => void lookup()}>
              調べなおす
            </button>
          )}
        </div>
        <label className="field-title" htmlFor="note">
          カードに、ひとこと（書かなくてもいい）
        </label>
        <input id="note" className="note-input" value={note} maxLength={20} onChange={(e) => setNote(e.target.value)} placeholder="例：バイト帰り、雨の音" autoComplete="off" />
        <p className="fine right">{[...note].length}/20</p>
      </div>
      <button type="button" className="btn primary" onClick={() => onSave({ weather, note: note.trim() || undefined })}>
        ケースに入れて、しまう
      </button>
    </section>
  )
}

/** テープの束：カセットの背（日付とひとこと）が並ぶ棚 */
function Tapes({ tapes, initial, onBack, onIntro, onReplay, onClear }: { tapes: Tape[]; initial?: string; onBack: () => void; onIntro: () => void; onReplay: (t: Tape) => void; onClear: () => void }) {
  const sorted = useMemo(() => [...tapes].reverse(), [tapes])
  const [open, setOpen] = useState<string | undefined>(initial)
  const current = sorted.find((t) => t.id === open)
  // はじめて束を開いたときだけ、一行の案内（背にふれて、テープを開いたら、もう出さない）
  const [tapesTip] = useState(() => !tipSeen('tapes'))
  useEffect(() => {
    if (open) markTip('tapes')
  }, [open])
  return (
    <section className="scene tapes">
      <header className="cards-head">
        <button type="button" className="back-btn" onClick={current ? () => setOpen(undefined) : onBack} aria-label="もどる" title="もどる">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h2>テープの束</h2>
        {/* はじめのムービーを、もう一度（テープを拾った日のこと） */}
        {!current ? (
          <button type="button" className="intro-again" onClick={onIntro} aria-label="はじめの話を見る">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 9h18M3 15h18M7 5v4M12 5v4M17 5v4M7 15v4M12 15v4M17 15v4" />
            </svg>
            <span className="intro-again-label">はじめの話</span>
          </button>
        ) : (
          <span />
        )}
      </header>
      {current ? (
        <TapeFlip tapes={sorted} id={current.id} onPick={setOpen} onReplay={onReplay} />
      ) : (
        <>
          {tapesTip && <p className="tapes-tip">背にふれると、その日のテープを聞き返せる</p>}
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
                      {clipCount(t)}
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

/** テープの束の一覧に出す、残したものの数（声・文字） */
function clipCount(t: Tape) {
  const v = t.clips.filter((c) => !c.text).length
  const w = t.clips.length - v
  if (!v && !w) return '聴くだけ'
  return [v && `声 ${v}`, w && `文字 ${w}`].filter(Boolean).join('・')
}

/**
 * ホームの案内のカメラ。画面上の点 (X, Y) が、(cx, cy) に来るように s 倍に寄る。
 * 部屋（背景）とホームの中身に、同じ寄りをかける（secL・secT は、寄る前のホームの左上）
 */
interface Cam {
  X: number
  Y: number
  s: number
  cx: number
  cy: number
  secL: number
  secT: number
}
function camStyle(c: Cam, offL: number, offT: number, on: boolean): React.CSSProperties {
  return {
    transformOrigin: `${c.X - offL}px ${c.Y - offT}px`,
    transform: on ? `translate(${c.cx - c.X}px, ${c.cy - c.Y}px) scale(${c.s})` : 'translate(0px, 0px) scale(1)',
  }
}

/**
 * ホームの案内：ホームに戻ってすぐは画面を暗くせず、案内するボタンをやさしく光らせておく。
 * 光っているボタンにふれると、そのボタンについて、今までどおりの案内（↓）をする。
 * 案内：会話中の説明と同じように、カメラがボタンへ寄っていき、まわりが暗くなって、そこだけ明るく。
 * 言葉は、寄った画面の上に字幕で（タップで次へ。最後のタップで閉じて、引いて戻る）。
 * 1本目の余韻を切らないように、ホームが出てから少し待ってから寄りはじめる
 */
type GuideStep = { caption: string[]; scale: number; at: number }
const GUIDE_STEPS: Record<'tapes' | 'explore' | 'manual', GuideStep> = {
  tapes: { caption: ['聞き終えたテープは、ここに束ねてある。', '聞き返したくなったら、開いてみて。'], scale: 1.8, at: 0.4 },
  explore: { caption: ['この屋根裏には、まだ眠っている物がある。', '見つけた物の話も、テープの向こうでしてくれるかも。'], scale: 1.8, at: 0.4 },
  manual: { caption: ['ラジカセの使い方は、この説明書に。', '……知りたくなったら、開いてみて。'], scale: 2.4, at: 0.36 },
}
export type GuideKey = keyof typeof GUIDE_STEPS
function Guide({
  targets,
  steps,
  sectionRef,
  onCam,
  onEnd,
}: {
  targets: React.RefObject<HTMLElement | null>[]
  steps: GuideStep[]
  sectionRef: React.RefObject<HTMLElement | null>
  onCam: (c: Cam | null) => void
  onEnd: () => void
}) {
  // 流れ：カメラが寄りはじめると、部屋が少しずつ暗くなる → 寄りきると、ボタンのところだけ明るくひらく → 字幕が浮かぶ。
  // 次へ：字幕が消える → 暗さがほどけながら、カメラが引いてホーム全体を映す → 少し間をおいて、次のボタンへ寄りなおす → ひらく → 字幕。
  // 閉じる：字幕が消える → 明るいところが閉じながら、カメラが引いて、暗さがほどけていく
  const [step, setStep] = useState(-1)
  const [capOn, setCapOn] = useState(false)
  // 暗さ：none（なし）／half（カメラが動いているあいだ。薄暗いだけ）／full（ボタンのところだけ明るい）
  const [dim, setDim] = useState<'none' | 'half' | 'full'>('none')
  const busy = useRef(true)
  const timers = useRef<number[]>([])
  const later = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms))
  useEffect(() => {
    // ふれたらすぐ、寄りはじめる
    later(150, () => setStep(0))
    return () => timers.current.forEach((t) => window.clearTimeout(t))
  }, [])
  // 寄る前の位置（はじめに一度だけ測る）
  const base = useRef<{ sec: DOMRect; rects: DOMRect[] } | null>(null)
  const [spot, setSpot] = useState<{ x: number; y: number; rx: number; ry: number; inner: number; cap: React.CSSProperties } | null>(null)
  useLayoutEffect(() => {
    if (step < 0) return
    if (!base.current) {
      const sec = sectionRef.current?.getBoundingClientRect()
      const rects = targets.map((r) => r.current?.getBoundingClientRect())
      if (!sec || rects.some((r) => !r)) {
        onEnd()
        return
      }
      base.current = { sec, rects: rects as DOMRect[] }
    }
    const r = base.current.rects[step]
    const g = steps[step]
    const W = window.innerWidth
    const H = window.innerHeight
    const X = r.left + r.width / 2
    const Y = r.top + r.height / 2
    // 寄っても、部屋の外（画面の端の向こう）が見えないように、寄せる先を画面の中におさめる
    const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
    const cx = clamp(W / 2, W - g.scale * (W - X), g.scale * X)
    const cy = clamp(H * g.at, H - g.scale * (H - Y), g.scale * Y)
    onCam({ X, Y, s: g.scale, cx, cy, secL: base.current.sec.left, secT: base.current.sec.top })
    // 明るいところ：ボタンより少し大きめの楕円。縁から外へ、約70pxかけて暗くなる
    const rx = (r.width * g.scale) / 2 + 80
    const ry = (r.height * g.scale) / 2 + 62
    const inner = Math.max(0, 1 - 70 / Math.min(rx, ry))
    // 字幕は、明るいところの下に。下に余白がなければ（画面の下のほうのボタン）、画面の中ほど（暗いところ）に出す
    const cap: React.CSSProperties = cy + ry + 130 < H ? { top: cy + ry - 10 } : { top: H * 0.3 }
    // 横長の画面（パソコン）では、字幕を明るいところの真下に寄せる（画面のまんなかに離れて出ないように）
    if (W > 600) {
      const half = 240
      const left = clamp(cx - half, 20, W - 20 - half * 2)
      Object.assign(cap, { left, right: 'auto', width: half * 2 })
    }
    setSpot({ x: cx, y: cy, rx, ry, inner, cap })
    // 動いているあいだは薄暗く。寄りきるころに、明るいところがひらいて、そのあと字幕
    later(step === 0 ? 300 : 0, () => setDim('half'))
    later(1350, () => setDim('full'))
    later(2100, () => {
      setCapOn(true)
      busy.current = false
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])
  if (step < 0 || !spot) return null
  const g = steps[step]
  const next = () => {
    if (busy.current) return
    busy.current = true
    setCapOn(false)
    if (step + 1 < steps.length) {
      // いったん引いて、ホーム全体を映してから、次のボタンへ寄りなおす
      later(350, () => {
        setDim('none')
        onCam(null)
      })
      later(350 + 1600 + 500, () => setStep(step + 1))
      return
    }
    // おわり：明るいところが閉じながら、カメラが引いて、暗さがほどける。引ききってから片づける
    later(350, () => {
      setDim('none')
      onCam(null)
    })
    later(2000, onEnd)
  }
  return createPortal(
    <div className="guide" onClick={next} role="dialog" aria-label="ホームの案内">
      {/* 薄暗さ（カメラが動いているあいだ） */}
      <div className={`guide-shade ${dim}`} />
      {/* ボタンのところだけ明るい暗さ（寄りきったら、薄暗さと入れかわって、ふわっとひらく）。縁は大きくぼかす */}
      <div
        className={`guide-hole ${dim}`}
        style={{
          background: `radial-gradient(ellipse ${spot.rx}px ${spot.ry}px at ${spot.x}px ${spot.y}px, transparent 0, transparent ${Math.round(spot.inner * 100)}%, rgba(5, 5, 8, 0.88) 100%)`,
        }}
      />
      <p key={step} className={`guide-caption${capOn ? ' on' : ''}`} style={spot.cap}>
        {g.caption[0]}
        <br />
        {g.caption[1]}
      </p>
      <p className={`guide-tap${capOn ? ' on' : ''}`}>{step + 1 < steps.length ? '画面をタップすると次へ' : '画面をタップすると閉じる'}</p>
    </div>,
    document.body,
  )
}
