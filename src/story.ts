/**
 * テープの台本（みらいテープ）
 *
 * 机の上の古いラジカセ。中のテープには、10年後の自分の声が録音されている。
 * 録音のはずなのに、なぜかこちらの時間や季節を知っていて、こちらが答えると、ちゃんと返事が続く。
 * 台詞は決まっているが、テープ（録音）なので不自然ではない。むしろ「なぜか会話になっている」不思議さを大事にする。
 *
 * 返事は、答えの中身に触れずに成り立つ言葉にする（「……うん。」「やっぱり、そう言うと思った。」）。
 * 具体的に触れるのは、時刻・曜日・季節だけ（録音なのに、なぜ分かるのか、という不思議さの源）。
 *
 * 流れ（2〜3分）：
 *   テープが回りはじめる → 今の時間と季節を言い当てる → 今日はどんな一日？（録音）
 *   → （あれば）前のテープを巻き戻して聞く → まわりを1つだけ感じて、テープに入れる
 *   → 10年後の自分に、ひとこと（録音） → テープが終わる
 *
 * 台詞は人が書いたもの。生成AIも合成音声も使わない。
 */
import type { ClipKind, Sense, Tape } from './lib/store'
import { agoLabel } from './lib/store'

export type Step =
  | { kind: 'say'; lines: string[] }
  /** テープが止まり、録音を待つ。label はテープの中身の一覧に出す問い */
  | { kind: 'listen'; clip: ClipKind; label: string; ack: string[]; skipAck: string[]; ambient?: boolean }
  | { kind: 'return'; tape: Tape }

export interface TapeCtx {
  /** 何本目のテープか（1から） */
  index: number
  now: Date
  sense: Sense
  returning?: Tape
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

const SENSE: Record<Sense, { noun: string; ask: string[]; label: string; ack: string[]; ambient?: boolean }> = {
  hear: {
    noun: '音',
    ask: ['少しだけ、目を閉じて。', '……そっちの音、10秒だけ、このテープに入れてくれる？ 話さなくていいから。'],
    label: 'そっちの音を、10秒',
    ack: ['……ああ。この音。', '……ずっと、覚えてる。'],
    ambient: true,
  },
  see: {
    noun: '景色',
    ask: ['少しだけ、画面から目を離して。まわりを見てみて。', '……何が見えた？ テープに、話してみて。'],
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

export function buildTape(c: TapeCtx): Step[] {
  const s = SENSE[c.sense]
  const h = c.now.getHours()
  const when = `${WEEKDAY[c.now.getDay()]}の、${timeWord(h)}。……${seasonWord(c.now.getMonth() + 1)}の。`
  const opening: Step =
    c.index === 1
      ? {
          kind: 'say',
          lines: [
            '……あ。回ってる。',
            'これを聞いてるのは、10年前の自分、だよね。',
            `たぶん今は、${when}`,
            '……変なこと言ってるのは、分かってる。',
            'このテープ、録音もできるんだ。',
            '赤いボタンを押して答えてくれたら、ちゃんと、こっちに届くから。',
          ],
        }
      : {
          kind: 'say',
          lines: ['……あ。また、回ってる。', `${c.index}本目のテープだね。`, `今日は、${when}`],
        }
  const steps: Step[] = [
    opening,
    { kind: 'say', lines: [timeTouch(h), '……ねえ。今日は、どんな一日だった？'] },
    {
      kind: 'listen',
      clip: 'day',
      label: '今日は、どんな一日だった？',
      ack: DAY_ACK[(c.index - 1) % DAY_ACK.length],
      skipAck: ['……答えなくても、いいよ。', 'その静けさも、ちゃんとテープに入ってるから。'],
    },
  ]
  if (c.returning) {
    steps.push(
      { kind: 'say', lines: ['……ねえ。', `${agoLabel(c.returning.at)}に録ったテープ、まだ持ってる？`, 'ちょっと、巻き戻してみて。'] },
      { kind: 'return', tape: c.returning },
      { kind: 'say', lines: ['……懐かしいな。', 'その日のこと、こっちでは、もうあんまり覚えてないんだ。', 'だから、残してくれて、ありがとう。'] },
    )
  }
  steps.push(
    { kind: 'say', lines: [c.index === 1 ? 'ひとつ、お願いしていい？' : '今日も、ひとつお願いしていい？', ...s.ask] },
    { kind: 'listen', clip: 'sense', label: s.label, ack: s.ack, skipAck: ['……うん、大丈夫。'], ambient: s.ambient },
    { kind: 'say', lines: [`今、そっちにある${s.noun}。`, `こっちからしたら、もう戻れない時間の${s.noun}なんだよ。`, '……でも、きみは今、そこにいるんだね。'] },
    { kind: 'say', lines: ['……最後に。', '10年後の自分に、ひとこと。'] },
    {
      kind: 'listen',
      clip: 'last',
      label: '10年後の自分に、ひとこと',
      ack: ['……うん。ちゃんと、録れた。', 'このテープ、大事にしてね。……いつか、また巻き戻すから。'],
      skipAck: ['……うん。今日は、聞いてくれただけで、十分。'],
    },
    { kind: 'say', lines: ['……そろそろ、テープが終わる。', 'また、なんでもない日に、再生して。', '……じゃあね。'] },
  )
  return steps
}
