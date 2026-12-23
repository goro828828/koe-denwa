/**
 * 屋根裏で見つかる小物（探索のおまけ。探索しなくても、会話はそれだけで成り立つ）。
 *
 * 2つの向きでテープとつながる：
 *  - 見つけた → 次のテープで、未来の自分がそれにふれる（told）
 *  - テープで匂わせた → その小物が屋根裏に出てくる（hint）。匂わせる小物は、匂わせるまで見つからない
 * テープには、1本に1つだけ差しこむ（未来の自分の小話のかわりに）。言葉は決まった台本。
 *
 * 入っている場所：鉛筆立て（鍵）・トランク（鍵がないと開かない。鍵のほかは、ぜんぶここからランダムに出てくる。手紙だけは、テープで匂わせたあと）。
 * 机の引き出しは開くだけで、何も入っていない。トランクからは、1日に1つまで（毎日すこしずつ見つかる）
 * 見つけた物は、「テープの束」の「拾った物」のタブで、あとから見返せる
 */
import type { Finds } from './lib/store'

export type ItemId = 'key' | 'ticket' | 'photo' | 'letter' | 'button' | 'stamp' | 'marble' | 'coin'
/** 小物が入っている場所（探索でふれる物） */
export type ItemPlace = 'cup' | 'trunk' | 'drawer'

export interface Item {
  id: ItemId
  name: string
  place: ItemPlace
  /** 見つけたとき、探索の画面に出す言葉 */
  found: string[]
  /** 見つけたあとのテープで、未来の自分が言う言葉 */
  told: string[]
  /** テープの最後（さよならのあと）に匂わせる言葉と、何本目のテープから匂わせてよいか（ないときは、匂わせなくても見つかる） */
  hint?: { from: number; lines: string[] }
  /** これを見つけたあとでないと、見つからない */
  needs?: ItemId
}

export const ITEMS: Item[] = [
  {
    id: 'key',
    name: '小さな鍵',
    place: 'cup',
    found: ['鉛筆立ての底に、小さな鍵が入っていた。', '……どこの鍵だろう。'],
    told: ['……あの鍵、見つけたんだね。', 'どこの鍵かは……まだ、内緒。'],
    hint: { from: 2, lines: ['……あ、それと。', '机の上の、鉛筆立て。……底のほう、のぞいてみて。', 'いいもの、入ってるから。……じゃあ、またね。'] },
  },
  {
    id: 'ticket',
    name: 'いつかのチケット',
    place: 'trunk',
    found: ['古い映画のチケット。半券だけが残っている。', '……日付のところだけ、にじんで読めない。'],
    told: ['……チケット、見つけたんだ。', 'あの映画、……いつか、一緒に観ようね。'],
  },
  {
    id: 'photo',
    name: '一枚の写真',
    place: 'trunk',
    found: ['屋根裏の窓から撮った写真。', '……でも、外の景色が、少しちがう。'],
    told: ['……あの写真、見たんだね。', '窓の外、ちがったでしょ。……そのうち、分かるよ。'],
  },
  {
    id: 'letter',
    name: '封をしたままの手紙',
    place: 'trunk',
    found: ['トランクのふたの裏に、手紙が一通はさまっていた。', '封は、まだ開いていない。'],
    told: ['……手紙、見つけちゃったか。', 'まだ、開けなくていいよ。……開けるときは、ちゃんと分かるから。'],
    hint: { from: 6, lines: ['……あ、それと。', 'トランクの、ふたの裏。見たこと、ある？', '……ちょっとした、すき間があるんだ。……じゃあ、またね。'] },
  },
  {
    id: 'button',
    name: '木のボタン',
    place: 'trunk',
    found: ['トランクの隅に、木のボタンがひとつ。', '……何の服のだろう。'],
    told: ['……トランクのボタン、見つけた？', 'あれね、気に入ってた上着のなんだ。'],
  },
  {
    id: 'stamp',
    name: '使っていない切手',
    place: 'trunk',
    found: ['使っていない切手が一枚。', '……海の絵がかいてある。'],
    told: ['……あの切手、まだ使ってないんだ。', '出したい手紙、そのうち、できるといいね。'],
  },
  {
    id: 'marble',
    name: 'ビー玉',
    place: 'trunk',
    found: ['トランクの角で、ビー玉がころがった。', '……光にかざすと、中に小さな泡がある。'],
    told: ['……ビー玉、ころがってたでしょ。', 'あれ、窓にかざすと、きれいなんだよ。'],
  },
  {
    id: 'coin',
    name: '古い硬貨',
    place: 'trunk',
    found: ['見たことのない、古い硬貨。', '……年のところが、すり減っている。'],
    told: ['……トランクの硬貨、見た？', 'あれで、何が買えたんだろうね。'],
  },
]

/** 暦の上で同じ日か */
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** いま屋根裏で見つけられる小物（まだ見つけていない・匂わせが要るものは匂わせたあと・先に見つける物があるものは、そのあと） */
export function findable(f: Finds): Item[] {
  return ITEMS.filter((it) => !f.found[it.id] && (!it.hint || f.hinted.includes(it.id)) && (!it.needs || f.found[it.needs]))
}

/**
 * その場所で、いま見つかる小物（なければ undefined）。
 * トランク・引き出しは1日に1つまで。トランクは、見つけられる物の中からランダムに（引き出しには、もう何も入っていない）
 */
export function findAt(f: Finds, place: ItemPlace, now = new Date()): Item | undefined {
  const items = findable(f).filter((it) => it.place === place)
  if (!items.length) return undefined
  if (place !== 'cup' && ITEMS.some((it) => it.place === place && f.found[it.id] && sameDay(new Date(f.found[it.id]), now))) return undefined
  return place === 'trunk' ? items[Math.floor(Math.random() * items.length)] : items[0]
}

/**
 * テープに差しこむ話題。1本に、それぞれ1つまで：
 *  - told：見つけたのにまだ話していない小物（見つけた順）。途中の小話のかわりに
 *  - hint：まだ匂わせていない小物。テープの最後、さよならのあとに「……あ、それと。」と
 */
export type Topic = { kind: 'told' | 'hint'; id: ItemId; lines: string[] }
export function nextTopic(f: Finds): Topic | undefined {
  const told = ITEMS.filter((it) => f.found[it.id] && !f.told.includes(it.id)).sort((a, b) => f.found[a.id].localeCompare(f.found[b.id]))[0]
  return told && { kind: 'told', id: told.id, lines: told.told }
}
export function nextHint(f: Finds, index: number): Topic | undefined {
  const hint = ITEMS.find((it) => it.hint && index >= it.hint.from && !f.hinted.includes(it.id) && !f.found[it.id] && (!it.needs || f.found[it.needs]))
  return hint?.hint && { kind: 'hint', id: hint.id, lines: hint.hint.lines }
}

/** テープを聞き終えたら、話した・匂わせたことを残す */
export function afterTape(f: Finds, ...ts: (Topic | undefined)[]): Finds {
  for (const t of ts) if (t) f = t.kind === 'told' ? { ...f, told: [...f.told, t.id] } : { ...f, hinted: [...f.hinted, t.id] }
  return f
}
