import { useMemo } from 'react'
import { ITEMS } from './finds'
import { ItemPic } from './ItemIcon'
import { labelDate, loadFinds } from './lib/store'

/** 拾った物：屋根裏で見つけた小物を、見つけた順に。まだの物は、数だけ */
export function FoundList() {
  const f = useMemo(() => loadFinds(), [])
  const got = ITEMS.filter((it) => f.found[it.id]).sort((a, b) => f.found[a.id].localeCompare(f.found[b.id]))
  const left = ITEMS.length - got.length
  return (
    <div className="finds">
      {got.length === 0 ? (
        <p className="finds-empty">まだ、何も拾っていない。……屋根裏を、探してみよう。</p>
      ) : (
        <ul className="finds-list">
          {got.map((it) => (
            <li key={it.id} className={`finds-item${it.img ? (it.img.startsWith('photos/') ? ' photo' : ' thing') : ''}`}>
              <ItemPic item={it} />
              <div className="finds-text">
                <p className="finds-name">{it.name}</p>
                <p className="finds-date">{labelDate(f.found[it.id]).day}</p>
                {it.found.map((l, i) => (
                  <p key={i} className="finds-line">
                    {l}
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {left > 0 && <p className="finds-left">屋根裏には、まだ {left} つ、眠っている物がある。</p>}
    </div>
  )
}
