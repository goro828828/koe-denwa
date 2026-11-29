/**
 * 通話の台本（10年後の自分）
 *
 * 流れ（2分ほど）：
 *   もしもし → 時間帯のひとこと → 今日はどんな一日？ → もう一歩だけ聞く
 *   → （あれば）前に残した声が返ってくる → まわりを1つだけ感じる → 今日のひとことを声で残す → またね
 *
 * 台詞は人が書いたもの。生成AIは使わない。
 */
import type { CallRecord, Profile, Sense } from './lib/store'
import { agoLabel } from './lib/store'

export interface Choice {
  label: string
  value: string
  reply?: string[]
}

export type Step =
  | { kind: 'say'; lines: string[] }
  | { kind: 'choose'; key: string; choices: Choice[] }
  | { kind: 'return'; record: CallRecord }
  | { kind: 'record' }
  | { kind: 'final'; line: string }

export interface CallCtx {
  profile: Profile
  /** 何回目の通話か（1から） */
  index: number
  hour: number
  sense: Sense
  /** 今日返す、前の記録 */
  returning?: CallRecord
}

const YEARS = 10

const SENSE: Record<Sense, { noun: string; ask: string; did: string; now: string }> = {
  see: { noun: '景色', ask: 'ちょっとだけ画面から目を離して、まわりの景色を見てみて。', did: '（まわりの景色を見てみた）', now: '今見えた景色。' },
  hear: { noun: '音', ask: 'ちょっとだけ目を閉じて、まわりの音を聞いてみて。', did: '（耳をすませてみた）', now: '今聞こえた音。' },
  smell: { noun: '匂い', ask: 'ちょっとだけ深く息を吸って、まわりの匂いをかいでみて。', did: '（匂いをかいでみた）', now: '今かいだ匂い。' },
  air: { noun: '空気', ask: 'ちょっとだけ手を止めて、肌にふれる空気を感じてみて。', did: '（空気を感じてみた）', now: '今ふれた空気。' },
}
export const SENSE_ORDER: Sense[] = ['see', 'hear', 'smell', 'air']

function timeLine(hour: number): string {
  if (hour < 4) return 'そっちは、もう真夜中なんだね。……起きててくれて、ありがとう。'
  if (hour < 10) return 'そっちは、朝なんだね。……朝の空気、なんだか懐かしいな。'
  if (hour < 16) return 'そっちは、昼間なんだね。……明るい時間に話すの、ちょっと不思議。'
  if (hour < 19) return 'そっちは、夕方なんだね。……そのくらいの時間の空、好きだったな。'
  return 'そっちは、夜なんだね。……一日、おつかれさま。'
}

/** 今日の一日 → もう一歩だけ聞く */
const FOLLOW: Record<string, { ask: string[]; key: string; choices: Choice[] }> = {
  usual: {
    ask: ['今日、いちばん長く一緒にいたのは、誰？'],
    key: 'with',
    choices: [
      { label: '友だち', value: 'friend', reply: ['そっか。……何を話したかより、一緒にいたことのほうが、あとで残るんだよね。'] },
      { label: '家族', value: 'family', reply: ['そっか。……いつもの声って、いつか、いちばん懐かしい声になるんだ。'] },
      { label: '学校や職場の人', value: 'peer', reply: ['毎日会う顔か。……それも、いつか懐かしい顔になるんだよ。'] },
      { label: 'ひとりの時間が長かった', value: 'alone', reply: ['うん。……ひとりで過ごした時間も、ちゃんと覚えてるよ。'] },
    ],
  },
  good: {
    ask: ['いいね。……それって、どんなこと？'],
    key: 'good',
    choices: [
      { label: 'おいしいものを食べた', value: 'food', reply: ['ふふ。……味って、意外とずっと覚えてるんだよ。'] },
      { label: '人とのこと', value: 'people', reply: ['そっか。……そういうのが、いちばん残るんだよね。'] },
      { label: '景色や天気がよかった', value: 'sky', reply: ['いいな。……その日の空、こっちまで見えた気がする。'] },
      { label: 'ひみつ', value: 'secret', reply: ['ふふ、ひみつか。……それもいいね。'] },
    ],
  },
  tired: {
    ask: ['そっか。……何に、いちばん疲れた？'],
    key: 'tired',
    choices: [
      { label: '人に気をつかった', value: 'people', reply: ['そっか。……気をつかえるのは、やさしいからだよ。'] },
      { label: 'やることが多かった', value: 'busy', reply: ['うん。……全部できなくても、ちゃんと進んでたよ。'] },
      { label: 'なんとなく', value: 'vague', reply: ['なんとなく、か。……そういう日も、あるよね。'] },
      { label: '言いたくない', value: 'skip', reply: ['うん、いいよ。……聞かないでおくね。'] },
    ],
  },
  unsure: {
    ask: ['じゃあね。……今日の天気、覚えてる？'],
    key: 'weather',
    choices: [
      { label: '晴れてた', value: 'sun', reply: ['晴れてたか。……そっちの空、ちょっと見てみたいな。'] },
      { label: 'くもってた', value: 'cloud', reply: ['くもりの日って、なんだか静かだよね。'] },
      { label: '雨だった', value: 'rain', reply: ['雨か。……雨の音、こっちでは、ちょっと懐かしいんだ。'] },
      { label: '覚えてない', value: 'none', reply: ['ふふ。……それくらい、普通の日だったんだね。'] },
    ],
  },
}

/** カードの表に残す一行（書き言葉。今日の一日と、もう一歩の答えから） */
const CARD: Record<string, string> = {
  'usual:friend': '友だちと過ごした、なんでもない時間。それが、いつか懐かしい思い出になる。',
  'usual:family': 'いつも聞いている家族の声。その声が、いつか懐かしい声になる。',
  'usual:peer': '毎日のように会う顔。その顔も、いつか懐かしい顔になる。',
  'usual:alone': 'ひとりで過ごした、今日の時間。その静けさも、ちゃんと心に残っている。',
  'good:food': 'おいしいものを食べた今日。その味を、いつか懐かしく思い出す。',
  'good:people': '人との、ちょっといいことがあった今日。そのうれしさを、覚えておきたい。',
  'good:sky': 'きれいな空を見た今日。その景色は、いつか大切な思い出になる。',
  'good:secret': 'ひみつの、いいことがあった今日。その気持ちは、自分だけのもの。',
  'tired:people': '人に気をつかって、疲れた今日。そのやさしさも、ちゃんと今日の一部だった。',
  'tired:busy': 'やることに追われた今日。それでも、今日はちゃんと進んでいた。',
  tired: '今日は、ここまでたどり着いた。それだけで、もう十分な一日だった。',
  unsure: 'うまく言葉にできなかった今日。そんな日も、ちゃんと自分の一日だった。',
  usual: 'なんでもない今日も、いつかの思い出になる。そんな一日を、今日も過ごした。',
  good: 'ちょっといいことがあった今日。その小さなうれしさを、覚えておきたい。',
}

export function cardLine(a: Record<string, string>): string {
  const f = FOLLOW[a.day]
  const second = f ? a[f.key] : undefined
  return CARD[`${a.day}:${second}`] ?? CARD[a.day] ?? CARD.usual
}

/** 通話の台本。answers は通話中に埋まっていくので、関数で受け取る */
export function buildCall(c: CallCtx): ((a: Record<string, string>) => Step | null)[] {
  const name = c.profile.name
  const s = SENSE[c.sense]
  return [
    () => ({
      kind: 'say',
      lines:
        c.index === 1
          ? ['……もしもし。', `……聞こえる？ ${YEARS}年後の、${name}だよ。`, '急にごめんね。……少しだけ、今日の話を聞かせてほしくて。']
          : ['もしもし。……また、つながったね。', `そっちからすると、${c.index}回目の電話だね。`],
    }),
    () => ({ kind: 'say', lines: [timeLine(c.hour), '今日は、どんな一日だった？'] }),
    () => ({
      kind: 'choose',
      key: 'day',
      choices: [
        { label: 'いつもどおりだったよ', value: 'usual', reply: ['そっか。いつもどおり、か。', '……その「いつもどおり」が、こっちからは、いちばん懐かしいんだ。'] },
        { label: 'ちょっといいことがあった', value: 'good' },
        { label: '少し疲れたかも', value: 'tired', reply: ['そっか。……おつかれさま。'] },
        { label: 'うまく言えない', value: 'unsure', reply: ['うん、それでいいよ。……言葉にならない日も、ちゃんと一日だから。'] },
      ],
    }),
    (a) => ({ kind: 'say', lines: FOLLOW[a.day].ask }),
    (a) => ({ kind: 'choose', key: FOLLOW[a.day].key, choices: FOLLOW[a.day].choices }),
    // 前に残した声が、返ってくる
    () =>
      c.returning
        ? { kind: 'say', lines: ['……そういえばね。', `${agoLabel(c.returning.at)}の${name}の${c.returning.voice ? '声' : '言葉'}、こっちに届いてたんだ。`, '一緒に、聞いてみようか。'] }
        : null,
    () => (c.returning ? { kind: 'return', record: c.returning } : null),
    () =>
      c.returning
        ? { kind: 'say', lines: ['……懐かしいな。', 'そのころのこと、こっちでは、もうあんまり覚えてないんだ。', 'だから、残してくれて、ありがとう。'] }
        : null,
    // まわりを1つだけ感じる
    () => ({ kind: 'say', lines: [c.index === 1 ? 'ひとつ、お願いしていい？' : '今日も、ひとつお願いしていい？', s.ask] }),
    () => ({
      kind: 'choose',
      key: 'sense',
      choices: [
        { label: s.did, value: 'done' },
        { label: '（今は、できないかも）', value: 'cannot', reply: ['うん、大丈夫。……じゃあ、そのまま少しだけ聞いて。'] },
      ],
    }),
    (a) => ({
      kind: 'say',
      lines: [a.sense === 'cannot' ? `今、そっちにある${s.noun}。` : s.now, `こっちからしたら、もう戻れない時間の${s.noun}なんだよ。`, `でも、${name}は今、そこにいるんだね。`],
    }),
    // 今日のひとことを残す
    () => ({ kind: 'say', lines: ['最後にね。……今日のひとことを、声で残してくれる？', '10秒だけ。なんでもいいよ。……誰にも聞かせないから。'] }),
    () => ({ kind: 'record' }),
    (a) => ({
      kind: 'say',
      lines:
        a.keep === 'voice'
          ? ['……うん。ちゃんと、届いた。', 'しばらくしたら、この声、そっちにも返すね。']
          : a.keep === 'text'
            ? ['……うん。ちゃんと、受け取った。', 'しばらくしたら、この言葉、そっちにも返すね。']
            : ['うん、いいよ。……今日は、話してくれただけで十分。'],
    }),
    () => ({ kind: 'say', lines: ['……あ、そろそろ切れそうだね。', '今日、話せてよかった。'] }),
    (a) => ({ kind: 'final', line: cardLine(a) }),
    () => ({ kind: 'say', lines: ['また、なんでもない日の話、聞かせてね。', '……じゃあ、またね。'] }),
  ]
}
