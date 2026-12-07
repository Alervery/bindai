# 猫娘版绊代酱

这是可选皮肤，保留绊代酱原版。只增加一对银白、浅蓝阴影的猫耳，不增加尾巴或更换服装。

三张特别版分别适配头像、主立绘和背影横幅的视角。运行时切换整张变体图，不使用统一位置的猫耳贴纸，以免缩放、裁剪或头部角度不同导致错位。所有图片随安装包提供，不需要联网下载。

| 素材 | 用途 | 原图 |
| --- | --- | --- |
| bindai-icon-catgirl.png | 标题、关于页、皮肤预览及浏览器工具栏头像 | extension/mobile/bindai-icon.png |
| bindai-character-catgirl.png | 空状态主立绘，透明背景 | extension/mobile/bindai-character.png |
| bindai-library-banner-catgirl.png | 学习库横幅 | extension/mobile/bindai-library-banner.png |

原图的 SHA-256 保存在 `test/appearance.test.mjs`，三端原图分别核验。`skin-assets.mjs` 将本目录的三张 PNG 分发到各端构建目录。内嵌展示复用同一组皮肤素材。

主题与皮肤分别保存为 `mobile-theme` 和 `mobile-skin`。主题支持 light、dark、system；兼容旧 auto。皮肤支持 original 和 catgirl。没有皮肤设置时默认用猫娘版；明确选择 original 时保留原版。已有明确明暗选择不变，未设置主题时跟随系统。外观不写入模型或转写配置，也不上传到学习库。

2026-12-07 使用 imagegen 基于对应原图局部编辑。完整提示词如下。

## 头像提示词

Edit this exact Bindai-chan avatar locally: add exactly a pair of small silver-blue cat ears on the top sides of her head, aligned with her tilted three-quarter head, pale pink inner ears, matching this pastel flat illustration. Keep the current square composition and everything else including the mouthless noseless face, two solid blue oval eyes, blush, silver-blue hair, pink star and blue ribbon on image right, and pale blue background. Do not add a mouth, eyebrows, eye highlights, tail, costume or text. Do not zoom or reposition her face. Both cat ears should fit inside the square. Output the complete edited square avatar as an optional catgirl skin, preserving the original look.

## 主立绘提示词

Edit target: the provided full-body transparent Bindai-chan illustration. Precise local edit only: add exactly one pair of proportionate silver-white cat ears on her head, with cold light-blue/lavender fur shading and softly blush-pink inner ears, matching the existing delicate anime painting and head tilt. Keep the original character identity, blue eyes, gentle facial expression, silver-blue long wavy hair, original image-right pink star hair clip and small blue ribbon, cream sweater, blue bow, notebook, navy skirt, opaque tights, white shoes, complete body pose and original composition unchanged. Do not add a tail or other costume changes. Preserve the original transparent background and soft edges; do not add a solid background or fake checkerboard. Keep both feet and both ear tips completely visible. Make the smallest possible localized change at the upper head; do not repaint the face or body. No text, watermark, new props, borders or layout changes. Output a complete transparent full-body portrait variant, keeping the original portrait aspect ratio.

## 横幅提示词

Edit the provided exact wide panoramic Bindai-chan library banner with a minimal local addition: add exactly a pair of small silver-white cat ears to the existing seated silver-haired girl's head on image right, matching the rear view and slightly left-facing profile. Show the backs of the ears with cool lavender-blue shadows, and only a tiny pink inner-ear hint if natural. Preserve the girl, pose, hair, star clip, clothing, lake, mountains, sunset, sky, flowers and all existing colors and framing. Do not add a face, tail, extra people, accessories, text or watermark. Do not recompose or zoom. Keep the original very wide 3:1 composition with both ear tips in-frame. This is an optional catgirl variant of the same banner; keep everything else as close to the original as possible.
