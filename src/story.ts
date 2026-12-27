/**
 * テープの台本（ECHO）
 *
 * 机の上の古いラジカセ。中のテープには、未来の自分の声が録音されている。
 * 未来の自分は、人生の答えを知っている人でも、カウンセラーでもない。久しぶりに会った友達のような距離で、
 * 昔の自分との何気ない世間話を楽しんでいる。ときどき懐かしくなって、今の日常を少しうらやましがる。
 * 年齢・仕事・家族・人生の出来事は決めない。未来の不幸も匂わせない。
 *
 * 台詞は決まった台本（その場で文章を作らない・回答を解析しない）。
 * 返事は、楽しい話にも、悲しい話にも、何もなかった話にも合う言葉にする（「そっか。」「うんうん。」）。
 * 具体的に触れてよいのは、曜日・時間帯・季節・天気・前に聞いてからの日数・実際に残っている記録・屋根裏で実際に拾った物だけ。
 *
 * 1〜10本目は、作り手の台本（docs の指示書）どおり。曜日・季節・時間帯・天気・前回からの日数で言いかえる。
 * 11本目からは、7つの形（世間話・小話・五感・振り返り・探索・短め・季節と天気）を組みあわせる。
 * 話題・あいさつ・別れの言葉は、それぞれの山を「本数で決まる順番」で回す。山をひとまわりするたびに順番を混ぜなおし、
 * つなぎ目で同じものが続かないようにする（同じ順で単純にくり返さない）。
 * 同じ本数目なら、いつも同じ台本になる（巻き戻しても、途中で変わらない）。
 */
import type { ClipKind, Tape, TapeEvent } from './lib/store'
import type { Sense } from './lib/store'
import type { Topic } from './finds'
import { agoLabel } from './lib/store'

/** 前のテープを聞いたあとの言葉（実際に流れたものに合わせて、再生中に選ぶ） */
export type ReturnAfter = { voice: string[]; text: string[]; sound: string[]; fail: string[] }

export type Step =
  /**
   * lines：言葉。textLines があれば、その時点の答え方が「文字」のときは、こちらを言う（声で録ってと頼む言葉などを言いかえる）。
   * focus：この言葉のあいだ、カメラがラジカセのそのボタンに寄る（はじめてのテープで、答え方を教えるとき）
   */
  | { kind: 'say'; lines: string[]; textLines?: string[]; focus?: 'rec' | 'toggle' }
  /**
   * テープが止まり、録音（または文字）を待つ。label はテープの中身の一覧に出す問い（文字のときは labelText）。
   * ack：答えたとき（文字のときは ackText があれば、そちら）／skipAck：答えずに進めたとき
   */
  | { kind: 'listen'; clip: ClipKind; label: string; labelText?: string; ack: string[]; ackText?: string[]; skipAck: string[]; ambient?: boolean }
  /** 前のテープを巻き戻して聞く。after は、流れたものが声・文字・まわりの音・聞けなかった、のどれだったかで選ぶ */
  | { kind: 'return'; tape: Tape; after?: ReturnAfter }
  /** 少し間をあける（字幕はそのまま） */
  | { kind: 'pause'; ms: number }

export interface TapeCtx {
  /** 何本目のテープか（1から） */
  index: number
  now: Date
  /** （前の版の名残り。テープに残すだけで、台本では使わない） */
  sense: Sense
  /** 14日以上前で、まだ聞き返していないテープ（いちばん古いもの。2本目では1本目） */
  returning?: Tape
  /** これまでのテープ（古い順） */
  tapes?: Tape[]
  /** 久しぶり（前のテープから30日以上）・真夜中（2〜4時台） */
  event?: TapeEvent
  /** ひとつ前のテープの日時 */
  lastAt?: string
  /** 窓の外の天気（天気のボタンで許可して、分かっているときだけ。晴れ・くもり・雨・雪） */
  weather?: string
  /** 答え方（テープを入れたときの設定）。途中で切り替えたときは、再生中に textLines などで合わせる */
  input?: 'voice' | 'text'
  /** 探索（3Dの屋根裏）からラジカセでテープを入れたとき：その探索でふれた物（'fan'・'radio'） */
  explored?: string[]
  /** 屋根裏で拾ったのに、まだテープで話していない小物 */
  topic?: Topic
  /** まだ見つけていない小物の匂わせ（テープの最後に） */
  hint?: Topic
}

/** 台本と、そのテープで実際に使ったもの（聞き返したテープ・話した小物・匂わせた小物）。カードの一行も */
export interface Plan {
  steps: Step[]
  card: string
  returning?: Tape
  topic?: Topic
  hint?: Topic
  /** 11本目から：形と話題の印（テープに残して、次からは最近のものを避ける） */
  talk?: string[]
}

// ---------- 時間・曜日・季節・天気 ----------

type Band = 'midnight' | 'morning' | 'noon' | 'evening' | 'night'
const bandOf = (h: number): Band => (h < 4 ? 'midnight' : h < 10 ? 'morning' : h < 16 ? 'noon' : h < 19 ? 'evening' : 'night')
const dark = (b: Band) => b === 'night' || b === 'midnight'

const WEEKDAY = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日']
function seasonWord(m: number) {
  if (m >= 3 && m <= 5) return '春'
  if (m >= 6 && m <= 8) return '夏'
  if (m >= 9 && m <= 11) return '秋'
  return '冬'
}

/** 曜日のひとこと（月曜日は作り手の台本） */
const WEEKDAY_TALK = [
  '日曜日って、夕方になると急に一日が短く感じるよね。',
  'もう一週間が始まるのか。早いね。',
  '火曜日って、なんか特徴のない曜日だよね。',
  '週の真ん中って、なんか中途半端な感じするよね。',
  '週末まで、あとちょっとって感じだね。',
  '金曜日って、それだけでちょっとうれしいよね。',
  '土曜日って、なんか一日が長く感じるよね。',
]

/**
 * 天気のひとこと（分かっているときだけ）。夜の晴れに「明るい」とは言わない。音は聞いていないので「音で分かる」とも言わない。
 * alt：同じ天気の、もうひとつの言い方（3本目の雨は、作り手の台本）
 */
function weatherTalk(w: string | undefined, b: Band, alt = 0): string[] | null {
  if (!w) return null
  const night = dark(b)
  switch (w) {
    case '晴れ':
      return night
        ? alt % 2 ? ['今夜は晴れてるんだね。', '晴れてる夜って、なんか空気が澄んでる気がする。'] : ['今夜は晴れてるんだね。', '星とか、見えてるのかな。']
        : alt % 2 ? ['今日は晴れてるんだね。', '晴れてると、洗濯物を干したくなるよね。'] : ['今日は晴れてるんだね。', '晴れてると、なんとなく外に出たくなるよね。']
    case 'くもり':
      return alt % 2 ? ['今日はくもりなんだね。', 'くもりの日って、なんか眠くなるよね。'] : ['今日はくもりなんだね。', 'くもりの日って、なんか時間がゆっくりな気がする。']
    case '雨':
      return alt % 2 ? ['今日は雨なんだね。', '雨の日って、傘をどこに置いたか、すぐ忘れちゃうんだよね。'] : ['外は雨なんだね。', '雨の日って、家にいる理由ができるから、ちょっと好きだったな。']
    case '雪':
      return alt % 2 ? ['雪、降ってるんだね。', '雪の日って、外に出るだけでちょっと大変だよね。'] : ['外、雪なんだね。', '雪の日って、ちょっとそわそわしたな。']
  }
  return null
}

/** 暦の上で、何日あいたか（同じ日なら0） */
function daysApart(iso: string, now: Date) {
  const a = new Date(iso)
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.round((day(now) - day(a)) / 864e5)
}

// ---------- 選び方（同じ本数目なら、いつも同じ） ----------

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function perm(len: number, seed: number): number[] {
  const r = rng(seed)
  const p = [...Array(len).keys()]
  for (let i = len - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  return p
}
/**
 * 山（pool）から、n 番目に使うものを選ぶ。山をひとまわりするたびに順番を混ぜなおす（同じ順でくり返さない）。
 * ひとまわりのつなぎ目で、直前と同じものが続かないようにする
 */
function cyc<T>(pool: T[], n: number, salt: number): T {
  const L = pool.length
  if (L === 1) return pool[0]
  const k = Math.floor(n / L)
  const p = perm(L, salt * 7919 + k)
  if (k > 0 && L > 2 && p[0] === perm(L, salt * 7919 + k - 1)[L - 1]) [p[0], p[1]] = [p[1], p[0]]
  return pool[p[n % L]]
}

// ---------- よく使う部品 ----------

const say = (lines: string[], textLines?: string[]): Step => ({ kind: 'say', lines, ...(textLines ? { textLines } : {}) })
const pause = (ms = 1600): Step => ({ kind: 'pause', ms })

/** 答えずに進めたとき（作り手の例と、その言いかえ） */
const SKIP: string[][] = [['まあ、無理に話すことでもないか。'], ['じゃあ、次の話にしようか。'], ['うん。聞いてくれてるだけでもいいよ。'], ['うん、大丈夫。']]
const skipFor = (n: number, salt: number) => cyc(SKIP, n, salt)

/** 前のテープを聞いたあとの、ふつうの言葉 */
const AFTER_DEFAULT: ReturnAfter = {
  voice: ['なんか、ちょっと照れるね。', '自分の声って、こうやって聞くと変な感じ。'],
  text: ['自分で書いた言葉を、こうやって読むのって、ちょっと照れるね。'],
  sound: ['これ、その日のまわりの音か。', '何の音だったかは、もう分からないけど。'],
  fail: ['あれ、うまく聞けなかったみたい。', 'まあ、また今度にしようか。'],
}

/** 聞き返すテープを選ぶ。within：日数を問わない（台本で「前のテープ、聞いてみない？」と言う回） */
function returnFor(c: TapeCtx, anyAge: boolean): Tape | undefined {
  if (c.returning) return c.returning
  if (!anyAge) return undefined
  const kept = (c.tapes ?? []).filter((t) => t.clips.length > 0)
  return kept.find((t) => !t.returnedAt) ?? kept[0]
}
/** 前に、まわりの音を声で録ったことがあるか */
const soundBefore = (c: TapeCtx) => (c.tapes ?? []).some((t) => t.clips.some((k) => k.ambient || (k.kind === 'sense' && !k.text && /音/.test(k.prompt))))

/** 探索からテープを入れたとき：さっき屋根裏を見てまわっていたことを、なぜか知っている */
function exploredLines(touched: string[]): string[] {
  return touched.includes('fan')
    ? ['さっき、屋根裏見てまわってたでしょ。', 'あの扇風機、コードつながってないのに回るの、不思議だよね。']
    : ['さっき、屋根裏見てまわってたでしょ。', 'ほこりっぽいけど、あの部屋、結構好きなんだよね。']
}

/** 3本目から：前に聞いてから7日以上あいたときの、ひとこと（来なかったことは責めない） */
function gapLines(c: TapeCtx): string[] | null {
  if (!c.lastAt) return null
  const d = daysApart(c.lastAt, c.now)
  if (c.event === 'longago' || d >= 30) return ['あ、久しぶりだね。', `${agoLabel(c.lastAt, c.now).replace('前', '')}ぶりくらいかな。`, 'また聞いてくれて、うれしいよ。']
  if (d >= 7) return ['ちょっと久しぶりだね。']
  return null
}

// ---------- 1〜10本目（作り手の台本） ----------

type Built = { greet: Step[]; body: Step[]; bye: Step[]; card: string; returning?: Tape; topicOk?: boolean }

function tape1(c: TapeCtx, b: Band): Built {
  const W = WEEKDAY[c.now.getDay()]
  const morning = b === 'morning'
  const text = c.input === 'text'
  return {
    greet: [
      say(['あ、聞こえてる？', 'よかった。ちゃんと再生できたみたいだね。', 'えっと、なんて言えばいいんだろう。', '未来の自分、です。', '急にそんなこと言われても、よく分かんないよね。', 'まあ、ちょっとだけ付き合ってよ。']),
      say([`今日は${W}だよね。`, `そっか、${seasonWord(c.now.getMonth() + 1)}の${W}か。`, '懐かしいな。']),
    ],
    body: [
      // 朝は「今日、何してた？」と聞かない
      say([morning ? 'そういえば、昨日は何してたの？' : 'そういえば、今日は何してたの？', 'あ、別に特別なことじゃなくていいよ。', '何食べたとか、どこ行ったとか。']),
      // 答え方は、聞いたすぐあとに。カメラが録音ボタン → 答え方の切り替えへ寄る
      ...(text
        ? [
            { kind: 'say', lines: ['下に書いてくれたら、届くから。'] } as Step,
            { kind: 'say', lines: ['声で話したくなったら、ここを押すと切り替えられるよ。'], focus: 'toggle' } as Step,
          ]
        : [
            { kind: 'say', lines: ['そこの赤いボタンを押したら、録音できるから。'], focus: 'rec' } as Step,
            { kind: 'say', lines: ['話しにくかったら、文字でも大丈夫だよ。', 'ここを押すと、切り替えられるから。'], focus: 'toggle' } as Step,
          ]),
      {
        kind: 'listen',
        clip: 'day',
        label: morning ? '昨日は何してた？' : '今日は何してた？',
        ack: ['そっかそっか。', 'なんか、こういう話するのも変な感じだね。', '昔の自分なのに。'],
        skipAck: ['まあ、急に聞かれても困るよね。'],
      },
      say(['でも、その頃って何して過ごしてたか、意外と思い出せないんだよね。', '毎日のことだったはずなのにさ。']),
      say(['あ、そうだ。', 'ちょっと、そのまわりの音、録ってくれない？', '何も話さなくていいから、5秒くらい。'], ['あ、そうだ。', '今、まわりで何か聞こえる？', 'なんでもいいから、書いてみて。']),
      { kind: 'listen', clip: 'sense', label: '今いる場所の音（5秒）', labelText: '今、聞こえている音', ack: ['ありがとう。'], skipAck: ['うん、大丈夫。'], ambient: true },
      say(['昔の写真とかは、それなりに残ってるんだけど。', 'こういう音って、全然残してなかったなって。', '家にいるときの音とか、帰り道の音とか。', 'わざわざ録ろうとは思わないもんね。']),
      pause(),
      say(['……いいなあ。', 'たまには、あの頃の部屋で、ぼーっとしたりしたいな。', 'あ、ごめん。なんか懐かしくなっちゃって。']),
      say(['せっかくだし、何か聞いておこうかな。', '未来の自分に言っておきたいことって、ある？', '急に聞かれても困るか。', 'まあ、なんでもいいよ。']),
      { kind: 'listen', clip: 'last', label: '未来の自分に言っておきたいこと', ack: ['うん、ありがとう。', 'また今度、聞き返してみるね。'], skipAck: ['うん。聞いてくれてるだけでもいいよ。'] },
    ],
    // 屋根裏の案内は、別れの言葉の前に（いちばん最後に「また、なんでもない日に、再生して。」が残るように）。
    // もう探索してからテープを入れたときは、案内しない
    bye: [
      say([
        'あ、もうそろそろ終わりみたい。',
        '思ったより早いね。',
        ...(c.explored ? [] : ['あ、そうそう。', 'その部屋、古いものがいろいろ置いてあるんだ。', '暇だったら、ちょっと見てみて。']),
        'ケースのカードに、ひとこと書いておいたから、あとで見てみて。',
        '今日は話せてよかった。',
        'また、なんでもない日に、再生して。',
        'じゃあね。',
      ]),
    ],
    card: 'あの頃の、なんでもない一日。',
  }
}

function tape2(c: TapeCtx, b: Band): Built {
  const d = c.lastAt ? daysApart(c.lastAt, c.now) : 1
  const prev = d <= 0 ? 'さっき' : d === 1 ? '昨日' : 'この前'
  const since = d <= 0 ? 'さっきぶりだね。' : d === 1 ? '昨日ぶりか。' : d < 7 ? `${d}日ぶりか。` : d < 30 ? 'ちょっと久しぶりだね。' : '久しぶりだね。'
  const morning = b === 'morning'
  const back = c.tapes?.[0] && c.tapes[0].clips.length > 0 ? c.tapes[0] : c.returning
  return {
    greet: [
      say(['あ、また聞いてくれてるんだね。', since, `${prev}は急に変なこと話してごめんね。`, '自分に話しかけるなんて、なかなかないからさ。']),
      say([`今日は${WEEKDAY[c.now.getDay()]}だね。`, WEEKDAY_TALK[c.now.getDay()]]),
    ],
    body: [
      say(morning ? ['そういえば、朝ごはん、何か食べた？', 'この頃って、朝は何食べてたっけ。'] : ['そういえば、今日のごはん、何食べた？', 'この頃って、何をよく食べてたっけ。']),
      { kind: 'listen', clip: 'day', label: morning ? '朝ごはん' : '今日のごはん', ack: ['そっかそっか。'], skipAck: skipFor(2, 1) },
      say(['昔よく食べてたものとか、ふと食べたくなることがあるんだよね。', 'コンビニでよく買ってたものとかさ。', '別に、特別おいしいってわけでもなかったんだけど。']),
      // 1本目に残したものがあるときだけ、巻き戻して聞く
      ...(back
        ? [
            say(['あ、そうだ。', `${prev}のテープ、まだあるよね？`, 'ちょっと聞いてみない？']),
            {
              kind: 'return',
              tape: back,
              after: {
                voice: ['……なんか、変な感じだね。', 'こうやって自分の声を聞くのって。', `${prev}話したことが、こうやって残ってるんだね。`, 'またそのうち、聞いてみようか。'],
                text: ['……なんか、変な感じだね。', '自分の書いた言葉を、こうやって読むのって。', `${prev}書いたことが、こうやって残ってるんだね。`, 'またそのうち、読んでみようか。'],
                sound: ['これ、前に録ってくれた音か。', '……なんか、変な感じだね。', 'またそのうち、聞いてみようか。'],
                fail: ['あれ、うまく再生できなかったみたい。', 'まあ、また今度にしようか。'],
              },
            } as Step,
          ]
        : []),
      say(['ねえ、ちょっとまわり見てみて。', '今、何が見える？', '一番近くにあるものとかでいいよ。']),
      { kind: 'listen', clip: 'sense', label: '今、何が見える？', ack: ['うん、ありがとう。'], skipAck: ['うん、大丈夫。'] },
      say(['昔の部屋って、家具の配置とかは覚えてるんだけど。', '机の上に何が置いてあったかとか、全然思い出せないんだよね。', 'たまには、あの頃の部屋に帰ってみたいな。']),
      say(['そうだ、何か言っておきたいことある？', `${prev}の続きでも、全然違うことでも。`, '特になかったら、そのままでもいいよ。']),
      { kind: 'listen', clip: 'last', label: '言っておきたいこと', ack: ['うん、ありがとう。'], skipAck: ['うん、大丈夫。'] },
    ],
    bye: [say(['あ、もう終わりみたい。', 'なんか、普通に話しちゃってたね。', 'まあ、こういうのもいいか。', 'じゃあ、またね。'])],
    card: `${prev}の続きの、今日。`,
    returning: back,
    topicOk: true,
  }
}

function tape3(c: TapeCtx, b: Band): Built {
  const w = weatherTalk(c.weather, b, 0)
  return {
    greet: [say(['あ、どうも。', 'こう何回も話してると、ちょっと慣れてきたね。', `今日は${WEEKDAY[c.now.getDay()]}か。`]), ...(w ? [say(w)] : [])],
    body: [
      say(['そういえば、最近よく聴いてる曲とかある？', '昔は同じ曲ばっかり聴いてた時期もあったなあ。']),
      { kind: 'listen', clip: 'day', label: '最近よく聴いている曲', ack: ['教えてくれてありがとう。'], skipAck: skipFor(3, 1) },
      say(['久しぶりに昔の曲を聴くと、その頃のことを急に思い出すんだよね。', '帰り道の景色とか、当時よく着てた服とか。', '曲とは全然関係ないことまで思い出すから、不思議だよね。']),
      say(['この前、昔の写真を見返してたんだけどさ。', '昔はよくこんな写真撮ったなって思うものが、結構あって。', '何食べたかとか、空の写真とか。', 'なんで撮ったのかも覚えてないんだけどね。', 'でも、今見ると、なんか面白いんだよ。']),
      say(['あ、ちょっと変なこと聞いていい？', '今いるところって、何か匂いする？', 'ごはんの匂いとか、洗濯物とか。', '特に何もしなかったら、それでもいいんだけど。']),
      { kind: 'listen', clip: 'sense', label: '何か匂いする？', ack: ['そっか。'], skipAck: ['うん、大丈夫。'] },
      say(['匂いって、急に昔のこと思い出したりするよね。', '昔よくいた場所の匂いとか、もう一回嗅いでみたいな。', '写真には残せないもんね。']),
      say(['さて、今日は何か話しておきたいことある？', '今日あったことじゃなくても、最近考えてることとか。', 'まあ、なんでも聞くよ。']),
      { kind: 'listen', clip: 'last', label: '話しておきたいこと', ack: ['うん。話してくれてありがとう。'], ackText: ['うん。書いてくれてありがとう。'], skipAck: ['うん。聞いてくれてるだけでもいいよ。'] },
    ],
    bye: [say(['あ、もうこんな時間か。', 'なんか今日は、ずっと昔の話してたね。', '今度は何話そうかな。', 'まあ、またそのとき考えよう。', 'じゃあね。'])],
    card: 'いつか懐かしくなる、いつもの生活。',
    topicOk: true,
  }
}

function tape4(c: TapeCtx): Built {
  const summer = seasonWord(c.now.getMonth() + 1) === '夏'
  return {
    greet: [say(['あ、おつかれ。', 'もう4本目か。なんか早いね。'])],
    body: [
      say(['そういえば、最近休みの日って何してるの？']),
      { kind: 'listen', clip: 'day', label: '休みの日にしていること', ack: ['そっか。'], skipAck: skipFor(4, 1) },
      say(['休みの日って、前の日はあれもこれもやろうと思ってるのに、いざ当日になると何もしなかったりするよね。', '昼くらいまで寝て、気づいたら夕方になってたりして。', 'あれはあれで、結構好きだったな。']),
      pause(),
      say(['今いるところって、寒い？ それともあったかい？']),
      { kind: 'listen', clip: 'sense', label: '寒い？ あったかい？', ack: ['うんうん。'], skipAck: ['うん、大丈夫。'] },
      say(
        summer
          ? ['暑い日に、冷たいものばっかり飲んでた感じとか、なんか思い出した。', 'あと一杯だけ、って何回も冷蔵庫開けるやつ。', '今もやってるかもしれないけど。']
          : ['寒い日に布団から出られない感じとか、なんか思い出した。', 'あと5分だけ、って何回も言うやつ。', '今もやってるかもしれないけど。'],
      ),
      pause(),
      say(['今日はこんなところにしようか。', '他に何か話しときたいこと、ある？']),
      { kind: 'listen', clip: 'last', label: '話しておきたいこと', ack: ['ありがとう。'], skipAck: ['うん、大丈夫。'] },
    ],
    bye: [say(['じゃあ、またね。'])],
    card: 'なんにも予定のない日。',
    topicOk: true,
  }
}

function tape5(c: TapeCtx): Built {
  const again = soundBefore(c)
  return {
    greet: [],
    body: [
      say(['ねえ、ちょっと聞いてもいい？', '最近、よく通る道ってある？', '通学とか、仕事とか、買い物に行くときの道。']),
      { kind: 'listen', clip: 'day', label: 'よく通る道', ack: ['そっか。'], skipAck: skipFor(5, 1) },
      say(['いつも通ってる道って、別に景色を覚えようとは思わないもんね。', '考え事しながら歩いてたら、いつの間にか着いてたりするし。', '昔はよく、帰り道に何か買って帰ったなあ。', '家に着くまで待てなくて、途中で食べちゃったりして。']),
      pause(),
      say(
        again
          ? ['あ、話変わるんだけど。', '今いるところの音、もう一回録ってみてもいい？', '前に録ってくれたやつとは、また違う音がするかもしれないし。']
          : ['あ、話変わるんだけど。', '今いるところの音、ちょっと録ってみてもいい？', '5秒くらいでいいから。'],
        ['あ、話変わるんだけど。', '今、まわりで何か聞こえる？', '書いてくれたら、それで十分だから。'],
      ),
      { kind: 'listen', clip: 'sense', label: '今いる場所の音（5秒）', labelText: '今、聞こえている音', ack: ['ありがとう。'], skipAck: ['うん、大丈夫。'], ambient: true },
      say(['昔の道を歩いてたとき、どんな音がしてたっけ。', '景色はなんとなく覚えてるんだけどな。']),
      pause(),
    ],
    bye: [say(['あ、もう終わりか。', '次に外を歩くとき、ちょっとだけ昔のこと思い出してみようかな。', 'じゃあね。'])],
    card: 'いつもの帰り道。',
    topicOk: true,
  }
}

function tape6(): Built {
  return {
    greet: [say(['あ、どうも。', '今日は何話そうかな。'])],
    body: [
      say(['そうだ。最近、気に入ってるものとかある？', '服でも、食べ物でも、なんでも。']),
      { kind: 'listen', clip: 'day', label: '最近気に入っているもの', ack: ['へえ、教えてくれてありがとう。'], skipAck: skipFor(6, 1) },
      say(['昔好きだったものって、いつの間にか買わなくなったりするよね。', '飽きたのか、他に好きなものができたのか、自分でもよく分かんないけど。', '逆に、ずっと好きなままのものもあるし。']),
      pause(),
      say(['今、近くにお気に入りのものとか置いてある？', '別に、大事なものじゃなくてもいいよ。']),
      { kind: 'listen', clip: 'sense', label: '近くにあるお気に入り', ack: ['そっか。'], skipAck: ['うん、大丈夫。'] },
      say(['こういう話、昔の自分に聞いてみたかったんだよね。', '覚えてるつもりだったんだけど、結構忘れてるもんだな。']),
      pause(),
    ],
    bye: [say(['なんか最近、質問ばっかりしてるね。', 'ごめんごめん。', 'まあ、こっちも話したいことがあったら、そのうち話すからさ。', 'じゃあ、今日はこの辺で。'])],
    card: '最近、気に入っているもの。',
    topicOk: true,
  }
}

function tape7(): Built {
  return {
    greet: [],
    body: [
      say(['この前、昔の写真を整理してたんだ。', 'なんか、似たような写真ばっかり出てきてさ。', '同じような空の写真が何枚もあったり。', 'でも、そのときは毎回違って見えてたんだろうね。', '最近、何か写真撮った？']),
      { kind: 'listen', clip: 'day', label: '最近撮った写真', ack: ['そっか。'], skipAck: skipFor(7, 1) },
      say(['写真って、撮ったときはそんなに見返さないのに、何年か経ってから急に見たくなるんだよな。']),
      pause(),
      say(['そういえばさ。', '写真を見てると、そのときの匂いまで思い出すことない？', '昔の教室とか、雨の日の道路とか。', 'なんなんだろうね、あれ。', '今いる場所は、どんな匂いがする？']),
      { kind: 'listen', clip: 'sense', label: 'どんな匂いがする？', ack: ['うん。'], skipAck: ['うん、大丈夫。'] },
      say(['なんでもない場所の匂いって、人に説明するの難しいよね。', 'でも、また同じ匂いがしたら、そこで思い出したりするんだろうな。']),
      pause(),
    ],
    bye: [say(['ねえ。', 'たまには、何もない日の写真も撮っておこうかな。', '……なんて。', 'じゃあ、またね。'])],
    card: '写真には写らないもの。',
    topicOk: true,
  }
}

/** 8本目：夜は作り手の台本。朝・昼・夕方は、同じ流れで時間帯に合わせて言いかえる */
function tape8(c: TapeCtx, b: Band): Built {
  const h = c.now.getHours()
  const V = {
    night: {
      hi: ['あ、こんばんは。', 'もうこんな時間なんだ。'],
      q: '今まで何してたの？',
      muse: ['夜って、気づいたら結構時間経ってることあるよね。', '特に何かしてたわけでもないのに。', '自分もよく、もう寝ようと思いながら、ずっとスマホ見てたな。'],
      air: 'あ、今はどんな感じ？ 部屋、寒くない？',
      after: ['こうやって、寝る前に少し話すのも悪くないね。', '別に、何を話さなきゃいけないってわけでもないし。'],
      bye: ['今日はこれくらいにしようか。', 'なんか、自分ばっかり話しててもあれだし。', 'ゆっくりしよ。', 'じゃあ、おやすみ。'],
      card: h >= 22 || h < 5 ? 'なんとなく夜更かし。' : 'なんとなく話したい夜。',
    },
    morning: {
      hi: ['あ、おはよう。', '朝から聞いてくれてるんだ。'],
      q: '起きてから、何してた？',
      muse: ['朝って、時間がないときに限って、ぼーっとしちゃうよね。', '特に何かしてたわけでもないのに。', '自分もよく、着る服がなかなか決まらなくて、ずっと迷ってたな。'],
      air: 'あ、今はどんな感じ？ 部屋、寒くない？',
      after: ['こうやって、朝に少し話すのも悪くないね。', '別に、何を話さなきゃいけないってわけでもないし。'],
      bye: ['今日はこれくらいにしようか。', 'なんか、自分ばっかり話しててもあれだし。', 'じゃあ、またね。'],
      card: 'なんとなく話したい朝。',
    },
    noon: {
      hi: ['あ、こんにちは。', '昼間に聞いてくれるの、ちょっと新鮮だね。'],
      q: '今まで何してたの？',
      muse: ['昼間って、気づいたらあっという間に時間経ってるよね。', '特に何かしてたわけでもないのに。', '自分もよく、お昼何にしようか考えてるだけで、結構時間かかってたな。'],
      air: 'あ、今はどんな感じ？ 暑くない？ 寒くない？',
      after: ['こうやって、ちょっとだけ話すのも悪くないね。', '別に、何を話さなきゃいけないってわけでもないし。'],
      bye: ['今日はこれくらいにしようか。', 'なんか、自分ばっかり話しててもあれだし。', 'じゃあ、またね。'],
      card: 'なんとなく話したい昼。',
    },
    evening: {
      hi: ['あ、こんばんは、かな。', 'まだちょっと早いか。'],
      q: '今まで何してたの？',
      muse: ['夕方って、なんか急に一日の終わりが近づいてくる感じがするよね。', '特に何かしてたわけでもないのに。', '自分もよく、夕方になってから、今日何もしてないなって思ってたな。'],
      air: 'あ、今はどんな感じ？ 部屋、寒くない？',
      after: ['こうやって、夕方に少し話すのも悪くないね。', '別に、何を話さなきゃいけないってわけでもないし。'],
      bye: ['今日はこれくらいにしようか。', 'なんか、自分ばっかり話しててもあれだし。', 'じゃあ、またね。'],
      card: 'なんとなく話したい夕方。',
    },
  }[dark(b) ? 'night' : (b as 'morning' | 'noon' | 'evening')]
  return {
    greet: [say([...V.hi, '今日は特に話すこと決めてなかったんだよね。', 'まあ、そういう日があってもいいか。'])],
    body: [
      pause(),
      say([V.q]),
      { kind: 'listen', clip: 'day', label: V.q, ack: ['そっか。'], skipAck: skipFor(8, 1) },
      say(V.muse),
      pause(),
      say([V.air]),
      { kind: 'listen', clip: 'sense', label: '今いるところ、寒くない？', ack: ['うん。'], skipAck: ['うん、大丈夫。'] },
      say(V.after),
      pause(),
    ],
    bye: [say(V.bye)],
    card: V.card,
    topicOk: true,
  }
}

function tape9(): Built {
  return {
    greet: [],
    body: [
      say(['ちょっと前から思ってたんだけどさ。', 'テープが回る音って、なんか落ち着くね。', 'ずっと聞いてると、気にならなくなるんだけど。', '止まると、急に静かになった感じがする。']),
      pause(),
      say(['最近、よく聞く音とかある？', '電車の音とか、家電の音とか。', 'なんでもいいよ。']),
      { kind: 'listen', clip: 'day', label: '最近よく聞く音', ack: ['そういう音って、毎日聞いてても、あんまり意識しないよね。'], skipAck: ['まあ、急に言われても出てこないよね。', '毎日聞いてる音って、あんまり意識しないし。'] },
      say(['昔、夜中に家の時計の音が気になって眠れなかったことがあってさ。', 'あんなに気になってたのに、今はもう、どんな音だったか思い出せないんだよね。']),
      pause(),
      say(['ちょっとだけ、耳を澄ませてみて。', '何か聞こえる？']),
      pause(3600),
      say(['よかったら、今日の音も残しといてくれない？'], ['よかったら、今聞こえてる音、書いといてくれない？']),
      { kind: 'listen', clip: 'sense', label: '今日の音（5秒）', labelText: '今、聞こえている音', ack: ['ありがとう。'], skipAck: ['うん、大丈夫。'], ambient: true },
      say(['何年かしたら、こういう音も懐かしくなるのかな。', '……まあ、分かんないけどね。']),
    ],
    bye: [say(['あ、そろそろ終わりだ。', 'じゃあ、また。'])],
    card: '今日、聞こえていた音。',
    topicOk: true,
  }
}

function tape10(c: TapeCtx): Built {
  const back = returnFor(c, true)
  return {
    greet: [say(['あ、また会ったね。', '今日で10本目か。', '結構話したね。', '最初は何を話せばいいのか分かんなかったけど。', '今はなんか、普通に話せるようになってきた気がする。'])],
    body: [
      pause(),
      ...(back
        ? [
            say(['そういえば、前のテープ、ちょっと聞いてみない？', '何話してたっけな。']),
            {
              kind: 'return',
              tape: back,
              after: {
                voice: ['ありがとう。', 'こうして聞くと、その日のことも少し思い出せそうだね。'],
                text: ['ありがとう。', 'こうして読むと、その日のことも少し思い出せそうだね。'],
                sound: ['ありがとう。', 'これ、その日のまわりの音か。', 'こうして聞くと、その日のことも少し思い出せそうだね。'],
                fail: ['あれ、うまく聞けなかったみたい。', 'まあ、また今度にしよう。'],
              },
            } as Step,
            pause(),
          ]
        : []),
      say(['最近、何か変わったことある？', 'あ、逆に、全然変わってないこととかでもいいよ。']),
      { kind: 'listen', clip: 'day', label: '変わったこと、変わらないこと', ack: ['そっか。'], skipAck: skipFor(10, 1) },
      say(['変わったことって、分かりやすいんだけどね。', '変わってないもののことは、意外と考えなかったりするよね。', '毎日見てる景色とかさ。']),
      pause(),
      say(['ねえ、今、窓の外ってどんな感じ？', '窓がなかったら、まわりの景色でもいいんだけど。']),
      {
        kind: 'listen',
        clip: 'sense',
        label: '窓の外の景色',
        ack: ['うん、ありがとう。', 'また今度も聞かせてよ。', '何か変わってるかもしれないし、何も変わってないかもしれないけど。'],
        ackText: ['うん、ありがとう。', 'また今度も教えてよ。', '何か変わってるかもしれないし、何も変わってないかもしれないけど。'],
        skipAck: ['うん、大丈夫。', 'また今度、気が向いたら教えてよ。'],
      },
      pause(),
      say(['あ、もう終わりか。', 'じゃあ、最後に何か言っとく？']),
      { kind: 'listen', clip: 'last', label: '最後にひとこと', ack: ['うん、ありがとう。'], skipAck: ['うん。聞いてくれてるだけでもいいよ。'] },
    ],
    bye: [say(['また、なんでもない日に、再生して。', 'じゃあね。'])],
    card: '変わったことと、変わらないこと。',
    returning: back,
    topicOk: true,
  }
}

// ---------- 11本目から ----------

/** 世間話の話題。q は時間帯で言いかえられる。ack は、どんな答えにも合う返事。muse は答えに関係なく続く話 */
type Chat = { id: string; q: (b: Band, season: string) => string[]; label: string; ack: string[]; ackText?: string[]; muse: (season: string) => string[]; card: string }
const CHATS: Chat[] = [
  { id: 'drink', q: () => ['そういえば、最近よく飲んでるものってある？', 'お茶とか、コーヒーとか。'], label: '最近よく飲んでいるもの', ack: ['へえ、そっか。'], muse: () => ['飲み物って、気づいたら毎日同じの選んでたりするよね。', '昔よく飲んでたやつ、まだ売ってるのかな。'], card: '最近、よく飲んでいるもの。' },
  { id: 'room', q: () => ['今、近くにあるもので、ずっと前から持ってるものってある？'], label: 'ずっと前から持っているもの', ack: ['そっか。'], muse: () => ['ずっとあるものって、いつからあったか分かんなくなるよね。', '気づいたら、部屋の一部みたいになってて。'], card: 'ずっと前から、そこにあるもの。' },
  { id: 'oops', q: () => ['最近、何かちょっとした失敗とかした？', 'あ、言いたくなかったら全然いいよ。'], label: '最近のちょっとした失敗', ack: ['そっか。'], muse: () => ['自分もしょっちゅうやってたな。', '傘を置き忘れたり、同じもの二回買っちゃったり。', '今思うと、そういうのって結構覚えてるんだよね。'], card: 'ちょっとした失敗。' },
  { id: 'bought', q: () => ['最近、何か買った？', '大きいものじゃなくて、ちょっとしたものでいいよ。'], label: '最近買ったもの', ack: ['うんうん。'], muse: () => ['買ったものって、いつ買ったのか、すぐ分かんなくなるよね。', 'でも、使ってるうちに、なんとなくその頃のこと思い出したりして。'], card: '最近、買ったもの。' },
  { id: 'fridge', q: () => ['ちょっと変なこと聞くけど。', '今、冷蔵庫に何が入ってる？', '覚えてる範囲でいいよ。'], label: '冷蔵庫に入っているもの', ack: ['うんうん。'], muse: () => ['冷蔵庫の中って、その頃の暮らしがそのまま出るよね。', '人に見せるようなものでもないけどさ。'], card: '冷蔵庫の中身。' },
  { id: 'spot', q: () => ['家にいるとき、いつもどのへんにいることが多い？'], label: 'いつもいる場所', ack: ['そっか。'], muse: () => ['自分の定位置みたいな場所って、なんとなくできるよね。', '別に決めたわけじゃないのに。'], card: 'いつもの場所。' },
  { id: 'word', q: () => ['最近、よく言ってる言葉とかある？', '口ぐせみたいなやつ。'], label: '最近よく使う言葉', ack: ['そうなんだ。'], muse: () => ['口ぐせって、自分では気づかないんだよね。', '人に言われて、初めて知ったりして。'], card: '最近の口ぐせ。' },
  { id: 'shoes', q: () => ['最近、どの靴をよく履いてる？'], label: 'よく履いている靴', ack: ['そっか。'], muse: () => ['靴って、気に入ってるやつほど、すぐくたびれちゃうんだよね。', 'それでも、なかなか捨てられなかったりして。'], card: 'よく履いている靴。' },
  { id: 'wake', q: (b) => (b === 'morning' ? ['今朝、起きて最初に何した？'] : ['朝起きて、最初にすることってある？']), label: '起きて最初にすること', ack: ['うんうん。'], muse: () => ['起きてすぐのことって、毎日やってるのに、あんまり覚えてないよね。', '気づいたら、もう顔洗ってたりして。'], card: '朝、起きてすぐのこと。' },
  { id: 'bed', q: () => ['寝る前って、いつも何してる？'], label: '寝る前にすること', ack: ['そっか。'], muse: () => ['寝る前の時間って、なんか好きだったな。', '特に何してるわけでもないんだけどね。'], card: '寝る前のこと。' },
  { id: 'seen', q: () => ['最近、外で何か気になるもの見かけた？', 'なんでもないものでいいよ。'], label: '最近見かけたもの', ack: ['そっか。'], muse: () => ['こういうのって、その日は覚えてても、次の日にはもう忘れてるんだよね。'], card: '最近、見かけたもの。' },
  { id: 'shop', q: () => ['よく寄るお店ってある？', 'コンビニとかでもいいよ。'], label: 'よく立ち寄るお店', ack: ['うんうん。'], muse: () => ['よく行くお店って、店員さんの顔まで覚えてたりするよね。', '話したことはないのに。'], card: 'よく寄るお店。' },
  { id: 'oldfood', q: () => ['子どもの頃って、何が好きだった？', '食べ物の話ね。'], label: '昔好きだった食べ物', ack: ['そうなんだ。'], muse: () => ['昔好きだったものって、久しぶりに食べると、思ってたのとちょっと違ったりするよね。', 'それはそれで、ちょっと面白いんだけど。'], card: '昔、好きだった食べ物。' },
  { id: 'free', q: () => ['最近、何も予定がない日ってあった？', 'その日、何してた？'], label: '予定のなかった日', ack: ['うんうん。'], muse: () => ['予定がない日のことって、あとから思い出そうとしても、意外と出てこないんだよね。'], card: '予定のない日。' },
  { id: 'clothes', q: () => ['最近、どんな服着てることが多い？'], label: '最近よく着ている服', ack: ['そっか。'], muse: (s) => [`${s}の服って、出すときにちょっとうれしいよね。`, 'しまうときは、ちょっとさみしいんだけど。'], card: '最近、よく着ている服。' },
  { id: 'homesound', q: () => ['家にいるとき、よく聞こえる音ってある？'], label: '家でよく聞こえる音', ack: ['うんうん。'], muse: () => ['冷蔵庫の音とか、外の車の音とか。', 'ずっと鳴ってるのに、普段は全然気にしてないよね。'], card: '家で聞こえる音。' },
  { id: 'habit', q: () => ['昔から、ずっと続けてることってある？', '大したことじゃなくていいよ。'], label: 'ずっと続けていること', ack: ['うんうん。'], muse: () => ['自分でも気づかないうちに続いてることって、結構あるよね。', 'やめようと思ったこともないし。'], card: 'ずっと変わらないこと。' },
  { id: 'window', q: () => ['部屋の窓から、何が見える？', '窓がなかったら、部屋の中の景色でもいいよ。'], label: '窓から見えるもの', ack: ['うん、ありがとう。'], muse: () => ['毎日見てる景色って、じっくり見たこと、あんまりないよね。', '見慣れすぎてて。'], card: '窓から見えるもの。' },
  { id: 'curious', q: () => ['最近、なんとなく気になってることってある？', 'なんでもいいよ。'], label: '最近気になっていること', ack: ['そっか。'], muse: () => ['気になってたことって、そのうち忘れちゃうんだよね。', 'あとで、あれ何だったんだっけって思ったりして。'], card: '最近、気になっていること。' },
]
const chatById = (id: string) => CHATS.find((t) => t.id === id)!

/** 未来の自分の小話（答えは求めない） */
const MUSES: string[][] = [
  ['この前、昔使ってたカバンが出てきてさ。', 'ポケットに、レシートが入ってたんだ。', '何買ったんだろうって見たら、パンと牛乳だった。', 'なんか、それだけでちょっと笑っちゃった。'],
  ['最近、昔よく通ってた道を思い出そうとしてたんだけど。', '曲がり角に何があったか、どうしても思い出せなくてさ。', '毎日通ってたはずなのにね。'],
  ['そういえば、この前ふと思ったんだけど。', '昔の自分って、何時くらいに寝てたんだろう。', '全然覚えてないんだよね。', 'まあ、だいたい夜更かししてた気はするけど。'],
  ['なんかね、最近ちょっと思うんだけど。', '昔の自分と話すのって、思ってたより普通だね。', 'もっと緊張するかと思ってた。'],
  ['この前、昔のメモが出てきたんだ。', '買い物のリストとか、よく分かんない落書きとか。', '大したこと書いてないのに、なんか捨てられなくて。'],
  ['昔って、電車待ってるときとか、何してたっけな。', '……まあ、たぶんスマホ見てたんだろうけど。'],
  ['そういえば、ラジカセって叩くと直るって、本当なのかな。', '試したことないんだよね。', '壊れたら困るから、やめとこ。'],
  ['最近、昔よく聴いてた曲が、お店で流れててさ。', '思わず立ち止まっちゃった。', 'まわりの人は、誰も気にしてなかったけどね。'],
  ['この屋根裏、たまにすごく静かになる時間があるんだよね。', 'そういうときは、窓の外をぼーっと見てる。', 'それだけで、なんか落ち着くんだ。'],
  ['昔の自分と話せたら、何話そうって考えたことあったんだけど。', 'いざ話してみると、天気の話とかしちゃうんだよね。', 'まあ、それでいいのかも。'],
  ['こないだ、急に昔よく食べてたお菓子のこと思い出してさ。', '名前が全然出てこなくて、一日中もやもやしてた。', '結局、まだ思い出せてない。'],
  ['この前、なんとなく昔の写真の日付を見てたんだけど。', 'たいてい、何でもない平日なんだよね。', '何の日だったのかは、全然分かんない。'],
]

/** 五感の頼み方（瞑想のような言い方はしない。文字のときは textAsk） */
type SenseKind = 'hear' | 'see' | 'smell' | 'air'
function senseSteps(k: SenseKind, c: TapeCtx, n: number): Step[] {
  const season = seasonWord(c.now.getMonth() + 1)
  switch (k) {
    case 'hear': {
      const again = soundBefore(c)
      return [
        say(
          again ? ['ねえ、今日もちょっとだけ、まわりの音録ってくれない？', '話さなくていいから、5秒くらい。'] : ['ねえ、ちょっとだけ、まわりの音録ってくれない？', '話さなくていいから、5秒くらい。'],
          ['ねえ、今まわりで何か聞こえる？', 'なんでもいいから、書いてみて。'],
        ),
        { kind: 'listen', clip: 'sense', label: '今いる場所の音（5秒）', labelText: '今、聞こえている音', ack: ['ありがとう。'], skipAck: ['うん、大丈夫。'], ambient: true },
        say(cyc([['こういう音って、録ろうと思わないと、残らないもんね。'], ['あとで聞いたら、どこで録った音か分かるのかな。', 'まあ、分かんなくてもいいか。']], n, 21)),
      ]
    }
    case 'see':
      return [
        say(['ちょっと、まわり見てみて。', '今、何が見える？']),
        { kind: 'listen', clip: 'sense', label: '今、何が見える？', ack: ['うん、ありがとう。'], skipAck: ['うん、大丈夫。'] },
        say(['見慣れた景色って、あとから思い出そうとすると、細かいところが意外と出てこないんだよね。']),
      ]
    case 'smell':
      return [
        say(['今いるところって、何か匂いする？', '特にしなかったら、それでもいいよ。']),
        { kind: 'listen', clip: 'sense', label: '何か匂いする？', ack: ['そっか。'], skipAck: ['うん、大丈夫。'] },
        say(['匂いって、写真に残せないのがちょっと惜しいよね。']),
      ]
    case 'air':
      return [
        say(['今いるところって、暑い？ 寒い？']),
        { kind: 'listen', clip: 'sense', label: '暑い？ 寒い？', ack: ['うんうん。'], skipAck: ['うん、大丈夫。'] },
        say(
          {
            春: ['春って、朝と昼で全然気温が違ったりするよね。', '上着、持っていくか毎回迷うやつ。'],
            夏: ['暑い日って、冷たいもの飲みすぎちゃうんだよね。'],
            秋: ['秋って、気づいたら急に寒くなってるよね。', '衣替えのタイミング、いつも逃してた気がする。'],
            冬: ['寒い日って、部屋に戻ってきたときのあったかさが、なんかいいよね。'],
          }[season]!,
        ),
      ]
  }
}

/** 季節の話（季節・天気型） */
function seasonSteps(c: TapeCtx, b: Band, n: number): Step[] {
  const s = seasonWord(c.now.getMonth() + 1)
  const talk: Record<string, string[][]> = {
    春: [['もう春なんだね。', '春って、なんか新しいもの買いたくなるよね。'], ['春かあ。', '春って、なんとなく散歩したくなるよね。']],
    夏: [['夏かあ。', '夏って、夕方になってもまだ明るいのが、ちょっとうれしかったな。'], ['もう夏なんだね。', '夏って、一日がすごく長く感じるよね。']],
    秋: [['秋だね。', '秋って、急に日が短くなるから、ちょっとびっくりするよね。'], ['もう秋か。', '秋って、なんか過ごしやすくていいよね。']],
    冬: [['冬かあ。', '冬って、外から帰ってきて部屋があったかいと、ほっとするよね。'], ['すっかり冬だね。', '冬の朝って、布団から出るまでが勝負だよね。']],
  }
  const v = Math.floor(n / 10) % 2
  const w = weatherTalk(c.weather, b, n)
  const q = v ? { q: [`${s}になって、何か変わったことある？`, '着るものとか、食べるものとか。'], label: `${s}になって変わったこと` } : { q: [`最近、何か${s}っぽいもの見かけた？`, '食べ物でも、景色でも。'], label: `${s}っぽいもの` }
  return [
    say(talk[s][v]),
    ...(w ? [say(w)] : []),
    say(q.q),
    { kind: 'listen', clip: 'day', label: q.label, ack: ['うんうん。'], skipAck: skipFor(n, 3) },
    say(
      {
        春: ['春のものって、気づいたらすぐ終わっちゃうんだよね。', 'また来年かって思ってたら、一年なんてすぐだし。'],
        夏: ['夏のものって、毎年同じなのに、なんか毎年ちょっとうれしいよね。'],
        秋: ['秋って、なんか食べ物の話ばっかりしちゃうよね。', 'まあ、いいか。'],
        冬: ['冬って、出かけるまでが一番大変なんだよね。', '出ちゃえば、案外平気なんだけど。'],
      }[s]!,
    ),
  ]
}

/** 拾った物にまつわる、軽い問い（拾った物の話のあとに） */
function itemQuestion(id: string): { q: string[]; label: string } {
  if (id.startsWith('photo-')) return { q: ['最近、何か写真撮った？'], label: '最近撮った写真' }
  if (id === 'ticket') return { q: ['最近、どこか出かけた？', '近所でもいいよ。'], label: '最近出かけたところ' }
  if (id === 'letter' || id === 'stamp') return { q: ['最近、手で何か書いた？', 'メモとかでもいいよ。'], label: '最近手で書いたもの' }
  if (id === 'key') return { q: ['鍵って、いつもどこに置いてる？'], label: '鍵を置いている場所' }
  return { q: ['子どもの頃、なんとなく集めてたものとかあった？'], label: '昔集めていたもの' }
}

/** あいさつ（11本目から）。前回からの日数と時間帯で山を分ける */
function greetFor(c: TapeCtx, b: Band, n: number): string[] {
  const d = c.lastAt ? daysApart(c.lastAt, c.now) : 1
  const gap = gapLines(c)
  if (gap) return gap
  if (d <= 0) return cyc([['あ、また聞いてくれてるんだ。', '今日はよく会うね。'], ['あ、さっきぶり。'], ['お、今日もう一本？']], n, 31)
  if (d >= 3) return cyc([['あ、どうも。', `${d}日ぶりだね。`], ['お、来た来た。', `${d}日ぶりか。`]], n, 32)
  const byBand: Record<Band, string[][]> = {
    morning: [['あ、おはよう。'], ['朝から聞いてくれてるんだ。'], ['おはよう。', 'もう起きてたんだね。']],
    noon: [['あ、こんにちは。'], ['お、昼間に聞いてくれてるんだ。']],
    evening: [['あ、もう夕方か。'], ['あ、どうも。', 'そろそろ暗くなってくる頃かな。']],
    night: [['あ、こんばんは。'], ['あ、どうも。', 'もう夜なんだね。']],
    midnight: [['あ、こんな時間に聞いてくれてるんだ。'], ['こんな時間まで起きてたんだね。']],
  }
  const plain = [['あ、どうも。'], ['あ、また会ったね。'], ['お、聞いてくれてるんだ。'], ['あ、来た来た。'], ['えっと、もう話していいのかな。'], ['あ、ちょうどよかった。', 'ちょっと話したいこと思い出してさ。']]
  return cyc([...byBand[b], ...plain], n, 33)
}

/** あいさつのあとに、曜日か天気のひとことを入れることがある（毎回ぜんぶ読み上げない） */
function contextLine(c: TapeCtx, b: Band, n: number): string[] | null {
  const r = rng(c.index * 977 + 5)()
  const d = c.now.getDay()
  if (r < 0.32) return [`今日は${WEEKDAY[d]}か。`, WEEKDAY_TALK[d]]
  if (r < 0.64) return weatherTalk(c.weather, b, n + 1)
  return null
}

/** 何か言っておきたいこと（毎回は聞かない） */
function lastSteps(n: number): Step[] {
  const q = cyc([['そうだ、何か言っておきたいことある？'], ['最後に何か言っとく？'], ['何か話しておきたいこと、ある？', '特になかったら、それでもいいよ。'], ['未来の自分に、何か言っておく？', 'なんでもいいよ。']], n, 41)
  return [
    say(q),
    { kind: 'listen', clip: 'last', label: '言っておきたいこと', ack: cyc([['うん、ありがとう。'], ['ありがとう。', 'また今度、聞き返してみるね。'], ['うん。']], n, 42), skipAck: skipFor(n, 43) },
  ]
}

/** 別れの言葉（11本目から）。「また、なんでもない日に、再生して。」は、節目の回だけ */
function byeFor(b: Band, n: number, milestone: boolean): string[] {
  if (milestone) return ['また、なんでもない日に、再生して。', 'じゃあね。']
  const pool = [['じゃあ、またね。'], ['今日は話せてよかった。', 'じゃあね。'], ['また暇なときにでも聞いてよ。'], ['今日はこの辺にしようか。', 'またね。'], ['次は何話そうかな。', 'まあ、そのとき考えるか。', 'じゃあね。'], ['あ、そろそろ終わりだ。', 'じゃあ、また。'], ['なんか、あっという間だったね。', 'じゃあね。']]
  if (dark(b)) pool.push(['じゃあ、おやすみ。'], ['今日はゆっくりしてね。', 'おやすみ。'])
  return cyc(pool, n, 51)
}

type Fmt = 'chat' | 'muse' | 'sense' | 'return' | 'explore' | 'short' | 'season' | 'recap'
/** 21本目からの形の山（世間話を少し多めに）。ひとまわりごとに順番を混ぜなおす */
const FMT_POOL: Fmt[] = ['chat', 'chat', 'chat', 'muse', 'muse', 'sense', 'sense', 'season', 'short', 'return']
/** 11〜20本目の形（作り手の構成例どおり。できないときは、ほかの形に） */
const EARLY: Record<number, { fmt: Fmt; chat?: string; sense?: SenseKind }> = {
  11: { fmt: 'chat', chat: 'drink' },
  12: { fmt: 'muse' },
  13: { fmt: 'return' },
  14: { fmt: 'chat', chat: 'room' },
  15: { fmt: 'season' },
  16: { fmt: 'short' },
  17: { fmt: 'chat', chat: 'oops' },
  18: { fmt: 'explore' },
  19: { fmt: 'sense', sense: 'hear' },
  20: { fmt: 'recap' },
}

/**
 * 山から、最近のテープで使っていないものを選ぶ。
 * 本数で決まる順番（cyc）から始めて、直近 recent 本のテープの印（talk）にあるものは飛ばす。ぜんぶ使っていたら、順番どおりに
 */
function fresh<T>(pool: T[], n: number, salt: number, key: (t: T) => string, c: TapeCtx, recent: number): T {
  const used = new Set((c.tapes ?? []).slice(-recent).flatMap((t) => t.talk ?? []))
  const L = pool.length
  const start = pool.indexOf(cyc(pool, n, salt))
  for (let k = 0; k < L; k++) {
    const t = pool[(start + k) % L]
    if (!used.has(key(t))) return t
  }
  return pool[start]
}

function later(c: TapeCtx, b: Band): Plan {
  const n = c.index
  const r = rng(n * 131 + 7)
  const early = EARLY[n]
  const prevFmt = (c.tapes ?? []).at(-1)?.talk?.[0]
  let fmt: Fmt = early ? early.fmt : n % 10 === 0 ? 'recap' : cyc(FMT_POOL, n - 21, 11)
  // 世間話のほかは、前のテープと同じ形を続けない
  if (!early && fmt !== 'chat' && fmt !== 'recap' && fmt === prevFmt) fmt = 'chat'
  // 聞き返すテープ：13本目と節目は日数を問わない。ほかは14日以上前のものがあるときだけ
  let back: Tape | undefined
  if (fmt === 'return' || fmt === 'recap') back = returnFor(c, n <= 20 || fmt === 'recap')
  if (fmt === 'return' && !back) fmt = 'chat'
  // 拾った物：探索の形の回に話す。世間話・小話の回でも、まだ話していない物があれば、その話にする
  if (fmt === 'explore' && !c.topic) fmt = 'muse'
  if (c.topic && (fmt === 'chat' || fmt === 'muse') && !(early && early.chat)) fmt = 'explore'
  const chat = early?.chat ? chatById(early.chat) : fresh(CHATS, n, 61, (t) => t.id, c, 12)
  const senseKind = (salt: number) => fresh<SenseKind>(['hear', 'see', 'smell', 'air'], n, salt, (k) => 'sense-' + k, c, 3)
  const talk: string[] = [fmt]
  // カードの一行も、最近のテープと同じにならないように
  const cardOf = (pool: string[], salt: number) => {
    const t = fresh(pool, n, salt, (x) => 'c:' + x, c, 20)
    talk.push('c:' + t)
    return t
  }
  const season = seasonWord(c.now.getMonth() + 1)

  const steps: Step[] = []
  const g = greetFor(c, b, n)
  steps.push(say(fmt === 'recap' ? [...g.slice(0, 1), `もう${n}本目か。`] : g))
  if (c.explored && fmt !== 'short') steps.push(say(exploredLines(c.explored)))
  const ctxLine = fmt === 'season' || fmt === 'recap' ? null : contextLine(c, b, n)
  if (ctxLine) steps.push(say(ctxLine))

  let card = ''
  let usedTopic: Topic | undefined
  switch (fmt) {
    case 'chat': {
      talk.push(chat.id)
      steps.push(say(chat.q(b, season)), { kind: 'listen', clip: 'day', label: chat.label, ack: chat.ack, ackText: chat.ackText, skipAck: skipFor(n, 62) }, say(chat.muse(season)))
      if (r() < 0.35) {
        const k = senseKind(63)
        talk.push('sense-' + k)
        steps.push(pause(), ...senseSteps(k, c, n))
      }
      else if (r() < 0.5) steps.push(pause(), ...lastSteps(n))
      card = cardOf([chat.card], 0)
      break
    }
    case 'muse': {
      const m = fresh(MUSES, n, 71, (t) => 'muse-' + MUSES.indexOf(t), c, 12)
      talk.push('muse-' + MUSES.indexOf(m))
      steps.push(say(m))
      if (r() < 0.5) {
        steps.push(pause(), say(['そういえば、最近はどう？', '特に何もなかったら、それでもいいよ。']), { kind: 'listen', clip: 'day', label: '最近のこと', ack: ['そっか。', '教えてくれてありがとう。'], skipAck: skipFor(n, 72) })
      }
      card = cardOf(['今日のこと。', 'いつかの自分の、昔話。', 'なんでもない話。', 'とりとめのない話。', '思い出しかけた話。', 'ちょっとした昔話。'], 73)
      break
    }
    case 'sense': {
      const k = early?.sense ?? senseKind(81)
      talk.push('sense-' + k)
      steps.push(...senseSteps(k, c, n))
      if (r() < 0.3) steps.push(pause(), ...lastSteps(n))
      card = cardOf(
        {
          hear: ['今日、聞こえていた音。', 'いつもの場所の、いつもの音。'],
          see: ['今日、見えていたもの。', '見慣れた景色。'],
          smell: ['今日の、部屋の匂い。', '写真に残らない匂い。'],
          air: [`${season}の、今日の空気。`, 'その日の、暑さと寒さ。'],
        }[k],
        82,
      )
      break
    }
    case 'season': {
      steps.push(...seasonSteps(c, b, n))
      card = cardOf([`${season}の、なんでもない日。`, `${season}のはじまりか、終わりか。`, `${season}の、いつもの暮らし。`], 94)
      break
    }
    case 'short': {
      const v = cyc([0, 1, 2], n, 91)
      if (v === 0) steps.push(say(['今日はちょっとだけね。', '特に話すこと思いつかなくてさ。', 'でも、なんとなく話したくなって。', 'まあ、たまにはこういう日もいいよね。']))
      else if (v === 1) steps.push(say(['今日はなんか、のんびりしたい気分なんだよね。', 'だから、今日は短めで。', 'また今度、ゆっくり話そう。']))
      else {
        const quick = cyc([{ q: '今、何か飲んでる？', label: '今、飲んでいるもの' }, { q: '今日、何か食べた？', label: '今日食べたもの' }, { q: '今、どんな格好してる？', label: '今の格好' }], n, 92)
        steps.push(say(['今日は、ひとつだけ聞いてもいい？', quick.q]), { kind: 'listen', clip: 'day', label: quick.label, ack: ['そっか。', 'それだけ聞きたかったんだ。'], skipAck: ['うん、大丈夫。', 'なんとなく聞いてみただけだから。'] })
      }
      card = cardOf(['少しだけ、話した日。', 'ちょっとだけの日。', '短いテープ。'], 93)
      break
    }
    case 'return': {
      const ago = agoLabel(back!.at, c.now).replace(/^1日前$/, '昨日')
      steps.push(
        say(cyc([['ねえ、前のテープ、一本聞いてみようか。', `${ago}のやつ。`], [`そういえば、${ago}のテープ、まだある？`, 'ちょっと聞いてみない？']], n, 101)),
        { kind: 'return', tape: back!, after: AFTER_DEFAULT },
        pause(),
        say(['そのとき、何してたか覚えてる？']),
        { kind: 'listen', clip: 'day', label: 'そのときのこと', ack: ['そっか。', '覚えてることもあれば、忘れてることもあるよね。'], skipAck: ['まあ、そんなに覚えてないよね。', 'それでいいと思う。'] },
      )
      card = cardOf(['いつかのテープを、聞き返した日。', '前の自分の声と、今日。'], 102)
      break
    }
    case 'explore': {
      usedTopic = c.topic
      const iq = itemQuestion(c.topic!.id)
      steps.push(say(c.topic!.lines), pause(), say(iq.q), { kind: 'listen', clip: 'day', label: iq.label, ack: ['そっか。'], skipAck: skipFor(n, 111) })
      card = cardOf(['屋根裏で見つけたもの。', 'トランクの中の、いつか。'], 112)
      break
    }
    case 'recap': {
      steps.push(say(['結構話したね。', '最初の頃、何話してたっけ。', 'もう、半分くらい忘れちゃったかも。']))
      if (back)
        steps.push(say(['ちょっと、前のテープ聞いてみようか。']), { kind: 'return', tape: back, after: AFTER_DEFAULT }, pause())
      steps.push(
        say(['これまでの話で、なんとなく覚えてることとかある？', '別に、なくてもいいよ。']),
        { kind: 'listen', clip: 'day', label: 'なんとなく覚えている話', ack: ['そっか。'], skipAck: ['まあ、そんなもんだよね。'] },
        say(['こうやって話してると、なんか、ずっと前から知り合いだったみたいな気がするね。', 'まあ、自分なんだけど。']),
        pause(),
        ...lastSteps(n),
      )
      card = cardOf(['これまでの話と、今日の話。', 'ずいぶん話した、今日。', '何本目かの、なんでもない日。'], 121)
      break
    }
  }
  // まだ話していない拾った物：世間話・五感・季節の回なら、別れの前に少しだけ
  if (c.topic && !usedTopic && (fmt === 'sense' || fmt === 'season')) {
    usedTopic = c.topic
    steps.push(pause(), say(c.topic.lines))
  }
  // 小物の匂わせは、別れの言葉の前に
  const hint = c.hint && fmt !== 'short' ? c.hint : undefined
  if (hint) steps.push(pause(1000), say(hint.lines))
  steps.push(pause(1000), say(byeFor(b, n, fmt === 'recap' || n % 50 === 0)))
  return { steps, card, returning: back, topic: usedTopic, hint, talk }
}

// ---------- まとめ ----------

export function planTape(c: TapeCtx): Plan {
  const b = bandOf(c.now.getHours())
  if (c.index > 10) return later(c, b)
  const built: Built = [tape1, tape2, tape3, tape4, tape5, tape6, tape7, tape8, tape9, tape10][c.index - 1](c, b)
  const steps: Step[] = []
  // 3本目から：しばらくあいたときは、まずひとこと
  const gap = c.index >= 3 ? gapLines(c) : null
  if (gap) steps.push(say(gap))
  steps.push(...built.greet)
  if (c.explored && c.index >= 2) steps.push(say(exploredLines(c.explored)))
  steps.push(...built.body)
  // 拾った物の話：別れの前に（1本目は、まだ何も拾っていない）
  const topic = built.topicOk && c.topic ? c.topic : undefined
  if (topic) steps.push(say(topic.lines), pause(1000))
  // まだ見つけていない小物の匂わせ（2本目は鉛筆立ての鍵）は、別れの言葉の前に
  //（1本目の屋根裏の案内は、tape1 の別れの言葉の中）
  let hint: Topic | undefined
  if (c.index > 1 && c.hint) {
    hint = c.hint
    steps.push(say(c.hint.lines), pause(800))
  }
  steps.push(...built.bye)
  return { steps, card: built.card, returning: built.returning, topic, hint }
}

/** 台本を残す形（前のテープは、id と日時だけ） */
export type StoredStep = Exclude<Step, { kind: 'return' }> | { kind: 'return'; tapeId: string; tapeAt: string; after?: ReturnAfter }
export const toStored = (steps: Step[]): StoredStep[] =>
  steps.map((s) => (s.kind === 'return' ? { kind: 'return', tapeId: s.tape.id, tapeAt: s.tape.at, after: s.after } : s))
/** 残した台本を、流せる形に戻す（前のテープが消えていたら、聞けなかったときの言葉になる） */
export const fromStored = (steps: StoredStep[], tapes: Tape[]): Step[] =>
  steps.map((s) =>
    s.kind === 'return' ? { kind: 'return', tape: tapes.find((t) => t.id === s.tapeId) ?? { id: s.tapeId, at: s.tapeAt, index: 0, sense: 'hear', clips: [] }, after: s.after } : s,
  )

/** 再生する台本（同じ ctx なら、いつも同じ） */
export const buildTape = (c: TapeCtx): Step[] => planTape(c).steps

/** （前の版の名残り）テープに残す、五感の順番 */
export const SENSE_ORDER: Sense[] = ['hear', 'see', 'smell', 'air']
