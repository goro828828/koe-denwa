// 使い方：node cut.mjs 元.glb 出力.glb '[[xmin,ymin,zmin,xmax,ymax,zmax], ...]'
// 箱の中に重心がある三角形を消す。今回の箱：
//   椅子   [-0.375,-0.548,-0.11,-0.16,-0.1,0.15]
//   扇風機 [0.30,-0.548,-0.54,0.47,-0.22,-0.34]
//   ラジカセ [-0.095,-0.3315,-0.672,0.142,-0.2,-0.555]
//   鉛筆立て [-0.172,-0.3315,-0.642,-0.103,-0.24,-0.572]
// そのあと gltf-transform optimize 出力.glb attic.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify-ratio 0.12 --simplify-error 0.0005
const [,, src, dst, boxesJson] = process.argv
const boxes = JSON.parse(boxesJson)
const io = new NodeIO()
const doc = await io.read(src)
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const pos = prim.getAttribute('POSITION').getArray()
  const idxA = prim.getIndices(); const idx = idxA.getArray()
  const out = []; let removed = 0
  for (let i = 0; i < idx.length; i += 3) {
    let cx = 0, cy = 0, cz = 0
    for (let k = 0; k < 3; k++) { const v = idx[i + k] * 3; cx += pos[v]; cy += pos[v + 1]; cz += pos[v + 2] }
    cx /= 3; cy /= 3; cz /= 3
    const hit = boxes.some(b => cx > b[0] && cy > b[1] && cz > b[2] && cx < b[3] && cy < b[4] && cz < b[5])
    if (hit) removed++; else out.push(idx[i], idx[i + 1], idx[i + 2])
  }
  idxA.setArray(new Uint32Array(out))
  console.log('removed', removed, 'of', idx.length / 3)
}
await io.write(dst, doc)
