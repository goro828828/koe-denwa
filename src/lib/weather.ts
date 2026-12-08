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

/** 最後に調べたとき、風が強かったか（ホームのまわりの音に使う。強い風：平均 7m/s 以上か、突風 12m/s 以上） */
let windy = false
export const windyNow = () => windy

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
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=weather_code,wind_speed_10m,wind_gusts_10m&wind_speed_unit=ms`, { signal: ctrl.signal })
    clearTimeout(t)
    if (!res.ok) return null
    const j = (await res.json()) as { current?: { weather_code?: number; wind_speed_10m?: number; wind_gusts_10m?: number } }
    windy = (j.current?.wind_speed_10m ?? 0) >= 7 || (j.current?.wind_gusts_10m ?? 0) >= 12
    return typeof j.current?.weather_code === 'number' ? label(j.current.weather_code) : null
  } catch {
    return null
  }
}
