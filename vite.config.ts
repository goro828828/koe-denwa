import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // 相対パスで出力（サブディレクトリや静的ホスティングでもそのまま動く）
  base: './',
  plugins: [react()],
  // 【3D試作】3d.html も一緒に書き出す
  build: { rollupOptions: { input: { main: 'index.html', room3d: '3d.html' } } },
  // 確認用：いつの版かを、確認用の帯に出す（実機で古い版が残っていないかを見分ける）
  define: {
    __BUILD__: JSON.stringify(
      new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    ),
  },
})
