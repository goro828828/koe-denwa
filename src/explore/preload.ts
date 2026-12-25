// 探索するの下ごしらえ：ホームが落ち着いたら、3Dの仕組み（three.js）と模型（屋根裏・ラジカセ、約2.5MB）を裏で読んでおく。
// 「探索する」を押したときに読み終わっていれば、すぐに部屋を組み立てられる。
// 模型そのものには手を加えない（見た目は同じ）。読めなかったときは、押したときにいつもどおり読みなおす。

const PARTS = ['attic', 'radio'] as const
export type Part = (typeof PARTS)[number]

const got = new Map<Part, Promise<ArrayBuffer | null>>()

export function preloadExplore(base: string) {
  if (got.size) return
  import('./scene').catch(() => {})
  for (const p of PARTS) {
    got.set(
      p,
      fetch(`${base}explore/${p}.glb`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    )
  }
}

/** 裏で読んでおいた模型。まだ頼んでいなければ undefined */
export function preloaded(p: Part): Promise<ArrayBuffer | null> | undefined {
  return got.get(p)
}
