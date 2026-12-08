/**
 * ラジカセの取扱説明書：画面の使い方を、図で説明するページ（ホームの左上から開く）。
 * アプリのヘルプではなく、屋根裏で見つけた古い説明書という見た目にする。
 * 余白の鉛筆の書きこみ（モギハ・ペン字）は、前にこのラジカセを使っていた誰かのもの。
 */
export function Manual({ onBack }: { onBack: () => void }) {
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

      <article className="manual-paper">
        <p className="manual-kicker">カセットテープレコーダー</p>
        <h3 className="manual-title">取扱説明書</h3>
        <p className="manual-pencil manual-pencil-top">いつかのテープ用</p>

        <h4 className="manual-h">各部の名前</h4>
        <figure className="manual-fig" aria-label="再生画面の図">
          <div className="mf-screen">
            <div className="mf-head">
              <span className="mf-count">2本目</span>
              <span className="mf-toggle">
                声／文字<i className="mf-num tl">1</i>
              </span>
              <span className="mf-lamp">
                <i className="mf-num up">2</i>
              </span>
              <span className="mf-remain">
                残り 2:25<i className="mf-num tr">3</i>
              </span>
            </div>
            <div className="mf-cassette">
              <span className="mf-label">いつか</span>
              <span className="mf-reel" />
              <span className="mf-reel" />
              <i className="mf-num tr">4</i>
            </div>
            <div className="mf-subs">
              <span className="mf-half left">
                ◀◀ 長押し<i className="mf-num in-l">5</i>
              </span>
              <span className="mf-line">……あ。また、回ってる。</span>
              <span className="mf-half right">
                押す ▶▶<i className="mf-num in-r">6</i>
              </span>
            </div>
            <div className="mf-keys">
              <span>◀◀</span>
              <span>▶</span>
              <span>▶▶</span>
              <span className="rec">●</span>
              <span>■</span>
              <i className="mf-num bottom">7</i>
            </div>
          </div>
        </figure>

        <ol className="manual-list">
          <li>
            <b>声／文字</b>　答え方を切り替える。テープの途中でも、いつでも変えられる（録音中だけは押せない）。
          </li>
          <li>
            <b>録音ランプ</b>　点滅したら、答える番。録音しているあいだは、赤く灯る。
          </li>
          <li>
            <b>残り時間</b>　テープ全体を3分として、あとどれくらいかを示す。
          </li>
          <li>
            <b>カセットの窓</b>　進むほど、左の巻きが細く、右が太くなる。終わり際には、透明なリーダーテープが見えてくる。
          </li>
          <li>
            <b>画面の左</b>　長く押すと、巻き戻しボタンの色が満ちて、離すまで巻き戻る。途中で離せば、何も起きない。
          </li>
          <li>
            <b>画面の右</b>　押しているあいだ、早送り。そのまま1秒押すと、早送りが固定される。
          </li>
          <li>
            <b>操作ボタン</b>　巻き戻し・再生・早送り・録音・停止。テープが終わると、「テープを取り出す」に変わる。
          </li>
        </ol>

        <h4 className="manual-h">答えるとき</h4>
        <table className="manual-table">
          <tbody>
            <tr>
              <th>声で</th>
              <td>● 録音を押して、10秒まで。■ 停止で止まる。録りなおしはできない。</td>
            </tr>
            <tr>
              <th>文字で</th>
              <td>下の紙に140字まで書いて、「届ける」。</td>
            </tr>
            <tr>
              <th>答えない</th>
              <td>▶ を押せば、そのまま先へ進む。</td>
            </tr>
          </tbody>
        </table>
        <p className="manual-pencil">答えなくても、ちゃんと続きを話してくれる。</p>

        <h4 className="manual-h">早送り・巻き戻し</h4>
        <table className="manual-table">
          <tbody>
            <tr>
              <th>▶▶</th>
              <td>押すと早送り（2倍）。1秒押し続けると、ボタンの色が一周して「固定」。もう一度押すと解除。固定は、テープが終わるまで続く。</td>
            </tr>
            <tr>
              <th>◀◀</th>
              <td>押すと、ひとつ前の言葉にもどる。続けて押すと、さらに戻る。答えを待っているときに押すと、問いかけを聞きなおせる。</td>
            </tr>
          </tbody>
        </table>
        <p className="manual-pencil">ずっと前に録ったテープのことを聞かれたら、◀◀。</p>

        <h4 className="manual-h">テープを取り出したら</h4>
        <p className="manual-text">
          ラベルには、その日の日付。ケースのカードには、番号・曜日・時間・天気と、向こうからのひとこと。自分でも20字まで書き足せる。しまったテープは、ホームの「テープの束」から、いつでも聞きなおせる。
        </p>

        <h4 className="manual-h">ホームの右上</h4>
        <p className="manual-text">
          天気のボタン。ふだんは、位置情報から今の天気を調べて、テープとカードに入れる（位置は残さない）。押すと、天気を入れないようにできる。もう一度押すと、また調べる。
        </p>

        <h4 className="manual-h">保管について</h4>
        <p className="manual-text">
          録音した声や書いた言葉は、この端末の中にだけ残る。どこにも送られず、ほかの誰にも届かない。「テープの束」の下から、すべて消すこともできる。
        </p>
      </article>
      {/* 使わせてもらっているフォント（カードとラベルまわりの字） */}
      <p className="fine credit manual-credit">
        カードの字：
        <a href="http://ahito.com/" target="_blank" rel="noopener noreferrer">
          モギハ・ペン字（ahito.com）
        </a>
      </p>
      <p className="fine credit manual-credit">
        まわりの音の録音（Freesound）：
        <a href="https://freesound.org/s/320519/" target="_blank" rel="noopener noreferrer">
          夕方のセミ　xserra「Tokyo-cicadas.wav」
        </a>
        （CC BY 4.0。長さを切り、音量をそろえて使用）。ほかは CC0：markystar（雨・セミ）、kvgarlic（そよ風）、LudwigMueller（強い風）、florianreichelt（小鳥）、RutgerMuller（虫の声）
      </p>
    </section>
  )
}
