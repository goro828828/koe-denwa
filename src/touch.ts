/**
 * 屋根裏の物にふれる（ホームで、写真の中の物を押すと、その物の寄りの絵に変わって、音とひとこと）
 *
 * 場所は、写真（864×1536）の座標の四角で持つ。朝・昼・夕・夜の写真は別々に作ったので、物の位置が少しずつちがう。
 * 物どうし（机の鍵 → トランク）や、テープ（屋根裏の手がかり＝story.ts の CLUE、雑誌の話）とつながる。
 */
import type { TimeOfDay } from './Room'

export type Thing = 'radio' | 'desk' | 'fan' | 'books' | 'suitcase' | 'box'

type Rect = [x0: number, y0: number, x1: number, y1: number]

/** ふれられる場所（部屋の写真 864×1536 の座標。新しい部屋は、朝・昼・夕・夜で同じ配置） */
const LAYOUT: Record<Thing, Rect[]> = {
    radio: [[300, 660, 444, 724]],
    fan: [[552, 744, 684, 1000]],
    books: [[464, 986, 706, 1110]],
    suitcase: [[20, 1010, 340, 1360]],
    box: [[90, 864, 364, 1010]],
    desk: [[240, 716, 584, 940]],
  }

export const SPOTS: Record<TimeOfDay, Record<Thing, Rect[]>> = { morning: LAYOUT, noon: LAYOUT, evening: LAYOUT, night: LAYOUT }

/** 写真の点に、どの物があるか */
export function thingAt(time: TimeOfDay, x: number, y: number): Thing | null {
  const spots = SPOTS[time]
  for (const k of Object.keys(spots) as Thing[]) {
    if (spots[k].some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return k
  }
  return null
}

/** ふれた物へ寄るときの、カメラの先（ふれた四角のまんなか。扇風機は羽根の中心）と、寄りの強さ */
export function focusFor(time: TimeOfDay, thing: Thing, x: number, y: number, fan: { x: number; y: number }) {
  if (thing === 'fan') return { x: fan.x, y: fan.y + 20, zoom: 2.3 }
  const r = SPOTS[time][thing].find(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1) ?? SPOTS[time][thing][0]
  return { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, zoom: thing === 'desk' ? 1.7 : thing === 'radio' ? 2.6 : 2.1 }
}

/** ふれたときの音（Freesound の CC0 の録音を短く切ったもの） */
export const SOUND: Record<Thing, string> = {
  radio: 'touch/radio.mp3',
  suitcase: 'touch/suitcase.mp3',
  desk: 'touch/desk.mp3',
  books: 'touch/books.mp3',
  fan: 'touch/fan.mp3',
  box: 'touch/box.mp3',
}

/** 屋根裏で見つけたもの・したこと（この端末に覚えておく） */
export interface Attic {
  /** 机の引き出しで、鍵を見つけた */
  key?: boolean
  /** その鍵で、トランクを開けた */
  trunk?: boolean
  /** 4本目のあと、段ボールの前でためらった（次にふれると、ノートが見つかる） */
  boxWait?: boolean
  /** 段ボールの中のノートを見つけた */
  note?: boolean
  /** 雑誌を見た（次のテープで、未来の自分がそのことを言う。言ったら消す） */
  magazine?: boolean
}

export interface Reaction {
  /** 心の声（1行ずつ、少し間をおいて出る）。空なら何も出さない */
  lines: string[]
  /** 段ボールの中のノート（未来の自分の字で書いた、テープで言うことのメモ） */
  note?: string[]
  /** 覚えておくこと */
  set?: Partial<Attic>
}

/**
 * ノートの中身：未来の自分が、テープで言うことを書き留めたメモ。
 * 屋根裏の手がかり（story.ts の CLUE）を聞いた本数の分だけ書いてある（聞いていないことは、まだ読めない）
 */
const NOTE: { from: number; text: string }[] = [
  { from: 2, text: '窓のこと（強く押すと開く）' },
  { from: 3, text: '録音のボタンが固いこと' },
  { from: 4, text: '段ボールは、開けなくていい、と言うこと' },
  { from: 5, text: 'テープは、ずっとこの部屋に置いておくこと' },
  { from: 10, text: '同じ机の前で、何度も聞いている、と言うこと' },
]

/** 雑誌の特集：前のテープで頼んだ「まわりを感じる」お題と同じ */
const FEATURE: Record<string, string> = { hear: '耳をすます', see: '窓からの眺め', smell: '季節のにおい', air: '部屋の空気' }

/**
 * ふれたときの心の声と、そのとき起きること。
 * count：テープを聞いた本数 ／ attic：これまでに見つけたもの ／ lastSense：前のテープのお題 ／ month：今の月
 */
export function react(thing: Thing, c: { count: number; attic: Attic; lastSense?: string; month: number }): Reaction {
  const a = c.attic
  switch (thing) {
    // ラジカセ：テープを入れないと、何も起きない（ボタンの音だけ）
    case 'radio':
      return { lines: [] }
    // 机：3本目を聞いたあと、引き出しの奥に鍵
    case 'desk':
      if (a.key) return { lines: ['引き出しは、もうからっぽ。'] }
      if (c.count >= 3) return { lines: ['引き出しの奥に、小さな鍵がひとつ。', '……どこの鍵だろう。'], set: { key: true } }
      return { lines: ['引き出しが、少しだけ開いている。'] }
    // トランク：机の鍵で開く。中には「いつか」のテープが何本も
    case 'suitcase':
      if (a.trunk) return { lines: ['テープは、まだそこにある。', '……数えるのは、やめておいた。'] }
      if (a.key) return { lines: ['……あの鍵で、開いた。', '中には、カセットテープが何本も。', 'ラベルは全部、自分の字で「いつか」。'], set: { trunk: true } }
      return { lines: ['古いトランク。鍵がかかっている。'] }
    // 段ボール：4本目「……開けなくていいよ。」のあと、紙の束の下からノート
    case 'box': {
      const note = NOTE.filter((n) => n.from <= c.count).map((n) => n.text)
      if (a.note) return { lines: ['ノートを、もう一度ひらく。'], note }
      if (a.boxWait) return { lines: ['紙の束の下に、ノートが一冊。', '……自分の字だ。'], note, set: { note: true } }
      if (c.count >= 4) return { lines: ['……開けなくていい、って言ってたのは、', 'この箱のことかな。'], set: { boxWait: true } }
      return { lines: ['ふたは開いたまま。', '紙の束が、ぎっしり詰まっている。'] }
    }
    // 雑誌の束：今と同じ月の号。特集は、前のテープのお題と同じ
    case 'books':
      if (c.count === 0 || !c.lastSense) return { lines: ['古い雑誌が、ひもで縛ってある。'] }
      return {
        lines: [`いちばん上の一冊。${c.month}月号。`, `特集は「${FEATURE[c.lastSense] ?? '耳をすます'}」。`, '……この前のテープと、同じ話だ。'],
        set: { magazine: true },
      }
    // 扇風機：夏（6〜9月）と、それ以外
    case 'fan':
      return c.month >= 6 && c.month <= 9
        ? { lines: ['スイッチを入れると、ゆっくり回りだした。', '……まだ、動くんだ。'] }
        : { lines: ['冷たい風が、少しだけ。', '……この季節には、いらないか。'] }
  }
}
