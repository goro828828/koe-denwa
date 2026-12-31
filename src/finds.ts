/**
 * 屋根裏で見つかる小物（探索のおまけ。探索しなくても、会話はそれだけで成り立つ）。
 *
 * 2つの向きでテープとつながる：
 *  - 見つけた → 次のテープで、未来の自分がそれにふれる（told）
 *  - テープで匂わせた → その小物が屋根裏に出てくる（hint）。匂わせる小物は、匂わせるまで見つからない
 * テープには、1本に1つだけ差しこむ（未来の自分の小話のかわりに）。言葉は決まった台本。
 *
 * 入っている場所：鉛筆立て（鍵）・トランク（鍵がないと開かない。鍵のほかは、ぜんぶここからランダムに出てくる（チケット・8枚の写真・手紙・切手・ビー玉・五円玉）。手紙だけは、テープで匂わせたあと）。
 * 机の引き出しには、使いかけの消しゴムが入っている（見つけたあとは、開くだけ）。トランクからは、1日に1つまで（毎日すこしずつ見つかる）
 * 見つけた物は、探索の画面の右上の袋から、あとから見返せる
 */
import type { Finds } from './lib/store'
import { hl } from './hint'

/** 写真（トランクから出てくる、だれかの何気ない日の写真。絵は public/photos/） */
export type PhotoId = 'photo-dinner' | 'photo-birth' | 'photo-birthday' | 'photo-entrance' | 'photo-park' | 'photo-classroom' | 'photo-festival' | 'photo-way-home'
export type ItemId = 'key' | 'ticket' | PhotoId | 'letter' | 'stamp' | 'marble' | 'coin' | 'eraser' | 'shiori'
/** 小物が入っている場所（探索でふれる物） */
export type ItemPlace = 'cup' | 'trunk' | 'drawer' | 'books'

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
  /** 匂わせる前から見つかる（鉛筆立ての鍵：はじめての探索で、トランクを開けられるように。見つける前なら、テープでも匂わせる） */
  free?: boolean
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
    told: ['あ、その鍵見つけたんだ。', '確かトランクの鍵だったと思うよ。'],
    free: true,
    hint: { from: 2, lines: ['あ、そうだ。', hl('机の上に、鉛筆立てあるでしょ。'), hl('たしか底のほうに、小さい鍵が入ってたと思うんだよね。'), 'まあ、気が向いたらでいいよ。'] },
  },
  {
    id: 'ticket',
    name: 'テーマパークのチケット',
    place: 'trunk',
    img: 'items/ticket.webp',
    flat: true,
    paper: true,
    found: ['テーマパークのチケット。お城と観覧車の絵が、色あせている。', '……切り取り線は、まだ切られていない。'],
    told: ['あ、遊園地のチケットだ。', 'こういうのって、行く前に何乗ろうか考えるのも楽しいんだよね。'],
  },
  photo('dinner', '晩ごはんの写真', ['晩ごはんの写真。湯気の向こうに、カレーの皿。', '……どこにでもある、ふつうの夜。'], ['ああ、こういう写真っていいよね。', '普通にごはん食べてるだけなのにさ。']),
  photo('birth', '生まれた日の写真', ['生まれたばかりの、赤ちゃんの写真。', '……白い布に、くるまれている。'], ['生まれたばかりの写真か。', '自分が覚えてない時間も、こうして残ってたりするんだよね。']),
  photo('birthday', '誕生日の写真', ['誕生日のケーキの写真。', '……ろうそくの数は、ぼやけて数えられない。'], ['誕生日の写真か。', '昔の写真って、だんだん何歳のときだったか分かんなくなるよね。']),
  photo('entrance', '入学式の写真', ['桜の下の、入学式の写真。', '……門の前に、だれかが立っている。'], ['入学式かあ。', '初めて行く場所って、なんか独特の空気があるよね。']),
  photo('park', '近所の公園の写真', ['近所の公園の写真。ブランコと、落ち葉。', '……毎日、通っていた気がする。'], ['公園の写真だね。', '近所の景色って、久しぶりに見ると意外と懐かしいんだよな。']),
  photo('classroom', '教室の写真', ['だれもいない、教室の写真。', '……窓から、午後の光が入っている。'], ['教室の写真か。', 'なんでもない授業の日って、案外思い出せないんだよね。']),
  photo('festival', '夏祭りの写真', ['夏祭りの夜の写真。ちょうちんの灯りが、にじんでいる。', '……浴衣のだれかが、こちらを向いている。'], ['夏祭りの写真か。', '夏祭りの音って、聞くだけで昔を思い出すことがあるよね。']),
  photo('way-home', '帰り道の写真', ['夕焼けの帰り道の写真。', '……いつも通った道。'], ['帰り道の写真だ。', 'いつも通ってる道って、わざわざ写真に撮ったりしないもんね。']),
  {
    id: 'letter',
    name: '封をしたままの手紙',
    place: 'trunk',
    img: 'items/letter.webp',
    flat: true,
    paper: true,
    found: ['トランクのふたの裏に、手紙が一通はさまっていた。', '封は、まだ開いていない。'],
    told: ['手紙かあ。', '最近はあんまり書かなくなったな。'],
    hint: { from: 6, lines: ['あ、そういえば。', hl('トランクのふたの裏って、見たことある？'), hl('たまに、何かはさまってたりするんだよね。')] },
  },
  {
    id: 'stamp',
    name: '桜とメジロの切手',
    place: 'trunk',
    img: 'items/stamp.webp',
    paper: true,
    found: ['桜とメジロの切手。消印が、半分だけかかっている。', '……どこから届いた手紙のだろう。'],
    told: ['あ、切手だ。', '切手って、よく見ると結構きれいな絵が描いてあるんだよね。'],
  },
  {
    id: 'marble',
    name: 'ビー玉',
    place: 'trunk',
    img: 'items/marble.webp',
    found: ['トランクの角で、ビー玉がころがった。', '……光にかざすと、中に小さな泡がある。'],
    told: ['あ、ビー玉だ。', '懐かしい。こういうの、なんとなく捨てられないんだよね。'],
  },
  {
    id: 'eraser',
    name: '使いかけの消しゴム',
    place: 'drawer',
    img: 'items/eraser.webp',
    found: ['引き出しの奥に、使いかけの消しゴムが入っていた。', '……紙のケースが、すり切れている。'],
    told: ['あ、その消しゴム。', 'ケースがぼろぼろになるまで使ってあるの、なんかいいよね。', '誰が使ってたんだろうね。'],
  },
  {
    id: 'shiori',
    name: '遠足と修学旅行のしおり',
    place: 'books',
    img: 'items/shiori.webp',
    flat: true,
    found: ['紙の束のあいだに、しおりが何冊かはさまっていた。', '遠足と、修学旅行と、林間学校の。'],
    told: ['あ、そのしおり見つけたんだ。', '遠足とか修学旅行のとき、配られたやつだよね。', 'そっちでは、まだどこかに取ってある？', 'まあ、もう捨てちゃっててもいいんだけどね。'],
  },
  {
    id: 'coin',
    name: '古い五円玉',
    place: 'trunk',
    img: 'items/coin.webp',
    found: ['古い五円玉。ふちが、少し緑色になっている。', '……穴から、向こうがのぞける。'],
    told: ['五円玉か。', '子どもの頃って、小銭持ってるだけでちょっとうれしくなかった？'],
  },
]

/** 暦の上で同じ日か */
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** いま屋根裏で見つけられる小物（まだ見つけていない・匂わせが要るものは匂わせたあと・先に見つける物があるものは、そのあと） */
export function findable(f: Finds): Item[] {
  return ITEMS.filter((it) => !f.found[it.id] && (!it.hint || it.free || f.hinted.includes(it.id)) && (!it.needs || f.found[it.needs]))
}

/**
 * その場所で、いま見つかる小物（なければ undefined）。
 * トランク・引き出しは1日に1つまで。トランクは、見つけられる物の中からランダムに（引き出しは、消しゴムだけ）
 */
export function findAt(f: Finds, place: ItemPlace, now = new Date()): Item | undefined {
  const items = findable(f).filter((it) => it.place === place)
  if (!items.length) return undefined
  if (place !== 'cup' && ITEMS.some((it) => it.place === place && f.found[it.id] && sameDay(new Date(f.found[it.id]), now))) return undefined
  return place === 'trunk' ? items[Math.floor(Math.random() * items.length)] : items[0]
}

/**
 * 新しく見つけられる物がある場所（探索のボタンと、屋根裏の吹き出しに、赤い「！」の印をつける）。
 * 鉛筆立て：匂わせたあと、鍵が入っているあいだ。トランク：鍵を見つけてから、その日の物がまだ入っているあいだ（1日に1つ、中身が変わる）。
 * 開けて見つけると、findAt が何も返さなくなるので、印は自然に消える
 */
export function newPlaces(f: Finds, now = new Date()): ItemPlace[] {
  const out: ItemPlace[] = []
  if (findAt(f, 'cup', now)) out.push('cup')
  if (f.found.key && findAt(f, 'trunk', now)) out.push('trunk')
  if (findAt(f, 'drawer', now)) out.push('drawer')
  if (findAt(f, 'books', now)) out.push('books')
  return out
}

/** 新しいものの中身の目印（鉛筆立て・トランクのどれに、いつの分が入っているか）。変わったときだけ、灯りを明滅させる */
export function newSig(f: Finds, now = new Date()): string {
  const p = newPlaces(f, now)
  return p.map((x) => (x === 'trunk' ? `trunk@${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}` : x)).join(',')
}

/**
 * テープに差しこむ話題。1本に、それぞれ1つまで：
 *  - told：見つけたのにまだ話していない小物（見つけた順）。屋根裏で実際に拾った物だけ
 *  - hint：まだ匂わせていない小物。テープの最後、さよならのあとに少しだけ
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
