# 屋根裏を丸ごと 3D にした試作（Meshy）

公開：https://goro828828.github.io/koe-denwa/meshy/

- Meshy の「テキストから3D」（形 → 色付け）で、断面模型のような屋根裏を1つのモデルとして生成（30クレジット）
- 生成されたそのままは 約570万三角形・180MB。gltf-transform で 約5.7万三角形・テクスチャ 2048px の webp・meshopt 圧縮にして 2.9MB（`public/attic.glb`）
- 表示は three.js 0.170。指でまわす・ふたつの指で寄る。上のボタンで朝・昼・夕・夜の光を切りかえる
- 作りなおし：`npm i three@0.170.0 vite@6` のあと、このフォルダで `npx vite build --base ./`。`dist/` を gh-pages の `meshy/` に置く

生成に使った文（英語）：
Cutaway diorama of a small abandoned Japanese attic room, open front so the interior is visible. Gabled roof with exposed dark weathered wooden rafters, earthen plaster walls with wooden posts, worn wide wooden floorboards. One square window in the back wall with two wooden casement windows open outward, white sheer curtains. Old wooden desk with two drawers under the window, silver vintage boombox on it. Floor lamp with fabric shade, vintage electric fan on stacked magazines, cardboard boxes, antique leather trunk, rolled rug, chair under a white dust sheet. Nostalgic, realistic.
