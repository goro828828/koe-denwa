/**
 * 【3D試作】屋根裏部屋を3Dで組み立てる。物にふれると、カメラがその物へ寄る。扇風機は羽根が回る。
 * モデル・質感・空は Poly Haven（CC0）。扇風機だけは、合うものが無いのでコードで作る。
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'

const base = import.meta.env.BASE_URL + '3d/'
const canvas = document.getElementById('c') as HTMLCanvasElement
const ui = document.getElementById('ui')!
const lineEl = document.getElementById('line')!
const loadingEl = document.getElementById('loading')!

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const scene = new THREE.Scene()
scene.fog = new THREE.FogExp2(0x140d08, 0.06)
const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 200)

const manager = new THREE.LoadingManager()
manager.onProgress = (_u, n, total) => (loadingEl.textContent = `ロード中… ${Math.round((n / total) * 100)}%`)
manager.onLoad = () => window.setTimeout(() => loadingEl.classList.add('done'), 300)
const texLoader = new THREE.TextureLoader(manager)
const gltfLoader = new GLTFLoader(manager)

// ---------- 質感 ----------
function pbr(name: string, rx: number, ry: number, tint = 0xffffff) {
  const set = (t: THREE.Texture, color = false) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(rx, ry)
    t.anisotropy = 8
    if (color) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const arm = set(texLoader.load(`${base}tex/${name}_arm.jpg`))
  return new THREE.MeshStandardMaterial({
    map: set(texLoader.load(`${base}tex/${name}_Diffuse.jpg`), true),
    normalMap: set(texLoader.load(`${base}tex/${name}_nor_gl.jpg`)),
    aoMap: arm,
    roughnessMap: arm,
    metalnessMap: arm,
    color: tint,
    side: THREE.DoubleSide,
  })
}
const floorMat = pbr('old_wood_floor', 2.5, 3.5)
const wallMat = pbr('raw_plank_wall', 2, 1, 0x7d6a5a)
const roofMat = pbr('dark_wooden_planks', 2, 3, 0x6e5a48)
const beamMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.85 })

// ---------- 部屋（切妻の屋根裏） ----------
const RW = 2.3 // 半分の幅
const EAVE = 1.3 // 壁の高さ（屋根が始まるところ）
const RIDGE = 3.2 // 棟の高さ
const BACK = -2.4
const FRONT = 4.3
const room = new THREE.Group()
scene.add(room)
const shadowy = (m: THREE.Mesh) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
// 床
const floor = shadowy(new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, FRONT - BACK), floorMat))
floor.rotation.x = -Math.PI / 2
floor.position.z = (FRONT + BACK) / 2
room.add(floor)
// 奥の壁（窓の穴つき）
const WIN = { x0: -0.62, x1: 0.62, y0: 1.0, y1: 2.25 }
function gable(withWindow: boolean) {
  const s = new THREE.Shape()
  s.moveTo(-RW, 0)
  s.lineTo(RW, 0)
  s.lineTo(RW, EAVE)
  s.lineTo(0, RIDGE)
  s.lineTo(-RW, EAVE)
  s.lineTo(-RW, 0)
  if (withWindow) {
    const h = new THREE.Path()
    h.moveTo(WIN.x0, WIN.y0)
    h.lineTo(WIN.x0, WIN.y1)
    h.lineTo(WIN.x1, WIN.y1)
    h.lineTo(WIN.x1, WIN.y0)
    h.lineTo(WIN.x0, WIN.y0)
    s.holes.push(h)
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false })
  // 板の向きに合わせて UV を作り直す（1m＝1）
  const uv = g.attributes.uv as THREE.BufferAttribute
  const pos = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 0.45, pos.getY(i) * 0.45)
  return g
}
const backWall = shadowy(new THREE.Mesh(gable(true), wallMat))
backWall.position.z = BACK - 0.08
room.add(backWall)
const frontWall = shadowy(new THREE.Mesh(gable(false), wallMat))
frontWall.position.z = FRONT
room.add(frontWall)
// 横の低い壁
for (const sx of [-1, 1]) {
  const w = shadowy(new THREE.Mesh(new THREE.PlaneGeometry(FRONT - BACK, EAVE), wallMat))
  w.rotation.y = (sx * -Math.PI) / 2
  w.position.set(sx * RW, EAVE / 2, (FRONT + BACK) / 2)
  room.add(w)
}
// 屋根（内側）
const slopeLen = Math.hypot(RW, RIDGE - EAVE)
const slopeAng = Math.atan2(RIDGE - EAVE, RW)
function quad(a: number[], b: number[], c: number[], d: number[], ru: number, rv: number) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, ru, 0, ru, rv, 0, 0, ru, rv, 0, rv], 2))
  g.computeVertexNormals()
  return g
}
for (const sx of [-1, 1]) {
  // 軒から棟まで（壁と少し重ねて、すき間が出ないように）
  const r = shadowy(
    new THREE.Mesh(
      quad([sx * (RW + 0.1), EAVE - 0.08, BACK - 0.2], [0, RIDGE + 0.02, BACK - 0.2], [0, RIDGE + 0.02, FRONT + 0.2], [sx * (RW + 0.1), EAVE - 0.08, FRONT + 0.2], 1, 1),
      roofMat,
    ),
  )
  room.add(r)
  // 垂木
  for (let z = BACK + 0.35; z < FRONT; z += 0.75) {
    const b = shadowy(new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.1, 0.09), beamMat))
    b.rotation.z = sx * -slopeAng
    b.position.set((sx * RW) / 2 - sx * 0.04, (EAVE + RIDGE) / 2 - 0.06, z)
    room.add(b)
  }
}
// 棟木と、梁
const ridge = shadowy(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, FRONT - BACK), beamMat))
ridge.position.set(0, RIDGE - 0.1, (FRONT + BACK) / 2)
room.add(ridge)
const tie = shadowy(new THREE.Mesh(new THREE.BoxGeometry(RW * 2, 0.14, 0.14), beamMat))
tie.position.set(0, 2.45, BACK + 1.2)
room.add(tie)
// 窓わく と、外へ開いた窓
const frameMat = new THREE.MeshStandardMaterial({ color: 0x4a3526, roughness: 0.7 })
const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = frameMat) => {
  const b = shadowy(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m))
  b.position.set(x, y, z)
  room.add(b)
  return b
}
addBox(WIN.x1 - WIN.x0 + 0.16, 0.08, 0.2, 0, WIN.y0 - 0.04, BACK - 0.02) // 窓台
addBox(WIN.x1 - WIN.x0 + 0.16, 0.08, 0.14, 0, WIN.y1 + 0.04, BACK - 0.04)
addBox(0.08, WIN.y1 - WIN.y0, 0.14, WIN.x0 - 0.04, (WIN.y0 + WIN.y1) / 2, BACK - 0.04)
addBox(0.08, WIN.y1 - WIN.y0, 0.14, WIN.x1 + 0.04, (WIN.y0 + WIN.y1) / 2, BACK - 0.04)
for (const sx of [-1, 1]) {
  const pane = new THREE.Group()
  const pw = (WIN.x1 - WIN.x0) / 2
  const ph = WIN.y1 - WIN.y0
  const bar = (w: number, h: number, x: number, y: number) => {
    const b = shadowy(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.035), frameMat))
    b.position.set(x, y, 0)
    pane.add(b)
  }
  bar(0.045, ph, (sx * pw) / 2 - (sx * pw) / 2, 0)
  bar(0.045, ph, sx * pw, 0)
  bar(pw, 0.045, (sx * pw) / 2, ph / 2)
  bar(pw, 0.045, (sx * pw) / 2, -ph / 2)
  bar(pw, 0.03, (sx * pw) / 2, 0)
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0.2 }))
  glass.position.x = (sx * pw) / 2
  pane.add(glass)
  pane.position.set(sx * (WIN.x1 - 0.0) * 1, (WIN.y0 + WIN.y1) / 2, BACK - 0.12)
  pane.rotation.y = sx * 1.15
  room.add(pane)
}

// ---------- 光 ----------
// 夕方の太陽：窓の外、低いところから。窓の形の光が、机と床に落ちる
const sun = new THREE.DirectionalLight(0xffb070, 5.5)
sun.position.set(-2.2, 3.0, -9)
sun.target.position.set(0.5, 0, 0.6)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = -4
sun.shadow.camera.right = 4
sun.shadow.camera.top = 4
sun.shadow.camera.bottom = -4
sun.shadow.camera.near = 1
sun.shadow.camera.far = 20
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
sun.shadow.radius = 4
scene.add(sun, sun.target)
// 部屋の中の、やわらかい照り返し
scene.add(new THREE.HemisphereLight(0xffd2a8, 0x2a1a10, 0.35))
const bounce = new THREE.PointLight(0xff9a55, 1.6, 6, 1.6)
bounce.position.set(0.3, 0.6, -0.6)
scene.add(bounce)
// 窓からの光の筋（うっすら）
{
  const g = new THREE.CylinderGeometry(0.55, 1.4, 4.2, 4, 1, true)
  g.rotateY(Math.PI / 4)
  const m = new THREE.MeshBasicMaterial({ color: 0xffc38a, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  const shaft = new THREE.Mesh(g, m)
  const from = new THREE.Vector3(0, (WIN.y0 + WIN.y1) / 2, BACK)
  const to = new THREE.Vector3(0.55, 0.0, 0.6)
  shaft.position.copy(from).lerp(to, 0.5)
  shaft.lookAt(to)
  shaft.rotateX(Math.PI / 2)
  scene.add(shaft)
}
// 窓の外：今のアプリと同じ、夕方の写真の景色（窓の部分を切り抜いて、窓の少し奥に置く）
scene.background = new THREE.Color(0x0a0705)
{
  const img = new Image()
  img.onload = () => {
    const c = document.createElement('canvas')
    c.width = 354 * 2
    c.height = 346 * 2
    c.getContext('2d')!.drawImage(img, 268, 340, 354, 346, 0, 0, c.width, c.height)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.25), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, fog: false, color: 0xdddddd }))
    m.position.set(0.05, (WIN.y0 + WIN.y1) / 2 + 0.05, BACK - 1.1)
    scene.add(m)
  }
  img.src = import.meta.env.BASE_URL + 'rooms/evening.jpg'
}
// まわりの映りこみ（空の光）
new RGBELoader(manager).load(`${base}tex/sky.hdr`, (hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping
  const pm = new THREE.PMREMGenerator(renderer)
  scene.environment = pm.fromEquirectangular(hdr).texture
  scene.environmentIntensity = 0.18
})

// ---------- 置いてある物 ----------
type Thing = 'desk' | 'radio' | 'books' | 'fan' | 'box' | 'suitcase'
const things: THREE.Object3D[] = []
function place(name: string, opts: { h?: number; w?: number; x: number; z: number; y?: number; ry?: number; rx?: number; rz?: number; thing?: Thing; onTop?: THREE.Object3D }) {
  gltfLoader.load(`${base}${name}/${name}.gltf`, (g) => {
    const o = g.scene
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true
        c.receiveShadow = true
      }
    })
    o.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0)
    const box = new THREE.Box3().setFromObject(o)
    const size = box.getSize(new THREE.Vector3())
    const k = opts.h ? opts.h / size.y : opts.w ? opts.w / Math.max(size.x, size.z) : 1
    o.scale.setScalar(k)
    const b2 = new THREE.Box3().setFromObject(o)
    const c = b2.getCenter(new THREE.Vector3())
    let y = opts.y ?? 0
    if (opts.onTop) y += new THREE.Box3().setFromObject(opts.onTop).max.y
    o.position.set(opts.x - c.x, y - b2.min.y, opts.z - c.z)
    if (opts.thing) o.userData.thing = opts.thing
    scene.add(o)
    things.push(o)
    if (name === 'vintage_wooden_drawer_01') onDesk(o)
  })
}
let onDesk: (d: THREE.Object3D) => void = () => {}
place('vintage_wooden_drawer_01', { h: 0.82, x: 0, z: BACK + 0.38, thing: 'desk' })
onDesk = (desk) => {
  place('boombox', { w: 0.56, x: 0.08, z: BACK + 0.36, thing: 'radio', onTop: desk })
  place('vintage_oil_lamp', { h: 0.42, x: -0.5, z: BACK + 0.4, onTop: desk })
}
place('wooden_bookshelf_worn', { h: 1.45, x: -RW + 0.32, z: -0.6, ry: Math.PI / 2 })
place('WoodenChair_01', { h: 0.92, x: -1.25, z: -1.55, ry: 0.7 })
place('cardboard_box_01', { w: 0.52, x: -1.35, z: -0.5, ry: 0.25, thing: 'box' })
place('cardboard_box_01', { w: 0.46, x: -1.3, z: -0.53, y: 0.36, ry: -0.35, thing: 'box' })
place('cardboard_box_01', { w: 0.48, x: -0.9, z: 0.25, ry: 0.9, thing: 'box' })
place('book_encyclopedia_set_01', { w: 0.42, x: 1.15, z: 0.15, ry: -0.5, thing: 'books' })
place('book_encyclopedia_set_01', { w: 0.42, x: 0.95, z: 0.55, ry: 0.35, thing: 'books' })
place('book_encyclopedia_set_01', { w: 0.38, x: 1.6, z: -0.62, y: 0.25, ry: -1.35, thing: 'books' })
place('vintage_suitcase', { w: 0.7, x: 1.65, z: -0.6, ry: -1.35, thing: 'suitcase' })

// ---------- 扇風機（コードで作る、古い卓上扇風機） ----------
const fan = new THREE.Group()
const blades = new THREE.Group()
{
  const paint = new THREE.MeshStandardMaterial({ color: 0x5f6c5c, metalness: 0.35, roughness: 0.5 })
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc9c6bb, metalness: 0.9, roughness: 0.32 })
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x8b9787, metalness: 0.45, roughness: 0.42, side: THREE.DoubleSide })
  const add = (m: THREE.Mesh, parent: THREE.Object3D = fan) => {
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  // 台と柱
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.045, 40), paint)).position.y = 0.022
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.05, 30), paint)).position.y = 0.065
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 16), chrome)).position.y = 0.3
  const head = new THREE.Group()
  head.position.y = 0.56
  head.rotation.x = -0.08
  fan.add(head)
  // モーター
  const motor = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.09, 8, 24), paint), head)
  motor.rotation.x = Math.PI / 2
  motor.position.z = -0.08
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 16), chrome), head).position.set(0, 0.06, -0.12)
  // 羽根（4枚、ひねりつき）
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.02)
  shape.bezierCurveTo(0.05, 0.06, 0.14, 0.08, 0.165, 0.02)
  shape.bezierCurveTo(0.17, -0.03, 0.08, -0.05, 0, -0.02)
  shape.lineTo(0, 0.02)
  const bg = new THREE.ExtrudeGeometry(shape, { depth: 0.003, bevelEnabled: false, curveSegments: 20 })
  for (let i = 0; i < 4; i++) {
    const b = add(new THREE.Mesh(bg, bladeMat), blades)
    b.rotation.z = (i * Math.PI) / 2
    b.rotation.x = 0.38
  }
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.04, 24), chrome), blades).rotation.x = Math.PI / 2
  blades.position.z = 0.02
  head.add(blades)
  // 網（前と後ろの輪、放射状の線、同心円）
  const wire = (r: number, z: number) => {
    const t = add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.0032, 6, 64), chrome), head)
    t.position.z = z
  }
  wire(0.195, 0.065)
  wire(0.195, -0.035)
  wire(0.2, 0.015)
  for (const r of [0.05, 0.1, 0.15]) wire(r, 0.072 + (0.15 - r) * 0.06)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2
    // 前の網：まんなかから外へ、少しふくらんで
    const pts = [0.03, 0.08, 0.13, 0.17, 0.195].map((r) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.085 - r * r * 0.5))
    add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0022, 4), chrome), head)
    // 後ろの網
    const back = [0.03, 0.1, 0.17, 0.195].map((r) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -0.06 + r * 0.12))
    add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(back), 8, 0.002, 4), chrome), head)
  }
  // まんなかの飾り
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 30), paint), head).rotation.x = Math.PI / 2
  ;(head.children[head.children.length - 1] as THREE.Mesh).position.z = 0.088
  fan.scale.setScalar(1.35)
  fan.position.set(1.05, 0, -1.45)
  fan.rotation.y = -0.75
  fan.userData.thing = 'fan'
  scene.add(fan)
  things.push(fan)
}

// ---------- ほこり ----------
const dust = (() => {
  const n = 260
  const p = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    p[i * 3] = -0.8 + Math.random() * 2.2
    p[i * 3 + 1] = 0.2 + Math.random() * 2.2
    p[i * 3 + 2] = BACK + Math.random() * 3.5
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  // 丸くぼかした粒
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const x = c.getContext('2d')!
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16)
  gr.addColorStop(0, 'rgba(255,255,255,1)')
  gr.addColorStop(0.4, 'rgba(255,255,255,0.35)')
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = gr
  x.fillRect(0, 0, 32, 32)
  const m = new THREE.PointsMaterial({ color: 0xffd9a8, map: new THREE.CanvasTexture(c), size: 0.018, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })
  const pts = new THREE.Points(g, m)
  scene.add(pts)
  return pts
})()

// ---------- カメラ ----------
const HOME = { pos: new THREE.Vector3(0, 1.4, 3.75), look: new THREE.Vector3(0, 0.95, BACK) }
const cam = { pos: HOME.pos.clone(), look: HOME.look.clone() }
let tween: { from: typeof cam; to: typeof cam; t0: number; dur: number } | null = null
function goTo(pos: THREE.Vector3, look: THREE.Vector3, dur = 1.5) {
  tween = { from: { pos: cam.pos.clone(), look: cam.look.clone() }, to: { pos, look }, t0: performance.now(), dur: dur * 1000 }
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

// ---------- ふれる ----------
const LINES: Record<Thing, string> = {
  desk: '（仮）机のひとこと',
  radio: '（仮）ラジカセのひとこと',
  books: '（仮）本の束のひとこと',
  fan: '（仮）扇風機のひとこと',
  box: '（仮）段ボールのひとこと',
  suitcase: '（仮）トランクのひとこと',
}
const SOUND: Partial<Record<Thing, string>> = { desk: 'desk', books: 'books', fan: 'fan', box: 'box' }
let looking: Thing | null = null
let spinAt = -1
let timers: number[] = []
const ray = new THREE.Raycaster()
function thingOf(o: THREE.Object3D | null): [Thing, THREE.Object3D] | null {
  while (o) {
    if (o.userData.thing) return [o.userData.thing, o]
    o = o.parent
  }
  return null
}
function glow(x: number, y: number) {
  const g = document.createElement('span')
  g.className = 'glow'
  g.style.left = `${x}px`
  g.style.top = `${y}px`
  document.body.appendChild(g)
  g.addEventListener('animationend', () => g.remove())
}
function back() {
  timers.forEach(clearTimeout)
  timers = []
  looking = null
  ui.classList.remove('looking')
  lineEl.classList.remove('on')
  goTo(HOME.pos.clone(), HOME.look.clone(), 1.4)
}
let down: { x: number; y: number } | null = null
canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return
  if (looking) return back()
  const v = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  ray.setFromCamera(v, camera)
  const hit = ray.intersectObjects(things, true)[0]
  const t = hit && thingOf(hit.object)
  if (!t) return
  const [thing, obj] = t
  glow(e.clientX, e.clientY)
  looking = thing
  ui.classList.add('looking')
  // 物の正面（部屋のまんなか側）から、少し上から見る
  const box = new THREE.Box3().setFromObject(obj)
  const c = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const dir = new THREE.Vector3(HOME.pos.x - c.x, 0, HOME.pos.z - c.z).normalize()
  if (thing === 'fan') dir.set(Math.sin(fan.rotation.y), 0, Math.cos(fan.rotation.y)).lerp(dir, 0.35).normalize()
  const dist = Math.max(size.x, size.y, size.z) * 1.25 + 0.45
  const pos = c.clone().addScaledVector(dir, dist)
  pos.y = c.y + Math.min(0.45, size.y * 0.35) + 0.1
  goTo(pos, c, 1.6)
  timers.push(
    window.setTimeout(() => {
      const s = SOUND[thing]
      if (s) {
        const a = new Audio(`${base}snd/${s}.mp3`)
        a.volume = 0.6
        void a.play().catch(() => {})
      }
      if (thing === 'fan') spinAt = performance.now()
    }, 1500),
    window.setTimeout(() => {
      lineEl.textContent = LINES[thing]
      lineEl.classList.add('on')
    }, 1800),
  )
})

// ---------- 描く ----------
function resize() {
  const w = innerWidth
  const h = innerHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  // 縦長の画面でも、部屋の幅が入るように
  camera.fov = w / h < 0.7 ? 68 : 50
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()
let last = performance.now()
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / tween.dur)
    const e = ease(k)
    cam.pos.lerpVectors(tween.from.pos, tween.to.pos, e)
    cam.look.lerpVectors(tween.from.look, tween.to.look, e)
    if (k >= 1) tween = null
  }
  // ほんの少し、息をするように揺れる
  const t = now / 1000
  camera.position.set(cam.pos.x + Math.sin(t * 0.21) * 0.015, cam.pos.y + Math.sin(t * 0.33) * 0.01, cam.pos.z)
  camera.lookAt(cam.look)
  // 扇風機：回りだして、少し回って、ゆっくり止まる
  if (spinAt >= 0) {
    const e = (now - spinAt) / 1000
    const speed = e < 0.8 ? e / 0.8 : e < 2.6 ? 1 : Math.max(0, 1 - (e - 2.6) / 3.2) ** 1.5
    blades.rotation.z -= speed * 22 * dt
    if (e > 6) spinAt = -1
  }
  // ほこりが、ゆっくり漂う
  const p = dust.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i) + Math.sin(t * 0.5 + i) * 0.0006 - 0.0008
    if (y < 0.1) y = 2.4
    p.setY(i, y)
    p.setX(i, p.getX(i) + Math.sin(t * 0.3 + i * 1.7) * 0.0005)
  }
  p.needsUpdate = true
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
