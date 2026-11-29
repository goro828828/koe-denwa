/**
 * 通話の台本（声だけの版）
 *
 * 文字の選択肢はない。未来の自分の問いかけに、10秒ずつ声で答える（録りなおしはしない。飾らないまま残す）。
 * 流れ（2〜3分）：
 *   もしもし → 時間帯のひとこと → 今日はどんな一日？（声）
 *   → （あれば）前のテープが返ってくる → まわりを1つだけ感じて、声で伝える（音の回は、まわりの音そのものを録る）
 *   → 10年後の自分に、ひとこと（声） → またね
 *
 * 未来の自分は名前を知らない（記入はなし）。「きみ」と呼ぶ。
 * 台詞は人が書いたもの。生成AIも合成音声も使わない。
 */
import type { ClipKind, Sense, Tape } from './lib/store'
import { agoLabel } from './lib/store'

export type Step =
  | { kind: 'say'; lines: string[] }
  /** 声で答える。label はテープのラベルに書く問い */
  | { kind: 'listen'; clip: ClipKind; label: string; ack: string[]; skipAck: string[]; ambient?: boolean }
  | { kind: 'return'; tape: Tape }

export interface CallCtx {
  index: number
  hour: number
  sense: Sense
  returning?: Tape
}

export const SENSE_ORDER: Sense[] = ['hear', 'see', 'smell', 'air']

const SENSE: Record<Sense, { noun: string; ask: string[]; label: string; ack: string; ambient?: boolean }> = {
  hear: {
    noun: '音',
    ask: ['ちょっとだけ目を閉じて、まわりの音を聞いてみて。', '……その音、10秒だけ、こっちにも聞かせて。話さなくていいから。'],
    label: 'そっちの音を、10秒',
    ack: '……ああ。この音、懐かしいな。',
    ambient: true,
  },
  see: {
    noun: '景色',
    ask: ['ちょっとだけ画面から目を離して、まわりを見てみて。', '何が見えた？ 声で教えて。'],
    label: '今、何が見える？',
    ack: '……そっか。目に浮かぶよ。',
  },
  smell: {
    noun: '匂い',
    ask: ['ちょっとだけ深く息を吸って、まわりの匂いをかいでみて。', 'どんな匂いだった？'],
    label: 'どんな匂いがする？',
    ack: '……そっか。匂いって、ずっと覚えてるんだよね。',
  },
  air: {
    noun: '空気',
    ask: ['ちょっとだけ手を止めて、肌にふれる空気を感じてみて。', 'あったかい？ つめたい？ 声で教えて。'],
    label: 'そっちの空気は、どんな感じ？',
    ack: '……そっか。その空気、こっちまで届いた気がする。',
  },
}

function timeLine(hour: number): string {
  if (hour < 4) return 'そっちは、もう真夜中なんだね。……起きててくれて、ありがとう。'
  if (hour < 10) return 'そっちは、朝なんだね。……朝の空気、なんだか懐かしいな。'
  if (hour < 16) return 'そっちは、昼間なんだね。……明るい時間に話すの、ちょっと不思議。'
  if (hour < 19) return 'そっちは、夕方なんだね。……そのくらいの時間の空、好きだったな。'
  return 'そっちは、夜なんだね。……一日、おつかれさま。'
}

const SKIP = ['うん、いいよ。……話せないときも、あるよね。']

export function buildCall(c: CallCtx): Step[] {
  const s = SENSE[c.sense]
  const steps: Step[] = [
    {
      kind: 'say',
      lines:
        c.index === 1
          ? ['……もしもし。', '……聞こえる？', '10年後の、きみだよ。', '急にごめん。……今日のこと、声で聞かせてほしくて。']
          : ['もしもし。……また、つながったね。', `きみからすると、${c.index}回目の電話だね。`],
    },
    { kind: 'say', lines: [timeLine(c.hour), '今日は、どんな一日だった？', '10秒だけ。思ったまま、話して。'] },
    {
      kind: 'listen',
      clip: 'day',
      label: '今日は、どんな一日だった？',
      ack: ['……うん。ちゃんと聞いた。', 'その声、なんだか懐かしいな。'],
      skipAck: SKIP,
    },
  ]
  if (c.returning) {
    steps.push(
      { kind: 'say', lines: ['……そういえばね。', `${agoLabel(c.returning.at)}のきみの声、こっちに届いてたんだ。`, '一緒に、聞いてみよう。'] },
      { kind: 'return', tape: c.returning },
      { kind: 'say', lines: ['……懐かしいな。', 'この日のこと、こっちでは、もうあんまり覚えてないんだ。', 'だから、残してくれて、ありがとう。'] },
    )
  }
  steps.push(
    { kind: 'say', lines: [c.index === 1 ? 'ひとつ、お願いしていい？' : '今日も、ひとつお願いしていい？', ...s.ask] },
    { kind: 'listen', clip: 'sense', label: s.label, ack: [s.ack], skipAck: ['うん、大丈夫。'], ambient: s.ambient },
    { kind: 'say', lines: [`今、そっちにある${s.noun}。`, `こっちからしたら、もう戻れない時間の${s.noun}なんだよ。`, 'でも、きみは今、そこにいるんだね。'] },
    { kind: 'say', lines: ['最後にね。', '……10年後の自分に、ひとこと。'] },
    {
      kind: 'listen',
      clip: 'last',
      label: '10年後の自分に、ひとこと',
      ack: ['……うん。全部、ちゃんと届いた。', 'しばらくしたら、今日の声、きみにも返すね。'],
      skipAck: ['うん。……今日は、話してくれただけで十分。'],
    },
    { kind: 'say', lines: ['……あ、そろそろ切れそう。', '今日、話せてよかった。', '……またね。'] },
  )
  return steps
}
