# 竹影秘境 · Bamboo Hollow

一个可漫步的写实竹林场景：第一人称移动、与熊猫/猕猴互动、中英双语 UI、面向性能优化。

A walkable bamboo grove: first-person movement, panda & macaque interactions, bilingual UI, built with performance in mind.

**本轮完善 / Recent pass**

- 凌云阁建筑体量精修：前中庭与后二层之间补上两侧障子廊墙和顶部收边，两个屋顶不再露出天空缝；后墙/侧墙补窗、木格栅，底层换成石地面、加梁和后方木格栅储物墙；中庭左侧补窗，二层补后窗、侧窗和干净的天花板，解决二层顶部的白色漏光条。
- 建筑外观针对性加强：竹隐居补了封檐板、山墙博风板、入口两侧障子窗、檐下梁、石阶和阳台底梁；凌云阁补了二层木格栅、侧向门窗、封檐板/椽头、楼梯深色踏步与梯梁、底层侧栏杆和楼板收边。屋顶的深色瓦扫描提亮到可读的灰瓦层次。
- 室内同步加强：竹隐居和凌云阁的榻榻米铺满主要活动区，入口加石玄关；室内环境光从室外 IBL 切换为暖色半球补光，解决白墙/木地板被天空反射洗成白斑的问题；障子增加室内侧格子，吊灯改平滑灯罩，矮桌/坐垫改成深木、朱红和金色收边。
- 凌云阁中庭重新设计：下层楼梯从地面进入中庭，上层楼梯改为沿左墙的单跑楼梯，直达二层回廊；中庭铺满木地板，不再是一个贯穿的楼梯井。二层补上完整木顶棚、梁架，并布置榻榻米、矮桌、壁龛和纸窗；回廊新开内廊栏杆，可以俯瞰中庭。
- 保留一栋两层木屋「竹隐居」（右侧较小的听风阁已移除），把室内楼梯加长为 15 级、降低每级高差，并补上楼梯护栏碰撞、楼梯井吊灯和上层卧具/窗/纸灯；上下楼都实际走通。凌云阁侧梯补了梯梁、入口踏面和扶手碰撞；二层顶棚加了碰撞，跳跃时相机不会穿进屋顶。
- 室内补充木墙裙、墙柱、地毯、坐垫、柜子、挂轴、纸灯、盆栽、书架、被褥和楼梯下储物柜；竹隐居与凌云阁的室内不再是大片白墙。障子门窗补了室内侧格子，暖帘改成带织纹和家纹的布面；二层吊灯抬高到视线以上，夜里室内尘点/星空感已移除。
- 池塘重做石岸、睡莲、鸢尾和蜻蜓，加入 8 条写实锦鲤扫描模型与代码摆尾/游动/聚拢动画；地面为水池真正挖洞，37cm 池盆让鱼身位于水下，水面透明度、焦散和黄昏反光重新调过，不再是一块平绿盘或白镜。
- 内置熊猫、猕猴；主景竹扫描模型可按需导入；支持导入自己的 GLB，模型和进度会自动保存。
- **彩蛋：打年兽**。切到「夜晚」，到石径中央的红鼓前按 `E` 击鼓，年兽会踏出竹林；用岁火铳（左键 / `E` / 触屏按钮）击退它；枪模已放大前推，补上手套、袖口、缠皮革和红绳，并带抬枪与后坐动画。年兽模型减到约 3.2 万面，靠近红鼓时预载。
- 新增晨光 / 白昼 / 黄昏 / 夜晚四档光景、拍照模式（隐藏 HUD，保存 PNG）、触屏奔跑按钮和小地图实际竹林分布。
- 移动端：修复双指抢镜头、浏览器滚动取消摇杆、横屏开场裁切和地图裁切；加入安全区、44px 触控按钮、暂停按钮、触屏操作说明和移动端简化 HUD。
- 性能：夜晚不再重建阴影着色器（切换光景没有明显卡顿），年兽/枪模在预载时编译，画质档位加入渲染比例（低 0.8 / 中 0.9 / 高 1.0），HUD 统计恢复真实绘制调用。
- 环境：夜空云层改为平滑噪声并在夜间隐藏；夜间草地不再泛白；池边芦苇缩小、移除不可达的池中踏石；锦鲤下沉到水下；大石加入碰撞；鼓槌挂到鼓架；地图标签自动避让并显示完整屋名。
- 年兽不再只有头：补了布身、四条腿、前爪、尾、肩部和接地阴影，保持低模和低开销。

---

## 快速开始 / Quick start

**Windows**

1. 双击 `start.bat`
2. 浏览器自动打开 `http://localhost:8080/`
3. 点击「进入竹林 / Enter the Grove」

> `start.bat` 会自动寻找 `py` / `python` / Maya 自带 `mayapy`。  
> 也可以手动启动任意静态服务器：
> `py -m http.server 8080`

**不能用 `file://` 直接打开 `index.html`**（ES Module 需要 HTTP）。

---

## 内置模型与自定义导入 / Models

项目内置熊猫和猕猴，首次打开自动加载；主景竹扫描模型体积较大，保留为可手动导入的额外模型（在「导入模型」里点竹子的「重置」即可载入内置版本）：

| 槽位 | 模型 | 作者 / 许可 | 本地文件 |
|---|---|---|---|
| 熊猫 Panda | realistic panda (sitting) | Akiko.Tomiyoshi · CC BY 4.0 | `assets/models/panda.glb` |
| 猴子 Monkey | Medium Poly Monkey Animal | iRahulRajput · CC BY | `assets/models/monkey.glb` |
| 竹子 Bamboo（可选导入） | CC0 Timber Bamboo, Phyllostachys reticulata | ffish.asia / floraZia · CC0 | `assets/models/bamboo.glb` |
| 年兽 Nian（彩蛋） | Day#28: Nian the beast | JuanG3D · CC BY | `assets/models/nian.glb` |
| 岁火铳 | Classic Weapons Pack | Stein Games · CC0 | `assets/models/nian_gun.glb` |
| 锦鲤 | Koi Fish（写实扫描） | Mint · CC0 | `assets/models/fish-real/koi-mint.glb` |

原始链接：

- https://sketchfab.com/3d-models/realistic-pandasitting-15a85ff13ce242318af466c9a1caadde
- https://sketchfab.com/3d-models/medium-poly-monkey-animal-3d-model-free-ecce14d37e1648a49da3e7aede028889
- https://sketchfab.com/3d-models/cc0-timber-bamboo-phyllostachys-reticulata-30165f27b4164481baf475bc9b664518

也可以用自己的模型替换：

- 把 `.glb` 直接拖进网页窗口，文件名含 `panda` / `monkey` / `bamboo` 会自动归类；
- 或在右上角「导入模型」里逐个指定；
- 导入的 GLB 会存进本机 IndexedDB，下次打开自动恢复（换设备不会同步）；
- 点「重置」会删除自定义模型并恢复默认内置模型。

> `.zip` 不会被读取，请先解压。CC-BY 模型商用需要保留署名，详见 `CREDITS.md`。
> 内置竹子来自约 197 万三角面的原始扫描模型，已减面到约 8.3 万三角面并只作为主景竹使用。

---

## 操作 / Controls

| 键 | 功能 |
|---|---|
| `W A S D` / 方向键 | 移动 |
| 鼠标 | 环顾（点击画面锁定指针，`Esc` 暂停） |
| `Shift` | 奔跑 |
| `Space` | 跳跃 |
| `E` / 左键 | 与准星对准的动物互动；年兽战斗中开火 |
| `L` | 中 / EN 切换 |
| `Q` | 画质 低 / 中 / 高 |
| `T` | 光景：晨光 / 白昼 / 黄昏 / 夜晚 |
| `F` | 拍照模式（隐藏界面；`Enter` 保存 PNG） |
| `P` | 性能面板（FPS / 三角面 / Draw Calls） |
| `M` | 地图 |
| `C` | 图鉴 |
| `R` | 回到起点 |
| `H` | 帮助 |

移动端：左下虚拟摇杆 + 右侧拖动视角 + 右下互动按钮 + 奔跑切换按钮。拍照模式下点画面也可以保存照片。

---

## 性能设计 / Performance notes

- **竹林实例化**：几百丛竹子只用 3 个 InstancedMesh（3 种高度）+ 3 个叶片 InstancedMesh，整片竹林约 10 个 draw call。
- **低模几何**：竹杆 6 边、开放端面；叶片 alphaTest 而非透明排序。
- **阴影近场化**：只有动物和石头投影，阴影相机跟随玩家（±12~20m），竹子和草不投影。
- **自适应分辨率**：`Q` 可切 低/中/高；帧率连续低于 38 会自动降一档。
- **后期轻量化**：只保留轻量的色调分级；GTAO 和全屏 Bloom 已移除，高画质也以帧率优先。
- **默认中画质**：首次进入不自动降档；`Q` 可手动切到高画质。
- **静态合并**：房屋和室内陈设按材质合并；阴影每 0.2 秒刷新；最多 3 个场景点光源进入着色器（第一人称枪模另有 1 个短距离补光）。
- **年兽彩蛋**：模型按需预载、减面到约 3.2 万；Boss 血条不使用 backdrop-filter；击败特效只播放声音，避免一次粒子爆发造成掉帧。
- **高面数保护**：导入的竹子若超过 50 万三角面，只放 1 株作为“主景竹”，不参与阴影，避免卡顿；内置竹子为约 8.3 万三角面。
- **移动端**：自动隐藏部分 HUD，关闭指针锁定，使用触摸控制，并提供独立的奔跑开关。

实测参考：1280×720 高画质、池塘视角、8 条写实锦鲤 ≈ 60fps，约 33 万三角面、140–190 draw calls（含阴影与后期，视角相关）；竹林本体仍约 10 draw calls。

---

## 文件结构 / Structure

```
bamboo-grove/
├─ index.html          UI / 双语文本挂点
├─ styles.css          HUD 样式
├─ serve.py            零依赖静态服务器
├─ start.bat           Windows 一键启动
├─ assets/
│  ├─ models/          内置 panda / monkey / bamboo GLB
│  ├─ textures/        ambientCG PBR 贴图
│  └─ hdri/            环境光 HDRI
├─ vendor/             three.js r169 + GLTFLoader（本地化，可离线）
└─ src/
   ├─ main.js          入口、循环、导入、互动、画质、光景、拍照
   ├─ world.js         天空/地面/竹林/水塘/灯笼/粒子/光景预设
   ├─ sky.js           程序化天空穹顶 + 星空
   ├─ animals.js       动物占位低模、模型替换、互动动画
   ├─ houses.js        木屋 / 凌云阁 / 庭园小物件
   ├─ controls.js      第一人称 / 触摸 / 碰撞
   ├─ interact.js      准星互动与标记
   ├─ quest.js         竹简、图鉴、谜题
   ├─ map.js           小地图 / 大地图
   ├─ nian.js          年兽彩蛋、岁火铳、Boss 状态机
   ├─ store.js         进度（localStorage）与模型（IndexedDB）持久化
   ├─ ui.js            HUD、气泡、导入面板
   └─ i18n.js          中英词条
```

在「导入模型」里点 **重置** 会删除自定义模型并恢复内置模型。

---

## 进度与持久化 / Persistence

- 竹简、图鉴、竹笋数量、谜题完成状态、光景偏好都会自动保存；
- 刷新或下次打开会继续上次进度，图鉴面板底部可查看「图鉴 n / 9 · 竹简 n / 3」；
- 图鉴面板里的 **重置进度** 会同时清空进度和本机导入的模型，并重新载入页面。

---

## 彩蛋：打年兽 / Nian easter egg

1. 按 `T` 切到「夜晚」。
2. 到石径中央的红鼓前，按 `E` 击鼓。
3. 年兽从竹林踏出；用岁火铳射击（左键 / `E` / 触屏「开火」），命中头部伤害更高。
4. 躲开冲撞和踏地；击败后解锁图鉴「年兽 · 岁火」，会放鞭炮庆祝。

年兽和岁火铳按需加载，不影响普通漫游；模型来源与许可见 `CREDITS.md`（JuanG3D / CC BY；Stein Games / CC0）。

## 空间动线 / Layout

- **凌云阁**：地面大台阶 → 中层居室（匾额「凌云阁」、暖帘、木地板、茶席、柜架、纸窗）→ 沿左墙的单跑楼梯 → 二层回廊。中层是可以停留的正房，不再被上层楼梯贯穿成楼梯井。
- **竹隐居**：两层木屋与凌云阁保持独立；室内楼梯连接一层和二层，楼梯口有木框开口和护栏，二层阳台从室内进入。两层都有木墙裙、地毯、柜子、纸灯、盆栽、卧具和楼梯下储物柜。
- **竹林**：中央小径连接石灯、古井、石凳、锦鲤池和鞭炮架；石径中央的年兽鼓是彩蛋入口。

## 说明 / Notes

- 场景主体使用程序化几何与 Canvas 贴图；地面、木材、瓦片、竹子等 PBR 贴图来自 ambientCG（CC0）。
- 动物与主景竹使用内置 GLB，导入自定义模型后会等比适配高度并落地。
- 互动为轻量状态机：熊猫吃东西 + 爱心；猴子翻跟头后跟随你 10 秒。
- 语言偏好、画质偏好、光景偏好、竹简/图鉴进度会存进 `localStorage`；导入的模型存进 IndexedDB。
- 拍照模式保存的是 WebGL 画面，不含 HUD 和对话气泡。
- 年兽彩蛋：夜晚在石径中央的红鼓处击鼓；年兽模型和岁火铳按需加载，不增加普通漫游的开销。

---

## Credits / 授权

完整清单见 [`CREDITS.md`](CREDITS.md)。最重要的：

- **realistic panda (sitting)** — Akiko.Tomiyoshi — CC BY 4.0 — Sketchfab（已转换为 metallic-roughness 并匹配场景材质）
- **Medium Poly Monkey Animal** — iRahulRajput — CC BY — Sketchfab
- **CC0 Timber Bamboo, Phyllostachys reticulata** — ffish.asia / floraZia — CC0（已减面至约 8.3 万三角面）
- **Day#28: Nian the beast** — JuanG3D — CC BY — Sketchfab（已减面至约 3.2 万三角面）
- **Classic Weapons Pack** — Stein Games — CC0（岁火铳使用 rifle_03 模型）
- **Koi Fish** — Mint — CC0（写实锦鲤扫描，代码加游动摆尾）
- **ambientCG** 贴图 — CC0
- 代码与程序化场景：本项目原创

商用前请分别核对每个 Sketchfab 页面的 License；CC-BY 需保留作者署名与链接。
