/**
 * 屋根裏で見つかる小物（探索のおまけ。探索しなくても、会話はそれだけで成り立つ）。
 *
 * 2つの向きでテープとつながる：
 *  - 見つけた → 次のテープで、未来の自分がそれにふれる（told）
 *  - テープで匂わせた → その小物が屋根裏に出てくる（hint）。匂わせる小物は、匂わせるまで見つからない
 * テープには、1本に1つだけ差しこむ（未来の自分の小話のかわりに）。言葉は決まった台本。
 */
import type { Finds } from './lib/store'

export type ItemId = 'key'
/** 小物が入っている場所（探索でふれる物） */
export type ItemPlace = 'cup'

export interface Item {
  id: ItemId
  name: string
  place: ItemPlace
  /** 見つけたとき、探索の画面に出す言葉 */
  found: string[]
  /** 見つけたあとのテープで、未来の自分が言う言葉 */
  told: string[]
  /** テープで匂わせる言葉と、何本目のテープから匂わせてよいか（ないときは、はじめから見つかる） */
  hint?: { from: number; lines: string[] }
}

export const ITEMS: Item[] = [
  {
    id: 'key',
    name: '小さな鍵',
    place: 'cup',
    found: ['鉛筆立ての底に、小さな鍵が入っていた。', '……どこの鍵だろう。'],
    told: ['……あの鍵、見つけたんだね。', 'どこの鍵かは……まだ、内緒。'],
    hint: { from: 3, lines: ['……ねえ。机の上の、鉛筆立て。', '底のほう、のぞいてみて。……いいもの、入ってるから。'] },
  },
]

/** いま屋根裏で見つけられる小物（まだ見つけていない・匂わせが要るものは匂わせたあと） */
export function findable(f: Finds): Item[] {
  return ITEMS.filter((it) => !f.found[it.id] && (!it.hint || f.hinted.includes(it.id)))
}

/** テープに差しこむ話題：見つけたのにまだ話していない小物 → まだ匂わせていない小物 の順に1つ */
export type Topic = { kind: 'told' | 'hint'; id: ItemId; lines: string[] }
export function nextTopic(f: Finds, index: number): Topic | undefined {
  const told = ITEMS.find((it) => f.found[it.id] && !f.told.includes(it.id))
  if (told) return { kind: 'told', id: told.id, lines: told.told }
  const hint = ITEMS.find((it) => it.hint && index >= it.hint.from && !f.hinted.includes(it.id) && !f.found[it.id])
  if (hint && hint.hint) return { kind: 'hint', id: hint.id, lines: hint.hint.lines }
  return undefined
}

/** テープを聞き終えたら、話した・匂わせたことを残す */
export function afterTape(f: Finds, t: Topic | undefined): Finds {
  if (!t) return f
  return t.kind === 'told' ? { ...f, told: [...f.told, t.id] } : { ...f, hinted: [...f.hinted, t.id] }
}
