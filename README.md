# TerryPet

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE)

本项目采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)：对 Anthropic 以外的个人和机构保留 MIT 式自由使用、修改、分发与商用授权；排除 Anthropic 及其关联方使用本作品。

## Windows 桌面宠物

在 PowerShell 7 运行 `./start-desktop.ps1`。首次构建需要 Node.js、项目 npm 依赖、Rust MSVC 工具链和 WebView2。宠物会自己散步、休息和玩毛线球，独处久了会主动来找鼠标。光标变成抓手时，按住左键可拎起宠物，松手后它会在落地处附近自由活动。右键宠物可更换造型、配饰和性格。任务栏通知区域中的 TerryPet 图标提供暂停、隐藏和退出操作。

桌面宠物、毛线球和圆形玩具默认共用一个透明 WebView。需要对比旧版多窗口模式时，在启动前设置 `$env:TERRYPET_SINGLE_WEBVIEW = '0'`。

## 网页预览与球场

双击根目录的 [index.html](index.html) 即可离线检查。游乐场和动作工坊共用左上角的宠物选择器。点击当前宠物头像可以切换暹罗猫、英短蓝猫、美短银虎斑、布偶猫、田园橘白、奶牛猫、金黄虎斑、狸花猫和小黄鸭。切换猫咪时保留动作进度，切换物种时保留位置和朝向。打开设置中的「显示骨骼」后，绿色标记表示脚掌接近地面，橙色表示脚掌抬起。

选择小黄鸭后，底栏可以直接试「大步奔跑」和「飞行」。自由跟随会根据速度在走路、小跑和大步奔跑间过渡。玩网球时，小鸭会追赶远球，距离和朝向合适时拍翅飞向落点，近处则低头啄球。按住球时不会击球。动作工坊会对应切换猫的「猛扑」和鸭的「飞行」。

**日常修改放在 `src/`。** 根目录的 HTML 由构建脚本生成，包含页面、样式和全部代码，随源码一起交付。直接编辑它的内容会在下一次构建时被覆盖。

## 构建和检查

使用 Node.js 22 或更高版本。以下命令在项目根目录的 PowerShell 7 中执行。

```powershell
npm.ps1 ci --ignore-scripts
node scripts/build.mjs
node --test tests/runtime.test.js
node tests/browser.mjs
node tests/desktop-overlay.mjs
```

- 开发时可运行 `node --watch-path=src scripts/build.mjs`，保存后刷新根目录的 HTML。也可通过本地静态服务器加载 `src/app/index.html` 直接调试 ES 模块。
- `node scripts/build.mjs --check` 检查交付页与当前源码是否一致，不会覆盖文件。
- 运行时测试不依赖浏览器。浏览器测试先检查交付页，再离线启动已安装的 Chrome。使用 Edge 时，先设置 `$env:BROWSER_CHANNEL = 'msedge'`。
- 需要对比改动前后的猫咪画面时，将可信的旧版交付页另存为 `work/baseline.html`，再运行 `node tests/compare.mjs work/baseline.html`。脚本在同一浏览器的固定软件光栅化路径下比较每个动作、方向和采样帧的 RGBA。此检查覆盖单角色绘制，交互与性能另测。

## 源码分工

| 目录 | 职责 |
| --- | --- |
| [src/engine](src/engine) | 模型坐标与相机、骨骼层级、柔性 IK、关键帧、动作过渡、步态、落脚和转向 |
| [src/engine/render](src/engine/render) | 解析球体与椭球光栅化、深度缓冲、边缘平滑、光照、描边与骨骼调试绘制 |
| [src/animals/cat](src/animals/cat) | 猫的姿态、身体约束、20 套动作、表面构造、着色、行为和次级动作 |
| [src/animals/duckling](src/animals/duckling) | 小黄鸭的骨骼、16 套动作、外观、三种步态、飞行拦球和近距离啄球 |
| [src/toys](src/toys) | 网球运动、拖放、碰撞与绘制 |
| [src/playground](src/playground) | 角色切换、输入坐标、模拟时钟、玩具和前后遮挡 |
| [src/app](src/app) | 浏览器事件、控件、动作工坊和页面模板 |

引擎不导入具体角色、玩具或页面。角色定义可以共享，每次调用 `createPlayer(animal)` 都获得独立的动作时钟、过渡和脚掌锚点。宿主传入秒为单位的时间步长，输入事件时间戳用毫秒。预览角度在界面显示为度，传给引擎前转成弧度。场景通过 `advance(dt)` 推进，重复绘制同一个姿态不会推进模拟。

## 新增一个角色

参考 [小鸭定义](src/animals/duckling/index.js) 和 [小鸭绘制](src/animals/duckling/skin.js)。最小接入流程如下。

1. 在 `src/animals/<id>/` 定义静止姿态。用 `createPose` 声明数值通道与需要按最短弧插值的角度。动作函数接收归一化进度，返回独立的完整姿态。
2. 在 `skeleton.bones` 里按父节点在前的顺序声明关节。根节点 `root` 由引擎提供。子节点继承父坐标系，固定偏移 `offset` 与 `channel` 的局部平移相加。`limits` 约束局部旋转。用 `contact` 标记落脚目标，左右脚相邻排列。特殊骨骼可以用 `constrain` 求解后通过 `point` 和 `frame` 提供投影坐标和方向。
3. 用 `defineAnimal` 绑定骨架、姿态、动作表与外观。动作声明时长、帧数、循环方式、采样函数和可选的后继动作。外观通过 `skin.build` 创建几何体，通过 `skin.material` 定义部件着色及折线规则。
4. 参考 [小鸭行为](src/animals/duckling/behavior.js) 提供实时控制器。在 [角色目录](src/animals/catalog.js) 注册行为工厂、点击动作、提示和底栏动作。可用 `intercept` 标记该角色拦球时的动作，方便工坊跨物种切换。工坊读取角色自己的动作表，游乐场读取对应的交互配置。
5. 同类猫咪可在 [花纹文件](src/animals/cat/coats.js) 中设置头、躯干、四肢、尾巴的局部着色和体型参数，再加入 [猫咪列表](src/animals/cat/index.js)。同一行为工厂的角色沿用正在运行的播放器，须使用相同的骨架和动作表。新增角色后同步更新测试覆盖数量与缩略图检查。

新宠物默认接入项目已有的通用交互，包括观察、抚摸反馈、抓取与落地、睡眠与唤醒、玩球和同伴互动。按物种调整动作和叫声，复用叫声气泡、睡眠 Zzz 等反馈。在桌宠、游乐场和球场检查各自支持的通用交互。系统输入、媒体和桌面取景属于桌宠专用功能。

## 本地动态参考

项目根目录的 `动态参考/` 由 Git 忽略，构建不读取其中的文件。小黄鸭的起跳、踏步转圈、高抬腿和摇摆舞参考了本地视频中的重心变化与节奏，全部由运行时计算姿态。
