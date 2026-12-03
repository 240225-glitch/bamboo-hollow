# 竹影秘境 · Bamboo Hollow

一个可漫步的写实竹林场景：第一人称移动、与熊猫/猕猴互动、中英双语 UI、面向性能优化。

A walkable bamboo grove: first-person movement, panda & macaque interactions, bilingual UI, built with performance in mind.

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

## 导入你下载的 Sketchfab 模型 / Import models

模型受 Sketchfab 登录 + CC 授权限制，**没有直接打包进项目**，需要你自己下载一次：

| 槽位 | 模型 | 下载 |
|---|---|---|
| 熊猫 Panda | realistic panda (sitting) | https://sketchfab.com/3d-models/realistic-pandasitting-15a85ff13ce242318af466c9a1caadde |
| 猴子 Monkey | Medium Poly Monkey Animal | https://sketchfab.com/3d-models/medium-poly-monkey-animal-3d-model-free-ecce14d37e1648a49da3e7aede028889 |
| 竹子 Bamboo | CC0 Timber Bamboo | https://sketchfab.com/3d-models/cc0-timber-bamboo-phyllostachys-reticulata-30165f27b4164481baf475bc9b664518 |

步骤：

1. 打开链接 → **Download 3D Model**
2. 格式选 **glTF / GLB**（选 **GLB**，单文件最省事）
3. 解压后得到 `.glb`
4. 把 `.glb` **直接拖进网页窗口**

文件名含 `panda` / `monkey` / `bamboo` 会自动归类；也可以在右上角 **导入模型** 里逐个指定。

> `.zip` 不会被读取，请先解压。
> CC-BY 模型商用需要署名，详见文末 Credits。

---

## 操作 / Controls

| 键 | 功能 |
|---|---|
| `W A S D` / 方向键 | 移动 |
| 鼠标 | 环顾（点击画面锁定指针，`Esc` 暂停） |
| `Shift` | 奔跑 |
| `Space` | 跳跃 |
| `E` / 左键 | 与准星对准的动物互动 |
| `L` | 中 / EN 切换 |
| `Q` | 画质 低 / 中 / 高 |
| `P` | 性能面板（FPS / 三角面 / Draw Calls） |
| `R` | 回到起点 |
| `H` | 帮助 |

移动端：左下虚拟摇杆 + 右侧拖动视角 + 右下互动按钮。

---

## 性能设计 / Performance notes

- **竹林实例化**：几百丛竹子只用 3 个 InstancedMesh（3 种高度）+ 3 个叶片 InstancedMesh，整片竹林约 10 个 draw call。
- **低模几何**：竹杆 6 边、开放端面；叶片 alphaTest 而非透明排序。
- **阴影近场化**：只有动物和石头投影，阴影相机跟随玩家（±12~20m），竹子和草不投影。
- **自适应分辨率**：`Q` 可切 低/中/高；帧率连续低于 38 会自动降一档。
- **GPU 友好**：无后期处理，DPR 上限 1.6，雾裁剪远景，单方向光 + 半球光 + 1 个点光。
- **高面数保护**：导入的竹子若超过 50 万三角面，只放 1 株作为“主景竹”，不参与阴影，避免卡顿。
- **移动端**：自动隐藏部分 HUD，关闭指针锁定，使用触摸控制。

实测参考：核显 / 1080p / 中画质 ≈ 60fps；高画质约 20 万三角面、<40 draw calls。

---

## 文件结构 / Structure

```
bamboo-grove/
├─ index.html          UI / 双语文本挂点
├─ styles.css          HUD 样式
├─ serve.py            零依赖静态服务器
├─ start.bat           Windows 一键启动
├─ vendor/             three.js r169 + GLTFLoader（本地化，可离线）
└─ src/
   ├─ main.js          入口、循环、导入、互动、画质
   ├─ world.js         天空/地面/竹林/水塘/灯笼/粒子
   ├─ animals.js       熊猫/猴子低模 + 互动动画 + 模型替换
   ├─ controls.js      第一人称 / 触摸 / 碰撞
   ├─ ui.js            HUD、气泡、导入面板
   └─ i18n.js          中英词条
```

替换内置低模：导入模型后自动隐藏占位；在「导入模型」里点 **重置** 可恢复。

---

## 说明 / Notes

- 场景使用程序化贴图（Canvas 生成），没有额外图片资源，首次加载很快。
- 两个动物低模是**占位用的程序化模型**，不是最终美术；导入 GLB 后会 1:1 替换尺寸与落地高度。
- 互动为轻量状态机：熊猫吃东西 + 爱心；猴子翻跟头后跟随你 10 秒。
- 语言偏好、画质偏好会存进 `localStorage`。

---

## Credits / 授权

模型版权归原作者，本项目只做场景与交互整合：

- **realistic panda (sitting)** — Akiko.Tomiyoshi — CC BY 4.0 — Sketchfab
- **Medium Poly Monkey Animal 3d model free** — Sketchfab 免费模型（以原页面许可为准）
- **CC0 Timber Bamboo, Phyllostachys reticulata** — ffish.asia / floraZia — **CC0**
- 代码与程序化场景：本项目原创

商用前请分别核对每个 Sketchfab 页面的 License；CC-BY 需保留作者署名与链接。
