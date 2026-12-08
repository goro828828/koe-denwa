import { useState } from 'react'
import { wakeAudio } from './lib/sound'

/**
 * 【試作】開いたときの入口。ここで一度ふれてもらうと、ホームで窓の外の音が鳴らせる（ブラウザは、ふれる前は音を出せない）。
 * 自分で屋根裏に上がるのではなく、「気がつくと、また屋根裏にいる」ように。
 * - eyes：まぶたを閉じた暗さ。ふれると、一度まばたきして、ゆっくり目が開き、屋根裏が見えてくる
 * - tape：暗がりに、あの日拾ったテープだけが見えている。ふれると、テープが光って、気がつくと屋根裏
 */
export type WakeKind = 'eyes' | 'tape'

export function Wake({ kind, onDone }: { kind: WakeKind; onDone: () => void }) {
  const [phase, setPhase] = useState<'closed' | 'opening' | 'gone'>('closed')
  const open = () => {
    if (phase !== 'closed') return
    wakeAudio()
    setPhase('opening')
    window.setTimeout(() => {
      setPhase('gone')
      onDone()
    }, kind === 'eyes' ? 2600 : 2400)
  }
  if (phase === 'gone') return null
  if (kind === 'tape') {
    return (
      <div className={`wake wake-tape ${phase}`}>
        <div className="wake-photo" style={{ backgroundImage: 'url(./movie/tape.jpg)' }}>
          <button type="button" className="wake-tape-hit" onClick={open} aria-label="拾ったテープにふれる" />
        </div>
        <p className="wake-line">あの日、拾ったテープ。</p>
        <div className="wake-flash" />
      </div>
    )
  }
  return (
    <div className={`wake wake-eyes ${phase}`} onClick={open} role="button" tabIndex={0} aria-label="目を開ける" onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open()}>
      <div className="wake-blur" />
      {/* まぶた：暗い幕に、目の形（ふちのぼやけた横長のだ円）の穴。だ円の高さで、開き具合を変える */}
      <svg className="wake-lids" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <filter id="wake-soft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.5" />
          </filter>
          <mask id="wake-eye" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill="#fff" />
            <ellipse className="wake-eye" cx="50" cy="50" rx="62" ry="40" fill="#000" filter="url(#wake-soft)" />
          </mask>
        </defs>
        <rect width="100" height="100" fill="#050407" mask="url(#wake-eye)" />
      </svg>
      <p className="wake-hint">目を、開ける</p>
    </div>
  )
}
