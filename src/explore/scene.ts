// @ts-nocheck
// 探索する：屋根裏の断面模型（作り手が Meshy で作ったモデル）を、指でまわして見る3Dの空間。
// 試作2（ブランチ proto-meshy2 の meshy-room2/index.html）の中身を、アプリの中で使える形にしたもの。
// 「探索する」を押したときにだけ読みこむ（three.js はホーム画面の読みこみに入らない）
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { preloaded } from './preload'

export type ExploreTime = 'morning' | 'noon' | 'evening' | 'night'
export type Thing = 'fan' | 'radio' | 'cup' | 'trunk' | 'drawer' | 'lamp' | 'earphones' | 'mug' | 'clock' | 'eraser'
export type MountOpts = { time: ExploreTime; base: string; onReady?: () => void; /** 模型が読めなかったとき */ onFail?: (why: string) => void; onProgress?: (p: number) => void; onTouch?: (thing: Thing) => void; onFocus?: (thing: Thing | null) => void; /** ふれられる物（はじめ）。ないときは扇風機とラジカセ */ enabled?: Thing[]; /** 新しく見つけられる物がある場所（吹き出しに赤い「！」） */ marked?: Thing[]; /** 窓の外の天気（ホームと同じ。晴れ・くもり・雨・雪。null は晴れと同じ） */ sky?: string | null }
/** mount の返り値：片づけ（dispose）と、寄ったカメラを引いてもどす（unfocus） */
export type Mounted = { dispose: () => void; unfocus: () => void; setEnabled: (thing: Thing, on: boolean) => void; /** 吹き出しの赤い「！」をつける／消す */ setMarked: (thing: Thing, on: boolean) => void; /** トランクのふた・引き出しを開ける／閉める */ setOpen: (thing: Thing, open: boolean) => void; /** 鍵がかかっていて、がたっと揺れる */ shake: (thing: Thing) => void; /** 窓の外の天気を変える */ setSky: (sky: string | null) => void }

/** host の中に3Dの空間を作る。もどすときは、返り値の関数を呼ぶ */
export function mount(host: HTMLElement, opts: MountOpts): Mounted {
  const W = () => host.clientWidth || innerWidth
  const H = () => host.clientHeight || innerHeight

  const q = new URLSearchParams()
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(W(), H())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()

  // 模型の寸法（単位はモデルのまま。床 y=-0.555、奥の壁 z≈-0.8、窓の穴 x -0.12〜0.17・y -0.26〜0.08）
  const FLOOR = -0.555

  // ── カメラ：最初は送ってもらった絵と同じく、正面から少し見下ろす ──
  const camera = new THREE.PerspectiveCamera(30, W() / H(), 0.01, 50)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, -0.12, 0)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 0.3
  controls.maxDistance = 9 // はじめの見え方（縦長の画面では 6 をこえる）より遠くまで引ける
  controls.minAzimuthAngle = -Math.PI * 0.42
  controls.maxAzimuthAngle = Math.PI * 0.42
  controls.minPolarAngle = Math.PI * 0.2
  controls.maxPolarAngle = Math.PI * 0.56
  // 見つめる点を少し右に置き、部屋が画面の左右に釣り合って収まるようにする（ななめから見ると右の壁がはみ出しやすい）
  const HOME_TARGET = new THREE.Vector3(0.1, -0.12, 0)
  const homePos = new THREE.Vector3()
  function fit() {
    if (focused) opts.onFocus?.(null)
    focused = null; tween = null; controls.enabled = true
    controls.target.copy(HOME_TARGET)
    camera.aspect = W() / H()
    // 横幅 1.5 ぶん（部屋の幅＋少しの余白）が画面に入る距離を、ななめの構図に合わせて少しつめる
    const vfov = THREE.MathUtils.degToRad(camera.fov)
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect)
    // はじめの見え方：作り手が送ってくれた画面と同じ、左手前から少し見下ろすななめの構図
    //（AZ：左右の回りこみ・EL：見下ろす角度、どちらもラジアン。VK：距離の倍率）
    const AZ = -0.22, EL = 0.55, VK = 1.1
    const d = (Math.max((camera.aspect < 1 ? 1.32 : 1.5) / 2 / Math.tan(hfov / 2), 1.45 / 2 / Math.tan(vfov / 2)) + 0.95) * VK
    const dir = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL))
    camera.position.copy(controls.target).addScaledVector(dir, d)
    homePos.copy(camera.position)
    camera.updateProjectionMatrix()
  }
  // ふれた物へ寄る（カメラが、すーっと近づく）。tween が動いているあいだは、指でまわせない
  let focused = null
  let tween = null
  fit()

  // ── 光 ──
  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a2c20, 1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -1.2
  sun.shadow.camera.right = sun.shadow.camera.top = 1.2
  sun.shadow.camera.near = 0.1
  sun.shadow.camera.far = 8
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.01
  scene.add(sun, sun.target)
  const front = new THREE.DirectionalLight(0xffffff, 0.6) // 手前からのやわらかい光（断面の中が暗くなりすぎないように）
  front.position.set(0, 1, 3)
  scene.add(front)
  const lamp = new THREE.PointLight(0xffb56b, 0, 1.6, 1.5)
  lamp.position.set(0.44, -0.12, -0.57)
  scene.add(lamp)

  // ── 窓の外：アプリの部屋の写真から窓の景色だけを切り出して、壁の向こうに立てる ──
  const texLoader = new THREE.TextureLoader()
  const skyTex = {}
  for (const t of ['morning', 'noon', 'evening', 'night']) {
    const tx = texLoader.load(`${opts.base}explore/sky/${t}.jpg`)
    tx.colorSpace = THREE.SRGBColorSpace
    skyTex[t] = tx
  }
  // 窓の穴だけをおおう大きさ（屋根の上からはみ出して見えないように）
  // 景色の写真の上に、ホームと同じ天気（くもり・雨・雪の色、雨すじ・ガラスの雨粒・雪、晴れた夜の星）を描き重ねる
  const SKY_W = 464, SKY_H = 570
  const skyCanvas = document.createElement('canvas')
  skyCanvas.width = SKY_W; skyCanvas.height = SKY_H
  const skyCtx = skyCanvas.getContext('2d')
  const skyCanvasTex = new THREE.CanvasTexture(skyCanvas)
  skyCanvasTex.colorSpace = THREE.SRGBColorSpace
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.52), new THREE.MeshBasicMaterial({ toneMapped: false, map: skyCanvasTex }))
  sky.position.set(0.025, -0.09, -0.95)
  scene.add(sky)
  let weather = opts.sky ?? null
  let timeNow = opts.time
  const drops = Array.from({ length: 60 }, () => ({ x: Math.random() * SKY_W, y: Math.random() * SKY_H, v: 700 + Math.random() * 450, l: 14 + Math.random() * 18 }))
  const beads = Array.from({ length: 22 }, () => ({ x: Math.random() * SKY_W, y: Math.random() * SKY_H, r: 2 + Math.random() * 3.5, v: Math.random() < 0.3 ? 8 + Math.random() * 16 : 0 }))
  const flakes = Array.from({ length: 55 }, () => ({ x: Math.random() * SKY_W, y: Math.random() * SKY_H, v: 30 + Math.random() * 40, r: 1.6 + Math.random() * 2.6, p: Math.random() * 6 }))
  const stars = Array.from({ length: 22 }, (_, i) => ({ x: 12 + ((i * 97) % (SKY_W - 24)), y: 10 + ((i * 53) % (SKY_H * 0.5)), r: 0.8 + (i % 3) * 0.5, p: i * 0.7 }))
  let skyLast = -1
  function drawSky(t, dt) {
    // 動きのない天気は、写真が読みこまれたときに一度だけ描けばよい
    const moving = weather === '雨' || weather === '雪' || (timeNow === 'night' && weather !== '雨' && weather !== 'くもり')
    const img = skyTex[timeNow].image
    if (!img || !img.width) return
    if (!moving && skyLast >= 0) return
    if (moving && t - skyLast < 1 / 30) return
    dt = skyLast < 0 ? 0 : Math.min(0.1, t - skyLast)
    skyLast = t
    const g = skyCtx
    g.drawImage(img, 0, 0, SKY_W, SKY_H)
    if (timeNow === 'night' && weather !== '雨' && weather !== 'くもり') {
      for (const st of stars) {
        g.fillStyle = `rgba(255,248,230,${0.3 + 0.35 * Math.sin(t * 1.3 + st.p)})`
        g.beginPath(); g.arc(st.x, st.y, st.r, 0, 7); g.fill()
      }
    }
    if (weather === 'くもり' || weather === '雨' || weather === '雪') {
      const grey = weather === '雨' ? [70, 78, 90, 0.55] : weather === '雪' ? [200, 206, 214, 0.45] : [150, 156, 166, 0.5]
      const gr = g.createLinearGradient(0, 0, 0, SKY_H)
      gr.addColorStop(0, `rgba(${grey[0]},${grey[1]},${grey[2]},${grey[3]})`)
      gr.addColorStop(1, `rgba(${grey[0]},${grey[1]},${grey[2]},0.25)`)
      g.fillStyle = gr; g.fillRect(0, 0, SKY_W, SKY_H)
    }
    if (weather === '雨') {
      g.strokeStyle = 'rgba(200,210,225,0.4)'; g.lineWidth = 1.4
      g.beginPath()
      for (const d of drops) {
        d.y += d.v * dt; d.x -= d.v * dt * 0.12
        if (d.y > SKY_H) { d.y = -20; d.x = Math.random() * (SKY_W + 60) }
        g.moveTo(d.x, d.y); g.lineTo(d.x - d.l * 0.12, d.y + d.l)
      }
      g.stroke()
      for (const b of beads) {
        b.y += b.v * dt; if (b.y > SKY_H) b.y = 0
        g.fillStyle = 'rgba(230,236,245,0.3)'
        g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill()
      }
    }
    if (weather === '雪') {
      g.fillStyle = 'rgba(255,255,255,0.85)'
      for (const f of flakes) {
        f.y += f.v * dt; f.x += Math.sin(t + f.p) * 0.4
        if (f.y > SKY_H) { f.y = -10; f.x = Math.random() * SKY_W }
        g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill()
      }
    }
    skyCanvasTex.needsUpdate = true
  }

  // 見えない天井：模型には天井がないので、影だけを落とす板を置き、光が窓からだけ入るようにする
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.02, 2.0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  ceil.position.set(0, 0.62, 0)
  ceil.castShadow = true
  scene.add(ceil)
  // 左の低い壁の上のすき間からも光が入らないように、見えない板でふさぐ
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.2, 2.0), ceil.material)
  side.position.set(-0.66, 0.02, 0)
  side.castShadow = true
  scene.add(side)
  // 奥の壁の上（窓より上）と天井のあいだも、見えない板でふさぐ
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.02), ceil.material)
  cap.position.set(0, 0.38, -0.86)
  cap.castShadow = true
  scene.add(cap)

  // ── 古びた質感のテクスチャ（乱数は固定。毎回同じ汚れ方になる） ──
  let seedN = 11
  const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647)
  function blotches(g, w, h, n, rgb, amin, amax, rmin, rmax) {
    for (let i = 0; i < n; i++) {
      const x = rnd() * w, y = rnd() * h, r = (rmin + rnd() * (rmax - rmin)) * w
      const gr = g.createRadialGradient(x, y, 0, x, y, r)
      gr.addColorStop(0, `rgba(${rgb},${amin + rnd() * (amax - amin)})`); gr.addColorStop(1, `rgba(${rgb},0)`)
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
  function specks(g, w, h, n, rgb, size) {
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rgb},${0.15 + rnd() * 0.45})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.4 + rnd() * size, 0, 7); g.fill() }
  }
  function scratches(g, w, h, n, rgb, len) {
    for (let i = 0; i < n; i++) {
      const x = rnd() * w, y = rnd() * h, l = (0.2 + rnd()) * len, a = rnd() * Math.PI
      g.strokeStyle = `rgba(${rgb},${0.1 + rnd() * 0.25})`; g.lineWidth = 0.4 + rnd() * 0.9
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
    }
  }
  function toTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t }

  // 椅子の木：日に焼けて色がまだらになり、手ずれで明るく擦れ、すき間に黒い汚れがたまった木
  function woodTexture(base) {
    const w = 128, h = 512
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d')
    g.fillStyle = base; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w
      g.strokeStyle = `rgba(${rnd() < 0.6 ? '45,22,8' : '220,180,130'},${0.08 + rnd() * 0.18})`
      g.lineWidth = 0.6 + rnd() * 2.2
      g.beginPath(); g.moveTo(x, 0)
      for (let y = 0; y <= h; y += 16) g.lineTo(x + Math.sin(y / 60 + i) * 3, y)
      g.stroke()
    }
    blotches(g, w, h, 40, '30,16,6', 0.15, 0.4, 0.08, 0.3)     // 黒ずみ
    blotches(g, w, h, 22, '200,160,110', 0.08, 0.2, 0.06, 0.2) // 日焼けで色が抜けたところ
    specks(g, w, h, 500, '25,14,6', 1.4)                       // 細かい汚れ
    scratches(g, w, h, 120, '235,200,150', 14)                 // 擦り傷
    return toTex(c)
  }
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#7e5230'), roughness: 0.85 })
  const woodDark = new THREE.MeshStandardMaterial({ map: woodTexture('#5e3a1e'), roughness: 0.9 })

  // ── 椅子：送ってもらった絵と同じ、背に細い棒が並ぶ木の椅子を組み直す ──
  function bar(w, h, d, mat = wood) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.castShadow = m.receiveShadow = true
    return m
  }
  function rod(r, h, mat = wood) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat)
    m.castShadow = m.receiveShadow = true
    return m
  }
  function makeChair() {
    const g = new THREE.Group()
    const W = 0.135, D = 0.125, SEAT = 0.148, BACK = 0.305, L = 0.011
    const hx = W / 2 - L / 2, hz = D / 2 - L / 2
    // 脚：前の2本は座面まで、後ろの2本はそのまま背の柱になる
    for (const sx of [-1, 1]) {
      const f = bar(L, SEAT, L); f.position.set(sx * hx, SEAT / 2, hz); g.add(f)
      const b = bar(L, BACK, L); b.position.set(sx * hx, BACK / 2, -hz); b.rotation.x = -0.05; g.add(b)
    }
    // 座面（少し厚い板）と座面の下の枠
    const seat = bar(W + 0.008, 0.012, D + 0.01, woodDark); seat.position.set(0, SEAT + 0.006, 0.002); g.add(seat)
    for (const sz of [-1, 1]) { const a = bar(W - L, 0.016, 0.006); a.position.set(0, SEAT - 0.012, sz * hz); g.add(a) }
    for (const sx of [-1, 1]) { const a = bar(0.006, 0.016, D - L); a.position.set(sx * hx, SEAT - 0.012, 0); g.add(a) }
    // 脚の下の貫（前と横）
    for (const sx of [-1, 1]) { const a = rod(0.0035, D - L); a.rotation.x = Math.PI / 2; a.position.set(sx * hx, 0.045, 0); g.add(a) }
    { const a = rod(0.0035, W - L); a.rotation.z = Math.PI / 2; a.position.set(0, 0.06, hz); g.add(a) }
    // 背：上の笠木（少し反る）・中の横木・あいだに細い棒を4本
    const back = new THREE.Group(); back.position.set(0, 0, -hz); back.rotation.x = -0.05; g.add(back)
    const top = bar(W + 0.006, 0.026, 0.012); top.position.set(0, BACK - 0.02, 0); back.add(top)
    const mid = bar(W - L, 0.012, 0.008); mid.position.set(0, SEAT + 0.065, 0); back.add(mid)
    for (let i = 0; i < 4; i++) {
      const x = -W / 2 + L + ((W - 2 * L) * (i + 0.5)) / 4
      const s = rod(0.0032, BACK - 0.033 - (SEAT + 0.012)); s.position.set(x, (BACK - 0.033 + SEAT + 0.012) / 2, 0); back.add(s)
    }
    return g
  }
  const chair = makeChair()
  chair.position.set(-0.272, FLOOR, 0.02)
  chair.rotation.y = 0.38
  scene.add(chair)

  // ── 扇風機：昭和の家にあったような、うす緑の扇風機。丸い台にピアノ鍵盤のようなボタン、すき通った水色の羽根、まん中に丸い飾り。ふだんは止まっている ──
  // 古びた塗装：うす緑が黄ばみ、ところどころ塗りがはげて、さびが浮く
  function paintTexture(base, { rust = 0.5, yellow = 0.5 } = {}) {
    const w = 256, h = 256
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d')
    g.fillStyle = base; g.fillRect(0, 0, w, h)
    blotches(g, w, h, 30, '190,160,90', 0.1 * yellow, 0.3 * yellow, 0.1, 0.35) // 黄ばみ
    blotches(g, w, h, 30, '80,70,55', 0.08, 0.22, 0.05, 0.2)                  // くすみ
    specks(g, w, h, 600, '70,60,45', 1.2)                                       // 汚れ
    blotches(g, w, h, Math.round(26 * rust), '120,62,28', 0.25, 0.6, 0.008, 0.03) // さびの点
    scratches(g, w, h, 80, '250,245,230', 10)                                   // 擦り傷
    return toTex(c)
  }
  const fanBody = new THREE.MeshStandardMaterial({ map: paintTexture('#b9d2c2', { rust: 0.6, yellow: 0.7 }), roughness: 0.6, metalness: 0.15 })
  const fanBodyDark = new THREE.MeshStandardMaterial({ map: paintTexture('#9fbcab', { rust: 0.8, yellow: 0.6 }), roughness: 0.65, metalness: 0.2 })
  const chrome = new THREE.MeshStandardMaterial({ map: paintTexture('#b8b4aa', { rust: 1.4, yellow: 0.3 }), roughness: 0.45, metalness: 0.7 })
  const guardMat = new THREE.MeshStandardMaterial({ map: paintTexture('#c9c6bb', { rust: 1.6, yellow: 0.4 }), roughness: 0.5, metalness: 0.6 })
  const keyMats = ['#efe9da', '#efe9da', '#efe9da', '#c4553e'].map((c) => new THREE.MeshStandardMaterial({ map: paintTexture(c, { rust: 0, yellow: 1 }), roughness: 0.5 }))
  let blades
  function makeFan() {
    const g = new THREE.Group()
    // 台：少し平たい丸。前の斜めの面に、鍵盤のようなボタンが4つ（いちばん右が「切」の赤）
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.026, 40), fanBody); base.scale.set(1, 1, 0.86); base.position.y = 0.013; g.add(base)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.003, 8, 40), chrome); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 0.86, 1); rim.position.y = 0.002; g.add(rim)
    for (let i = 0; i < 4; i++) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.007, 0.018), keyMats[i])
      k.position.set(-0.019 + i * 0.0128, 0.024, 0.03); k.rotation.x = 0.35; g.add(k)
    }
    const timer = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.008, 20), fanBodyDark); timer.position.set(0.03, 0.03, -0.012); g.add(timer)
    // 支柱：下はめっきの細い管、上に太い筒をかぶせ、つなぎ目に締め金具
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.11, 16), chrome); pipe.position.y = 0.08; g.add(pipe)
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.07, 16), fanBody); sleeve.position.y = 0.155; g.add(sleeve)
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 16), fanBodyDark); collar.position.y = 0.122; g.add(collar)
    const screw = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), chrome); screw.position.set(0, 0.122, 0.013); g.add(screw)
    // 頭：横向きの筒形のモーター。後ろは丸く、通気の溝。上に首振りのつまみ
    const head = new THREE.Group(); head.position.y = 0.215; head.rotation.x = -0.1; g.add(head)
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.02), fanBodyDark); yoke.position.set(0, -0.022, -0.035); head.add(yoke)
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.05, 32), fanBody); motor.rotation.x = Math.PI / 2; motor.position.z = -0.038; head.add(motor)
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.03, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), fanBody); back.rotation.x = -Math.PI / 2; back.scale.set(1, 1, 0.6); back.position.z = -0.063; head.add(back)
    for (let i = 0; i < 4; i++) { const v = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0012, 6, 32), fanBodyDark); v.position.z = -0.03 - i * 0.008; head.add(v) }
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.018, 12), fanBodyDark); knob.position.set(0, 0.038, -0.05); head.add(knob)
    // ガード：前は同心円の輪を重ね、放射の針金でつなぐ。まん中に丸い飾り
    const R = 0.082
    const outer = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0028, 8, 64), guardMat); outer.position.z = 0.006; head.add(outer)
    for (const [r, z] of [[0.066, 0.016], [0.05, 0.022], [0.034, 0.026], [0.02, 0.028]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0015, 6, 48), guardMat); t.position.z = z; head.add(t) }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      // 前：中心から外へ、少し前にふくらむ針金（2本の線分でつなぐ）
      const pts = [new THREE.Vector3(Math.cos(a) * 0.012, Math.sin(a) * 0.012, 0.029), new THREE.Vector3(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.022), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0.006)]
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.0009, 4), guardMat); head.add(tube)
      // 後ろ：ガードの外の輪からモーターへ
      const bp = [new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0.006), new THREE.Vector3(Math.cos(a) * 0.06, Math.sin(a) * 0.06, -0.012), new THREE.Vector3(Math.cos(a) * 0.03, Math.sin(a) * 0.03, -0.02)]
      const tb = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bp), 8, 0.0008, 4), guardMat); head.add(tb)
    }
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 28), chrome); badge.rotation.x = Math.PI / 2; badge.position.z = 0.03; head.add(badge)
    const badgeIn = new THREE.Mesh(new THREE.CircleGeometry(0.009, 28), new THREE.MeshStandardMaterial({ map: paintTexture('#3d6f8a', { rust: 0, yellow: 0.5 }), roughness: 0.4 })); badgeIn.position.z = 0.0322; head.add(badgeIn)
    // 羽根：すき通った水色の、幅の広い4枚（少し黄ばんでくもっている）
    blades = new THREE.Group(); blades.position.z = 0.004; blades.rotation.z = 0.3; head.add(blades)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.014, 20), fanBodyDark); hub.rotation.x = Math.PI / 2; blades.add(hub)
    const bs = new THREE.Shape()
    bs.moveTo(0.008, -0.01); bs.bezierCurveTo(0.03, -0.04, 0.07, -0.035, 0.072, 0.0); bs.bezierCurveTo(0.072, 0.025, 0.04, 0.03, 0.008, 0.01)
    const bladeGeo = new THREE.ShapeGeometry(bs, 16)
    const bladeMat = new THREE.MeshStandardMaterial({ map: paintTexture('#6fb4bd', { rust: 0, yellow: 0.5 }), roughness: 0.3, metalness: 0.0, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(bladeGeo, bladeMat); b.rotation.z = (i / 4) * Math.PI * 2; b.rotation.y = 0.3; blades.add(b) }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o !== undefined; o.receiveShadow = true } })
    return g
  }
  const fan = makeFan()
  fan.position.set(0.375, FLOOR, -0.45)
  fan.rotation.y = -0.55
  scene.add(fan)

  // 押しやすいように、目に見えない少し大きめの当たり
  const fanHit = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.31, 12), new THREE.MeshBasicMaterial({ visible: false }))
  fanHit.position.y = 0.155
  fan.add(fanHit)
  const touchables = [{ thing: 'fan', obj: fanHit }]

  // 扇風機にふれたら：カチッ → 羽根が回りだし、少し回って、だんだん止まる（音の録音の長さに合わせる）
  let spinT0 = -1
  const SPIN_UP = 1.2, SPIN_HOLD = 1.3, SPIN_DOWN = 5.2, SPIN_MAX = 26
  function spinSpeed(t) {
    if (t < 0) return 0
    if (t < SPIN_UP) return SPIN_MAX * (t / SPIN_UP) ** 1.5
    if (t < SPIN_UP + SPIN_HOLD) return SPIN_MAX
    const d = (t - SPIN_UP - SPIN_HOLD) / SPIN_DOWN
    return d >= 1 ? 0 : SPIN_MAX * (1 - d) ** 2
  }
  const spinning = () => spinT0 >= 0 && clockNow() - spinT0 < SPIN_UP + SPIN_HOLD + SPIN_DOWN

  // 指で押した（まわすために動かしたのではない）ときだけ、ふれたことにする
  const ray = new THREE.Raycaster()
  let down = null
  const onDown = (e) => { down = { x: e.clientX, y: e.clientY, t: e.timeStamp } }
  const onUp = (e) => {
    if (!down) return
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), long = e.timeStamp - down.t
    down = null
    if (moved > 8 || long > 600) return
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
    for (const tc of touchables) {
      if (enabled.has(tc.thing) && ray.intersectObject(tc.obj, false).length) { touch(tc.thing); return }
    }
    // なにもないところにふれたら、寄っていたカメラを引いてもどす
    if (focused) unfocus()
  }
  // ふれた物ごとの、寄ったときの見え方（物のまん中の高さ・物の幅と高さ・画面に占める割合）
  const FOCUS = {
    fan: { obj: () => fan, y: 0.155, w: 0.15, h: 0.31, fill: 0.5 },
    cup: { obj: () => pencil, y: 0.035, w: 0.07, h: 0.07, fill: 0.3 },
    trunk: { obj: () => trunk, y: 0.12, w: 0.26, h: 0.4, fill: 0.46 },
    drawer: { obj: () => drawer, y: 0.0, w: 0.24, h: 0.2, fill: 0.62 },
    radio: { obj: () => radio, y: 0.07, w: 0.24, h: 0.15, fill: 0.62 },
    lamp: { obj: () => lampObj, y: 0.3, w: 0.16, h: 0.5, fill: 0.55 },
    earphones: { obj: () => earphones, y: 0.01, w: 0.07, h: 0.04, fill: 0.3 },
    mug: { obj: () => mug, y: 0.025, w: 0.07, h: 0.06, fill: 0.32 },
    clock: { obj: () => alarm, y: 0.03, w: 0.07, h: 0.07, fill: 0.32 },
    eraser: { obj: () => eraser, y: 0.005, w: 0.05, h: 0.03, fill: 0.26 },
  }
  // 物が、画面の縦横どちらにも fill の割合で収まる距離
  function focusDist(f) {
    const v = THREE.MathUtils.degToRad(camera.fov)
    const hz = 2 * Math.atan(Math.tan(v / 2) * camera.aspect)
    return Math.max(f.h / f.fill / (2 * Math.tan(v / 2)), f.w / f.fill / (2 * Math.tan(hz / 2)))
  }
  function react(thing) {
    if (thing === 'fan') {
      if (spinning()) return
      spinT0 = clockNow()
    }
    if (thing === 'radio') pressT0 = clockNow()
    if (thing === 'lamp') setLamp(!lampOn)
    if (thing === 'clock' || thing === 'mug' || thing === 'eraser' || thing === 'earphones') nudgeT0[thing] = clockNow()
    opts.onTouch?.(thing)
  }
  function moveTo(pos, target, after) {
    tween = { t0: clockNow(), dur: 1.1, fromPos: camera.position.clone(), fromTarget: controls.target.clone(), pos, target, after }
    controls.enabled = false
  }
  function touch(thing) {
    if (tween || !enabled.has(thing)) return
    if (focused === thing) { react(thing); return }
    const f = FOCUS[thing]
    const target = f.obj().getWorldPosition(new THREE.Vector3())
    target.y += f.y
    // 今のカメラの向きを少し残しつつ、物の正面寄りから、やや見下ろす
    const now = camera.position.clone().sub(controls.target).normalize()
    const dir = now.multiplyScalar(0.4).add(new THREE.Vector3(0, 0.32, 1).normalize().multiplyScalar(0.6)).normalize()
    focused = thing
    opts.onFocus?.(thing)
    moveTo(target.clone().addScaledVector(dir, focusDist(f)), target, () => react(thing))
  }
  function unfocus() {
    if (!focused || tween) return
    focused = null
    opts.onFocus?.(null)
    moveTo(homePos.clone(), HOME_TARGET.clone(), null)
  }
  renderer.domElement.addEventListener('pointerdown', onDown)
  renderer.domElement.addEventListener('pointerup', onUp)

  // ── ラジカセ：作り手が Meshy で作り直したモデル（radio.glb）を、机の上の大きさに合わせて置く ──
  // 下には薄い敷き布（部屋のモデルから古いラジカセを切り取ったあとの、小さなささくれを隠す）
  const radio = new THREE.Group()
  radio.position.set(0.022, -0.337, -0.607)
  radio.rotation.y = -0.04
  scene.add(radio)
  {
    const W = 0.215, D = 0.092
    const mat = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.012, D + 0.03), new THREE.MeshStandardMaterial({ color: 0x5a3a2a, roughness: 0.95 }))
    mat.position.y = 0.004; mat.castShadow = mat.receiveShadow = true
    radio.add(mat)
  }
  // ラジカセもふれられる：押しやすい当たり。押すと、ボタンを押したように少し沈む
  const radioHit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.12), new THREE.MeshBasicMaterial({ visible: false }))
  radioHit.position.y = 0.075
  radio.add(radioHit)
  touchables.push({ thing: 'radio', obj: radioHit })
  let pressT0 = -1

  // ── 鉛筆立て（中身はあとで作る）。小物が入っているときだけ、ふれられる ──
  const pencil = new THREE.Group()
  const cupHit = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 12), new THREE.MeshBasicMaterial({ visible: false }))
  cupHit.position.y = 0.04
  pencil.add(cupHit)
  touchables.push({ thing: 'cup', obj: cupHit })

  // ── 机のまわりの小物（ふれると、ひとこと。中には何も入っていない）──
  // 色は、古くなって少しくすんだもの。どれも机（天板 y=-0.337）か椅子の座面の上に置く
  const DESK = -0.337
  const hitOf = (g, r, h, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), new THREE.MeshBasicMaterial({ visible: false })); m.position.y = y; g.add(m); return m }
  const shade = (g) => g.traverse((o) => { if (o.isMesh && o.material.visible !== false) o.castShadow = o.receiveShadow = true })
  // マグカップ：縁の欠けた、くすんだ緑の陶器。中にコーヒーのあと
  const mug = new THREE.Group()
  {
    const glaze = new THREE.MeshStandardMaterial({ color: 0x6f8a78, roughness: 0.4 })
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.016, 0.04, 24, 1, true), glaze); body.material.side = THREE.DoubleSide; body.position.y = 0.02; mug.add(body)
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.016, 24), glaze); bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.002; mug.add(bottom)
    const stain = new THREE.Mesh(new THREE.CircleGeometry(0.0155, 24), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.9 })); stain.rotation.x = -Math.PI / 2; stain.position.y = 0.006; mug.add(stain)
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0028, 8, 16, Math.PI * 1.2), glaze); handle.position.set(0.019, 0.021, 0); handle.rotation.z = -Math.PI * 0.6; mug.add(handle)
    mug.position.set(0.195, DESK, -0.565); mug.rotation.y = 0.6; mug.scale.setScalar(0.85)
    shade(mug); scene.add(mug)
  }
  touchables.push({ thing: 'mug', obj: hitOf(mug, 0.03, 0.06, 0.025) })
  // 目覚まし時計：丸い金色のふたつのベル。針は止まったまま
  const alarm = new THREE.Group()
  {
    const metal = new THREE.MeshStandardMaterial({ map: paintTexture('#b08a4a', { rust: 0.8, yellow: 0.3 }), roughness: 0.45, metalness: 0.6 })
    const face = new THREE.MeshStandardMaterial({ map: paintTexture('#e8dfc8', { rust: 0, yellow: 1 }), roughness: 0.8 })
    const ink = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.7 })
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 28), metal); body.rotation.x = Math.PI / 2; body.position.y = 0.03; alarm.add(body)
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.021, 28), face); dial.position.set(0, 0.03, 0.0072); alarm.add(dial)
    const hand = (len, ang) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.0015, len, 0.0008), ink); m.geometry.translate(0, len / 2, 0); m.position.set(0, 0.03, 0.0078); m.rotation.z = ang; alarm.add(m) }
    hand(0.012, -2.1); hand(0.017, 0.15)
    for (const sx of [-1, 1]) {
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal); bell.position.set(sx * 0.014, 0.05, -0.002); bell.rotation.z = -sx * 0.5; alarm.add(bell)
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.012, 6), metal); leg.position.set(sx * 0.014, 0.008, 0); leg.rotation.z = sx * 0.4; alarm.add(leg)
    }
    alarm.position.set(-0.195, DESK, -0.665); alarm.rotation.y = 0.35
    shade(alarm); scene.add(alarm)
  }
  touchables.push({ thing: 'clock', obj: hitOf(alarm, 0.032, 0.07, 0.032) })
  // 使いかけの消しゴム：角の丸くなった白い消しゴムに、半分はがれた紙のケース
  const eraser = new THREE.Group()
  {
    const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.009, 0.013), new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.95 })); rubber.position.set(-0.004, 0.0045, 0); eraser.add(rubber)
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0098, 0.0138), new THREE.MeshStandardMaterial({ color: 0x3f5e8c, roughness: 0.8 })); sleeve.position.set(0.006, 0.0049, 0); eraser.add(sleeve)
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.0012, 0.0016), rubber.material); c.position.set(-0.03 + Math.random() * 0.02, 0.0006, -0.004 + Math.random() * 0.01); c.rotation.y = Math.random() * 3; eraser.add(c) }
    eraser.position.set(-0.085, DESK, -0.528); eraser.rotation.y = 0.4
    shade(eraser); scene.add(eraser)
  }
  touchables.push({ thing: 'eraser', obj: hitOf(eraser, 0.028, 0.03, 0.008) })
  // イヤホン：椅子の座面に、コードが絡まったまま置いてある
  const earphones = new THREE.Group()
  {
    const cordMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.6 })
    const pts = []
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 4.2; const r = 0.016 + Math.sin(i * 0.7) * 0.006; pts.push(new THREE.Vector3(Math.cos(a) * r + i * 0.0004, 0.002 + Math.abs(Math.sin(a * 1.3)) * 0.003, Math.sin(a) * r * 0.8)) }
    earphones.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0011, 5, false), cordMat))
    for (const [x, z] of [[0.024, 0.012], [0.03, -0.006]]) { const bud = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 12, 8), cordMat); bud.position.set(x, 0.004, z); bud.scale.set(1, 0.8, 1.2); earphones.add(bud) }
    earphones.position.set(0.01, 0.161, 0.01)
    chair.add(earphones)
    shade(earphones)
  }
  touchables.push({ thing: 'earphones', obj: hitOf(earphones, 0.04, 0.03, 0.008) })
  // ── ランタン（部屋の模型の、机の右のスタンド）：ふれると、あかりがつく／消える。入り直すと、消えている ──
  const lampObj = new THREE.Group()
  lampObj.position.set(0.44, FLOOR, -0.57)
  scene.add(lampObj)
  touchables.push({ thing: 'lamp', obj: hitOf(lampObj, 0.07, 0.56, 0.28) })
  lamp.position.set(0.44, -0.075, -0.57)
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,214,150,1)'); r.addColorStop(0.35, 'rgba(255,180,100,0.45)'); r.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
  lampGlow.scale.set(0.22, 0.22, 1)
  lampGlow.position.set(0.44, -0.07, -0.57)
  scene.add(lampGlow)
  let lampOn = false, lampLevel = 0
  function setLamp(on) { lampOn = on }
  // 小物にふれたとき、少しだけ揺れる（時計は、ベルが鳴りかけたように小刻みに）
  const nudgeT0 = { clock: -1, mug: -1, eraser: -1, earphones: -1 }
  // ── トランク：部屋の左手前の床。濃い茶色の革に、真鍮の角金具と留め金、ふたにラベル。ふたは奥へ開く ──
  // （部屋のモデルからは切り取ってある：x -0.595〜-0.366・z 0.565〜0.86）
  function leatherTexture(base) {
    const w = 256, h = 256
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d')
    g.fillStyle = base; g.fillRect(0, 0, w, h)
    blotches(g, w, h, 40, '20,10,4', 0.15, 0.45, 0.05, 0.25)    // 黒ずみ
    blotches(g, w, h, 30, '150,105,65', 0.08, 0.25, 0.03, 0.15) // 擦れて色が抜けたところ
    specks(g, w, h, 900, '15,8,3', 1.3)
    scratches(g, w, h, 160, '190,140,90', 12)                   // ひび
    return toTex(c)
  }
  const leather = new THREE.MeshStandardMaterial({ map: leatherTexture('#5c3c26'), roughness: 0.75 })
  const brass = new THREE.MeshStandardMaterial({ map: paintTexture('#a8874a', { rust: 1.2, yellow: 0.2 }), roughness: 0.45, metalness: 0.75 })
  const lining = new THREE.MeshStandardMaterial({ map: leatherTexture('#5a2420'), roughness: 0.95, side: THREE.BackSide })
  const liningFront = new THREE.MeshStandardMaterial({ map: leatherTexture('#5a2420'), roughness: 0.95 })
  const paper = new THREE.MeshStandardMaterial({ map: paintTexture('#a89878', { rust: 0, yellow: 1.2 }), roughness: 0.95 })
  const TW = 0.215, TD = 0.28, TH = 0.15, LH = 0.058, TT = 0.008
  const trunk = new THREE.Group()
  trunk.position.set(-0.48, FLOOR, 0.71)
  scene.add(trunk)
  const trunkLid = new THREE.Group()
  {
    const add = (parent, m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m }
    // 箱：底と4つの壁（中が見えるように、ふたのない箱）。内側には赤茶色の布
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(TW, TT, TD), leather), 0, TT / 2, 0)
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(TT, TH, TD), leather), -TW / 2 + TT / 2, TH / 2, 0)
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(TT, TH, TD), leather), TW / 2 - TT / 2, TH / 2, 0)
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(TW, TH, TT), leather), 0, TH / 2, -TD / 2 + TT / 2)
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(TW, TH, TT), leather), 0, TH / 2, TD / 2 - TT / 2)
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(TW - TT * 2.2, TH - TT, TD - TT * 2.2), lining), 0, TT + (TH - TT) / 2 - 0.0005, 0)
    // ふた：奥の上の辺を軸に開く。裏は布
    trunkLid.position.set(0, TH, -TD / 2)
    trunk.add(trunkLid)
    const lid = add(trunkLid, new THREE.Mesh(new THREE.BoxGeometry(TW + 0.004, LH, TD + 0.004), [leather, leather, leather, liningFront, leather, leather]), 0, LH / 2, TD / 2)
    lid.castShadow = true
    // ふたのラベル（黄ばんだ紙）
    add(trunkLid, new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.002, 0.1), paper), 0.02, LH + 0.001, TD / 2 - 0.01)
    // 真鍮の角金具（箱の下の4つの角と、ふたの4つの角）と、前の留め金
    const cap = () => new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.026), brass)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(trunk, cap(), sx * (TW / 2 - 0.011), 0.011, sz * (TD / 2 - 0.011))
      add(trunkLid, cap(), sx * (TW / 2 - 0.011), LH - 0.011, TD / 2 + sz * (TD / 2 - 0.011))
    }
    add(trunk, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.036, 0.006), brass), 0, TH - 0.014, TD / 2 + 0.002)
    add(trunkLid, new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.006), brass), 0, LH * 0.4, TD + 0.004)
    // 革の持ち手（左右）
    for (const sx of [-1, 1]) add(trunk, new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12, Math.PI), leather), sx * (TW / 2 + 0.003), TH * 0.62, 0).rotation.set(0, Math.PI / 2, 0)
  }
  const trunkHit = new THREE.Mesh(new THREE.BoxGeometry(TW + 0.02, TH + LH + 0.02, TD + 0.02), new THREE.MeshBasicMaterial({ visible: false }))
  trunkHit.position.y = (TH + LH) / 2
  trunk.add(trunkHit)
  touchables.push({ thing: 'trunk', obj: trunkHit })

  // ── 机の引き出し（右の袖の上の段）：手前にすべり出る。奥は暗い空洞 ──
  // （部屋のモデルからは前板を切り取ってある：x 0.097〜0.243・y -0.443〜-0.362）
  const DW = 0.146, DH = 0.081, DD = 0.15
  const drawer = new THREE.Group()
  drawer.position.set(0.17, -0.4025, -0.49)
  scene.add(drawer)
  const drawerBox = new THREE.Group()
  drawer.add(drawerBox)
  {
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a0f08, roughness: 1, side: THREE.BackSide })
    const cav = new THREE.Mesh(new THREE.BoxGeometry(DW + 0.004, DH + 0.004, DD + 0.02), dark)
    cav.position.z = -DD / 2 - 0.004
    drawer.add(cav)
    const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; drawerBox.add(m); return m }
    add(new THREE.Mesh(new THREE.BoxGeometry(DW - 0.004, DH - 0.004, 0.012), woodDark), 0, 0, 0)          // 前板
    add(new THREE.Mesh(new THREE.BoxGeometry(DW - 0.02, 0.005, DD), woodDark), 0, -DH / 2 + 0.008, -DD / 2)  // 底
    for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.005, DH - 0.02, DD), woodDark), sx * (DW / 2 - 0.012), -0.006, -DD / 2)
    add(new THREE.Mesh(new THREE.BoxGeometry(DW - 0.02, DH - 0.02, 0.005), woodDark), 0, -0.006, -DD)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, 0.01), brass), 0, 0.003, 0.011)                 // 取っ手
  }
  const drawerHit = new THREE.Mesh(new THREE.BoxGeometry(DW + 0.04, DH + 0.04, 0.06), new THREE.MeshBasicMaterial({ visible: false }))
  drawer.add(drawerHit)
  touchables.push({ thing: 'drawer', obj: drawerHit })

  // 開け閉め（0〜1 を、ゆっくり追いかける）と、鍵がかかっているときの揺れ
  const openness = { trunk: 0, drawer: 0 }, openTo = { trunk: 0, drawer: 0 }
  const shakeT0 = { trunk: -1, drawer: -1 }

  // いま、ふれられる物
  const enabled = new Set(opts.enabled ?? ['fan', 'radio'])

  // ── 吹き出し：ふれられる物の上に、小さな「…」の吹き出しが浮かぶ。吹き出しにふれても、物にふれたのと同じ ──
  const BUBBLE = { fan: { obj: fan, y: 0.4, label: '扇風機にふれる' }, radio: { obj: radio, y: 0.2, label: 'ラジカセにふれる' }, cup: { obj: pencil, y: 0.11, label: '鉛筆立てにふれる' }, trunk: { obj: trunk, y: 0.3, label: 'トランクにふれる' }, drawer: { obj: drawer, y: 0.1, label: '机の引き出しにふれる' }, lamp: { obj: lampObj, y: 0.62, label: 'ランタンにふれる' }, earphones: { obj: earphones, y: 0.05, label: 'イヤホンにふれる' }, mug: { obj: mug, y: 0.08, label: 'マグカップにふれる' }, clock: { obj: alarm, y: 0.09, label: '目覚まし時計にふれる' }, eraser: { obj: eraser, y: 0.05, label: '消しゴムにふれる' } }
  const bubbles = Object.entries(BUBBLE).map(([thing, b]) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'explore-bubble'
    el.setAttribute('aria-label', b.label)
    el.innerHTML = '<span class="explore-bubble-in" aria-hidden="true"><i>…</i><b class="explore-mark"></b></span>'
    if (opts.marked?.includes(thing as Thing)) {
      el.classList.add('new')
      el.setAttribute('aria-label', b.label + '（新しいものがありそう）')
    }
    el.addEventListener('click', () => touch(thing))
    host.appendChild(el)
    return { thing, el, obj: b.obj, y: b.y }
  })
  const bv = new THREE.Vector3()
  function placeBubbles() {
    for (const b of bubbles) {
      b.obj.getWorldPosition(bv)
      bv.y += b.y
      bv.project(camera)
      const show = enabled.has(b.thing) && !tween && focused !== b.thing && bv.z < 1 && Math.abs(bv.x) < 1.1 && Math.abs(bv.y) < 1.1
      b.el.style.transform = `translate(${((bv.x + 1) / 2) * W()}px, ${((1 - bv.y) / 2) * H()}px)`
      b.el.classList.toggle('hide', !show)
    }
  }

  // ── 鉛筆立て：白い陶器のつつに鉛筆を数本 ──
  {
    const g = pencil
    const ceramic = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.35 })
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.04, 24, 1, true), ceramic); cup.material.side = THREE.DoubleSide; cup.position.y = 0.024; g.add(cup)
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), ceramic); bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.006; g.add(bottom)
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.033, 0.006, 32), new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.8 })); saucer.position.y = 0.002; g.add(saucer)
    const colors = [0xd9a441, 0x3f5e8c, 0xb5452f, 0x5d7a4a, 0x8a5a2e]
    colors.forEach((c, i) => {
      const a = (i / colors.length) * Math.PI * 2
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.06, 6), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }))
      p.position.set(Math.cos(a) * 0.009, 0.041, Math.sin(a) * 0.007); p.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18); g.add(p)
    })
    g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
    g.position.set(-0.137, -0.337, -0.606)
    scene.add(g)
  }

  // ── 光の中を舞うほこり：窓から床へ向かう光の帯のあたりに、小さな粒をゆっくり漂わせる ──
  const DUST = 220
  const dustPos = new Float32Array(DUST * 3)
  const dustSeed = new Float32Array(DUST)
  for (let i = 0; i < DUST; i++) {
    const k = Math.random()
    dustPos[i * 3] = -0.2 + Math.random() * 0.45
    dustPos[i * 3 + 1] = -0.5 + Math.random() * 0.55
    dustPos[i * 3 + 2] = -0.75 + k * 1.1
    dustSeed[i] = Math.random() * 100
  }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
  const dustTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c) })()
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.006, map: dustTex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }))
  scene.add(dust)

  // ── ホーム画面用（?home）：寄ったカメラで部屋の中から窓を見る。模型には天井がないので、片流れの屋根と垂木をつけてふさぐ ──
  const HOME = q.has('home')
  if (HOME) {
    const roofG = new THREE.Group()
    // 奥の壁の上のふちにそった、右へ上がる屋根（左 y=0.24 → 右 y=0.57）
    const x0 = -0.64, y0 = 0.235, x1 = 0.64, y1 = 0.575
    const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0)
    const boardMat = new THREE.MeshStandardMaterial({ map: woodTexture('#4a2e1a'), roughness: 0.9, side: THREE.DoubleSide })
    boardMat.map.repeat.set(1, 4)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, 1.85), boardMat)
    roof.position.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.006, 0.08); roof.rotation.z = ang
    roofG.add(roof)
    // 屋根板の継ぎ目（細い溝）
    for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(len, 0.002, 0.004), new THREE.MeshStandardMaterial({ color: 0x1a0f08 })); s.position.set((x0 + x1) / 2, (y0 + y1) / 2 - 0.001, -0.8 + i * 0.13); s.rotation.z = ang; roofG.add(s) }
    // 垂木：屋根の下を、傾きにそって走る太い角材
    const rafterMat = new THREE.MeshStandardMaterial({ map: woodTexture('#3e2614'), roughness: 0.9 })
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.04), rafterMat)
      r.position.set((x0 + x1) / 2, (y0 + y1) / 2 - 0.022, -0.74 + i * 0.32); r.rotation.z = ang
      r.castShadow = r.receiveShadow = true; roofG.add(r)
    }
    roofG.traverse((o) => { if (o.isMesh) o.receiveShadow = true })
    scene.add(roofG)
    // カメラ：部屋の手前から、窓と机を正面に見る。指ではまわさない
    controls.enabled = false
    const fitHome = () => {
      camera.aspect = W() / H()
      camera.fov = q.get('fov') ? +q.get('fov') : 50
      const [px, py, pz] = (q.get('cam') || '0.02,-0.1,0.92').split(',').map(Number)
      const [tx, ty, tz] = (q.get('look') || '0.02,-0.16,-0.8').split(',').map(Number)
      camera.position.set(px, py, pz); controls.target.set(tx, ty, tz); camera.lookAt(tx, ty, tz)
      camera.updateProjectionMatrix()
    }
    fitHome()
    addEventListener('resize', fitHome)
    document.querySelector('.hint').style.display = 'none'
  }

  // ── 時間ごとの光（窓は奥＝-Z。光は窓の外から入る） ──
  const TIMES = {
    // sun の位置は、窓の穴を通って床に光の四角が落ちる向き。スタンドはふだんつけない（lamp は 0）
    morning: { bg: 0x2a2420, hemi: [0xe6edf7, 0x4a3a2c, 1.9], sun: [0xffe2c0, 2.3, [0.35, 0.95, -2.4]], front: 0.7, lamp: 0, dust: 0.55 },
    noon: { bg: 0x2a2420, hemi: [0xffffff, 0x4a3a2c, 2.1], sun: [0xfffaf0, 2.5, [0.07, 1.4, -2.4]], front: 0.75, lamp: 0, dust: 0.5 },
    evening: { bg: 0x2e1d14, hemi: [0xffd2a8, 0x4a3020, 2.3], sun: [0xffa060, 5.0, [-0.1, 0.7, -2.4]], front: 0.95, lamp: 0, dust: 0.7 },
    night: { bg: 0x10152a, hemi: [0xa4b2e0, 0x34304a, 2.0], sun: [0xb4c4ff, 2.0, [0.3, 1.0, -2.4]], front: 0.7, lamp: 0, dust: 0.35 },
  }
  // 天気の悪い日は、窓から入る光を弱める（雨・くもりは日だまりもほこりも薄く、雪は少し青白く）
  const WEATHER_LIGHT = { 雨: { sun: 0.3, hemi: 0.72, dust: 0 }, くもり: { sun: 0.5, hemi: 0.85, dust: 0.15 }, 雪: { sun: 0.6, hemi: 0.95, dust: 0.2 } }
  let lampBase = 0
  function setTime(t) {
    timeNow = t
    skyLast = -1
    const c = TIMES[t]
    const w = WEATHER_LIGHT[weather] ?? { sun: 1, hemi: 1, dust: 1 }
    scene.background = new THREE.Color(c.bg)
    host.style.background = '#' + scene.background.getHexString()
    hemi.color.set(c.hemi[0]); hemi.groundColor.set(c.hemi[1]); hemi.intensity = c.hemi[2] * w.hemi
    sun.color.set(c.sun[0]); sun.intensity = c.sun[1] * w.sun; sun.position.set(...c.sun[2])
    front.intensity = c.front
    lampBase = c.lamp
    dust.material.opacity = c.dust * w.dust
    dust.material.color.set(c.sun[0])
    if (weather === '雪') sun.color.lerp(new THREE.Color(0xdde8ff), 0.5)
  }
  setTime(opts.time)

  // ── 模型の読みこみ（椅子・扇風機・ラジカセ・鉛筆立ての崩れた部分は、あらかじめ切り取ってある） ──
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  // 読みこみの進み具合：屋根裏（約2.2MB）とラジカセ（約0.8MB）の両方が読めたら、できあがり。
  // 圧縮して届くと、読めた量が「全体」を超えることがあるので、それぞれ 1 で止める。
  // ぜんぶ読めて組み立て終わるまでは、99% より先に進めない
  const parts = { attic: { w: 0.73, f: 0 }, radio: { w: 0.27, f: 0 } }
  let left = 2
  let failed = false
  const report = () => opts.onProgress?.(Math.min(0.99, parts.attic.w * parts.attic.f + parts.radio.w * parts.radio.f))
  const step = (k) => (e) => { if (e.total) { parts[k].f = Math.min(1, e.loaded / e.total); report() } }
  const partDone = (k) => {
    parts[k].f = 1
    report()
    if (--left === 0 && !failed) opts.onReady?.()
  }
  const partFail = (why = 'model') => {
    if (failed) return
    failed = true
    opts.onFail?.(why)
  }
  // 裏で読んでおいた模型があれば、それから組み立てる（なければ、いつもどおり読む）
  const loadPart = (k: 'attic' | 'radio', onLoad: (g: any) => void) => {
    const url = `${opts.base}explore/${k}.glb`
    // 通信が途中で切れたときは、少し待って一度だけ読みなおす（それでもだめなら、読めなかったことにする）
    let tries = 0
    const fresh = () => loader.load(url, onLoad, step(k), () => {
      if (++tries <= 1) setTimeout(fresh, 1200)
      else partFail('model:' + k)
    })
    const pre = preloaded(k)
    if (!pre) return fresh()
    pre.then((buf) => {
      if (!buf) return fresh()
      loader.parse(buf.slice(0), `${opts.base}explore/`, onLoad, () => fresh())
    })
  }
  loadPart('attic', (g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true } })
    scene.add(g.scene)
    partDone('attic')
  })

  // 古びた色のテクスチャを作る（元の絵の上に、黄ばみ・くすみ・小さな汚れ・細かい擦り傷・まだらを重ねる。乱数は固定）
  function agedTexture(src) {
    const img = src.image
    const w = img.width, h = img.height
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0, w, h)
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    // 全体を少しくすませて黄ばませる
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = 'rgb(234,229,216)'; g.fillRect(0, 0, w, h)
    // まだらのくすみ（大きなぼんやりした影）
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h, r = (0.03 + rnd() * 0.09) * w
      const gr = g.createRadialGradient(x, y, 0, x, y, r)
      gr.addColorStop(0, `rgba(120,108,92,${0.12 + rnd() * 0.18})`); gr.addColorStop(1, 'rgba(120,108,92,0)')
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // 小さな汚れの点
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${90 + rnd() * 40},${70 + rnd() * 30},${45 + rnd() * 20},${0.15 + rnd() * 0.35})`
      const r = 0.5 + rnd() * 2.2 * (w / 1024)
      g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, 7); g.fill()
    }
    // 細い擦り傷（明るい線）
    g.globalCompositeOperation = 'screen'
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h, l = (0.01 + rnd() * 0.04) * w, a = rnd() * Math.PI
      g.strokeStyle = `rgba(255,248,230,${0.08 + rnd() * 0.18})`; g.lineWidth = 0.5 + rnd() * (w / 1024)
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
    }
    g.globalCompositeOperation = 'source-over'
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = src.flipY; t.wrapS = src.wrapS; t.wrapT = src.wrapT
    t.anisotropy = 4
    return t
  }

  loadPart('radio', (g) => {
    // モデルの寸法：幅 1.905・高さ 1.127（取っ手まで）・奥行き 0.758。正面は +Z
    const box = new THREE.Box3().setFromObject(g.scene)
    const size = box.getSize(new THREE.Vector3())
    const s = 0.215 / size.x
    g.scene.scale.setScalar(s)
    g.scene.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s + 0.01, -((box.min.z + box.max.z) / 2) * s)
    // 金属がまわりを映さず黒っぽくなるので、ラジカセにだけ、やわらかい部屋の映りこみをつける
    const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
    // 年季の入った見た目：映りこみを弱め、金属感とつやを落とし、色を黄ばませ、汚れ・擦れ・角の黒ずみを色のテクスチャに描き足す
    g.scene.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = o.receiveShadow = true
      const m = o.material
      m.envMap = env; m.envMapIntensity = 0.22
      m.metalness = Math.min(m.metalness, 0.35); m.roughness = 1
      m.color.set(0xdedbd3)
      if (m.map && m.map.image) m.map = agedTexture(m.map)
    })
    radio.add(g.scene)
    partDone('radio')
  })

  const onResize = () => { renderer.setSize(W(), H()); if (!HOME) fit() }
  addEventListener('resize', onResize)
  const clock = new THREE.Clock()
  function clockNow() { return clock.elapsedTime }
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta()
    const t = clock.elapsedTime
    // 扇風機：ふだんは止まっている。ふれたときだけ、少し回って止まる
    if (blades) blades.rotation.z -= spinSpeed(spinT0 < 0 ? -1 : t - spinT0) * dt
    // トランクのふた・引き出し：開ける・閉める（およそ0.8秒）。鍵がかかっているときは、がたっと揺れる
    for (const k of ['trunk', 'drawer']) openness[k] += (openTo[k] - openness[k]) * Math.min(1, dt * 4.5)
    trunkLid.rotation.x = -1.75 * openness.trunk
    drawerBox.position.z = 0.1 * openness.drawer
    for (const k of ['trunk', 'drawer']) {
      const st = shakeT0[k] < 0 ? 1 : (t - shakeT0[k]) / 0.45
      const w = st < 1 ? Math.sin(st * Math.PI * 6) * (1 - st) : 0
      if (k === 'trunk') trunkLid.position.y = TH + Math.max(0, w) * 0.004
      else drawerBox.position.z += w * 0.004
    }
    // ラジカセ：押すと 0.25秒だけ、2mm 沈んで戻る
    const pt = pressT0 < 0 ? 1 : (t - pressT0) / 0.25
    radio.position.y = -0.337 - (pt < 1 ? Math.sin(pt * Math.PI) * 0.002 : 0)
    // ランタン：ふわっとつく／ゆっくり消える。ついているあいだは、ほんの少しだけ揺らぐ
    lampLevel += ((lampOn ? 1 : 0) - lampLevel) * Math.min(1, dt * (lampOn ? 3 : 1.6))
    const flick = 1 + Math.sin(t * 7.3) * 0.025 + Math.sin(t * 13.1) * 0.015
    lamp.intensity = lampBase + lampLevel * 1.4 * flick
    lampGlow.material.opacity = lampLevel * 0.85 * flick
    for (const [k, o] of [['clock', alarm], ['mug', mug], ['eraser', eraser], ['earphones', earphones]] as const) {
      const nt = nudgeT0[k] < 0 ? 1 : (t - nudgeT0[k]) / (k === 'clock' ? 0.7 : 0.35)
      o.rotation.z = nt < 1 ? Math.sin(nt * Math.PI * (k === 'clock' ? 10 : 2)) * (1 - nt) * (k === 'clock' ? 0.06 : 0.04) : 0
    }
    for (let i = 0; i < DUST; i++) {
      dustPos[i * 3] += Math.sin(t * 0.3 + dustSeed[i]) * 0.00008
      dustPos[i * 3 + 1] += Math.sin(t * 0.21 + dustSeed[i] * 1.7) * 0.00006 - 0.00002
      if (dustPos[i * 3 + 1] < -0.52) dustPos[i * 3 + 1] = 0.05
    }
    dustGeo.attributes.position.needsUpdate = true
    if (tween) {
      const k = Math.min(1, (t - tween.t0) / tween.dur)
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
      camera.position.lerpVectors(tween.fromPos, tween.pos, e)
      controls.target.lerpVectors(tween.fromTarget, tween.target, e)
      camera.lookAt(controls.target)
      if (k >= 1) {
        const after = tween.after
        tween = null
        controls.enabled = true
        after?.()
      }
    } else if (!HOME) controls.update()
    drawSky(t)
    placeBubbles()
    renderer.render(scene, camera)
  })
  const dispose = () => {
    bubbles.forEach((b) => b.el.remove())
    removeEventListener('resize', onResize)
    renderer.domElement.removeEventListener('pointerdown', onDown)
    renderer.domElement.removeEventListener('pointerup', onUp)
    renderer.setAnimationLoop(null)
    controls.dispose()
    scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose() }) } })
    renderer.dispose()
    // iPhone の Safari は、使い終わった 3D の描きこみ先をすぐには返さず、何度も開くと新しく作れなくなる。ここで手放す
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }
  return {
    dispose,
    unfocus,
    setEnabled: (thing, on) => { if (on) enabled.add(thing); else enabled.delete(thing) },
    setMarked: (thing, on) => {
      const b = bubbles.find((x) => x.thing === thing)
      if (!b) return
      b.el.classList.toggle('new', on)
      b.el.setAttribute('aria-label', BUBBLE[thing as keyof typeof BUBBLE].label + (on ? '（新しいものがありそう）' : ''))
    },
    setOpen: (thing, open) => { if (thing in openTo) openTo[thing] = open ? 1 : 0 },
    shake: (thing) => { if (thing in shakeT0) shakeT0[thing] = clockNow() },
    setSky: (s) => { if (s === weather) return; weather = s; setTime(timeNow) },
  }

}
