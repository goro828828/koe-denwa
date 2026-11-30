/**
 * 現在地の天気（ラベルに書くため）。位置情報は、そのとき一度だけ使い、保存しない。
 * Open-Meteo（APIキー不要）の現在の天気を、ラベルに書く言葉にする。取れなければ null。
 */
export const WEATHERS = ['晴れ', 'くもり', '雨', '雪'] as const

function label(code: number): string {
  if (code <= 1) return '晴れ'
  if (code <= 48) return 'くもり'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '雪'
  return '雨'
}

export async function weatherHere(): Promise<string | null> {
  if (!navigator.geolocation) return null
  const pos = await new Promise<GeolocationPosition | null>((resolve) =>
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 8000, maximumAge: 600000 }),
  )
  if (!pos) return null
  const { latitude: lat, longitude: lon } = pos.coords
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 6000)
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=weather_code`, { signal: ctrl.signal })
    clearTimeout(t)
    if (!res.ok) return null
    const j = (await res.json()) as { current?: { weather_code?: number } }
    return typeof j.current?.weather_code === 'number' ? label(j.current.weather_code) : null
  } catch {
    return null
  }
}
