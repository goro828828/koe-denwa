/**
 * 保存はすべて、この端末の中だけ（サーバーには送らない）。
 * - テープの記録：localStorage
 * - 声：IndexedDB（音声データは大きいので）
 *
 * URL に ?test をつけると、ふだんの記録とは別の場所を使い、開くたびに空にする（確認用）。
 * （みらいテープ。前の版 /denwa/ ・ /ab/ とは別の場所に保存する）
 */
export const TEST = new URLSearchParams(location.search).has('test')
const NS = TEST ? 'mirai-tape-test:' : 'mirai-tape:'
/** 確認用：?test&done=N（N本目を聞き終えて、取り出したところから始める） */
export const DONE_AT = TEST ? Math.max(0, Math.min(20, Number(new URLSearchParams(location.search).get('done')) || 0)) : 0
export const DB_NAME = TEST ? 'mirai-tape-test' : 'mirai-tape'

import type { StoredStep } from '../story'

export type Sense = 'see' | 'hear' | 'smell' | 'air'
/** 1本のテープに録る声：今日のこと／まわり／最後のひとこと */
export type ClipKind = 'day' | 'sense' | 'last'
export type TapeEvent = 'longago' | 'midnight'

export interface Clip {
  id: string
  kind: ClipKind
  /** 未来の自分が聞いたこと（テープの中身の一覧に出す） */
  prompt: string
  sec: number
  /** 声ではなく文字で答えたとき、その言葉（このときは IndexedDB に声はない） */
  text?: string
  /** まわりの音を声で録ったもの（話していない） */
  ambient?: boolean
  /** 台本の何番目の問いへの答えか（聴きなおすとき、同じところで流す） */
  step?: number
}

export interface Tape {
  id: string
  /** 録音した日時（ISO） */
  at: string
  /** 何本目のテープか（1から） */
  index: number
  sense: Sense
  clips: Clip[]
  /** ラベル：天気（現在地の天気。自分で選びなおせる） */
  weather?: string
  /** ラベル：自分で書いた、ひとこと（20字まで・書かなくてもいい） */
  note?: string
  /** ラベル：未来の自分が書いた一行 */
  line?: string
  /** その日に重なった出来事（久しぶり・真夜中） */
  event?: TapeEvent
  /** このテープが、のちのテープで巻き戻された日時 */
  returnedAt?: string
  /** 11本目から：このテープの形と話題（次のテープで、最近の話題を避けるため） */
  talk?: string[]
  /** そのときの台本（聴きなおすとき、同じ言葉で流す。前の版のテープにはない） */
  script?: StoredStep[]
}

/** 途中で取り出したテープ（次は「続きから聴く」） */
export interface Suspended {
  index: number
  sense: Sense
  event?: TapeEvent
  weather?: string
  /** 入れた日時 */
  at: string
  script: StoredStep[]
  card: string
  /** 残す言葉の言いかえ（声で答えてくれた日・何も答えなかった日） */
  cards?: { voice?: string; quiet?: string }
  returningId?: string
  topic?: { kind: 'told' | 'hint'; id: string; lines: string[] }
  hint?: { kind: 'told' | 'hint'; id: string; lines: string[] }
  talk?: string[]
  /** 次に、台本の何番目から流すか */
  step: number
  /** それまでに残した答え（声は、もう IndexedDB にある） */
  clips: Clip[]
}

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(NS + key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value))
  } catch {
    /* 保存できない環境（プライベートモードなど）でも遊べるようにする */
  }
}

// 確認用：開くたびに空から始める（同じタブで再読み込み・戻るをしたときは残す）。
// 同じタブでリンクを開きなおしたときも、空から（done=N なら、用意しなおす）
const navType = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type
if (TEST && (!sessionStorage.getItem(NS + 'cleared') || (navType !== 'reload' && navType !== 'back_forward'))) {
  sessionStorage.setItem(NS + 'cleared', '1')
  Object.keys(localStorage)
    .filter((k) => k.startsWith(NS))
    .forEach((k) => localStorage.removeItem(k))
  indexedDB.deleteDatabase(DB_NAME)
  seedDone()
  // 確認用：?test&hinted=key（テープで匂わせたことにする）・&found=key（見つけたことにする）
  const tq = new URLSearchParams(location.search)
  const list = (k: string) => (tq.get(k) || '').split(',').filter(Boolean)
  if (tq.has('hinted') || tq.has('found'))
    localStorage.setItem(NS + 'finds', JSON.stringify({ found: Object.fromEntries(list('found').map((id) => [id, new Date().toISOString()])), told: [], hinted: list('hinted') }))
}

/**
 * 確認用：?test&done=N で、N本目のテープを聞き終えて、取り出したところから始める。
 * それまでのテープ（文字で答えたもの）を用意しておく。2本目以降は、ホームの案内も見たことにする
 */
function seedDone() {
  if (!DONE_AT) return
  const now = Date.now()
  const tapes: Tape[] = Array.from({ length: DONE_AT }, (_, i) => {
    const index = i + 1
    const at = new Date(now - (DONE_AT - index) * 3 * 864e5).toISOString()
    return {
      id: `seed${index}`,
      at,
      index,
      sense: (['hear', 'see', 'smell', 'air'] as Sense[])[i % 4],
      clips: [
        { id: `seed${index}d`, kind: 'day', prompt: '今日は、どんな一日だった？', sec: 0, text: `（確認用）${index}本目の、今日のこと` },
        { id: `seed${index}l`, kind: 'last', prompt: 'いつかの自分に、ひとこと', sec: 0, text: `（確認用）${index}本目の、ひとこと` },
      ],
      line: 'この声を、いつかの自分は、ちゃんと覚えている。',
    }
  })
  localStorage.setItem(NS + 'tapes', JSON.stringify(tapes))
  localStorage.setItem(NS + 'seen-intro', 'true')
  if (!localStorage.getItem(NS + 'input')) localStorage.setItem(NS + 'input', JSON.stringify('voice'))
  if (DONE_AT >= 2) {
    localStorage.setItem(NS + 'seen-guide', 'true')
    localStorage.setItem(NS + 'seen-guide-explore', 'true')
  }
  sessionStorage.setItem(NS + 'start-done', '1')
}
/** 確認用：取り出したところから始めるか（一度だけ。再読み込みしたときはホームから） */
export function takeStartDone(): boolean {
  if (!DONE_AT || !sessionStorage.getItem(NS + 'start-done')) return false
  sessionStorage.removeItem(NS + 'start-done')
  return true
}

export const loadTapes = () => read<Tape[]>('tapes', [])
/** はじめの話とボタンの解説を見たか */
export const loadSeenIntro = () => read<boolean>('seen-intro', false)
export const saveSeenIntro = () => write('seen-intro', true)
/** 答え方：声（マイク）か、文字か。はじめて開いたときの最初の画面で選ぶ（未設定なら null）。テープの途中でも切り替えられる */
export type InputMode = 'voice' | 'text'
export const loadInputMode = () => read<InputMode | null>('input', null)
export const saveInputMode = (m: InputMode) => write('input', m)
/** ホームの案内（テープの束と取扱説明書へのスポットライト）を見たか。1本目を聞き終えてホームに来たときに一度だけ */
export const loadSeenGuide = () => read<boolean>('seen-guide', false)
export const saveSeenGuide = () => write('seen-guide', true)
/** ホームの案内に、あとから足した「探索する」を見たか */
export const loadSeenGuideExplore = () => read<boolean>('seen-guide-explore', false)
export const saveSeenGuideExplore = () => write('seen-guide-explore', true)
/** ホームの案内：まだ説明していないボタン（やさしく光らせて、ふれたときに説明する） */
export const loadGuideLeft = () => read<string[] | null>('guide-left', null)
export const saveGuideLeft = (keys: string[]) => write('guide-left', keys)
/** 天気をテープとカードに入れるか（ふだんは入れる。ホーム右上のボタンで止められる。位置そのものは保存しない） */
/** ホームのまわりの音（窓の外の音）を鳴らすか（ふだんは鳴らす。ホーム右上のボタンで消せる） */
export const loadAmbientOn = () => read<boolean>('ambient-on', true)
export const saveAmbientOn = (on: boolean) => write('ambient-on', on)
export const loadWeatherOn = () => read<boolean>('weather-on', true)
export const saveWeatherOn = (on: boolean) => write('weather-on', on)
export const saveTapes = (t: Tape[]) => write('tapes', t)
/** 一度だけ出す操作の案内（ボタンのそばの短い一文）のうち、もう出したもの */
export type TipKey = 'play' | 'rec' | 'ff' | 'tapes' | 'explore-move' | 'explore-back'
export const tipSeen = (k: TipKey) => read<TipKey[]>('tips-seen', []).includes(k)
export const markTip = (k: TipKey) => {
  const a = read<TipKey[]>('tips-seen', [])
  if (!a.includes(k)) write('tips-seen', [...a, k])
}
/** 屋根裏に入った回数（扇風機とランタンを、入るたびに交互にふれられるようにする） */
export const loadExploreVisits = () => read<number>('explore-visits', 0)
export const saveExploreVisits = (n: number) => write('explore-visits', n)
/** 屋根裏の小物：見つけた日時・テープで話したもの・テープで匂わせたもの（中身は src/finds.ts） */
export interface Finds {
  found: Record<string, string>
  told: string[]
  hinted: string[]
}
export const loadFinds = (): Finds => ({ found: {}, told: [], hinted: [], ...read<Partial<Finds>>('finds', {}) })
export const saveFinds = (f: Finds) => write('finds', f)

// ---------- 声（IndexedDB） ----------
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('voices')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveVoice(id: string, blob: Blob): Promise<boolean> {
  try {
    const d = await db()
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction('voices', 'readwrite')
      tx.objectStore('voices').put(blob, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return true
  } catch {
    return false
  }
}

export async function loadVoice(id: string): Promise<Blob | null> {
  try {
    const d = await db()
    return await new Promise((resolve, reject) => {
      const req = d.transaction('voices').objectStore('voices').get(id)
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

export const loadSuspended = () => read<Suspended | null>('suspended', null)
export const saveSuspended = (s: Suspended | null) => write('suspended', s)

export function clearAll() {
  saveTapes([])
  saveSuspended(null)
  saveFinds({ found: {}, told: [], hinted: [] })
  indexedDB.deleteDatabase(DB_NAME)
}

/**
 * 今日のテープで巻き戻す、前のテープを1つ選ぶ。
 * 2本目では1本目を返す。3本目からは、14日以上前で、まだ返していないもののうち、いちばん古いもの（確認用 ?test では、前のテープならすぐ返す）。
 */
export function pickReturn(tapes: Tape[], now = new Date()): Tape | undefined {
  // 2本目は、1本目の言葉をすぐに返す（日数は問わない）
  if (tapes.length === 1 && !tapes[0].returnedAt && tapes[0].clips.length > 0) return tapes[0]
  const minDays = TEST ? 0 : 14
  return tapes
    .filter((t) => !t.returnedAt && t.clips.length > 0)
    .filter((t) => (now.getTime() - new Date(t.at).getTime()) / 864e5 >= minDays)
    .sort((a, b) => a.at.localeCompare(b.at))[0]
}

/** 返すときに流す声：最後のひとこと → 今日のこと → まわり の順で、残っているもの */
export const returnClip = (t: Tape) => t.clips.find((c) => c.kind === 'last') ?? t.clips.find((c) => c.kind === 'day') ?? t.clips[0]

/** 「3週間前」「2か月前」のような言い方 */
export function agoLabel(iso: string, now = new Date()): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 864e5))
  if (days === 0) return 'さっき'
  if (days < 7) return `${days}日前`
  if (days < 31) return `${Math.round(days / 7)}週間前`
  if (days < 365) return `${Math.round(days / 30)}か月前`
  return `${Math.floor(days / 365)}年前`
}

export const fmtDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`
}

const WD = ['日', '月', '火', '水', '木', '金', '土']
/** ラベルに書く日付と時間帯（例：11.30（月）夜） */
export function labelDate(iso: string) {
  const d = new Date(iso)
  const h = d.getHours()
  const t = h < 4 ? '真夜中' : h < 10 ? '朝' : h < 16 ? '昼' : h < 19 ? '夕方' : '夜'
  return { year: String(d.getFullYear()), day: `${d.getMonth() + 1}.${d.getDate()}（${WD[d.getDay()]}）`, time: t }
}

/** その日に重なる出来事：前のテープから30日以上あいた／真夜中（2〜4時台） */
export function eventFor(tapes: Tape[], now = new Date()): TapeEvent | undefined {
  const h = now.getHours()
  if (h >= 2 && h < 5) return 'midnight'
  const last = tapes[tapes.length - 1]
  if (last && (now.getTime() - new Date(last.at).getTime()) / 864e5 >= 30) return 'longago'
  return undefined
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
