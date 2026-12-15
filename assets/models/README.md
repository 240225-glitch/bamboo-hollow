# Model kit · 地下室 / 天空扩展

下载日期：2026-12-08。所有已下载资源均允许商用；需要署名的已列在下方。

## 已下载（本地）

| 本地目录 | 来源 | 许可 | 三角面 | 用途 |
|---|---|---|---|---|
| `tea_set_01/` | [Poly Haven · tea set 01](https://polyhaven.com/a/tea_set_01) | **CC0** | ~40k | 茶室茶具（盖碗、公道、茶杯） |
| `chinese_tea_table/` | [Poly Haven · chinese tea table](https://polyhaven.com/a/chinese_tea_table) | **CC0** | ~2.5k | 茶室矮桌 |
| `ceramic_pot/` | [Poly Haven · ceramic pot](https://polyhaven.com/a/ceramic_pot) | **CC0** | ~3.6k | 茶窖陶坛、存茶罐 |
| `wooden_lantern_01/` | [Poly Haven · wooden lantern 01](https://polyhaven.com/a/wooden_lantern_01) | **CC0** | ~8.3k | 檐下/地窖挂灯 |
| `rock_face_01/` | [Poly Haven · rock face 01](https://polyhaven.com/a/rock_face_01) | **CC0** | ~20k | 地下室石壁、井壁 |
| `sky-lantern/sky-lantern.glb` | [Grab3D · Sky Lantern](https://grab3d.com/models/props/sky-lantern) | **CC0** | 9.3k | 孔明灯/天灯（2K PBR，可漂浮） |

> Poly Haven 模型为 glTF（`.gltf` + `.bin` + `textures/`），直接用 `GLTFLoader` 加载。贴图已压到 512 px。

## 人类 NPC（2026-12-10 下载）

| 本地文件 | 来源 | 许可 | 三角面 / 动画 | 用途 |
|---|---|---|---|---|
| `npc/woman-dress.glb` | [Poly Pizza · Woman in Dress](https://poly.pizza/m/zMyPlQXBzq)（Quaternius） | **CC0** | 1,866 / 11 clips | 茶博士，凌云阁茶席 |
| `npc/adventurer.glb` | [Poly Pizza · Adventurer](https://poly.pizza/m/5EGWBMpuXq)（Quaternius） | **CC0** | 10,278 / 24 clips | 守星人，茶窖天井 |

两个模型都带完整人形骨架；运行时只播放 Idle / 打招呼动作，材质做了角色化调色，并移除了导出时携带的小 `Icosphere` 辅助球。详细修改见 `assets/models/npc/README.md`。

## 已有资源（不要重复下载）

`assets/models/` 里已经有：
- `panda.glb` / `monkey.glb` / `bamboo.glb` — 动物与主景竹（见根目录 `CREDITS.md`）
- `fish-real/koi-mint.glb` — 写实锦鲤（CC0，Mint）
- `furniture/` — 床/柜/椅/桌/书架（CC0，Poly Haven，Meshopt 压缩）
- `npc/` — 茶博士 / 守星人（CC0，Quaternius / Poly Pizza）

## 推荐但需要登录/确认授权

| 模型 | 来源 | 许可 | 备注 |
|---|---|---|---|
| 藻井 · 隆福寺万善正觉殿 | [Sketchfab](https://sketchfab.com/3d-models/caisson-ceiling-of-longfu-temple-fd2209ecdc2f4874b281a2673ac6f05c) | 页面未标注 | 99.9 万面，过重；建议仅作参考，程序化重建 |
| 斗拱（带拆装动画） | [Sketchfab](https://sketchfab.com/3d-models/dougong-with-animation-56379b6e72564875b84a89f8857c7b35) | **CC BY-NC-SA 4.0** | **仅限非商用**；商用项目不要用 |
| 浑仪 Armillary sphere | [Sketchfab · KRei](https://sketchfab.com/3d-models/armillary-sphere-534e240ac6b0412cb526dd2b14bf8909) | **CC BY 4.0** | 1.98 万面，适合观星台；需署名 |
| 石井 Stone well | [Sketchfab](https://sketchfab.com/3d-models/well-lahiru-a-347491d5e0ba493e85c0ff826847cb17) | **CC BY 4.0** | 2.06 万面；已有程序化古井，可选 |
| 纸鸢 Kite | [Sketchfab · PHAC](https://sketchfab.com/3d-models/kite-881a6736d0eb4f53b38d75c5b03dc7fe) | **CC BY 4.0** | 需确认具体版本 |
| 莫高窟 | [Sketchfab](https://sketchfab.com/3d-models/cc0mogao-caves-f4f3e524da5c440bb9c228de724192bc) | **Free Standard**（不是 CC0） | 标题写 CC0，实际许可是 Free Standard；220 万面 |
| 中国古代井室墙模块 | [SummerEngine](https://summerengine.com/asset-store/mangmang-cliff-wall-module-bf6a8b99) | Free（需登录） | 文本/贴图风格偏手绘，可选 |

## 天空贴图（已下载）

| 文件 | 来源 | 许可 | 用途 |
|---|---|---|---|
| `assets/textures/star/suzhou.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Suzhou_star_cartography.jpg) | **Public Domain** | 苏州石刻天文图；藻井中心/星图卷轴 |
| `assets/textures/star/dunhuang.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Dunhuang_star_map.jpg) | **Public Domain** | 敦煌星图；天文图鉴 |
| `assets/textures/sky/moon.jpg` | [Solar System Scope](https://www.solarsystemscope.com/textures/) | **CC BY 4.0** | 月亮贴图；使用时署名 Solar System Scope |

## 建议

1. **茶窖**：`ceramic_pot` + `wooden_lantern_01` + 现有 `furniture/bookshelf.glb` + 程序化木架/石阶，成本最低。
2. **石室金匮**：`rock_face_01` 做墙，现有书架 + 竹简 + 敦煌/苏州星图做卷轴。
3. **藻井**：不要用 99.9 万面的扫描；用程序化八边形/圆形斗拱 + `suzhou.jpg` 做中心星图。
4. **观星台**：浑仪可用 CC-BY 模型，也可以程序化三道铜环（更轻、风格统一）。
5. **孔明灯**：`sky-lantern.glb` 直接克隆 20–40 个，配发光材质和上升动画。
