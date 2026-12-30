import { useEffect, useRef, useState } from 'react'
import { fanOn, loadFanSound, playSfx, radioOn } from './fanSound'
import type { ExploreTime, Mounted, Thing } from './scene'
import { findable, findAt, ITEMS, newPlaces, type Item } from '../finds'
import { loadExploreVisits, saveExploreVisits, loadFinds, saveFinds, markTip, tipSeen } from '../lib/store'
import { ItemPic, picKind } from '../ItemIcon'
import { FoundList } from '../FoundList'

/** ふれたときの言葉。1行目は作り手の文、2行目は試作で足したもの（回ったあとに出る） */
const LINES: Record<Thing, string[]> = {
  fan: ['コードが繋がってない古い扇風機。', '……少しだけ、回った。'],
  radio: [],
  cup: [],
  trunk: [],
  drawer: [],
  lamp: [],
  books: [],
}
/** ランタン：つけたとき・消したとき */
const LAMP_LINES = { on: ['……あかりが、ついた。'], off: ['あかりを、消した。'] }
/** 一度に、ふれられる物は4つまで（部屋に入るたびに選びなおす） */
const MAX_THINGS = 4
/** 鍵を見つけたあとに、入るたびに入れかわる物（扇風機かランタンは、その回にふれられるほうだけ） */
const ROTATE: Thing[] = ['drawer', 'trunk', 'books']
/**
 * 扇風機とランタンは、どちらか片方しかふれられない。ホームから屋根裏に入るたびに、交互に入れかわる
 * （はじめては扇風機。入った回数を残しておき、次に入ったときはランタン）
 */
function plainThing(): Thing {
  const n = loadExploreVisits()
  saveExploreVisits(n + 1)
  return n % 2 === 0 ? 'fan' : 'lamp'
}
/**
 * 部屋に入ったときに、ふれられる物を選ぶ（4つまで）。
 * 鉛筆立ての鍵をまだ見つけていないあいだ（はじめての探索）：扇風機かランタン（交互）・ラジカセ・鉛筆立て（鍵）。鍵をとると、トランクが開けられるようになる。
 * 鍵を見つけたあと：ラジカセと、扇風機かランタン（交互）と、新しい物が入っている場所を先に入れて、残りを引き出し・トランク・紙の束からランダムに。4つまで
 */
function pickThings(): Thing[] {
  const f = loadFinds()
  const plain = plainThing()
  if (!f.found.key) return [plain, 'radio', 'cup']
  const out: Thing[] = ['radio', plain, ...(newPlaces(f) as Thing[])]
  const rest = ROTATE.filter((t) => !out.includes(t)).sort(() => Math.random() - 0.5)
  while (out.length < MAX_THINGS && rest.length) out.push(rest.shift()!)
  return out.slice(0, MAX_THINGS)
}
/** ラジカセにふれて、カチャ・サーーのあとに出す問い（の出るまでの間、ミリ秒） */
const ASK_AFTER = 1400
const BASE = import.meta.env.BASE_URL
/** トランク・引き出しに、いま見つかる物がないとき（[もう何もない, 今日はもうない]） */
const EMPTY: Record<'trunk' | 'drawer', string[][]> = {
  trunk: [['古い布が、敷いてあるだけ。'], ['古い布が、敷いてあるだけ。', '……今日は、ほかに何もないみたい。']],
  drawer: [['鉛筆の削りかすと、古い輪ゴム。'], ['鉛筆の削りかすと、古い輪ゴム。', '……今日は、それだけ。']],
}
/** 次の行までの間と、最後の行を出しておく長さ（ミリ秒） */
const LINE_GAP = 2600
const LINE_STAY = 3200

/**
 * 探索する（試作）：屋根裏の断面模型を、指でまわして見る3Dの空間。
 * three.js とモデルは、この画面を開いたときにだけ読みこむ。光と窓の外は、ホームと同じ時間帯。
 */
/** 開けなかったわけ（確認のために、端末の中にだけ残す）。webgl：3Dの描きこみ先が作れない／model：模型が読めない／code：3Dの仕組みが読めない */
const FAIL_KEY = 'mirai-tape:explore-fail'
function noteFail(why: string) {
  try {
    localStorage.setItem(FAIL_KEY, JSON.stringify({ why, at: new Date().toISOString() }))
  } catch {
    /* 残せなくても困らない */
  }
}
function failWhy(): string {
  try {
    const f = JSON.parse(localStorage.getItem(FAIL_KEY) ?? 'null')
    return f ? `（${f.why}）` : ''
  } catch {
    return ''
  }
}

export function Explore({
  time,
  sky,
  onBack,
  onTape,
  onProgress,
  onReady,
}: {
  time: ExploreTime
  /** 窓の外の天気（ホームと同じ） */
  sky?: string | null
  onBack: () => void
  /** ラジカセで「はい」：いつものテープの画面へ。この探索でふれた物を渡す（テープの声が、そのことにふれる） */
  onTape?: (touched: Thing[]) => void
  onProgress?: (p: number) => void
  onReady?: () => void
}) {
  // 読みこみの進み具合は、いつものロード画面にも知らせる（テープの巻きが進む）
  const cb = useRef({ onProgress, onReady })
  cb.current = { onProgress, onReady }
  const hostRef = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState(0)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  // もう一度ためすたびに増やして、3Dを作りなおす
  const [attempt, setAttempt] = useState(0)
  // ふれたときの言葉（ふだんの字幕と同じように、まん中に1行ずつ出て、前の行は小さく薄くなって上へ流れる）
  const [said, setSaid] = useState<{ key: number; lines: string[]; shown: number; out: boolean } | null>(null)
  const timers = useRef<number[]>([])
  /** stay：最後の行を消さずに残す（見つけた小物のカードを閉じるまで） */
  const say = (lines: string[], stay = false) => {
    timers.current.forEach(clearTimeout)
    const key = Date.now()
    setSaid({ key, lines, shown: 1, out: false })
    const at = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms))
    lines.slice(1).forEach((_, i) => at(LINE_GAP * (i + 1), () => setSaid((v) => (v && v.key === key ? { ...v, shown: i + 2 } : v))))
    if (stay) return
    const end = LINE_GAP * (lines.length - 1) + LINE_STAY
    at(end, () => setSaid((v) => (v && v.key === key ? { ...v, out: true } : v)))
    at(end + 1000, () => setSaid((v) => (v && v.key === key ? null : v)))
  }
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  // この探索でふれた物（テープの声が、そのことにふれる）
  const touched = useRef<Thing[]>([])
  // ラジカセ：カチャ・サーー（砂嵐）→「カセットテープを入れてみる？」
  const [ask, setAsk] = useState<'off' | 'wait' | 'on'>('off')
  const askRef = useRef(ask)
  askRef.current = ask
  const stopNoise = useRef<((fade?: number) => void) | null>(null)
  useEffect(() => () => stopNoise.current?.(0.2), [])
  const answer = (yes: boolean) => {
    stopNoise.current?.(yes ? 0.4 : 0.8)
    stopNoise.current = null
    setAsk('off')
    if (yes) onTape?.([...touched.current])
  }
  // 見つけた小物（ふれた場所に入っていたもの）
  const [found, setFound] = useState<Item | null>(null)
  // 右上の袋：拾った物を見る。見つけたばかりのときは、袋が一度はねる
  const [bag, setBag] = useState(false)
  const count = () => { const f = loadFinds(); return ITEMS.filter((it) => f.found[it.id]).length }
  const [got, setGot] = useState(count)
  const [bump, setBump] = useState(0)
  // 開いているトランク・引き出し（カメラが引いたら、閉める）
  const opened = useRef<'trunk' | 'drawer' | null>(null)
  const closeOpened = () => {
    const o = opened.current
    if (!o) return
    opened.current = null
    scene.current?.setOpen(o, false)
    playSfx(BASE, o === 'trunk' ? 'trunk-close' : 'drawer-close', 0.7)
  }
  const closeFound = () => {
    setFound(null)
    setGot(count())
    setBump((b) => b + 1)
    timers.current.forEach(clearTimeout)
    setSaid(null)
    scene.current?.unfocus()
  }
  const showFound = (item: Item) => {
    const f = loadFinds()
    saveFinds({ ...f, found: { ...f.found, [item.id]: new Date().toISOString() } })
    setFound(item)
    say(item.found, true)
  }
  const onTouch = (thing: Thing) => {
    if (moveTip) {
      markTip('explore-move')
      setMoveTip(false)
    }
    if (!touched.current.includes(thing)) touched.current.push(thing)
    if (found || bag || askRef.current !== 'off') return
    const f = loadFinds()
    if (thing === 'cup') {
      const item = findAt(f, 'cup')
      scene.current?.setEnabled('cup', false)
      scene.current?.setMarked('cup', false)
      if (item) showFound(item)
      // 鍵をとったら、トランク（カバン）が開けられるようになる
      if (item?.id === 'key') {
        scene.current?.setEnabled('trunk', true)
        scene.current?.setMarked('trunk', true)
      }
      return
    }
    // 積んである紙の束：しおりがはさまっていれば見つかる。見つけたあとは、ひとことだけ
    if (thing === 'books') {
      const item = findAt(f, 'books')
      scene.current?.setMarked('books', false)
      if (item) showFound(item)
      else say(['古い教科書と、紙の束が積んである。'])
      return
    }
    if (thing === 'lamp') {
      lampOn.current = !lampOn.current
      say(lampOn.current ? LAMP_LINES.on : LAMP_LINES.off)
      return
    }
    if (thing === 'trunk' || thing === 'drawer') {
      // トランクは、鉛筆立ての鍵を見つけるまで開かない
      if (thing === 'trunk' && !f.found.key) {
        scene.current?.shake('trunk')
        playSfx(BASE, 'locked')
        say(['鍵がかかっている。', '……どこかに、鍵があるのかな。'])
        return
      }
      if (opened.current !== thing) {
        closeOpened()
        opened.current = thing
        scene.current?.setOpen(thing, true)
        playSfx(BASE, thing === 'trunk' ? 'trunk-open' : 'drawer-open')
      }
      const item = findAt(f, thing)
      const rest = findable(f).some((it) => it.place === thing)
      // 開けたら、印は消す
      scene.current?.setMarked(thing, false)
      timers.current.forEach(clearTimeout)
      setSaid(null)
      timers.current.push(
        window.setTimeout(() => {
          if (item) showFound(item)
          else say(EMPTY[thing][rest ? 1 : 0])
        }, 700),
      )
      return
    }
    if (thing === 'radio') {
      if (askRef.current !== 'off') return
      timers.current.forEach(clearTimeout)
      setSaid(null)
      stopNoise.current = radioOn(import.meta.env.BASE_URL)
      setAsk('wait')
      timers.current.push(window.setTimeout(() => setAsk((a) => (a === 'wait' ? 'on' : a)), ASK_AFTER))
      return
    }
    if (thing === 'fan') {
      fanOn(import.meta.env.BASE_URL)
      say(LINES.fan)
    }
  }
  // ランタンがついているか（部屋に入り直すと、消えている）
  const lampOn = useRef(false)
  // カメラが物に寄っているか（寄っているときの「もどる」は、カメラを引くだけ）
  const [focus, setFocus] = useState<Thing | null>(null)
  const scene = useRef<Mounted | null>(null)
  // 操作の案内は、はじめてのあいだだけ。物にふれたら（寄ったところから引いてもどったら）、もう出さない
  const [moveTip, setMoveTip] = useState(() => !tipSeen('explore-move'))
  const [backTip, setBackTip] = useState(() => !tipSeen('explore-back'))
  const wasFocused = useRef(false)
  useEffect(() => {
    if (focus) wasFocused.current = true
    else if (wasFocused.current && backTip) {
      markTip('explore-back')
      setBackTip(false)
    }
  }, [focus, backTip])
  const touchRef = useRef(onTouch)
  touchRef.current = onTouch

  // 天気は、あとから分かることもある（開いてから調べ終わったとき）
  const skyRef = useRef(sky ?? null)
  useEffect(() => {
    skyRef.current = sky ?? null
    scene.current?.setSky(sky ?? null)
  }, [sky])
  useEffect(() => {
    let alive = true
    import('./scene')
      .then(({ mount }) => {
        if (!alive || !hostRef.current) return
        loadFanSound(import.meta.env.BASE_URL)
        scene.current = mount(hostRef.current, {
          time,
          sky: skyRef.current,
          onFocus: (t) => {
            if (!alive) return
            setFocus(t)
            if (t !== opened.current) closeOpened()
          },
          // ふれられる物：部屋に入るたびに選びなおす（4つまで。pickThings）
          enabled: pickThings(),
          // 新しく見つけられる物がある場所には、吹き出しに赤い「！」
          marked: newPlaces(loadFinds()) as Thing[],
          onTouch: (t) => touchRef.current(t),
          base: import.meta.env.BASE_URL,
          onProgress: (p) => {
            if (!alive) return
            setProgress(p)
            cb.current.onProgress?.(p)
          },
          onReady: () => {
            if (!alive) return
            setReady(true)
            cb.current.onReady?.()
          },
          // 読めなかったときも、ロードは終わらせて、読めなかったことを伝える
          onFail: (why) => {
            if (!alive) return
            noteFail(why)
            setFailed(true)
            cb.current.onReady?.()
          },
        })
      })
      .catch((e) => {
        if (!alive) return
        const m = String(e?.message ?? e)
        noteFail(/webgl/i.test(m) ? 'webgl' : /import|module|fetch/i.test(m) ? 'code' : 'start')
        setFailed(true)
        cb.current.onReady?.()
      })
    return () => {
      alive = false
      scene.current?.dispose()
      scene.current = null
    }
  }, [time, attempt])

  return (
    <section className={`scene explore${ask !== 'off' ? ' asking' : ''}`}>
      <div ref={hostRef} className={`explore-host${ready ? ' ready' : ''}${failed ? ' failed' : ''}`} />
      <div className="explore-vignette" />
      <header className={`explore-head${bag ? " behind" : ""}`} aria-hidden={bag || undefined}>
        <button type="button" className="back-btn" onClick={() => (focus ? scene.current?.unfocus() : onBack())} aria-label="もどる" title="もどる">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        {got > 0 && (
          <button
            type="button"
            key={bump}
            className={`back-btn explore-bag${bump ? ' bump' : ''}`}
            onClick={() => setBag(true)}
            disabled={!!found}
            aria-label={`拾った物を見る（${got}つ）`}
            title="拾った物"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 7.5 L7.5 4.5 Q12 6 16.5 4.5 L15 7.5" />
              <path d="M9 7.5 Q4 12 5 17.5 Q6 20.5 12 20.5 Q18 20.5 19 17.5 Q20 12 15 7.5 Z" />
              <path d="M9.5 7.5 H14.5" />
            </svg>
            <span className="explore-bag-n">{got}</span>
          </button>
        )}
      </header>
      {bag && (
        <div className="explore-bag-panel" role="dialog" aria-label="拾った物">
          <div className="explore-bag-head">
            <button type="button" className="back-btn" onClick={() => setBag(false)} aria-label="とじる" title="とじる">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <h2>拾った物</h2>
          </div>
          <div className="explore-bag-body">
            <FoundList />
          </div>
        </div>
      )}
      {!ready && !failed && <p className="explore-load">{`屋根裏を見わたす準備をしています…　${Math.round(progress * 100)}%`}</p>}
      {!ready && failed && (
        <div className="explore-load explore-fail">
          <p>屋根裏を、うまく開けませんでした。</p>
          <button
            type="button"
            className="btn explore"
            onClick={() => {
              setFailed(false)
              setProgress(0)
              setAttempt((n) => n + 1)
            }}
          >
            もう一度ひらく
          </button>
          <p className="explore-fail-why">{failWhy()}</p>
        </div>
      )}
      {said && (
        <div key={said.key} className={`explore-say${said.out ? ' out' : ''}`} aria-live="polite">
          {said.lines.slice(0, said.shown).map((l, i) => {
            const role = i === said.shown - 1 ? 'now' : i === said.shown - 2 ? 'prev' : 'gone'
            return (
              <p key={i} className={`explore-line ${role}`}>
                {l}
              </p>
            )
          })}
        </div>
      )}
      {found && (
        <div className="explore-found" role="dialog" aria-label={`${found.name}を見つけた`}>
          <div className={`explore-found-card${picKind(found) ? ' ' + picKind(found) : ''}`}>
            <ItemPic item={found} />
            <p className="explore-found-name">{found.name}</p>
          </div>
          <button type="button" className="btn explore" onClick={closeFound}>
            しまう
          </button>
        </div>
      )}
      {ask === 'on' && (
        <div className="explore-ask" role="dialog" aria-label="カセットテープを入れてみる？">
          <p className="explore-line now">カセットテープを入れてみる？</p>
          <div className="explore-ask-btns">
            <button type="button" className="btn explore" onClick={() => answer(false)}>
              いいえ
            </button>
            <button type="button" className="btn primary" onClick={() => answer(true)}>
              はい
            </button>
          </div>
        </div>
      )}
      {ready && !bag && (focus ? backTip : moveTip) && <p className="explore-hint">{focus ? 'なにもないところにふれると、引いてもどる' : '指でまわして、気になる物にふれてみて'}</p>}
    </section>
  )
}
