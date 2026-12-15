/**
 * 屋根裏の物にふれる（ホームで、写真の中の物を押すと、その物の寄りの絵に変わって、音とひとこと）
 *
 * 場所は、写真（864×1536）の座標の四角で持つ。朝・昼・夕・夜の写真は別々に作ったので、物の位置が少しずつちがう。
 * ひとことは人が書く（生成AIは使わない）。いまは仮の文が入っているので、差しかえること。
 * count（テープを聞いた本数）で、ひとことを変えられる：テープの中の「屋根裏の手がかり」（story.ts の CLUE）とつなげる。
 */
import type { TimeOfDay } from './Room'

export type Thing = 'radio' | 'desk' | 'fan' | 'books' | 'suitcase' | 'box'

type Rect = [x0: number, y0: number, x1: number, y1: number]

export const SPOTS: Record<TimeOfDay, Record<Thing, Rect[]>> = {
  morning: {
    radio: [[340, 722, 515, 815]],
    desk: [[228, 805, 625, 1075]],
    books: [[655, 1035, 790, 1235], [0, 1120, 100, 1230]],
    fan: [[735, 880, 864, 1110]],
    suitcase: [[745, 1150, 864, 1440]],
    box: [[0, 700, 110, 800], [0, 975, 100, 1110], [0, 1195, 155, 1355], [688, 872, 760, 1030]],
  },
  noon: {
    radio: [[340, 700, 525, 800]],
    desk: [[232, 790, 630, 1055]],
    books: [[628, 958, 864, 1200], [0, 800, 100, 910]],
    fan: [[655, 825, 765, 1020]],
    suitcase: [[0, 1100, 150, 1420]],
    box: [[0, 690, 95, 800], [0, 1010, 160, 1100], [760, 1195, 864, 1420]],
  },
  evening: {
    radio: [[338, 660, 535, 770]],
    desk: [[228, 755, 660, 1000]],
    books: [[655, 1058, 864, 1290]],
    fan: [[665, 840, 800, 1042]],
    suitcase: [[790, 905, 864, 1058]],
    box: [[0, 730, 155, 850], [100, 830, 265, 1200]],
  },
  night: {
    radio: [[338, 730, 515, 826]],
    desk: [[225, 815, 652, 1090]],
    books: [[668, 1140, 864, 1536], [0, 1350, 85, 1536]],
    fan: [[738, 745, 864, 955]],
    suitcase: [[700, 955, 864, 1080]],
    box: [[0, 385, 130, 520], [88, 825, 225, 1095], [0, 1130, 175, 1400], [815, 1015, 864, 1140]],
  },
}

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

/**
 * ふれたときのひとこと。【仮】ここは人が書いて差しかえる。
 * 配列の中から、count（テープを聞いた本数）がいちばん近い（以下で最大の）ものを使う。
 */
const LINES: Record<Thing, { from: number; text: string }[]> = {
  radio: [{ from: 0, text: '（仮）ラジカセのひとこと' }],
  suitcase: [{ from: 0, text: '（仮）トランクのひとこと' }],
  desk: [{ from: 0, text: '（仮）机のひとこと' }],
  books: [{ from: 0, text: '（仮）雑誌の束のひとこと' }],
  fan: [{ from: 0, text: '（仮）扇風機のひとこと' }],
  // 4本目のテープ「そのへんの段ボール、まだ開けてないでしょ。……開けなくていいよ。」のあとで変わる
  box: [
    { from: 0, text: '（仮）段ボールのひとこと' },
    { from: 4, text: '（仮）4本目を聞いたあとの、段ボールのひとこと' },
  ],
}

export function lineFor(thing: Thing, count: number) {
  const ls = LINES[thing].filter((l) => l.from <= count)
  return ls[ls.length - 1]?.text ?? ''
}
