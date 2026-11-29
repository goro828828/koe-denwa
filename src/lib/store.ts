/**
 * 保存はすべて、この端末の中だけ（サーバーには送らない）。
 * - 名前・年齢・カードの記録：localStorage
 * - 声：IndexedDB（音声データは大きいので）
 *
 * URL に ?test をつけると、ふだんの記録とは別の場所を使い、開くたびに空にする（確認用）。
 */
export const TEST = new URLSearchParams(location.search).has('test')
const NS = TEST ? 'koe-denwa-test:' : 'koe-denwa:'
const DB_NAME = TEST ? 'koe-denwa-test' : 'koe-denwa'

export interface Profile {
  name: string
  age: number
}

export type Sense = 'see' | 'hear' | 'smell' | 'air'

export interface CallRecord {
  id: string
  /** 通話した日時（ISO） */
  at: string
  /** 何回目の通話か（1から） */
  index: number
  /** カードの表：未来の自分が残した一行 */
  futureLine: string
  /** カードの裏：自分が文字で残したひとこと */
  note?: string
  /** 声を残したか（声そのものは IndexedDB に id で入っている） */
  voice: boolean
  /** 声の長さ（秒） */
  voiceSec?: number
  /** 今日の一日（選んだ答え） */
  day: string
  sense: Sense
  /** この記録が、のちの電話で返ってきた日時 */
  returnedAt?: string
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

if (TEST && !sessionStorage.getItem('koe-denwa-test-cleared')) {
  // 確認用：開くたびに空から始める（同じタブで再読み込みしたときは残す）
  sessionStorage.setItem('koe-denwa-test-cleared', '1')
  Object.keys(localStorage)
    .filter((k) => k.startsWith(NS))
    .forEach((k) => localStorage.removeItem(k))
  indexedDB.deleteDatabase(DB_NAME)
}

export const loadProfile = () => read<Profile | null>('profile', null)
export const saveProfile = (p: Profile) => write('profile', p)
export const loadRecords = () => read<CallRecord[]>('records', [])
export const saveRecords = (r: CallRecord[]) => write('records', r)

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

/**
 * 今日の電話で返す、過去の記録を1つ選ぶ。
 * 14日以上前で、まだ返していないもののうち、いちばん古いもの（確認用 ?test では、前の通話ならすぐ返す）。
 */
export function pickReturn(records: CallRecord[], now = new Date()): CallRecord | undefined {
  const minDays = TEST ? 0 : 14
  return records
    .filter((r) => !r.returnedAt && (r.voice || r.note))
    .filter((r) => (now.getTime() - new Date(r.at).getTime()) / 864e5 >= minDays)
    .sort((a, b) => a.at.localeCompare(b.at))[0]
}

/** 「3週間前」「2か月前」のような言い方 */
export function agoLabel(iso: string, now = new Date()): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 864e5))
  if (days === 0) return 'さっき'
  if (days < 7) return `${days}日前`
  if (days < 31) return `${Math.round(days / 7)}週間前`
  if (days < 365) return `${Math.round(days / 30)}か月前`
  return `${Math.floor(days / 365)}年前`
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
