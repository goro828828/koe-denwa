import type { ReactNode } from 'react'
import type { Item } from './finds'

/** 見つけた小物の絵（線で描いた、小さな印） */
export function ItemIcon({ id }: { id: Item['id'] }) {
  const paths: Record<string, ReactNode> = {
    key: (
      <>
        <circle cx="20" cy="22" r="10" />
        <circle cx="20" cy="22" r="4" />
        <path d="M27 29 L50 52 M42 44 L47 39 M46 48 L50 44" />
      </>
    ),
    ticket: (
      <>
        <path d="M10 20 H54 V28 A4 4 0 0 0 54 36 V44 H10 V36 A4 4 0 0 0 10 28 Z" />
        <path d="M40 20 V44" strokeDasharray="2 3" />
        <path d="M17 28 H33 M17 35 H29" />
      </>
    ),
    photo: (
      <>
        <rect x="12" y="12" width="40" height="44" rx="1" />
        <rect x="17" y="17" width="30" height="27" />
        <path d="M32 17 V44 M17 30 H47" />
      </>
    ),
    letter: (
      <>
        <rect x="9" y="18" width="46" height="30" rx="1" />
        <path d="M9 19 L32 36 L55 19" />
        <circle cx="32" cy="36" r="3.5" />
      </>
    ),
    button: (
      <>
        <circle cx="32" cy="32" r="18" />
        <circle cx="32" cy="32" r="13" />
        <circle cx="27.5" cy="29" r="1.6" />
        <circle cx="36.5" cy="29" r="1.6" />
        <circle cx="27.5" cy="36" r="1.6" />
        <circle cx="36.5" cy="36" r="1.6" />
      </>
    ),
    stamp: (
      <>
        <path d="M14 12 H50 V52 H14 Z" strokeDasharray="3 2.5" />
        <rect x="19" y="17" width="26" height="30" />
        <path d="M21 38 Q26 33 31 38 T41 38 M21 43 Q26 38 31 43 T41 43" />
      </>
    ),
    marble: (
      <>
        <circle cx="32" cy="32" r="17" />
        <path d="M22 30 Q30 22 40 28 Q34 38 24 40" />
        <circle cx="38" cy="24" r="2.5" />
      </>
    ),
    coin: (
      <>
        <circle cx="32" cy="32" r="18" />
        <circle cx="32" cy="32" r="13" />
        <rect x="28" y="28" width="8" height="8" />
      </>
    ),
  }
  return (
    <svg className="explore-found-icon" viewBox="0 0 64 64" aria-hidden="true">
      {paths[id] ?? paths.photo}
    </svg>
  )
}

/** 見つけた物の絵：写真なら写真そのもの、ほかは線の印 */
export function ItemPic({ item }: { item: Item }) {
  if (item.img) return <img className={picKind(item) === 'photo' ? 'item-photo' : 'item-thing'} src={import.meta.env.BASE_URL + item.img} alt={item.name} draggable={false} />
  return <ItemIcon id={item.id} />
}

/** 絵の見せ方：写真・平たい紙は横いっぱい（photo）、ほかの物は小さく（thing）、絵がなければ空 */
export const picKind = (item: Item): '' | 'photo' | 'thing' => (!item.img ? '' : item.img.startsWith('photos/') || item.flat ? 'photo' : 'thing')
