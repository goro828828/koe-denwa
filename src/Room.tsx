import { useEffect, useRef } from 'react'

/**
 * 屋根裏部屋（背景）
 *
 * 写真（朝・昼・夕・夜の4枚。どれもカーテンのない部屋）を敷いて、その上に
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
  /** 窓のガラスの範囲 */
  glass: { x0: number; y0: number; x1: number; y1: number }
  /** カーテンレールの高さと左右の端 */
  rod: { y: number; x0: number; x1: number }
  /** カーテンの色（光の色に合わせる）と、明るさ */
  cloth: [number, number, number]
  clothAlpha: number
  /** 光の中のほこりの色（夜は出さない） */
  dust?: [number, number, number]
}

const SCENES: Record<TimeOfDay, Scene> = {
  morning: { glass: { x0: 204, y0: 396, x1: 668, y1: 798 }, rod: { y: 352, x0: 160, x1: 730 }, cloth: [236, 238, 240], clothAlpha: 0.5, dust: [255, 240, 220] },
  noon: { glass: { x0: 214, y0: 360, x1: 690, y1: 800 }, rod: { y: 322, x0: 180, x1: 760 }, cloth: [248, 246, 238], clothAlpha: 0.5, dust: [255, 250, 235] },
  evening: { glass: { x0: 204, y0: 344, x1: 670, y1: 758 }, rod: { y: 286, x0: 130, x1: 750 }, cloth: [255, 214, 170], clothAlpha: 0.5, dust: [255, 200, 140] },
  night: { glass: { x0: 206, y0: 356, x1: 664, y1: 796 }, rod: { y: 300, x0: 140, x1: 720 }, cloth: [150, 165, 200], clothAlpha: 0.32 },
}

export function timeOfDay(h: number): TimeOfDay {
  if (h >= 5 && h < 10) return 'morning'
  if (h >= 10 && h < 16) return 'noon'
  if (h >= 16 && h < 19) return 'evening'
  return 'night'
}

/** 確認用：URL の ?time=morning などで時間帯を、?sky=雨 などで天気を決められる */
const params = new URLSearchParams(location.search)
const FORCE_TIME = params.get('time') as TimeOfDay | null
const FORCE_SKY = params.get('sky')

const base = import.meta.env.BASE_URL

export function Room({ weather, dim = 0 }: { weather?: string | null; dim?: number }) {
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
    const dust = Array.from({ length: 36 }, () => ({ x: g.x0 + Math.random() * (g.x1 - g.x0 + 200) - 100, y: g.y0 + Math.random() * 600, vx: (Math.random() - 0.5) * 6, vy: -2 - Math.random() * 4, r: 0.6 + Math.random() * 1.4, p: Math.random() * 6 }))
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
      const x0 = left ? sc.rod.x0 + 30 : g.x1 - 110
      const x1 = left ? g.x0 + 110 : sc.rod.x1 - 30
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
    const frame = (now: number) => {
      const t = reduce ? 0 : now / 1000
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const cw = cv.width
      const ch = cv.height
      const zoom = 1 + (reduce ? 0 : 0.015 * (1 - Math.cos((t / 20) * Math.PI)))
      const s = Math.max(cw / W, ch / H) * zoom
      ctx.setTransform(s, 0, 0, s, (cw - W * s) / 2, (ch - H * s) / 2)
      if (img.complete && img.naturalWidth) ctx.drawImage(img, 0, 0, W, H)
      else {
        ctx.fillStyle = '#0b0a10'
        ctx.fillRect(0, 0, W, H)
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

      // 光の中のほこり
      if (sc.dust && sky !== '雨' && !reduce) {
        const [r, gg, b] = sc.dust
        ctx.globalCompositeOperation = 'lighter'
        for (const d of dust) {
          d.x += d.vx * dt + Math.sin(t + d.p) * 0.15
          d.y += d.vy * dt * 0.5
          if (d.y < g.y0) {
            d.y = g.y1 + 150
            d.x = g.x0 - 100 + Math.random() * (g.x1 - g.x0 + 200)
          }
          ctx.fillStyle = `rgba(${r},${gg},${b},${0.14 + 0.12 * Math.sin(t * 0.8 + d.p)})`
          ctx.beginPath()
          ctx.arc(d.x, d.y, d.r, 0, 7)
          ctx.fill()
        }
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
