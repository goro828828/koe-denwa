import { useEffect, useRef } from 'react'

/**
 * 屋根裏部屋（背景）
 *
 * 写真（朝・昼・夕・夜の4枚。段ボールや布をかけた家具が置かれたままの、カーテンのない屋根裏部屋。外開きの窓を外へ開け放してあり、開いた扉は窓の外に見える）を敷いて、その上に
 * - カーテン：コードで描く薄い布。上はカーテンレールで止まり、下ほど大きく風にたなびく
 * - 天気：窓の外だけに、雨・雪・くもりを重ねる（晴れは、そのまま）
 * - 光の中のほこり（朝・昼・夕）、窓の星のまたたき（夜）
 * を重ねて、静かに生きている部屋にする。
 * dim を上げると暗くなる（テープを再生しているあいだは、字幕が読めるように暗くする）。
 *
 * 写真の座標（864×1536）で、窓のガラス・カーテンレール・机の高さを持っておく。
 */
export type TimeOfDay = 'morning' | 'noon' | 'evening' | 'night'

const W = 864
const H = 1536

interface Scene {
  /** 窓の開いているところ（外の景色が見える範囲） */
  glass: { x0: number; y0: number; x1: number; y1: number }
  /** カーテンレールの高さと左右の端 */
  rod: { y: number; x0: number; x1: number }
  /** カーテンの色（光の色に合わせる）と、明るさ */
  cloth: [number, number, number]
  clothAlpha: number
  /** 光の中のほこり・木漏れ日の色（夜は出さない） */
  dust?: [number, number, number]
  /** 木漏れ日の光の筋が、床に届くまでに横へずれる量（太陽の向き） */
  slant?: number
}

const SCENES: Record<TimeOfDay, Scene> = {
  morning: { glass: { x0: 244, y0: 370, x1: 616, y1: 736 }, rod: { y: 314, x0: 200, x1: 670 }, cloth: [236, 238, 240], clothAlpha: 0.5, dust: [255, 240, 220], slant: 160 },
  noon: { glass: { x0: 242, y0: 330, x1: 626, y1: 686 }, rod: { y: 284, x0: 206, x1: 666 }, cloth: [248, 246, 238], clothAlpha: 0.5, dust: [255, 250, 235], slant: 60 },
  evening: { glass: { x0: 268, y0: 340, x1: 622, y1: 686 }, rod: { y: 306, x0: 222, x1: 682 }, cloth: [255, 214, 170], clothAlpha: 0.5, dust: [255, 200, 140], slant: -190 },
  night: { glass: { x0: 272, y0: 366, x1: 622, y1: 730 }, rod: { y: 310, x0: 218, x1: 688 }, cloth: [150, 165, 200], clothAlpha: 0.32 },
}

/** 扇風機の羽根の中心（写真の座標）と、斜めから見た丸の横・縦の半径 */
export const FAN: Record<TimeOfDay, { x: number; y: number; rx: number; ry: number }> = {
  morning: { x: 788, y: 971, rx: 60, ry: 86 },
  noon: { x: 690, y: 884, rx: 42, ry: 56 },
  evening: { x: 721, y: 914, rx: 62, ry: 72 },
  night: { x: 825, y: 822, rx: 52, ry: 76 },
}

/** カメラを寄せる先（写真の座標と、寄りの強さ） */
export interface Focus {
  x: number
  y: number
  zoom: number
}

export function timeOfDay(h: number): TimeOfDay {
  if (h >= 5 && h < 10) return 'morning'
  if (h >= 10 && h < 16) return 'noon'
  if (h >= 16 && h < 19) return 'evening'
  return 'night'
}

/** 確認用：URL の ?time=morning などで時間帯を、?sky=雨 などで天気を決められる */
const params = new URLSearchParams(location.search)
export const FORCE_TIME = params.get('time') as TimeOfDay | null
export const FORCE_SKY = params.get('sky')

const base = import.meta.env.BASE_URL

/** いま画面に、写真がどう置かれているか（毎フレーム更新）。ふれたところが写真のどこかを調べるのに使う */
const view = { s: 0, ox: 0, oy: 0, d: 1, time: 'noon' as TimeOfDay }
/** 画面の点（clientX, clientY）が、写真（864×1536）のどこにあたるか。まだ描いていなければ null */
export function roomPoint(cx: number, cy: number) {
  if (!view.s) return null
  return { x: (cx * view.d - view.ox) / view.s, y: (cy * view.d - view.oy) / view.s, time: view.time }
}

/**
 * push：0〜1。上げると、机のラジカセへゆっくり寄っていく（はじめのムービーで使う）
 */
export function Room({ weather, dim = 0, push = 0, focus = null, spin = 0 }: { weather?: string | null; dim?: number; push?: number; focus?: Focus | null; spin?: number }) {
  const pushRef = useRef(push)
  useEffect(() => {
    pushRef.current = push
  }, [push])
  // focus：ふれた物へ、カメラがゆっくり寄る（null で引いて戻る）
  const focusRef = useRef(focus)
  useEffect(() => {
    focusRef.current = focus
  }, [focus])
  // spin：変わるたびに、扇風機の羽根が少し回る（回りだして、ゆっくり止まる）
  const spinRef = useRef({ n: spin, at: -1 })
  useEffect(() => {
    if (spin !== spinRef.current.n) spinRef.current = { n: spin, at: performance.now() }
  }, [spin])
  const ref = useRef<HTMLCanvasElement>(null)
  const dimRef = useRef(dim)
  const weatherRef = useRef(weather)
  useEffect(() => {
    dimRef.current = dim
  }, [dim])
  useEffect(() => {
    weatherRef.current = weather
  }, [weather])

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const time = FORCE_TIME && FORCE_TIME in SCENES ? FORCE_TIME : timeOfDay(new Date().getHours())
    const sc = SCENES[time]
    const img = new Image()
    img.src = `${base}rooms/${time}.jpg`
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const g = sc.glass
    // 雨粒・雪・ほこり・星（窓のまわりの座標で持つ）
    const drops = Array.from({ length: 70 }, () => ({ x: g.x0 + Math.random() * (g.x1 - g.x0), y: g.y0 + Math.random() * (g.y1 - g.y0), v: 600 + Math.random() * 400, l: 12 + Math.random() * 16 }))
    const beads = Array.from({ length: 26 }, () => ({ x: g.x0 + Math.random() * (g.x1 - g.x0), y: g.y0 + Math.random() * (g.y1 - g.y0), r: 1.5 + Math.random() * 3, v: Math.random() < 0.3 ? 6 + Math.random() * 14 : 0 }))
    const flakes = Array.from({ length: 60 }, () => ({ x: g.x0 + Math.random() * (g.x1 - g.x0), y: g.y0 + Math.random() * (g.y1 - g.y0), v: 25 + Math.random() * 35, r: 1.2 + Math.random() * 2.2, p: Math.random() * 6 }))
    const FLOOR = 1360
    const slant = sc.slant ?? 0
    const dustSpawn = () => {
      const k = Math.random()
      return { x: g.x0 - 40 + Math.random() * (g.x1 - g.x0 + 80) + slant * k, y: g.y0 + 40 + k * (FLOOR - g.y0 - 40) }
    }
    // ほこり：z は奥行き（0＝奥で小さくはっきり、1＝手前で大きくぼけて淡い）
    const dust = Array.from({ length: 80 }, () => {
      const z = Math.random() ** 2
      return { ...dustSpawn(), z, vx: (Math.random() - 0.5) * (2 + z * 4), vy: -(0.6 + Math.random() * 1.6) * (1 + z), p: Math.random() * 6, rate: 0.15 + Math.random() * 0.35 }
    })
    // ほこり1粒の形：ふちのぼけた、やわらかい丸
    const mote = document.createElement('canvas')
    mote.width = mote.height = 32
    {
      const mc = mote.getContext('2d')!
      const rg = mc.createRadialGradient(16, 16, 0, 16, 16, 16)
      const [r, gg, b] = sc.dust ?? [255, 240, 220]
      rg.addColorStop(0, `rgba(${r},${gg},${b},1)`)
      rg.addColorStop(0.35, `rgba(${r},${gg},${b},0.55)`)
      rg.addColorStop(1, `rgba(${r},${gg},${b},0)`)
      mc.fillStyle = rg
      mc.fillRect(0, 0, 32, 32)
    }

    /**
     * 木漏れ日：窓から床へ、斜めに差しこむ光の筋。外の木の葉が揺れるので、筋ごとに明るさがゆらぐ。
     * 筋はぼかして一度だけ描いておき（重い処理を毎回しないため）、毎回は明るさだけ変えて重ねる。
     */
    const beams = sc.dust
      ? Array.from({ length: 6 }, (_, i) => {
          const span = g.x1 - g.x0
          const bx = g.x0 + span * (0.08 + i * 0.16) + (i % 2 ? 14 : -10)
          const w = 26 + ((i * 37) % 40)
          const top = g.y0 + 40 + ((i * 29) % 90)
          const pad = 80
          const minX = Math.min(bx, bx + slant) - pad
          const maxX = Math.max(bx + w, bx + w * 2.4 + slant) + pad
          // 小さく描いて大きく引き伸ばすと、縁がやわらかくぼける（ぼかし機能のない iPhone の Safari でも同じ見た目）
          const SOFT = 14
          const c = document.createElement('canvas')
          c.width = Math.ceil((maxX - minX) / SOFT)
          c.height = Math.ceil((FLOOR - top + pad) / SOFT)
          const bc = c.getContext('2d')!
          const [r, gg, b] = sc.dust!
          bc.scale(1 / SOFT, 1 / SOFT)
          const grad = bc.createLinearGradient(0, 0, 0, FLOOR - top)
          grad.addColorStop(0, `rgba(${r},${gg},${b},0)`)
          grad.addColorStop(0.18, `rgba(${r},${gg},${b},0.42)`)
          grad.addColorStop(0.7, `rgba(${r},${gg},${b},0.18)`)
          grad.addColorStop(1, `rgba(${r},${gg},${b},0)`)
          bc.fillStyle = grad
          bc.beginPath()
          bc.moveTo(bx - minX + pad * 0.3, 0)
          bc.lineTo(bx + w - minX + pad * 0.3, 0)
          bc.lineTo(bx + w * 2.4 + slant - minX, FLOOR - top)
          bc.lineTo(bx + slant - minX, FLOOR - top)
          bc.closePath()
          bc.fill()
          return { canvas: c, x: minX, y: top, cw: c.width * SOFT, ch: c.height * SOFT, bx, w, top, rate: 0.5 + ((i * 13) % 10) / 10, p: i * 1.7 }
        })
      : []
    // 机と床に落ちる、光の斑点（葉の影のすきま）
    const spot = document.createElement('canvas')
    spot.width = spot.height = 64
    {
      const sp = spot.getContext('2d')!
      const rg = sp.createRadialGradient(32, 32, 2, 32, 32, 32)
      const [r, gg, b] = sc.dust ?? [255, 240, 220]
      rg.addColorStop(0, `rgba(${r},${gg},${b},0.9)`)
      rg.addColorStop(1, `rgba(${r},${gg},${b},0)`)
      sp.fillStyle = rg
      sp.fillRect(0, 0, 64, 64)
    }
    // 机の天板の上と、床の上だけに落とす（机の前の板には落とさない）
    const dapples = Array.from({ length: 18 }, (_, i) => {
      const onDesk = i < 8
      return {
        x: g.x0 + slant * (onDesk ? 0.3 : 0.9) + ((i * 71) % (g.x1 - g.x0 + 100)) - 50,
        y: onDesk ? g.y1 + 72 + ((i * 13) % 20) : 1290 + ((i * 37) % 120),
        s: onDesk ? 12 + ((i * 7) % 12) : 22 + ((i * 23) % 26),
        flat: onDesk ? 0.3 : 0.38,
        p: i * 1.3,
      }
    })
    /** その高さで、光の筋の中にいるか（0〜1） */
    const inBeam = (x: number, y: number) => {
      let v = 0
      for (const bm of beams) {
        const k = (y - bm.top) / (FLOOR - bm.top)
        if (k < 0 || k > 1) continue
        const l = bm.bx + slant * k
        const r = bm.bx + bm.w + (bm.w * 1.4 + slant) * k
        if (x > l && x < r) v = Math.max(v, 1 - Math.abs((x - (l + r) / 2) / ((r - l) / 2)))
      }
      return v
    }
    const stars = Array.from({ length: 26 }, (_, i) => ({ x: g.x0 + 10 + ((i * 97) % (g.x1 - g.x0 - 20)), y: g.y0 + 8 + ((i * 53) % ((g.y1 - g.y0) * 0.55)), r: 0.6 + (i % 3) * 0.4, p: i * 0.7 }))

    const fit = () => {
      const d = Math.min(2, window.devicePixelRatio || 1)
      cv.width = cv.clientWidth * d
      cv.height = cv.clientHeight * d
    }
    fit()
    window.addEventListener('resize', fit)

    /**
     * カーテン：何本かの「たて糸」を並べ、上（レール）は止めたまま、下ほど風で内側へ流す。
     * 糸と糸のあいだを、ひだの明るさを変えながら塗る。風は、ときどき強く吹く。
     */
    const drawCurtain = (t: number, side: -1 | 1) => {
      const N = 14
      const left = side < 0
      const top = sc.rod.y + 4
      const bottom = g.y1 + 70
      const x0 = left ? sc.rod.x0 + 20 : g.x1 - 80
      const x1 = left ? g.x0 + 80 : sc.rod.x1 - 20
      const gust = 0.55 + 0.45 * Math.sin(t * 0.33 + (left ? 0 : 1.3)) * Math.sin(t * 0.11 + 0.7)
      const pts: { x: number; y: number }[][] = []
      for (let i = 0; i <= N; i++) {
        const u = i / N
        const col: { x: number; y: number }[] = []
        for (let j = 0; j <= 12; j++) {
          const k = j / 12
          const sway = Math.sin(t * 1.4 + u * 2.2 + k * 3.2 + (left ? 0 : 2)) * 0.6 + Math.sin(t * 2.3 + u * 5 + k * 6) * 0.4
          // 風は部屋の内側（左のカーテンは左へ、右は右へ）と、窓のほうへの吹き上がり
          const dx = (left ? -1 : 1) * gust * k ** 1.5 * (48 + 22 * sway) + Math.sin(t * 0.9 + u * 6) * 4 * k
          const lift = gust * k ** 2 * 46 * (0.6 + 0.4 * Math.sin(t * 1.1 + u * 3))
          col.push({ x: x0 + (x1 - x0) * u + dx, y: top + (bottom - top) * k - lift })
        }
        pts.push(col)
      }
      // 一枚の布として塗る：左の糸を下へ → 裾 → 右の糸を上へ → レール
      const [r, gg, b] = sc.cloth
      ctx.save()
      ctx.filter = 'blur(1.2px)'
      ctx.beginPath()
      const first = pts[0]
      const lastCol = pts[N]
      ctx.moveTo(first[0].x, first[0].y)
      for (const p of first) ctx.lineTo(p.x, p.y)
      for (let i = 1; i <= N; i++) {
        const p = pts[i][12]
        const q = pts[i - 1][12]
        ctx.quadraticCurveTo(q.x, q.y + 6, (q.x + p.x) / 2, (q.y + p.y) / 2 + 4)
      }
      for (let j = lastCol.length - 1; j >= 0; j--) ctx.lineTo(lastCol[j].x, lastCol[j].y)
      ctx.closePath()
      // ひだ：やわらかい明暗を、ゆっくり動かす
      const mid = pts.map((c) => c[7].x)
      const gx0 = Math.min(...mid) - 10
      const gx1 = Math.max(...mid) + 10
      const grad = ctx.createLinearGradient(gx0, 0, gx1, 0)
      const folds = 7
      for (let i = 0; i <= folds * 4; i++) {
        const u = i / (folds * 4)
        const f = 0.78 + 0.22 * Math.sin(u * folds * Math.PI * 2 + t * 0.5 + (left ? 0 : 1))
        grad.addColorStop(u, `rgba(${Math.round(r * f)},${Math.round(gg * f)},${Math.round(b * f)},${sc.clothAlpha * (0.75 + 0.35 * f - 0.25)})`)
      }
      ctx.fillStyle = grad
      ctx.fill()
      // 裾の縫い目
      ctx.beginPath()
      for (let i = 0; i <= N; i++) {
        const p = pts[i][12]
        if (i === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      }
      ctx.strokeStyle = `rgba(${r},${gg},${b},${sc.clothAlpha * 0.8})`
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.restore()
    }

    let raf = 0
    let last = performance.now()
    let pushNow = pushRef.current
    // 寄り（0〜1）と、最後に寄った先（引くあいだも、そこから戻る）
    let focusNow = 0
    let focusAt: Focus = focusRef.current ?? { x: W / 2, y: H / 2, zoom: 1 }
    // 扇風機：羽根の角度と、切り抜いた丸（ゆがみをもどして正円にしたもの）
    const fan = FAN[time]
    let fanAngle = 0
    let fanDisc: HTMLCanvasElement | null = null
    const FAN_R = 128
    const makeDisc = () => {
      const c = document.createElement('canvas')
      c.width = c.height = FAN_R * 2
      const x = c.getContext('2d')
      if (!x) return null
      x.beginPath()
      x.arc(FAN_R, FAN_R, FAN_R, 0, Math.PI * 2)
      x.clip()
      x.drawImage(img, fan.x - fan.rx, fan.y - fan.ry, fan.rx * 2, fan.ry * 2, 0, 0, FAN_R * 2, FAN_R * 2)
      return c
    }
    const frame = (now: number) => {
      const t = reduce ? 0 : now / 1000
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const cw = cv.width
      const ch = cv.height
      // 少し寄って、窓が画面の真ん中に来るように（横はみ出さない範囲で）
      // 寄り：目標の値へ、ゆっくり近づける（カメラが静かに動くように）
      pushNow += (pushRef.current - pushNow) * Math.min(1, dt * 0.6)
      if (focusRef.current) focusAt = focusRef.current
      const fTarget = focusRef.current ? 1 : 0
      focusNow += (fTarget - focusNow) * Math.min(1, dt * (reduce ? 6 : 1.6))
      // なめらかに（はじめと終わりをゆっくり）
      const fe = focusNow * focusNow * (3 - 2 * focusNow)
      const baseZoom = 1.06 + pushNow * 0.5 + (reduce ? 0 : 0.015 * (1 - Math.cos((t / 20) * Math.PI)))
      const zoom = baseZoom + (focusAt.zoom - baseZoom) * fe
      const s = Math.max(cw / W, ch / H) * zoom
      // 寄るほど、見る高さを机のラジカセのあたりへ
      const cx = (g.x0 + g.x1) / 2 + (focusAt.x - (g.x0 + g.x1) / 2) * fe
      const ox = Math.min(0, Math.max(cw - W * s, cw / 2 - cx * s))
      const cy0 = H / 2 + (g.y1 + 40 - H / 2) * pushNow
      const cy = cy0 + (focusAt.y - cy0) * fe
      const oy = Math.min(0, Math.max(ch - H * s, ch / 2 - cy * s))
      ctx.setTransform(s, 0, 0, s, ox, oy)
      view.s = s
      view.ox = ox
      view.oy = oy
      view.d = cw / Math.max(1, cv.clientWidth)
      view.time = time
      if (img.complete && img.naturalWidth) ctx.drawImage(img, 0, 0, W, H)
      else {
        ctx.fillStyle = '#0b0a10'
        ctx.fillRect(0, 0, W, H)
      }
      // 扇風機の羽根：回りだして（0.5秒）、少し回って、ゆっくり止まる（2.6秒）。速いほど、ぶれて見える
      const sp = spinRef.current
      if (sp.at >= 0 && img.complete && img.naturalWidth) {
        const e = (now - sp.at) / 1000
        const speed = e < 0.5 ? e / 0.5 : e < 1.6 ? 1 : Math.max(0, 1 - (e - 1.6) / 2.6) ** 1.6
        if (speed <= 0 && e > 2) sp.at = -1
        else {
          fanDisc ??= makeDisc()
          fanAngle += speed * 14 * dt
          if (fanDisc) {
            const copies = 1 + Math.round(speed * 10)
            ctx.save()
            ctx.translate(fan.x, fan.y)
            ctx.scale(fan.rx / FAN_R, fan.ry / FAN_R)
            ctx.beginPath()
            ctx.arc(0, 0, FAN_R * 0.84, 0, Math.PI * 2)
            ctx.clip()
            for (let k = 0; k < copies; k++) {
              ctx.save()
              ctx.rotate(fanAngle - k * speed * 0.11)
              ctx.globalAlpha = (k === 0 ? 0.9 : 0.55 / copies) * Math.min(1, speed * 3 + 0.2)
              ctx.drawImage(fanDisc, -FAN_R, -FAN_R)
              ctx.restore()
            }
            // まんなかの軸と、外の網は止まって見えるように、元の写真をうすく重ねる
            ctx.globalAlpha = 0.32 * speed
            ctx.drawImage(img, fan.x - fan.rx, fan.y - fan.ry, fan.rx * 2, fan.ry * 2, -FAN_R, -FAN_R, FAN_R * 2, FAN_R * 2)
            ctx.restore()
          }
        }
      }
      const sky = FORCE_SKY ?? weatherRef.current ?? null

      // 窓の外：天気
      ctx.save()
      ctx.beginPath()
      ctx.rect(g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0)
      ctx.clip()
      if (time === 'night' && sky !== '雨' && sky !== 'くもり') {
        for (const st of stars) {
          ctx.fillStyle = `rgba(255,248,230,${0.3 + 0.35 * Math.sin(t * 1.3 + st.p)})`
          ctx.beginPath()
          ctx.arc(st.x, st.y, st.r, 0, 7)
          ctx.fill()
        }
      }
      if (sky === 'くもり' || sky === '雨' || sky === '雪') {
        const grey = sky === '雨' ? 'rgba(70,78,90,0.55)' : sky === '雪' ? 'rgba(200,206,214,0.45)' : 'rgba(150,156,166,0.5)'
        const grad = ctx.createLinearGradient(0, g.y0, 0, g.y1)
        grad.addColorStop(0, grey)
        grad.addColorStop(1, grey.replace(/[\d.]+\)$/, '0.25)'))
        ctx.fillStyle = grad
        ctx.fillRect(g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0)
      }
      if (sky === '雨') {
        ctx.strokeStyle = 'rgba(200,210,225,0.35)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        for (const d of drops) {
          d.y += d.v * dt
          d.x -= d.v * dt * 0.12
          if (d.y > g.y1) {
            d.y = g.y0 - 20
            d.x = g.x0 + Math.random() * (g.x1 - g.x0 + 60)
          }
          ctx.moveTo(d.x, d.y)
          ctx.lineTo(d.x - d.l * 0.12, d.y + d.l)
        }
        ctx.stroke()
        // ガラスについた雨粒（ときどき、すっと流れる）
        for (const bd of beads) {
          bd.y += bd.v * dt
          if (bd.y > g.y1) bd.y = g.y0
          ctx.fillStyle = 'rgba(230,236,245,0.28)'
          ctx.beginPath()
          ctx.arc(bd.x, bd.y, bd.r, 0, 7)
          ctx.fill()
        }
      }
      if (sky === '雪') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        for (const f of flakes) {
          f.y += f.v * dt
          f.x += Math.sin(t + f.p) * 0.4
          if (f.y > g.y1) {
            f.y = g.y0 - 10
            f.x = g.x0 + Math.random() * (g.x1 - g.x0)
          }
          ctx.beginPath()
          ctx.arc(f.x, f.y, f.r, 0, 7)
          ctx.fill()
        }
      }
      ctx.restore()

      // 天気の悪い日は、部屋も少し暗い
      if (sky === '雨' || sky === 'くもり') {
        ctx.fillStyle = 'rgba(10,12,20,0.18)'
        ctx.fillRect(0, 0, W, H)
      }

      // カーテン（窓の前で、たなびく）
      drawCurtain(t, -1)
      drawCurtain(t, 1)

      // 木漏れ日（晴れの朝・昼・夕だけ。雨・くもり・雪の日は出さない）
      const sunny = sc.dust && (sky === null || sky === '晴れ')
      if (sunny) {
        ctx.globalCompositeOperation = 'lighter'
        // 葉の揺れで、筋ごとに明るさがゆらぐ
        for (const bm of beams) {
          const leaf = 0.55 + 0.25 * Math.sin(t * bm.rate + bm.p) + 0.2 * Math.sin(t * bm.rate * 2.7 + bm.p * 2)
          ctx.globalAlpha = Math.max(0, leaf) * (sky === '晴れ' || sky === null ? 0.55 : 0)
          ctx.drawImage(bm.canvas, bm.x, bm.y, bm.cw, bm.ch)
        }
        // 机と床の光の斑点
        for (const d of dapples) {
          const a = 0.14 + 0.12 * Math.sin(t * 0.9 + d.p) + 0.07 * Math.sin(t * 2.3 + d.p * 3)
          ctx.globalAlpha = Math.max(0, a)
          const dx = Math.sin(t * 0.5 + d.p) * 4
          ctx.drawImage(spot, d.x + dx - d.s, d.y - d.s * d.flat, d.s * 2, d.s * d.flat * 2)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }

      // 光の中のほこり：筋に入るとゆっくり明るくなり、出るとゆっくり暗くなる（キラッとはしない）
      if (sc.dust && sky !== '雨' && !reduce) {
        ctx.globalCompositeOperation = 'lighter'
        for (const d of dust) {
          // 空気にただようように、ゆっくり、少しずつ向きを変えながら
          d.x += (d.vx + Math.sin(t * 0.23 + d.p) * 2.5) * dt
          d.y += (d.vy + Math.cos(t * 0.17 + d.p * 1.3) * 1.5) * dt
          if (d.y < g.y0 + 30 || d.x < -50 || d.x > W + 50) Object.assign(d, dustSpawn())
          const lit = sunny ? inBeam(d.x, d.y) ** 1.6 : 0
          const breathe = 0.8 + 0.2 * Math.sin(t * d.rate + d.p)
          // 手前の粒は大きくぼけて淡く、奥の粒は小さく、光に入ったときだけ見える
          const size = 2.2 + d.z * 9
          const a = (0.03 + lit * 0.5 * breathe) * (1 - d.z * 0.65)
          if (a < 0.01) continue
          ctx.globalAlpha = a
          ctx.drawImage(mote, d.x - size / 2, d.y - size / 2, size, size)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }

      // 暗さ（ホームでは上下だけ、テープの再生中は全体を暗く）
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      const shade = ctx.createLinearGradient(0, 0, 0, ch)
      const d = dimRef.current
      shade.addColorStop(0, `rgba(8,7,12,${0.55 + d * 0.35})`)
      shade.addColorStop(0.3, `rgba(8,7,12,${d * 0.8})`)
      shade.addColorStop(0.65, `rgba(8,7,12,${d * 0.8})`)
      shade.addColorStop(1, `rgba(8,7,12,${0.75 + d * 0.2})`)
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, cw, ch)

      if (!reduce) raf = requestAnimationFrame(frame)
    }
    img.onload = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', fit)
    }
  }, [])

  return <canvas ref={ref} className="room" aria-hidden="true" />
}
