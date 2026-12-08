import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * ラジカセの取扱説明書（ホームの左上から開く）。
 * 屋根裏で見つけた、古い紙の説明書という見た目。ページは左右にはらってめくる（下の ○○○ でも移れる）。
 * 各ページは、実際の画面の写真（public/manual/）に、引き出し線で名前を書きこんだ図と、その説明。
 * 余白の鉛筆の書きこみ（モギハ・ペン字）は、前にこのラジカセを使っていた誰かのもの。
 */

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
  /** 画面の左右の半分に、斜線をかける（早送り・巻き戻しの図） */
  halves?: boolean
}

const NUMS = '①②③④⑤⑥⑦⑧⑨'
const PHONE = 854 / 480

/** 図：まんなかに画面の写真、左右の余白に名前、そのあいだを細い線で結ぶ */
function Fig({ shot, start = 0 }: { shot: Shot; start?: number }) {
  // 図の座標：幅 100。写真は 27〜73（幅 46）、上下に 2 の余白
  const W = 46
  const L = 27
  const H = W * shot.aspect + 4
  const px = (x: number) => L + (W * x) / 100
  const py = (y: number) => 2 + (W * shot.aspect * y) / 100
  return (
    <figure className="mf" style={{ aspectRatio: `100 / ${H}` }}>
      <img className="mf-shot" src={shot.src} alt={shot.alt} style={{ left: `${L}%`, width: `${W}%`, top: `${(2 / H) * 100}%` }} draggable={false} />
      <svg className="mf-lines" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {shot.halves && (
          <>
            <defs>
              <pattern id="mf-hatch" width="1.6" height="1.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="1.6" />
              </pattern>
            </defs>
            <rect className="mf-half" x={px(1)} y={py(14)} width={W * 0.48} height={(W * shot.aspect * 64) / 100} />
            <rect className="mf-half" x={px(51)} y={py(14)} width={W * 0.48} height={(W * shot.aspect * 64) / 100} />
          </>
        )}
        {shot.callouts.map((c, i) => {
          const ax = c.side === 'l' ? L - 3.5 : L + W + 3.5
          const bx = c.side === 'l' ? L - 1 : L + W + 1
          return (
            <g key={i}>
              <polyline points={`${ax},${py(c.ly)} ${bx},${py(c.ly)} ${px(c.x)},${py(c.y)}`} />
              <circle cx={px(c.x)} cy={py(c.y)} r="0.9" />
            </g>
          )
        })}
      </svg>
      {shot.callouts.map((c, i) => (
        <span key={i} className={`mf-label ${c.side}`} style={{ top: `${(py(c.ly) / H) * 100}%` }}>
          <b>{NUMS[start + i]}</b>
          {c.label}
        </span>
      ))}
    </figure>
  )
}

function Items({ items, start = 0 }: { items: [string, string][]; start?: number }) {
  return (
    <ol className="m-items">
      {items.map(([k, v], i) => (
        <li key={k}>
          <b className="m-num">{NUMS[start + i]}</b>
          <span>
            <b>{k}</b>　{v}
          </span>
        </li>
      ))}
    </ol>
  )
}

const PLAY: Shot = {
  src: 'manual/play.jpg',
  alt: '再生中の画面：上に答え方の切り替え・録音ランプ・残り時間、まんなかにカセット、その下に字幕、いちばん下に操作ボタン',
  aspect: PHONE,
  callouts: [
    { x: 51, y: 9, side: 'l', ly: 3, label: '声／文字' },
    { x: 64, y: 9.4, side: 'r', ly: 3, label: '録音ランプ' },
    { x: 88, y: 9, side: 'r', ly: 15, label: '残り時間' },
    { x: 50, y: 26, side: 'l', ly: 26, label: 'カセットの窓' },
    { x: 50, y: 59, side: 'l', ly: 58, label: '字幕' },
    { x: 55, y: 79.6, side: 'r', ly: 72, label: '手もとの案内' },
    { x: 33, y: 89, side: 'l', ly: 92, label: '操作ボタン' },
  ],
}

const PAGES: { title: string; body: React.ReactNode }[] = [
  {
    title: 'はじめに',
    body: (
      <>
        <p className="m-kicker">カセットテープレコーダー</p>
        <h3 className="m-cover-title">取扱説明書</h3>
        <p className="m-pencil m-pencil-top">いつかのテープ用</p>
        <p className="m-text">
          このたびは、本機をお使いいただき、まことにありがとうございます。正しくお使いいただくために、この説明書をよくお読みください。お読みになったあとは、いつでも見られるところに、大切に保管してください。
        </p>
        <p className="m-caution">
          <b>ご注意</b>　本機は、ときどき、まだ録っていないはずのテープを再生することがあります。故障ではありません。
        </p>
      </>
    ),
  },
  {
    title: '各部のなまえ',
    body: (
      <>
        <p className="m-text">テープを再生しているときの画面です。</p>
        <Fig shot={PLAY} />
        <Items
          items={[
            ['声／文字', '答え方を切り替える。テープの途中でも、いつでも変えられる（録音中だけは押せない）。'],
            ['録音ランプ', '点滅したら、答える番。録音しているあいだは、赤く灯る。'],
            ['残り時間', 'テープ全体を3分として、あとどれくらいかを示す。'],
            ['カセットの窓', '進むほど、左の巻きが細く、右が太くなる。終わり際には、透明なリーダーテープが見えてくる。'],
            ['字幕', 'テープの声が、字で出る。少し前の言葉は、上に薄く残る。'],
            ['手もとの案内', '今できることを、ひとことで教えてくれる。'],
            ['操作ボタン', '巻き戻し・再生・早送り・録音・停止。テープが終わると、「テープを取り出す」に変わる。'],
          ]}
        />
      </>
    ),
  },
  {
    title: '答えるとき',
    body: (
      <>
        <p className="m-text">問いかけのあと、録音ランプが点滅したら、答える番です。文字で答えるときの画面です。</p>
        <Fig
          shot={{
            src: 'manual/text.jpg',
            alt: '文字で答えている画面：答え方は「文字」、字幕の下に書く紙と「届ける」ボタン、操作ボタンの再生は「答えずに進む」',
            aspect: PHONE,
            callouts: [
              { x: 53, y: 9, side: 'r', ly: 4, label: '声／文字' },
              { x: 30, y: 70, side: 'l', ly: 64, label: '書く紙' },
              { x: 86, y: 71, side: 'r', ly: 64, label: '届ける' },
              { x: 33, y: 89.5, side: 'l', ly: 94, label: '答えずに進む' },
              { x: 67, y: 89, side: 'r', ly: 94, label: '録音（声のとき）' },
            ],
          }}
        />
        <table className="m-table">
          <tbody>
            <tr>
              <th>声で</th>
              <td>● 録音を押して、10秒まで。■ 停止で止まる。録りなおしはできない。</td>
            </tr>
            <tr>
              <th>文字で</th>
              <td>紙に140字まで書いて、「届ける」。</td>
            </tr>
            <tr>
              <th>答えない</th>
              <td>▶「答えずに進む」を押せば、そのまま先へ進む。</td>
            </tr>
          </tbody>
        </table>
        <p className="m-pencil">答えなくても、ちゃんと続きを話してくれる。</p>
      </>
    ),
  },
  {
    title: '早送り・巻き戻し',
    body: (
      <>
        <p className="m-text">画面のどこを押しても使えます。ボタンでも同じことができます。</p>
        <Fig
          shot={{
            src: 'manual/play.jpg',
            alt: '再生中の画面。左半分と右半分に斜線',
            aspect: PHONE,
            halves: true,
            callouts: [
              { x: 18, y: 45, side: 'l', ly: 45, label: '画面の左：長押し' },
              { x: 82, y: 45, side: 'r', ly: 45, label: '画面の右：押す' },
              { x: 16, y: 89, side: 'l', ly: 90, label: '◀◀ 巻き戻し' },
              { x: 50, y: 89, side: 'r', ly: 90, label: '▶▶ 早送り' },
            ],
          }}
        />
        <Items
          items={[
            ['画面の左', '長く押すと、巻き戻しボタンの色が満ちて、離すまで巻き戻る。途中で離せば、何も起きない。'],
            ['画面の右', '押しているあいだ、早送り。そのまま1秒押すと、早送りが固定される。'],
            ['◀◀', '押すと、ひとつ前の言葉にもどる。続けて押すと、さらに戻る。答えを待っているときに押すと、問いかけを聞きなおせる。'],
            ['▶▶', '押すと早送り（2倍）。1秒押し続けると、ボタンの色が一周して「固定」。もう一度押すと解除。'],
          ]}
        />
        <p className="m-pencil">ずっと前に録ったテープのことを聞かれたら、巻き戻し。</p>
      </>
    ),
  },
  {
    title: 'テープを取り出したら',
    body: (
      <>
        <p className="m-text">テープが終わったら、⏏ で取り出します。ラベルとカードを書いて、しまいます。</p>
        <Fig
          shot={{
            src: 'manual/done.jpg',
            alt: 'テープを取り出した画面：日付の書かれたラベル、インデックスカード、今日の天気、ひとことの欄、「ケースに入れて、しまう」ボタン',
            aspect: 1010 / 480,
            callouts: [
              { x: 50, y: 22, side: 'r', ly: 19, label: '日付' },
              { x: 40, y: 44.6, side: 'l', ly: 41, label: '番号・天気など' },
              { x: 60, y: 48, side: 'r', ly: 47, label: 'いつかの一行' },
              { x: 30, y: 53.3, side: 'l', ly: 55, label: '自分のひとこと' },
              { x: 40, y: 71.5, side: 'l', ly: 71, label: '今日の天気' },
              { x: 70, y: 82, side: 'r', ly: 80, label: 'ひとことを書く' },
              { x: 50, y: 93.6, side: 'l', ly: 94, label: 'しまう' },
            ],
          }}
        />
        <Items
          items={[
            ['日付', '再生中は「いつか」だったラベルに、今日の日付が書いてある。'],
            ['番号・天気など', '何本目のテープか、曜日、時間、天気。天気は自動で入る（違っていたら、下で選びなおせる）。'],
            ['いつかの一行', '見覚えのある字で、一行だけ。'],
            ['自分のひとこと', '下の欄に書いたことが、ここに入る。'],
            ['今日の天気', '晴れ・くもり・雨・雪から選ぶ。'],
            ['ひとことを書く', '20字まで。書かなくてもいい。'],
            ['しまう', 'ケースに入れて、テープの束へ。'],
          ]}
        />
      </>
    ),
  },
  {
    title: 'テープの束',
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
              { x: 50, y: 21, side: 'l', ly: 28, label: 'ひとこと' },
              { x: 84, y: 21, side: 'r', ly: 26, label: '残したもの' },
              { x: 80, y: 10, side: 'r', ly: 6, label: 'はじめの話' },
              { x: 50, y: 45.4, side: 'r', ly: 48, label: 'すべて消す' },
            ],
          }}
        />
        <Fig
          start={5}
          shot={{
            src: 'manual/tape.jpg',
            alt: 'テープを1本開いた画面：カセット、インデックスカード、残した声や文字',
            aspect: PHONE,
            callouts: [
              { x: 50, y: 28, side: 'l', ly: 28, label: '左右にはらう' },
              { x: 50, y: 78.7, side: 'r', ly: 74, label: '残した声・文字' },
            ],
          }}
        />
        <Items
          items={[
            ['日付・天気', 'カセットの背に、テープの日付と天気。'],
            ['ひとこと', '自分で書いたひとこと（書かなかった日は、いつかの自分の一行）。'],
            ['残したもの', '声と文字が、いくつ入っているか。'],
            ['はじめの話', 'テープを拾った日のことを、もう一度見る。'],
            ['すべて消す', 'すべてのテープと声を消す。元には戻せない。'],
            ['左右にはらう', '開いたテープを、左へはらうと前の日、右へはらうとあとの日へ。'],
            ['残した声・文字', 'その日に答えたこと。声は、ここで聞きなおせる。'],
          ]}
        />
      </>
    ),
  },
  {
    title: 'ホーム',
    body: (
      <>
        <p className="m-text">屋根裏の机の上に、ラジカセがあります。窓の外は、今の天気と時間に合わせて変わります。</p>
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
              { x: 50, y: 93.4, side: 'l', ly: 95, label: 'テープの束' },
            ],
          }}
        />
        <Items
          items={[
            ['この説明書', 'いつでも、ここから開ける。'],
            ['まわりの音', '窓の外の音（雨・風・鳥・セミ・虫）。押すと消せる。もう一度押すと鳴る。'],
            ['天気', 'ふだんは、位置情報から今の天気を調べて、テープとカードに入れる（位置は残さない）。押すと、天気を入れないようにできる。'],
            ['窓の外', '天気と、朝・昼・夕方・夜で、景色が変わる。'],
            ['再生する', '次のテープを、ラジカセに入れる。'],
            ['テープの束', 'これまでのテープ。'],
          ]}
        />
      </>
    ),
  },
  {
    title: '保管について',
    body: (
      <>
        <p className="m-text">
          録音した声や書いた言葉は、この端末の中にだけ残ります。どこにも送られず、ほかの誰にも届きません。「テープの束」の下から、すべて消すこともできます。
        </p>
        <p className="m-pencil">消さないでおく。</p>
        <h4 className="m-sub">付記</h4>
        {/* 使わせてもらっているフォントと、まわりの音の録音 */}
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
          （CC BY 4.0。長さを切り、音量をそろえて使用）。ほかは CC0：markystar（雨・セミ）、kvgarlic（そよ風）、LudwigMueller（強い風）、florianreichelt（小鳥）、RutgerMuller（虫の声）
        </p>
      </>
    ),
  },
]

export function Manual({ onBack }: { onBack: () => void }) {
  const book = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  const goTo = useCallback((i: number) => {
    const el = book.current
    const sheet = el?.children[i] as HTMLElement | undefined
    if (!el || !sheet) return
    el.scrollTo({ left: sheet.offsetLeft - (el.clientWidth - sheet.clientWidth) / 2, behavior: 'smooth' })
  }, [])
  // いま、どのページが真ん中にあるか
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
    if (best !== page) setPage(best)
  }
  // ページが変わったら、そのページの上から読めるように
  const top = useRef(page)
  useEffect(() => {
    if (top.current === page) return
    top.current = page
    const el = book.current
    if (el && el.getBoundingClientRect().top < 0) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 12, behavior: 'smooth' })
  }, [page])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goTo(Math.max(0, page - 1))
      else if (e.key === 'ArrowRight') goTo(Math.min(PAGES.length - 1, page + 1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [page, goTo])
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

      <div className="m-book" ref={book} onScroll={onScroll}>
        {PAGES.map((p, i) => (
          <article key={p.title} className={`m-sheet${i === 0 ? ' cover' : ''}${i % 3 === 2 ? ' ear' : ''}`} aria-roledescription="ページ" aria-label={`${i + 1}ページ目：${p.title}`}>
            <header className="m-head">
              <span>カセットテープレコーダー</span>
              <span>取扱説明書</span>
            </header>
            {i > 0 && (
              <h3 className="m-title">
                <span className="m-chap">{i}</span>
                {p.title}
              </h3>
            )}
            {p.body}
            {i === 0 && (
              <>
                <h4 className="m-sub">もくじ</h4>
                <ol className="m-toc">
                  {PAGES.slice(1).map((q, j) => (
                    <li key={q.title}>
                      <button type="button" onClick={() => goTo(j + 1)}>
                        <span>
                          {j + 1}　{q.title}
                        </span>
                        <span className="m-dots" />
                        <span>{j + 2}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <footer className="m-folio">— {i + 1} —</footer>
          </article>
        ))}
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
