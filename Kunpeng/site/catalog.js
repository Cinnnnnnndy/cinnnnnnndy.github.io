/* =====================================================================
   鲲鹏计算领域启动页目录数据 —— 新增条目只改这个文件。

   大类 sections：左侧导航的分段标题
   分类 groups：id / section / title / icon（对应 index.html 中的 #i-cat-*）/ items
   卡片 item：
     no       编号
     key      true 表示核心重点（在所属分组置顶并进入左侧「核心重点」筛选）
     title    标题
     desc     一两句话讲清楚核心内容
     view     'ready' 可交互/报告 · 'doc' 文档/白皮书 · 'sketch' 规划占位
     date     最近更新 YYYY-MM-DD
     href     点卡片打开的相对路径
     links    快捷跳转 [{label, href}]
     tags     搜索关键词
     thumb    {type:'image', src:'...'} 1280×640 缩略图
   ===================================================================== */
window.KUNPENG_CATALOG = {
  updated: '2026-12-30',
  title: '鲲鹏计算 · 商业分析与工具体验',
  sections: [
    { id: 'strategy', title: '商业与生态研究' },
    { id: 'products', title: '关联产品工作台' }
  ],
  groups: [
    {
      id: 'business',
      section: 'strategy',
      title: '商业逻辑与行业洞察',
      icon: 'i-cat-chart',
      items: [
        {
          no: '01',
          key: true,
          view: 'doc',
          date: '2026-12-29',
          title: '鲲鹏商业逻辑全景拆解',
          desc: '以 10 张 Apple 极简矢量图解 + 2 张官网实拍 + 13 页同款汇报 PPTX 为核心，拆解鲲鹏收费货架与 920→950 跃迁、运营商集采实盘、伙伴利益相关者地图、五层工具价值屋、鲲鹏×昇腾融合与体验 Leader 战略。',
          href: 'kunpeng-business-logic/index.html',
          thumb: { type: 'image', src: 'site/thumbs/kunpeng-business-logic.jpg' },
          links: [
            { label: '阅读完整报告 →', href: 'kunpeng-business-logic/index.html' },
            { label: '下载汇报 PPTX ↓', href: 'kunpeng-business-logic/鲲鹏商业逻辑全景拆解_20261229.pptx' },
            { label: '汇报逐页讲稿', href: 'kunpeng-business-logic/鲲鹏商业逻辑全景拆解_汇报讲稿.md' },
            { label: '伙伴利益地图', href: 'kunpeng-business-logic/index.html#partner-logic' },
            { label: '工具演进与灵衢', href: 'kunpeng-business-logic/index.html#tools-ub-evolution' },
            { label: '体验 Leader 战略', href: 'kunpeng-business-logic/index.html#ux-leader-strategy' }
          ],
          tags: ['鲲鹏920', '鲲鹏950', 'TaiShan 950', '天池主板', 'BoostKit', 'DevKit', 'openUBMC', 'openEuler', 'openGauss', '多瑙套件', '昇腾', '灵衢', 'UnifiedBus', '运营商集采', '商业模式']
        }
      ]
    },
    {
      id: 'tooling',
      section: 'products',
      title: '开发工具与固件使能',
      icon: 'i-cat-window',
      items: [
        {
          no: '02',
          key: true,
          view: 'ready',
          date: '2026-12-20',
          title: 'Kunpeng DevKit AI TUI',
          desc: '面向鲲鹏迁移、开发、诊断与调优的原生 TUI 工程工作台设计规范与十幕可点击演示。',
          href: '../DevKit/',
          thumb: { type: 'image', src: '../thumbs/devkit.jpg' },
          links: [
            { label: '打开 DevKit 启动页 →', href: '../DevKit/' }
          ],
          tags: ['Kunpeng', 'DevKit', 'TUI', '迁移', '调优', '同辕开发']
        },
        {
          no: '03',
          key: true,
          view: 'ready',
          date: '2026-12-20',
          title: 'openUBMC CSR 拓扑编辑器',
          desc: 'openUBMC 板卡 CSR 图形化拓扑编辑器，支持硬件连接拖拽、事件/传感器配置与 3D 仿真工作台。',
          href: '../BMC/launch.html',
          thumb: { type: 'image', src: '../thumbs/bmc.jpg' },
          links: [
            { label: '打开 BMC 启动页 →', href: '../BMC/launch.html' },
            { label: 'Web 主应用', href: '../BMC/' },
            { label: 'Vue 拓扑视图', href: '../BMC/vue-topo/' }
          ],
          tags: ['openUBMC', 'BMC', 'CSR', '硬件使能', '拓扑编辑器', '软硬协同']
        }
      ]
    },
    {
      id: 'supernode',
      section: 'products',
      title: '超节点与灵衢拓扑',
      icon: 'i-cat-chip',
      items: [
        {
          no: '04',
          key: true,
          view: 'doc',
          date: '2026-12-30',
          title: '灵衢 UnifiedBus 参考手册',
          desc: '面向超节点交付工具链的灵衢（UB）19 节全景底稿：报文与协议栈分层、UB×昇腾×鲲鹏×超节点三层关系（含 TaiShan 950 鲲鹏通算超节点与 Atlas 900 A3 192×鲲鹏 920）、资源池化及 23 步交付旅程与工具链草案。',
          href: '../hpc-topology-viewer/ub-reference/',
          thumb: { type: 'image', src: 'site/thumbs/ub-reference.jpg' },
          links: [
            { label: '打开参考手册 →', href: '../hpc-topology-viewer/ub-reference/' },
            { label: '§01 报文与分层', href: '../hpc-topology-viewer/ub-reference/#s01' },
            { label: '§02 灵衢与鲲鹏超节点', href: '../hpc-topology-viewer/ub-reference/#s02' },
            { label: '§09 资源池化', href: '../hpc-topology-viewer/ub-reference/#s09' },
            { label: '§14 交付 23 步', href: '../hpc-topology-viewer/ub-reference/#s14' }
          ],
          tags: ['灵衢', 'UnifiedBus', 'UB', 'TaiShan 950', '鲲鹏950', '鲲鹏920', 'Atlas 900 A3', '超节点', 'SuperPoD', 'Jetty', 'URMA', '内存池化', '交付工具链']
        },
        {
          no: '05',
          key: true,
          view: 'ready',
          date: '2026-12-30',
          title: '硬件图元库（超节点 & 鲲鹏 L7→L1）',
          desc: '13 个超节点硬件图元按 L7→L1 逐级拆解：SuperPoD → 机柜 → 刀片 → 昇腾 950 NPU → die+HBM → 达芬奇 AI Core → tile，含鲲鹏 CPU、UB Switch、LPO 800G、擎天 NIC 的 3D 模型与 2D 图标，及铜缆 LQC / 光纤 UB / 长距 UBoE 连线样式探索。',
          href: '../hpc-topology-node/硬件图元库.dc.html',
          thumb: { type: 'image', src: 'site/thumbs/hw-primitives.jpg' },
          links: [
            { label: '打开硬件图元库 →', href: '../hpc-topology-node/硬件图元库.dc.html' },
            { label: 'GitHub 仓库', href: 'https://github.com/Cinnnnnnndy/hpc-topology-node', ext: true }
          ],
          tags: ['硬件图元库', '鲲鹏 CPU', '鲲鹏920', 'UB Switch', '擎天 NIC', 'LPO 800G', 'SuperPoD', '3D 模型', '2D 图标', 'LQC', 'UBoE', '灵衢']
        },
        {
          no: '06',
          key: false,
          view: 'doc',
          date: '2026-12-30',
          title: '昇腾超节点 3D 可视化报告',
          desc: '机柜（12 计算柜 + 4 总线柜）→ 计算节点（192 颗鲲鹏 920 CPU + 384 NPU 刀片 + L1 交换芯片）→ 灵衢 UB 各级互联 → 进程/线程映射的交互式 3D 视图报告，数据源自 HC2025、昇腾社区与 UB-Mesh 公开资料。',
          href: '../hpc-topology-viewer/research/昇腾超节点-3D可视化报告.html',
          thumb: { type: 'image', src: 'site/thumbs/ascend-superpod-3d.jpg' },
          links: [
            { label: '打开 3D 可视化报告 →', href: '../hpc-topology-viewer/research/昇腾超节点-3D可视化报告.html' }
          ],
          tags: ['灵衢', 'UnifiedBus', '鲲鹏920', '昇腾超节点', 'Atlas 900 A3', '3D 可视化', '计算节点', 'L1 交换', 'LQC']
        },
        {
          no: '07',
          key: false,
          view: 'doc',
          date: '2026-12-30',
          title: '超节点集群 · 八步',
          desc: '八步简图讲清一张卡如何长成 8,192 卡超节点集群以及换挡点所在：卡 · 节点 · 超节点（域内 UB 全互联）· 边界（UB vs 跨域 RDMA/UBoE）· 集群 · 盘古 4,000 卡配置 · 四类通信关系 · 八级读数。',
          href: '../hpc-topology-viewer/supernode-intro/',
          thumb: { type: 'image', src: 'site/thumbs/supernode-intro.jpg' },
          links: [
            { label: '打开八步讲解 →', href: '../hpc-topology-viewer/supernode-intro/' },
            { label: '换挡点在哪', href: '../hpc-topology-viewer/supernode-intro/?step=4' },
            { label: '盘古 4,000 卡配置', href: '../hpc-topology-viewer/supernode-intro/?step=6' }
          ],
          tags: ['超节点', 'SuperPoD', '灵衢', 'UB 全互联', 'UBoE', 'RDMA', '集群架构', '八步']
        },
        {
          no: '08',
          key: false,
          view: 'ready',
          date: '2026-12-20',
          title: 'HPC 超节点拓扑工作台',
          desc: '昇腾与灵衢（UnifiedBus）超节点 SuperPoD 2D/3D 联动可视化工作台、组合工作台与故障故事线。',
          href: '../hpc-topology-viewer/launch.html',
          thumb: { type: 'image', src: '../hpc-topology-viewer/patterns/shard-device-map/journey/cluster.webp' },
          links: [
            { label: '打开超节点启动页 →', href: '../hpc-topology-viewer/launch.html' },
            { label: '组合工作台', href: '../hpc-topology-viewer/combo-workbench/' },
            { label: '主工作台', href: '../hpc-topology-viewer/' }
          ],
          tags: ['超节点', 'SuperPoD', '灵衢', 'UnifiedBus', '昇腾', '3D 拓扑', 'HPC']
        }
      ]
    }
  ]
};
