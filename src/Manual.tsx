import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { loadPageTurn, pageTurn } from './lib/sound'

/**
 * ラジカセの取扱説明書（ホームの左上から開く）。
 * 90年代の家電の説明書のような、白っぽい紙の冊子。どのページも同じ大きさ（320×500 で作って、画面に合わせて拡大縮小）。
 * 左右にはらってめくる（めくると、紙の音）。画面の右を押す（パソコンはクリック、スマホはタップ）と次のページ、左を押すと前のページ。下の ○○○ でも移れる。右の端には、章の見出しのツメ。
 * 各ページは、実際の画面の写真（public/manual/）に、引き出し線で名前を書きこんだ図と、短い説明。
 * 余白の鉛筆の書きこみ（モギハ・ペン字）は、前にこのラジカセを使っていた誰かのもの。
 */

const PW = 320
const PH = 500

/** 引き出し線：画面の (x, y)（写真の幅・高さに対する %）から、左右の余白の ly の高さにある名前へ */
interface Callout {
  x: number
  y: number
  side: 'l' | 'r'
  ly: number
  label: string
}
interface Shot {
  src: string
  alt: string
  /** 写真の 高さ／幅 */
  aspect: number
  callouts: Callout[]
  /** 写真の幅（図の幅に対する %） */
  w?: number
  /** 画面の左右の半分に、斜線をかける（早送り・巻き戻しの図） */
  halves?: boolean
}

const NUMS = '①②③④⑤⑥⑦⑧⑨'
const PHONE = 854 / 480

/** 図：まんなかに画面の写真、左右の余白に名前、そのあいだを細い線で結ぶ */
function Fig({ shot }: { shot: Shot }) {
  const W = shot.w ?? 40
  const L = (100 - W) / 2
  const H = W * shot.aspect + 3
  const px = (x: number) => L + (W * x) / 100
  const py = (y: number) => 1.5 + (W * shot.aspect * y) / 100
  return (
    <figure className="mf" style={{ aspectRatio: `100 / ${H}` }}>
      <img className="mf-shot" src={shot.src} alt={shot.alt} style={{ left: `${L}%`, width: `${W}%`, top: `${(1.5 / H) * 100}%` }} draggable={false} />
      <svg className="mf-lines" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {shot.halves && (
          <>
            <defs>
              <pattern id="mf-hatch" width="1.4" height="1.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="1.4" />
              </pattern>
            </defs>
            <rect className="mf-half" x={px(1)} y={py(14)} width={W * 0.48} height={(W * shot.aspect * 64) / 100} />
            <rect className="mf-half" x={px(51)} y={py(14)} width={W * 0.48} height={(W * shot.aspect * 64) / 100} />
          </>
        )}
        {shot.callouts.map((c, i) => {
          const ax = c.side === 'l' ? L - 3 : L + W + 3
          const bx = c.side === 'l' ? L - 0.8 : L + W + 0.8
          return (
            <g key={i}>
              <polyline points={`${ax},${py(c.ly)} ${bx},${py(c.ly)} ${px(c.x)},${py(c.y)}`} />
              <circle cx={px(c.x)} cy={py(c.y)} r="0.8" />
            </g>
          )
        })}
      </svg>
      {shot.callouts.map((c, i) => (
        <span key={i} className={`mf-label ${c.side}`} style={{ top: `${(py(c.ly) / H) * 100}%`, width: `${L - 3.5}%` }}>
          <b>{NUMS[i]}</b>
          {c.label}
        </span>
      ))}
    </figure>
  )
}

function Items({ items }: { items: [string, string][] }) {
  return (
    <ol className="m-items">
      {items.map(([k, v], i) => (
        <li key={k}>
          <span className="m-num">{NUMS[i]}</span>
          <span>
            <b>{k}</b>　{v}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** 章の見出し（右の端のツメ） */
const TABS = ['はじめに', '再生', '答える', '取り出す', 'テープ', 'ホーム', 'その他']

interface Page {
  title: string
  tab: number
  body: React.ReactNode
}

const PAGES: Page[] = [
  { title: '表紙', tab: -1, body: null },
  {
    title: 'お使いになる前に',
    tab: 0,
    body: (
      <>
        <p className="m-text">このたびは、本機をお使いいただき、まことにありがとうございます。正しくお使いいただくために、この取扱説明書をよくお読みください。</p>
        <div className="m-caution">
          <p className="m-caution-head">
            <span className="m-warn" aria-hidden="true">
              !
            </span>
            ご注意
          </p>
          <ul>
            <li>本機は、ときどき、まだ録っていないはずのテープを再生することがあります。故障ではありません。</li>
            <li>録音した声や書いた言葉は、この端末の中にだけ残ります。どこにも送られません。</li>
            <li>音が出ます。まわりに気をつけてお使いください。</li>
          </ul>
        </div>
        <h4 className="m-sub">もくじ</h4>
        <Toc />
        <p className="m-pencil" style={{ marginTop: 6 }}>
          いつかのテープ用
        </p>
      </>
    ),
  },
  {
    title: '各部のなまえ',
    tab: 1,
    body: (
      <>
        <Fig
          shot={{
            src: 'manual/play.jpg',
            alt: '再生中の画面：上に答え方の切り替え・録音ランプ・残り時間、まんなかにカセット、その下に字幕、いちばん下に操作ボタン',
            aspect: PHONE,
            callouts: [
              { x: 51, y: 9, side: 'l', ly: 4, label: '声／文字' },
              { x: 64, y: 9.4, side: 'r', ly: 3, label: '録音ランプ' },
              { x: 88, y: 9, side: 'r', ly: 15, label: '残り時間' },
              { x: 50, y: 26, side: 'l', ly: 26, label: 'カセットの窓' },
              { x: 50, y: 59, side: 'l', ly: 58, label: '字幕' },
              { x: 55, y: 79.6, side: 'r', ly: 72, label: '手もとの案内' },
              { x: 33, y: 89, side: 'l', ly: 92, label: '操作ボタン' },
            ],
          }}
        />
        <Items
          items={[
            ['声／文字', '答え方を切り替える（録音中は押せない）'],
            ['録音ランプ', '点滅したら、答える番。録音中は赤く灯る'],
            ['残り時間', 'テープ全体を3分として、あとどれくらいか'],
            ['カセットの窓', '進むほど、右の巻きが太くなる'],
            ['字幕', 'テープの声が字で出る'],
            ['手もとの案内', '今できることを、ひとことで'],
            ['操作ボタン', '終わると「テープを取り出す」に変わる'],
          ]}
        />
      </>
    ),
  },
  {
    title: '答えるとき',
    tab: 2,
    body: (
      <>
        <p className="m-text">録音ランプが点滅したら、答える番です。図は、文字で答えるときの画面です。</p>
        <Fig
          shot={{
            src: 'manual/text.jpg',
            alt: '文字で答えている画面：答え方は「文字」、字幕の下に書く紙と「届ける」ボタン、操作ボタンの再生は「答えずに進む」',
            aspect: PHONE,
            w: 36,
            callouts: [
              { x: 53, y: 9, side: 'r', ly: 4, label: '声／文字' },
              { x: 30, y: 70, side: 'l', ly: 64, label: '書く紙' },
              { x: 86, y: 71, side: 'r', ly: 64, label: '届ける' },
              { x: 33, y: 89.5, side: 'l', ly: 92, label: '答えずに進む' },
              { x: 67, y: 89, side: 'r', ly: 92, label: '録音' },
            ],
          }}
        />
        <table className="m-table">
          <tbody>
            <tr>
              <th>声で</th>
              <td>⑤ 録音を押して、10秒まで（まわりの音は5秒）。■ 停止で止まる。録りなおしはできない。</td>
            </tr>
            <tr>
              <th>文字で</th>
              <td>② 紙に140字まで書いて、③ 届ける。</td>
            </tr>
            <tr>
              <th>答えない</th>
              <td>④ を押せば、そのまま先へ進む。</td>
            </tr>
          </tbody>
        </table>
        <p className="m-pencil">答えなくても、ちゃんと続きを話してくれる。</p>
      </>
    ),
  },
  {
    title: '早送り・巻き戻し',
    tab: 1,
    body: (
      <>
        <p className="m-text">画面のどこを押しても使えます。ボタンでも同じです。</p>
        <Fig
          shot={{
            src: 'manual/play.jpg',
            alt: '再生中の画面。左半分と右半分に斜線',
            aspect: PHONE,
            halves: true,
            callouts: [
              { x: 18, y: 45, side: 'l', ly: 40, label: '左を長押し' },
              { x: 82, y: 45, side: 'r', ly: 40, label: '右を押す' },
              { x: 16, y: 89, side: 'l', ly: 90, label: '巻き戻し' },
              { x: 50, y: 89, side: 'r', ly: 90, label: '早送り' },
            ],
          }}
        />
        <Items
          items={[
            ['画面の左', '長く押すと色が満ちて、離すまで巻き戻る'],
            ['画面の右', '押すあいだ早送り。1秒押すと固定'],
            ['巻き戻し', 'ひとつ前の言葉へ。問いかけも聞きなおせる'],
            ['早送り', '2倍の速さ。1秒押すと固定、もう一度で解除'],
          ]}
        />
        <p className="m-pencil">ずっと前のテープのことを聞かれたら、巻き戻し。</p>
      </>
    ),
  },
  {
    title: 'テープを取り出したら',
    tab: 3,
    body: (
      <>
        <Fig
          shot={{
            src: 'manual/done.jpg',
            alt: 'テープを取り出した画面：日付の書かれたラベル、インデックスカード、今日の天気、ひとことの欄、「ケースに入れて、しまう」ボタン',
            aspect: 1010 / 480,
            w: 33,
            callouts: [
              { x: 50, y: 22, side: 'r', ly: 19, label: '日付' },
              { x: 40, y: 44.6, side: 'l', ly: 40, label: '番号・天気など' },
              { x: 60, y: 48, side: 'r', ly: 47, label: 'いつかの一行' },
              { x: 30, y: 53.3, side: 'l', ly: 55, label: '自分のひとこと' },
              { x: 40, y: 71.5, side: 'l', ly: 71, label: '今日の天気' },
              { x: 70, y: 82, side: 'r', ly: 80, label: 'ひとことを書く' },
              { x: 50, y: 93.6, side: 'l', ly: 93, label: 'しまう' },
            ],
          }}
        />
        <Items
          items={[
            ['日付', '「いつか」だったラベルに、今日の日付'],
            ['番号・天気など', '何本目か・曜日・時間・天気'],
            ['いつかの一行', '見覚えのある字で、一行だけ'],
            ['自分のひとこと', '⑥ で書いたことが入る'],
            ['今日の天気', '自動で入る。違っていたら選びなおす'],
            ['ひとことを書く', '20字まで。書かなくてもいい'],
            ['しまう', 'ケースに入れて、テープの束へ'],
          ]}
        />
      </>
    ),
  },
  {
    title: 'テープの束',
    tab: 4,
    body: (
      <>
        <p className="m-text">しまったテープは、ホームの「テープの束」に、新しい順に積んであります。</p>
        <Fig
          shot={{
            src: 'manual/shelf.jpg',
            alt: 'テープの束の画面：カセットの背が上から並び、それぞれに日付・ひとこと・残したものの数',
            aspect: PHONE,
            callouts: [
              { x: 16, y: 21, side: 'l', ly: 14, label: '日付・天気' },
              { x: 50, y: 21, side: 'l', ly: 30, label: 'ひとこと' },
              { x: 84, y: 21, side: 'r', ly: 26, label: '残したもの' },
              { x: 80, y: 10, side: 'r', ly: 6, label: 'はじめの話' },
              { x: 50, y: 45.4, side: 'r', ly: 50, label: 'すべて消す' },
            ],
          }}
        />
        <Items
          items={[
            ['日付・天気', '背を押すと、そのテープが開く'],
            ['ひとこと', '自分で書いたひとこと'],
            ['残したもの', '声と文字が、いくつ入っているか'],
            ['はじめの話', 'テープを拾った日のことを、もう一度'],
            ['すべて消す', '元には戻せない'],
          ]}
        />
        <p className="m-text m-note">※ 開いたテープは、左右にはらうと、ひとつ前・ひとつ後のテープへめくれます。</p>
      </>
    ),
  },
  {
    title: 'ホーム',
    tab: 5,
    body: (
      <>
        <Fig
          shot={{
            src: 'manual/home.jpg',
            alt: 'ホームの画面：左上に説明書、右上にまわりの音と天気のボタン、窓、「再生する」ボタン、「テープの束」',
            aspect: PHONE,
            callouts: [
              { x: 9.4, y: 9.1, side: 'l', ly: 9, label: 'この説明書' },
              { x: 76, y: 9.1, side: 'r', ly: 3, label: 'まわりの音' },
              { x: 90, y: 9.1, side: 'r', ly: 16, label: '天気' },
              { x: 50, y: 37, side: 'l', ly: 36, label: '窓の外' },
              { x: 70, y: 85.7, side: 'r', ly: 80, label: '再生する' },
              { x: 50, y: 93.4, side: 'l', ly: 93, label: 'テープの束' },
            ],
          }}
        />
        <Items
          items={[
            ['この説明書', 'いつでも、ここから開ける'],
            ['まわりの音', '窓の外の音。押すと消せる'],
            ['天気', '今の天気を調べて入れる（位置は残さない）'],
            ['窓の外', '天気と時間で、景色が変わる'],
            ['再生する', '次のテープを入れる'],
            ['テープの束', 'これまでのテープ'],
          ]}
        />
      </>
    ),
  },
  {
    title: '保管について',
    tab: 6,
    body: (
      <>
        <p className="m-text">録音した声や書いた言葉は、この端末の中にだけ残ります。どこにも送られず、ほかの誰にも届きません。「テープの束」の下から、すべて消すこともできます。</p>
        <p className="m-pencil">消さないでおく。</p>
        <h4 className="m-sub">付記</h4>
        {/* 使わせてもらっているフォントと、まわりの音・紙の音の録音 */}
        <p className="m-fine">
          カードの字：
          <a href="http://ahito.com/" target="_blank" rel="noopener noreferrer">
            モギハ・ペン字（ahito.com）
          </a>
        </p>
        <p className="m-fine">
          まわりの音の録音（Freesound）：
          <a href="https://freesound.org/s/320519/" target="_blank" rel="noopener noreferrer">
            夕方のセミ　xserra「Tokyo-cicadas.wav」
          </a>
          （CC BY 4.0。長さを切り、音量をそろえて使用）。ほかは CC0：markystar（雨・セミ）、kvgarlic（そよ風）、LudwigMueller（強い風）、florianreichelt（小鳥）、RutgerMuller（虫の声）。紙の音：LilMati・yatoimtop（CC0）
        </p>
        <p className="m-fine m-end">— おわり —</p>
      </>
    ),
  },
]

/** もくじ（押すと、そのページへ。Manual から goTo をもらう） */
let tocGo: (i: number) => void = () => {}
function Toc() {
  return (
    <ol className="m-toc">
      {PAGES.slice(2).map((q, j) => (
        <li key={q.title}>
          <button type="button" onClick={() => tocGo(j + 2)}>
            <span>{q.title}</span>
            <span className="m-dots" />
            <span>{j + 3}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

/** 表紙のバーコード（数字から、毎回同じ縞を作る） */
function Barcode() {
  const bars: [number, number][] = []
  let x = 0
  let seed = 19871208
  for (let i = 0; i < 46; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    const w = 0.6 + (seed % 3) * 0.6
    bars.push([x, w])
    x += w + 0.7 + ((seed >> 4) % 2) * 0.6
  }
  return (
    <div className="m-barcode" aria-hidden="true">
      <svg viewBox={`0 0 ${x} 14`} preserveAspectRatio="none">
        {bars.map(([bx, w], i) => (
          <rect key={i} x={bx} y="0" width={w} height="14" />
        ))}
      </svg>
      <span>＊ M T 0 3 - 1 2 0 8 - 1 9 8 7 ＊</span>
    </div>
  )
}

function Cover({ go }: { go: (i: number) => void }) {
  return (
    <>
      <p className="m-brand">ITSUKA</p>
      <div className="m-cover-rule" />
      <p className="m-format">
        <span className="m-format-mark">STEREO</span>
        カセットテープレコーダー
      </p>
      <p className="m-model">
        <span>品番</span>MT-03
      </p>
      <h3 className="m-cover-title">取扱説明書</h3>
      <p className="m-cover-lead">
        ご使用前にこの取扱説明書をよくお読みのうえ、正しくお使いください。2ページの「お使いになる前に」は必ずお読みください。また、後々のために大切に保管してください。
      </p>
      <div className="m-cover-photo">
        <img src="manual/cover.jpg" alt="屋根裏の机の上のラジカセ" draggable={false} />
      </div>
      <Barcode />
      <p className="m-cover-fine">●画面は説明のためのもので、実際とは異なることがあります。</p>
      <nav className="m-tabs all" aria-label="章">
        {TABS.map((t, i) => (
          <button key={t} type="button" style={{ top: `${tabTop(i)}px` }} onClick={() => go(Math.max(1, PAGES.findIndex((p) => p.tab === i)))}>
            {t}
          </button>
        ))}
      </nav>
    </>
  )
}

/** ツメの位置（章ごとに、少しずつ下へ） */
const tabTop = (i: number) => 92 + i * 56

export function Manual({ onBack }: { onBack: () => void }) {
  const book = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  const pageRef = useRef(0)
  const lastTurn = useRef(0)
  const [scale, setScale] = useState(1)
  const [pad, setPad] = useState(0)
  // 紙は、どのページも同じ大きさ。画面に収まるように拡大縮小する
  useLayoutEffect(() => {
    const fit = () => {
      const el = book.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY
      const availW = Math.min(window.innerWidth - 32, 620)
      const availH = window.innerHeight - top - 78
      const s = Math.max(0.6, Math.min(availW / PW, availH / PH, 1.6))
      setScale(s)
      setPad((el.clientWidth - PW * s) / 2)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  useEffect(() => loadPageTurn(), [])
  const goTo = useCallback((i: number) => {
    const el = book.current
    const slot = el?.children[i] as HTMLElement | undefined
    if (!el || !slot) return
    el.scrollTo({ left: slot.offsetLeft - (el.clientWidth - slot.clientWidth) / 2, behavior: 'smooth' })
  }, [])
  tocGo = goTo
  // いま、どのページが真ん中にあるか。変わったら、紙の音
  const onScroll = () => {
    const el = book.current
    if (!el) return
    const mid = el.scrollLeft + el.clientWidth / 2
    let best = 0
    let dist = Infinity
    Array.from(el.children).forEach((c, i) => {
      const s = c as HTMLElement
      const d = Math.abs(s.offsetLeft + s.clientWidth / 2 - mid)
      if (d < dist) {
        dist = d
        best = i
      }
    })
    if (best !== pageRef.current) {
      pageRef.current = best
      setPage(best)
      // 何ページも一気にめくるときは、音を重ねすぎない
      const now = performance.now()
      if (now - lastTurn.current > 160) pageTurn()
      lastTurn.current = now
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goTo(Math.max(0, pageRef.current - 1))
      else if (e.key === 'ArrowRight') goTo(Math.min(PAGES.length - 1, pageRef.current + 1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [goTo])
  // 画面の右を押すと次のページ、左を押すと前のページ（パソコンはクリック、スマホはタップ）。
  // 画面の端（冊子の外）でもめくれるように、画面全体で受ける。
  // ボタン・リンク・上の見出しを押したときはめくらない。はらってめくったときは click が来ないので重ならない
  useEffect(() => {
    const skip = (t: EventTarget | null) => !(t instanceof Element) || !!t.closest('button, a, input, textarea, .cards-head, .m-pager, [role="dialog"]')
    const side = (x: number) => (x < window.innerWidth / 2 ? -1 : 1)
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || skip(e.target)) return
      goTo(Math.max(0, Math.min(PAGES.length - 1, pageRef.current + side(e.clientX))))
    }
    // マウスのときは、押すとどちらへめくれるか、矢印の形で見せる
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const d = side(e.clientX)
      const end = d < 0 ? pageRef.current === 0 : pageRef.current === PAGES.length - 1
      document.documentElement.dataset.turn = skip(e.target) || end ? '' : d < 0 ? 'prev' : 'next'
    }
    window.addEventListener('click', click)
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('click', click)
      window.removeEventListener('pointermove', move)
      delete document.documentElement.dataset.turn
    }
  }, [goTo])
  return (
    <section className="scene manual">
      <header className="cards-head">
        <button type="button" className="back-btn" onClick={onBack} aria-label="もどる" title="もどる">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h2>取扱説明書</h2>
        <span />
      </header>

      <div className="m-book" ref={book} onScroll={onScroll} style={{ paddingInline: pad, height: PH * scale + 24 }}>
        {PAGES.map((p, i) => {
          const next = PAGES[i + 1]
          return (
            <div key={p.title} className="m-slot" style={{ width: PW * scale, height: PH * scale }}>
              <article
                className={`m-sheet${i === 0 ? ' cover' : ''}${i % 3 === 2 ? ' ear' : ''}`}
                style={{ width: PW, height: PH, transform: `scale(${scale})` }}
                aria-roledescription="ページ"
                aria-label={`${i + 1}ページ目：${p.title}`}
              >
                {/* 裏のページの字が、うっすら透けて見える */}
                {next && (
                  <p className="m-ghost" aria-hidden="true">
                    {next.title}
                  </p>
                )}
                {i === 0 ? (
                  <Cover go={goTo} />
                ) : (
                  <>
                    <header className="m-head">
                      <span>{TABS[p.tab]}</span>
                    </header>
                    <h3 className="m-title">{p.title}</h3>
                    <div className="m-body">{p.body}</div>
                    <span className="m-tab" style={{ top: `${tabTop(p.tab)}px` }} aria-hidden="true">
                      {TABS[p.tab]}
                    </span>
                    <footer className="m-folio">{i + 1}</footer>
                  </>
                )}
              </article>
            </div>
          )
        })}
      </div>

      <nav className="m-pager" aria-label="ページ">
        {PAGES.map((p, i) => (
          <button
            key={p.title}
            type="button"
            className={i === page ? 'on' : ''}
            onClick={() => goTo(i)}
            aria-label={`${i + 1}ページ目：${p.title}`}
            aria-current={i === page ? 'page' : undefined}
          />
        ))}
      </nav>
    </section>
  )
}
