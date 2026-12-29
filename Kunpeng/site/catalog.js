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
  updated: '2026-12-29',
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
          date: '2026-12-28',
          title: '鲲鹏商业逻辑全景拆解',
          desc: '基于鲲鹏社区、华为企业官网、2025–2026 三大运营商集采与伙伴财报，拆解鲲鹏的收费货架与销量爆款、openUBMC / DevKit / BoostKit 等工具链如何帮硬件变现，以及与昇腾智算在 Host CPU、灵衢（UB）超节点、Agent / RAG / KV Cache 的四层深度融合。',
          href: 'kunpeng-business-logic/index.html',
          thumb: { type: 'image', src: 'site/thumbs/kunpeng-business-logic.jpg' },
          links: [
            { label: '阅读完整报告 →', href: 'kunpeng-business-logic/index.html' },
            { label: '商业全景飞轮', href: 'kunpeng-business-logic/index.html#scope-map' },
            { label: '卖什么与实盘', href: 'kunpeng-business-logic/index.html#sales-revenue' },
            { label: '伙伴利益地图', href: 'kunpeng-business-logic/index.html#partner-logic' },
            { label: '工具怎么帮卖钱', href: 'kunpeng-business-logic/index.html#software-leverage' },
            { label: '鲲鹏×昇腾智算', href: 'kunpeng-business-logic/index.html#kunpeng-ascend-synergy' }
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
