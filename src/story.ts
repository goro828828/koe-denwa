/**
 * テープの台本（みらいテープ）
 *
 * 机の上の古いラジカセ。中のテープには、未来の自分の声が録音されている。
 * 録音のはずなのに、なぜかこちらの時間や季節を知っていて、こちらが答えると、ちゃんと返事が続く。
 * 台詞は決まっているが、テープ（録音）なので不自然ではない。むしろ「なぜか会話になっている」不思議さを大事にする。
 *
 * 返事は、答えの中身に触れずに成り立つ言葉にする（「……うん。」「やっぱり、そう言うと思った。」）。
 * 具体的に触れるのは、時刻・曜日・季節だけ（録音なのに、なぜ分かるのか、という不思議さの源）。
 *
 * 流れ（2〜3分）：
 *   テープが回りはじめる → 今の時間と季節を言い当てる → 今日はどんな一日？（録音）
 *   → （あれば）前のテープを巻き戻して聞く → まわりを1つだけ感じて、テープに入れる
 *   → 未来の自分に、ひとこと（録音） → テープが終わる
 *
 * 屋根裏の手がかり（CLUE）を、決まった本数目にだけ混ぜる。
 *
 * 台詞は決まった台本（その場で文章を作ることはしない）。声は合成音声を使わず、字幕で出す。
 */
import type { ClipKind, Sense, Tape, TapeEvent } from './lib/store'
import { agoLabel } from './lib/store'

export type Step =
  /** focus：この言葉のあいだ、カメラがラジカセのそのボタンに寄る（はじめてのテープで、答え方を教えるとき） */
  | { kind: 'say'; lines: string[]; focus?: 'rec' | 'toggle' }
  /** テープが止まり、録音を待つ。label はテープの中身の一覧に出す問い */
  | { kind: 'listen'; clip: ClipKind; label: string; ack: string[]; skipAck: string[]; ambient?: boolean }
  | { kind: 'return'; tape: Tape }

export interface TapeCtx {
  /** 何本目のテープか（1から） */
  index: number
  now: Date
  sense: Sense
  returning?: Tape
  /** 久しぶり（前のテープから30日以上）・真夜中（2〜4時台） */
  event?: TapeEvent
  /** ひとつ前のテープの日時（久しぶりのときに使う） */
  lastAt?: string
  /** 窓の外の天気（天気のボタンで許可したときだけ。晴れ・くもり・雨・雪） */
  weather?: string
  /** 答え方（テープを入れたときの設定）。文字のときは、答え方の説明や、声を前提にした頼み方を言いかえる */
  input?: 'voice' | 'text'
  /** 探索（3Dの屋根裏）からラジカセでテープを入れたとき：その探索でふれた物（'fan'・'radio'） */
  explored?: string[]
}

/** 探索のあとのテープ：未来の自分は、さっき屋根裏を見てまわっていたことを、なぜか知っている */
function exploredLines(touched: string[]): string[] {
  return touched.includes('fan')
    ? ['……さっき、屋根裏を見てまわってたでしょ。', 'あの扇風機、コードが繋がってないのに……少し、回ったよね。']
    : ['……さっき、屋根裏を見てまわってたでしょ。', 'ほこりっぽいけど……いい場所だよね、そこ。']
}

/** 録音のはずなのに、なぜか今の天気を言い当てる */
const WEATHER_LINE: Record<string, string> = {
  晴れ: '……そっちは、晴れてるんだね。窓のほう、明るいでしょ。',
  くもり: '……そっちは、くもってるんだね。静かな空の日だ。',
  雨: '……そっちは、雨なんだね。音で、分かるよ。',
  雪: '……雪、降ってるんだね。そっちは、寒いでしょ。',
}

/**
 * 屋根裏の手がかり：未来の自分は、なぜかこの屋根裏のことを知っている（ずっと、ここに来ている？）。
 * 決まった本数目のテープでだけ、ひとこと混ざる。答えは言わない。
 */
const CLUE: Record<number, string[]> = {
  2: ['窓、少し立て付けが悪いよね。……強めに押すと、開くから。'],
  3: ['そのラジカセ、録音のボタンだけ、ちょっと固いでしょ。'],
  4: ['そのへんの段ボール、まだ開けてないでしょ。……開けなくていいよ。'],
  5: ['……このテープ、ずっとこの部屋に置いてあるんだ。'],
  10: ['そっちの声、ここで何度も聞いてるよ。……同じ机の前で。'],
}

export const SENSE_ORDER: Sense[] = ['hear', 'see', 'smell', 'air']

const WEEKDAY = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日']

function timeWord(h: number) {
  if (h < 4) return '真夜中'
  if (h < 10) return '朝'
  if (h < 16) return '昼間'
  if (h < 19) return '夕方'
  return '夜'
}
function seasonWord(m: number) {
  if (m >= 3 && m <= 5) return '春'
  if (m >= 6 && m <= 8) return '夏'
  if (m >= 9 && m <= 11) return '秋'
  return '冬'
}
/** 時間帯に合わせた、ひとこと */
function timeTouch(h: number) {
  if (h < 4) return 'こんな時間まで、起きてたんだね。'
  if (h < 10) return '朝の空気って、あとから思い出すと、なんだか懐かしいんだ。'
  if (h < 16) return '明るい時間に、このテープを回すなんて、ちょっと意外。'
  if (h < 19) return 'そのくらいの時間の空、好きだったな。'
  return '一日、おつかれさま。'
}

const SENSE: Record<Sense, { noun: string; ask: string[]; askText?: string[]; label: string; labelText?: string; ack: string[]; ambient?: boolean }> = {
  hear: {
    noun: '音',
    ask: ['少しだけ、目を閉じて。', '……そっちの音、10秒だけ、このテープに入れてくれる？ 話さなくていいから。'],
    askText: ['少しだけ、目を閉じて。', '……そっちで、今、何が聞こえる？ 書いてみて。'],
    labelText: '今、聞こえている音',
    label: 'そっちの音を、10秒',
    ack: ['……ああ。この音。', '……ずっと、覚えてる。'],
    ambient: true,
  },
  see: {
    noun: '景色',
    ask: ['少しだけ、画面から目を離して。まわりを見てみて。', '……何が見えた？ テープに、話してみて。'],
    askText: ['少しだけ、画面から目を離して。まわりを見てみて。', '……何が見えた？ 書いてみて。'],
    label: '今、何が見える？',
    ack: ['……うん。', '目を閉じると、こっちにも見える気がする。'],
  },
  smell: {
    noun: '匂い',
    ask: ['少しだけ、深く息を吸ってみて。', '……どんな匂いがした？'],
    label: 'どんな匂いがする？',
    ack: ['……そっか。', '匂いって、不思議なくらい、ずっと覚えてるんだよ。'],
  },
  air: {
    noun: '空気',
    ask: ['少しだけ、手を止めて。肌にふれる空気を、感じてみて。', '……あったかい？ つめたい？'],
    label: 'そっちの空気は、どんな感じ？',
    ack: ['……うん。', 'その空気、こっちまで届いた気がする。'],
  },
}

/** 「今日はどんな一日？」への返事（回ごとに入れ替える。どんな答えにも合う言葉） */
const DAY_ACK: string[][] = [
  ['……うん。', '……ふふ。やっぱり、そう言うと思った。'],
  ['……そっか。', '覚えてるよ。その日の、その感じ。'],
  ['……うん。', 'その声、なんだか懐かしいな。'],
  ['……そっか。そういう日だったんだね。', '……大丈夫。ちゃんと、ここまで来てるよ。'],
]

/** 暦の上で、何日あいたか（同じ日なら0） */
function daysApart(iso: string, now: Date) {
  const a = new Date(iso)
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.round((day(now) - day(a)) / 864e5)
}

/**
 * 2本目のあいさつ（1本目からの間で変える）。
 * 同じ日：またかけてきてくれた ／ 1〜2日：◯日ぶり ／ 3日以上：久しぶり（30日以上は longago のあいさつ）
 */
function secondHello(lastAt: string, now: Date, when: string): string[] {
  const d = daysApart(lastAt, now)
  if (d <= 0) return ['……お？　また、かけてきてくれたの？', '……うれしい。', '2本目のテープだね。']
  if (d < 3) return ['……あ。また、回ってる。', `${d}日ぶりだね。`, `2本目のテープ。今日は、${when}`]
  return ['……あ。回ってる。', '……久しぶり。', `2本目のテープ。今日は、${when}`]
}

export function buildTape(c: TapeCtx): Step[] {
  const s = SENSE[c.sense]
  const h = c.now.getHours()
  const when = `${WEEKDAY[c.now.getDay()]}の、${timeWord(h)}。……${seasonWord(c.now.getMonth() + 1)}の。`
  const opening: Step =
    c.index === 1
      ? {
          kind: 'say',
          lines: [
            '……もしもし。……聞こえてる、かな。',
            '……拾ってくれたんだね、このテープ。',
            'これを聞いてるのは、ずっと前の自分、だよね。',
            `たぶん今は、${when}`,
            '……変なこと言ってるのは、分かってる。',
          ],
        }
      : c.index === 2 && c.lastAt && c.event !== 'longago'
        ? { kind: 'say', lines: secondHello(c.lastAt, c.now, when) }
      : c.event === 'longago' && c.lastAt
        ? {
            kind: 'say',
            lines: ['……あ。回ってる。', `……久しぶりだね。${agoLabel(c.lastAt).replace('前', '')}ぶり、かな。`, '待ってたわけじゃないよ。……でも、うれしい。', `${c.index}本目のテープ。今日は、${when}`],
          }
        : c.event === 'midnight'
          ? {
              kind: 'say',
              lines: ['……あ。こんな時間に、回してくれたんだ。', '……小さい声で、話そうか。', `${c.index}本目のテープ。今日は、${when}`],
            }
          : {
              kind: 'say',
              lines: ['……あ。また、回ってる。', `${c.index}本目のテープだね。`, `今日は、${when}`],
            }
  const steps: Step[] = [
    opening,
    ...(CLUE[c.index] ? [{ kind: 'say', lines: CLUE[c.index] } as Step] : []),
    ...(c.weather && WEATHER_LINE[c.weather] ? [{ kind: 'say', lines: [WEATHER_LINE[c.weather]] } as Step] : []),
    ...(c.explored ? [{ kind: 'say', lines: exploredLines(c.explored) } as Step] : []),
    {
      kind: 'say',
      lines: [
        // 1本目は「変なこと言ってるのは、分かってる。」から、「……それより、」で今日の話へ
        c.event === 'midnight' && c.index > 1 ? '……そっちも、外は静かでしょ。' : `${c.index === 1 ? '……それより、' : ''}${timeTouch(h)}`,
        '……ねえ。今日は、どんな一日だった？',
      ],
    },
    // 1本目だけ、答え方を、聞いたすぐあとに。カメラが録音ボタン → 答え方の切り替えへ寄る
    ...((c.index === 1
      ? c.input === 'text'
        ? [
            { kind: 'say', lines: ['このテープ、言葉を書きこむこともできるんだ。', '下に書いて答えてくれたら、ちゃんと、こっちに届くから。'] },
            { kind: 'say', lines: ['……声で話したくなったら、上の、ここ。', '押すと、声に変えられるよ。'], focus: 'toggle' },
            { kind: 'say', lines: ['……それで。今日は、どんな一日だった？'] },
          ]
        : [
            { kind: 'say', lines: ['このテープ、録音もできるんだ。', '赤いボタンを押して答えてくれたら、ちゃんと、こっちに届くから。'], focus: 'rec' },
            { kind: 'say', lines: ['……声を出しにくいときは、上の、ここ。', '押すと、文字でも答えられるよ。'], focus: 'toggle' },
            { kind: 'say', lines: ['……それで。今日は、どんな一日だった？'] },
          ]
      : []) as Step[]),
    {
      kind: 'listen',
      clip: 'day',
      label: '今日は、どんな一日だった？',
      ack: DAY_ACK[(c.index - 1) % DAY_ACK.length],
      skipAck: ['……答えなくても、いいよ。', 'その静けさも、ちゃんとテープに入ってるから。'],
    },
  ]
  if (c.returning && c.index === 2) {
    // 2本目：1本目の「いつかの自分に、ひとこと」を、すぐに返す。まだ日が浅いので「懐かしい」「覚えてない」は言わない
    const d = daysApart(c.returning.at, c.now)
    steps.push(
      { kind: 'say', lines: ['……ねえ。', `${d <= 0 ? 'さっき' : d < 7 ? `${d}日前に` : agoLabel(c.returning.at, c.now) + 'に'}録ったテープ、まだ持ってる？`, 'ちょっと、巻き戻してみて。'] },
      { kind: 'return', tape: c.returning },
      { kind: 'say', lines: ['……ふふ。', '残してくれて、ありがとう。'] },
    )
  } else if (c.returning) {
    steps.push(
      { kind: 'say', lines: ['……ねえ。', `${agoLabel(c.returning.at)}に録ったテープ、まだ持ってる？`, 'ちょっと、巻き戻してみて。'] },
      { kind: 'return', tape: c.returning },
      { kind: 'say', lines: ['……懐かしいな。', 'その日のこと、こっちでは、もうあんまり覚えてないんだ。', 'だから、残してくれて、ありがとう。'] },
    )
  }
  steps.push(
    { kind: 'say', lines: [c.index === 1 ? 'ひとつ、お願いしていい？' : '今日も、ひとつお願いしていい？', ...(c.input === 'text' && s.askText ? s.askText : s.ask)] },
    { kind: 'listen', clip: 'sense', label: c.input === 'text' && s.labelText ? s.labelText : s.label, ack: s.ack, skipAck: ['……うん、大丈夫。'], ambient: s.ambient },
    { kind: 'say', lines: [`今、そっちにある${s.noun}。`, `こっちからしたら、もう戻れない時間の${s.noun}なんだよ。`, '……でも、きみは今、そこにいるんだね。'] },
    { kind: 'say', lines: ['……最後に。', 'いつかの自分に、ひとこと。'] },
    {
      kind: 'listen',
      clip: 'last',
      label: 'いつかの自分に、ひとこと',
      ack: ['……うん。ちゃんと、録れた。', 'このテープ、大事にしてね。……いつか、また巻き戻すから。'],
      skipAck: ['……うん。今日は、聞いてくれただけで、十分。'],
    },
    { kind: 'say', lines: ['……そろそろ、テープが終わる。', 'ケースのカードに、ひとこと書いておいたよ。……取り出したら、見てみて。'] },
    {
      kind: 'say',
      lines: c.event === 'midnight' ? ['……もう遅いから、あったかくして、寝てね。', '……おやすみ。'] : ['また、なんでもない日に、再生して。', '……じゃあね。'],
    },
  )
  return steps
}

/**
 * ラベルに書いてある、未来の自分の一行（書き言葉）。
 * 声の中身は分からないので、その日の出来事・まわりの何を感じたか・声を残したかで選ぶ。
 */
const SENSE_LINE: Record<Sense, string> = {
  hear: '今日の、そっちの音。それが、いつか懐かしい音になる。',
  see: '今日見えた景色。それが、いつか懐かしい景色になる。',
  smell: '今日の匂いを、覚えておいて。匂いは、いちばん長く残るから。',
  air: '今日の空気の温度。それも、ちゃんと今日の一部だった。',
}
export function labelLine(c: TapeCtx, recorded: ClipKind[]): string {
  if (c.event === 'midnight') return '眠れない夜も、ちゃんと一日の続きだった。'
  if (c.event === 'longago') return '久しぶりの今日も、ちゃんと続いていた。'
  if (recorded.length === 0) return 'なんでもない今日も、いつかの思い出になる。'
  if (recorded.includes('sense')) return SENSE_LINE[c.sense]
  return 'この声を、いつかの自分は、ちゃんと覚えている。'
}
