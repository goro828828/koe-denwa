/**
 * 屋根裏の物の「寄りの絵」（ホームで物にふれたとき、部屋の写真から切りかわる）
 *
 * 絵は作り手が用意した夕方の1枚から、朝・昼・夜を作った（`public/closeup/`。部屋の写真の色合いに合わせて色を移し、
 * 窓の外の空は、その時間の部屋の写真の空に差しかえた）。天気は、部屋と同じように、窓の外にだけ重ねる
 * （窓の外のかたちは `*-sky.png`。窓が見えない絵は、部屋の明るさだけ変える）。
 * 扇風機は、羽根のところだけ回す（網は止まって見えるように、元の絵をうすく重ねる）。
 */
import { useEffect, useRef } from 'react'
import { FORCE_SKY, FORCE_TIME, timeOfDay, type TimeOfDay } from './Room'
import type { Thing } from './touch'

const base = import.meta.env.BASE_URL
const W = 941
const H = 1672
/** 窓の外が見える絵 */
const HAS_SKY: Partial<Record<Thing, true>> = { desk: true, radio: true, fan: true, suitcase: true }
/** 扇風機の羽根の中心と半径（絵の座標） */
const HUB = { x: 464, y: 706, r: 282 }

export const closeupTime = (): TimeOfDay => (FORCE_TIME && ['morning', 'noon', 'evening', 'night'].includes(FORCE_TIME) ? FORCE_TIME : timeOfDay(new Date().getHours()))
export const closeupSrc = (thing: Thing, time = closeupTime()) => `${base}closeup/${thing}-${time}.jpg`

/** ホームを開いたら、その時間の絵を先に読んでおく（ふれた瞬間に出せるように） */
export function preloadCloseups(things: Thing[]) {
  const time = closeupTime()
  for (const t of things) {
    const i = new Image()
    i.src = closeupSrc(t, time)
    if (HAS_SKY[t]) {
      const m = new Image()
      m.src = `${base}closeup/${t}-sky.png`
    }
  }
}

export function Closeup({ thing, show, weather, spin }: { thing: Thing | null; show: boolean; weather?: string | null; spin: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const weatherRef = useRef(weather)
  useEffect(() => {
    weatherRef.current = weather
  }, [weather])
  const spinRef = useRef({ n: spin, at: -1 })
  useEffect(() => {
    if (spin !== spinRef.current.n) spinRef.current = { n: spin, at: performance.now() }
  }, [spin])

  useEffect(() => {
    const cv = ref.current
    if (!cv || !thing) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const time = closeupTime()
    const img = new Image()
    img.src = closeupSrc(thing, time)
    const mask = HAS_SKY[thing] ? new Image() : null
    if (mask) mask.src = `${base}closeup/${thing}-sky.png`
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // 窓の外の天気は、半分の大きさの別の紙に描いてから、窓のかたちで切りぬく
    const sky = document.createElement('canvas')
    sky.width = 471
    sky.height = 836
    const sx = sky.getContext('2d')!
    const SW = sky.width
    const SH = sky.height
    const drops = Array.from({ length: 90 }, () => ({ x: Math.random() * SW, y: Math.random() * SH * 0.4, v: 520 + Math.random() * 300, l: 10 + Math.random() * 14 }))
    const flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * SW, y: Math.random() * SH * 0.4, v: 18 + Math.random() * 26, r: 0.9 + Math.random() * 1.8, p: Math.random() * 6 }))
    let fanDisc: HTMLCanvasElement | null = null
    const makeDisc = () => {
      const c = document.createElement('canvas')
      c.width = c.height = HUB.r * 2
      const x = c.getContext('2d')!
      x.beginPath()
      x.arc(HUB.r, HUB.r, HUB.r, 0, Math.PI * 2)
      x.clip()
      x.drawImage(img, HUB.x - HUB.r, HUB.y - HUB.r, HUB.r * 2, HUB.r * 2, 0, 0, HUB.r * 2, HUB.r * 2)
      return c
    }
    let fanAngle = 0
    let raf = 0
    let last = performance.now()
    let cw = 0
    let ch = 0
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      cw = cv.clientWidth
      ch = cv.clientHeight
      cv.width = Math.round(cw * dpr)
      cv.height = Math.round(ch * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    fit()
    window.addEventListener('resize', fit)
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const t = now / 1000
      raf = requestAnimationFrame(frame)
      if (!img.complete || !img.naturalWidth) return
      const dpr = cv.width / Math.max(1, cw)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cw, ch)
      // 画面いっぱいに（はみ出す分は切る）。ほんの少しずつ寄っては戻る
      const breathe = reduce ? 1 : 1 + 0.012 * (1 - Math.cos(t * 0.12))
      const s = Math.max(cw / W, ch / H) * breathe
      ctx.translate(cw / 2, ch / 2)
      ctx.scale(s, s)
      ctx.translate(-W / 2, -H / 2)
      ctx.drawImage(img, 0, 0, W, H)

      // 扇風機：羽根が回りだして、ゆっくり止まる
      const sp = spinRef.current
      if (thing === 'fan' && sp.at >= 0) {
        const e = (now - sp.at) / 1000
        const speed = e < 0.6 ? e / 0.6 : e < 2 ? 1 : Math.max(0, 1 - (e - 2) / 3) ** 1.6
        if (speed <= 0 && e > 2) sp.at = -1
        else {
          fanDisc ??= makeDisc()
          fanAngle += speed * 14 * dt
          const copies = 1 + Math.round(speed * 10)
          ctx.save()
          ctx.translate(HUB.x, HUB.y)
          ctx.beginPath()
          ctx.arc(0, 0, HUB.r * 0.98, 0, Math.PI * 2)
          ctx.clip()
          for (let k = 0; k < copies; k++) {
            ctx.save()
            ctx.rotate(fanAngle - k * speed * 0.11)
            ctx.globalAlpha = (k === 0 ? 0.9 : 0.55 / copies) * Math.min(1, speed * 3 + 0.2)
            ctx.drawImage(fanDisc, -HUB.r, -HUB.r)
            ctx.restore()
          }
          // 真ん中と網は止まって見えるように、元の絵をうすく重ねる
          ctx.globalAlpha = 0.34 * speed
          ctx.drawImage(img, HUB.x - HUB.r, HUB.y - HUB.r, HUB.r * 2, HUB.r * 2, -HUB.r, -HUB.r, HUB.r * 2, HUB.r * 2)
          ctx.restore()
        }
      }

      // 窓の外：天気（くもり・雨・雪）
      const w = FORCE_SKY ?? weatherRef.current ?? null
      if (mask && mask.complete && mask.naturalWidth && (w === 'くもり' || w === '雨' || w === '雪')) {
        sx.globalCompositeOperation = 'source-over'
        sx.clearRect(0, 0, SW, SH)
        const grey = w === '雨' ? [70, 78, 90, 0.62] : w === '雪' ? [200, 206, 214, 0.55] : [150, 156, 166, 0.58]
        const dark = time === 'night' ? 0.35 : 1
        const g = sx.createLinearGradient(0, 0, 0, SH * 0.3)
        g.addColorStop(0, `rgba(${grey[0] * dark},${grey[1] * dark},${grey[2] * dark},${grey[3]})`)
        g.addColorStop(1, `rgba(${grey[0] * dark},${grey[1] * dark},${grey[2] * dark},${grey[3] * 0.55})`)
        sx.fillStyle = g
        sx.fillRect(0, 0, SW, SH)
        if (w === '雨') {
          sx.strokeStyle = 'rgba(200,210,225,0.4)'
          sx.lineWidth = 0.9
          sx.beginPath()
          for (const d of drops) {
            if (!reduce) {
              d.y += d.v * dt
              d.x -= d.v * dt * 0.12
            }
            if (d.y > SH * 0.32) {
              d.y = -20
              d.x = Math.random() * (SW + 60)
            }
            sx.moveTo(d.x, d.y)
            sx.lineTo(d.x - d.l * 0.12, d.y + d.l)
          }
          sx.stroke()
        }
        if (w === '雪') {
          sx.fillStyle = 'rgba(255,255,255,0.85)'
          for (const f of flakes) {
            if (!reduce) {
              f.y += f.v * dt
              f.x += Math.sin(t + f.p) * 0.3
            }
            if (f.y > SH * 0.32) {
              f.y = -10
              f.x = Math.random() * SW
            }
            sx.beginPath()
            sx.arc(f.x, f.y, f.r, 0, 7)
            sx.fill()
          }
        }
        sx.globalCompositeOperation = 'destination-in'
        sx.drawImage(mask, 0, 0, SW, SH)
        ctx.drawImage(sky, 0, 0, W, H)
      }
      // 天気の悪い日は、部屋も少し暗い
      if (w === '雨' || w === 'くもり') {
        ctx.fillStyle = 'rgba(10,12,20,0.2)'
        ctx.fillRect(0, 0, W, H)
      }
      // 上下を少し暗く（ひとことが読めるように）
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const shade = ctx.createLinearGradient(0, 0, 0, ch)
      shade.addColorStop(0, 'rgba(8,7,12,0.35)')
      shade.addColorStop(0.25, 'rgba(8,7,12,0)')
      shade.addColorStop(0.62, 'rgba(8,7,12,0)')
      shade.addColorStop(1, 'rgba(8,7,12,0.7)')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, cw, ch)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', fit)
    }
  }, [thing])

  const w = FORCE_SKY ?? weather ?? null
  return (
    <canvas
      ref={ref}
      className={`closeup${show ? ' show' : ''}${w === '雨' || w === 'くもり' ? ' grey' : w === '雪' ? ' snowy' : ''}`}
      aria-hidden="true"
    />
  )
}
