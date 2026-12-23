/**
 * 屋根裏で見つかる小物（探索のおまけ。探索しなくても、会話はそれだけで成り立つ）。
 *
 * 2つの向きでテープとつながる：
 *  - 見つけた → 次のテープで、未来の自分がそれにふれる（told）
 *  - テープで匂わせた → その小物が屋根裏に出てくる（hint）。匂わせる小物は、匂わせるまで見つからない
 * テープには、1本に1つだけ差しこむ（未来の自分の小話のかわりに）。言葉は決まった台本。
 *
 * 入っている場所：鉛筆立て（鍵）・トランク（鍵がないと開かない。鍵のほかは、ぜんぶここからランダムに出てくる（チケット・8枚の写真・手紙・切手・ビー玉・五円玉）。手紙だけは、テープで匂わせたあと）。
 * 机の引き出しは開くだけで、何も入っていない。トランクからは、1日に1つまで（毎日すこしずつ見つかる）
 * 見つけた物は、探索の画面の右上の袋から、あとから見返せる
 */
import type { Finds } from './lib/store'

/** 写真（トランクから出てくる、だれかの何気ない日の写真。絵は public/photos/） */
export type PhotoId = 'photo-dinner' | 'photo-birth' | 'photo-birthday' | 'photo-entrance' | 'photo-park' | 'photo-classroom' | 'photo-festival' | 'photo-way-home'
export type ItemId = 'key' | 'ticket' | PhotoId | 'letter' | 'stamp' | 'marble' | 'coin'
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
  /** 絵（public/ からのパス。写真は photos/、物は items/）。あれば、印のかわりに、この絵を見せる */
  img?: string
  /** 平たい紙の物（チケットなど）。写真と同じく、横いっぱいに見せる */
  flat?: boolean
  /** 紙の物（写真・チケット・手紙・切手）。拾った物の一覧で、マスキングテープでとめて見せる。ビー玉や鍵などの固い物は、とめない */
  paper?: boolean
}

const photo = (id: string, name: string, found: string[], told: string[]): Item => ({ id: `photo-${id}` as PhotoId, name, place: 'trunk', found, told, img: `photos/${id}.webp`, paper: true })

export const ITEMS: Item[] = [
  {
    id: 'key',
    name: '小さな鍵',
    place: 'cup',
    img: 'items/key.webp',
    found: ['鉛筆立ての底に、小さな鍵が入っていた。', '……どこの鍵だろう。'],
    told: ['……あの鍵、見つけたんだね。', 'どこの鍵かは……まだ、内緒。'],
    hint: { from: 2, lines: ['……あ、それと。', '机の上の、鉛筆立て。……底のほう、のぞいてみて。', 'いいもの、入ってるから。……じゃあ、またね。'] },
  },
  {
    id: 'ticket',
    name: 'テーマパークのチケット',
    place: 'trunk',
    img: 'items/ticket.webp',
    flat: true,
    paper: true,
    found: ['テーマパークのチケット。お城と観覧車の絵が、色あせている。', '……切り取り線は、まだ切られていない。'],
    told: ['……テーマパークのチケット、見つけたんだ。', '結局、行けなかったんだよね。……いつか、一緒に行こうね。'],
  },
  photo('dinner', '晩ごはんの写真', ['晩ごはんの写真。湯気の向こうに、カレーの皿。', '……どこにでもある、ふつうの夜。'], ['……晩ごはんの写真、見つけたんだ。', 'あんな夜が、いちばん懐かしいんだよね。']),
  photo('birth', '生まれた日の写真', ['生まれたばかりの、赤ちゃんの写真。', '……白い布に、くるまれている。'], ['……生まれた日の写真、見たんだね。', 'さすがに、覚えてないでしょ。……でも、みんな笑ってたって。']),
  photo('birthday', '誕生日の写真', ['誕生日のケーキの写真。', '……ろうそくの数は、ぼやけて数えられない。'], ['……誕生日の写真、見つけたんだ。', '何歳のときだったかな。……ケーキの味だけ、覚えてる。']),
  photo('entrance', '入学式の写真', ['桜の下の、入学式の写真。', '……門の前に、だれかが立っている。'], ['……入学式の写真、見たんだね。', 'あの日は、ずいぶん緊張してたな。']),
  photo('park', '近所の公園の写真', ['近所の公園の写真。ブランコと、落ち葉。', '……毎日、通っていた気がする。'], ['……公園の写真、見つけたんだ。', 'あのブランコ、もう、ないんだよ。']),
  photo('classroom', '教室の写真', ['だれもいない、教室の写真。', '……窓から、午後の光が入っている。'], ['……教室の写真、見たんだね。', 'なんでもない授業の日。……それが、いちばん思い出せないんだ。']),
  photo('festival', '夏祭りの写真', ['夏祭りの夜の写真。ちょうちんの灯りが、にじんでいる。', '……浴衣のだれかが、こちらを向いている。'], ['……お祭りの写真、見つけたんだ。', 'あの夜の音、まだ、少しだけ覚えてる。']),
  photo('way-home', '帰り道の写真', ['夕焼けの帰り道の写真。', '……いつも通った道。'], ['……帰り道の写真、見たんだね。', '何度も通った道なのに、写真はその一枚だけ。……もっと、撮っておけばよかった。']),
  {
    id: 'letter',
    name: '封をしたままの手紙',
    place: 'trunk',
    img: 'items/letter.webp',
    flat: true,
    paper: true,
    found: ['トランクのふたの裏に、手紙が一通はさまっていた。', '封は、まだ開いていない。'],
    told: ['……手紙、見つけちゃったか。', 'まだ、開けなくていいよ。……開けるときは、ちゃんと分かるから。'],
    hint: { from: 6, lines: ['……あ、それと。', 'トランクの、ふたの裏。見たこと、ある？', '……ちょっとした、すき間があるんだ。……じゃあ、またね。'] },
  },
  {
    id: 'stamp',
    name: '桜とメジロの切手',
    place: 'trunk',
    img: 'items/stamp.webp',
    paper: true,
    found: ['桜とメジロの切手。消印が、半分だけかかっている。', '……どこから届いた手紙のだろう。'],
    told: ['……あの切手、見つけたんだ。', '手紙からはがして、とっておいたんだよね。……絵が、きれいだったから。'],
  },
  {
    id: 'marble',
    name: 'ビー玉',
    place: 'trunk',
    img: 'items/marble.webp',
    found: ['トランクの角で、ビー玉がころがった。', '……光にかざすと、中に小さな泡がある。'],
    told: ['……ビー玉、ころがってたでしょ。', 'あれ、窓にかざすと、きれいなんだよ。'],
  },
  {
    id: 'coin',
    name: '古い五円玉',
    place: 'trunk',
    img: 'items/coin.webp',
    found: ['古い五円玉。ふちが、少し緑色になっている。', '……穴から、向こうがのぞける。'],
    told: ['……五円玉、見つけたんだ。', 'あれで、駄菓子をひとつ買えたんだよ。……今は、もう買えないけど。'],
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
