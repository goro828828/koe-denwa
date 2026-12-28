/**
 * 屋根裏（探索）につながる台詞のしるし。字幕では、この行だけランプの色（#F3C96B）で出す。
 * しるしは行の頭の「§」。字幕に出すときは外す（Player の hintLine）
 */
export const HINT_MARK = '§'
export const hl = (t: string) => HINT_MARK + t
export const hintLine = (t: string) => (t.startsWith(HINT_MARK) ? { text: t.slice(1), hint: true } : { text: t, hint: false })
