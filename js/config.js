// Fox Lander 遊戲核心設定檔 (v2.0.0)
window.GAME_CONFIG = {
  SAVE_KEY: 'foxylinders_save_v3',
  DAYS_PER_YEAR: 120,
  DAYS_PER_SEASON: 30, // 一年 120 天，分四季（每季 30 天 = 1 個月）
  DAYS_PER_MONTH: 30,
  INITIAL_SUPPLY_CAP: 160,
  SECONDS_PER_DAY: 60, // 1x 速度下 60 秒（1 分鐘）為一天，搭配 x2/x4/x8/x16 倍速

  SEASONS: [
    {
      id: 'spring',
      name: '🌸 春天',
      pillBg: '#e5f3df',
      pillColor: '#366832',
      sky: 0xa8e0f5,
      fog: 0xbde8f5,
      sunColor: 0xfff4d6,
      sunIntensity: 1.18,
      hemiSky: 0xdff6ff,
      hemiGround: 0x7ba865,
      grass: 0x76b859,
      grassAlt: 0x67a84d,
      cliff: 0x8f8a7f,
      sand: 0xf1da9b,
      water: 0x45b8cc,
      foliage: [0x6bb859, 0x83c965, 0xf2a7be],
      farmMultiplier: 1.0,
      coldPenalty: 0
    },
    {
      id: 'summer',
      name: '☀️ 夏天',
      pillBg: '#fff1cc',
      pillColor: '#9c5a0d',
      sky: 0x7fd4f7,
      fog: 0x9ce0f7,
      sunColor: 0xfff0be,
      sunIntensity: 1.32,
      hemiSky: 0xcbeeff,
      hemiGround: 0x6a9d4e,
      grass: 0x5ca844,
      grassAlt: 0x4f973a,
      cliff: 0x8a8275,
      sand: 0xf6df96,
      water: 0x2fb0c9,
      foliage: [0x4c9e41, 0x5fb34d, 0x3f8a39],
      farmMultiplier: 1.35,
      coldPenalty: 0
    },
    {
      id: 'autumn',
      name: '🍁 秋天',
      pillBg: '#fde4cf',
      pillColor: '#a84514',
      sky: 0xf4cfb0,
      fog: 0xf5d9be,
      sunColor: 0xffd29d,
      sunIntensity: 1.15,
      hemiSky: 0xffe4c4,
      hemiGround: 0x9e7144,
      grass: 0xb89f4c,
      grassAlt: 0xa68d3f,
      cliff: 0x877b6f,
      sand: 0xe6c989,
      water: 0x479eb0,
      foliage: [0xe07834, 0xd44f2c, 0xebb134],
      farmMultiplier: 1.1,
      coldPenalty: 0.2
    },
    {
      id: 'winter',
      name: '❄️ 冬天',
      pillBg: '#dff0fa',
      pillColor: '#25608a',
      sky: 0xc6dff0,
      fog: 0xd9ebf7,
      sunColor: 0xeaf4ff,
      sunIntensity: 0.95,
      hemiSky: 0xeef7ff,
      hemiGround: 0xa5bac9,
      grass: 0xeaf3f7,
      grassAlt: 0xd9e7ef,
      cliff: 0x7e8a94,
      sand: 0xdce4e8,
      water: 0x3b86a3,
      foliage: [0xcde0e8, 0xe8f3f7, 0x6d9387],
      farmMultiplier: 0.0,
      coldPenalty: 1.0
    }
  ],

  DIFFICULTIES: {
    easy: {
      label: '簡單',
      startResources: { food: 50, flour: 4, wood: 50, stone: 24, iron: 6, copper: 6, clay: 16 },
      winterHungerMult: 1.1
    },
    normal: {
      label: '普通',
      startResources: { food: 42, flour: 0, wood: 42, stone: 16, iron: 2, copper: 2, clay: 12 },
      winterHungerMult: 1.35
    },
    hard: {
      label: '困難',
      startResources: { food: 30, flour: 0, wood: 30, stone: 10, iron: 0, copper: 0, clay: 8 },
      winterHungerMult: 1.6
    }
  },

  ISLAND_SIZES: {
    small: { label: '小島', grid: 38, radius: 15.9 },
    medium: { label: '中島', grid: 45, radius: 19.4 },
    large: { label: '大島', grid: 52, radius: 22.5 }
  },

  // 隨機與多樣地圖形狀設定
  ISLAND_SHAPES: {
    random: { id: 'random', label: '🎲 隨機形狀', desc: '每局隨機生成不同島嶼輪廓' },
    round: { id: 'round', label: '🏝️ 經典圓島', desc: '圓潤有機的單一孤島' },
    crescent: { id: 'crescent', label: '🌙 月牙海灣', desc: '彎月形環抱內灣的海岸地形' },
    twin: { id: 'twin', label: '⛰️ 雙子連島', desc: '兩座主島由沙洲地峽相連' },
    archipelago: { id: 'archipelago', label: '🗺️ 群島星羅', desc: '主島周圍環繞多座衛星小島' },
    fjord: { id: 'fjord', label: '🌊 峽灣長島', desc: '狹長帶深凹海灣的探索島嶼' },
    star: { id: 'star', label: '⭐ 海星岬角', desc: '多條半島向外延伸的星形海岸' },
    versus_twin: { id: 'versus_twin', label: '🏝️ 雙島對決', desc: 'P1 西島與 P2 東島隔海對望，各自獨立發展競賽' }
  },

  // 目標模式：30 天、60 天、120 天
  GOAL_LEVELS: [
    {
      id: 0,
      name: '微風試煉島',
      targetDays: 30,
      difficulty: 'easy',
      size: 'small'
    },
    {
      id: 1,
      name: '四季拓荒島',
      targetDays: 60,
      difficulty: 'normal',
      size: 'medium'
    },
    {
      id: 2,
      name: '全年孤島王國',
      targetDays: 120,
      difficulty: 'hard',
      size: 'large'
    }
  ],

  // 雙人模式設定
  TWO_PLAYER_MODES: {
    coop: {
      id: 'coop',
      name: '🤝 雙人合作拓荒',
      desc: 'P1 橘狐隊與 P2 藍狐隊共享島嶼與物資，共同分工建造、架橋與抵禦寒冬！'
    },
    versus: {
      id: 'versus',
      name: '⚔️ 雙人領地競賽',
      desc: 'P1 橘狐隊與 P2 藍狐隊各自獨佔一座獨立孤島、互不干擾，30 天後比拚誰的聚落分數更高！',
      targetDays: 30
    }
  },

  // 採集範圍可調半徑選項（縮小後更聚焦策略佈局）
  GATHER_RADIUS_OPTIONS: [
    { label: '小範圍 (2.0格)', radius: 2.0 },
    { label: '中範圍 (3.0格)', radius: 3.0 },
    { label: '大範圍 (4.2格)', radius: 4.2 }
  ],

  // 果園可選範圍大小
  ORCHARD_SIZES: [
    { size: 1, label: '1×1 小果園', costMult: 1, yieldMult: 1.0, maxWorkers: 1 },
    { size: 2, label: '2×2 中果園', costMult: 2.5, yieldMult: 2.2, maxWorkers: 2 },
    { size: 3, label: '3×3 大果園', costMult: 4.5, yieldMult: 3.6, maxWorkers: 3 }
  ],

  ORCHARD_CROPS: [
    { id: 'auto', name: '🌈 依四季自動生長', season: null, color: 0xffb3c6 },
    { id: 'cherry_tree', name: '🍒 春櫻果樹（春）', season: 'spring', color: 0xff8fab },
    { id: 'peach_tree', name: '🍑 蜜桃果樹（夏）', season: 'summer', color: 0xff9f68 },
    { id: 'tea_bush', name: '🍵 高山茶樹（秋）', season: 'autumn', color: 0x52b788 },
    { id: 'winter_citrus', name: '🍊 冬橘果樹（冬）', season: 'winter', color: 0xf4a261 }
  ],

  FARM_STAGES: [
    { id: 'get_seed', label: '① 取種子' },
    { id: 'planting', label: '② 種下' },
    { id: 'waiting_season', label: '③ 到達季節' },
    { id: 'growing', label: '④ 生長中' },
    { id: 'harvesting', label: '⑤ 採摘' }
  ],

  // 四季專屬果叢與野生果樹（食物來源＋農田作物設定：含生長季節與生長天數，基礎 30 天＝1 個月）
  SEASONAL_PLANTS: {
    spring: [
      { id: 'strawberry', name: '🍓 野生草莓叢', yield: 5, farmYield: 14, growDays: 30, growSeasons: ['spring', 'summer'], berryColor: 0xe63946, leafColor: 0x5fb854, accentColor: 0xffffff, shape: 'bush' },
      { id: 'cherry_bush', name: '🍒 春櫻果叢', yield: 6, farmYield: 17, growDays: 34, growSeasons: ['spring', 'summer'], berryColor: 0xd62839, leafColor: 0x7bc96f, accentColor: 0xffb3c6, shape: 'tall' },
      { id: 'apple_tree', name: '🍎 野生蘋果果樹', yield: 8, farmYield: 22, growDays: 42, growSeasons: ['spring', 'summer', 'autumn'], berryColor: 0xe63946, leafColor: 0x58b34e, accentColor: 0xffd166, shape: 'fruit_tree' }
    ],
    summer: [
      { id: 'blueberry', name: '🫐 藍莓果叢', yield: 6, farmYield: 16, growDays: 32, growSeasons: ['summer', 'autumn'], berryColor: 0x3a6fd8, leafColor: 0x479c43, accentColor: 0x90c2ff, shape: 'bush' },
      { id: 'melon', name: '🍈 陽光甜瓜藤', yield: 7, farmYield: 20, growDays: 38, growSeasons: ['summer', 'autumn'], berryColor: 0x8ac926, leafColor: 0x3b8c36, accentColor: 0xffd166, shape: 'melon' },
      { id: 'peach_wild_tree', name: '🍑 野生蜜桃果樹', yield: 9, farmYield: 25, growDays: 45, growSeasons: ['summer', 'autumn'], berryColor: 0xff8fa3, leafColor: 0x4c9e41, accentColor: 0xffcad4, shape: 'fruit_tree' }
    ],
    autumn: [
      { id: 'persimmon', name: '🍊 秋柿果叢', yield: 6, farmYield: 18, growDays: 36, growSeasons: ['autumn', 'winter'], berryColor: 0xf27d16, leafColor: 0xd98a2b, accentColor: 0xf9c74f, shape: 'tall' },
      { id: 'mushroom', name: '🍄 森林香菇叢', yield: 5, farmYield: 14, growDays: 30, growSeasons: ['spring', 'autumn', 'winter'], berryColor: 0xc84b31, leafColor: 0x9c6644, accentColor: 0xfff1d0, shape: 'mushroom' },
      { id: 'pear_tree', name: '🍐 黃金秋梨果樹', yield: 8, farmYield: 23, growDays: 42, growSeasons: ['autumn', 'spring'], berryColor: 0xf4d35e, leafColor: 0xd97d2b, accentColor: 0xffe66d, shape: 'fruit_tree' }
    ],
    winter: [
      { id: 'snowberry', name: '❄️ 冰霜雪莓叢', yield: 3, farmYield: 14, growDays: 30, growSeasons: ['winter', 'spring'], berryColor: 0x72d6f5, leafColor: 0x89a8b2, accentColor: 0xffffff, shape: 'bush' },
      { id: 'citrus_wild_tree', name: '🍊 耐寒冬橘果樹', yield: 5, farmYield: 19, growDays: 36, growSeasons: ['winter', 'autumn'], berryColor: 0xf77f00, leafColor: 0x6b9080, accentColor: 0xffffff, shape: 'fruit_tree' }
    ]
  },

  // 建築定義（含材料分級住宅【不可原地升級，需拆除重建】、木橋、診所、醫院與採集範圍設定）
  BUILDINGS: {
    house: {
      id: 'house',
      name: '木頭小屋',
      icon: '🏠',
      desc: '基礎木材搭建的小屋（佔地 1×1，最多指定入住 3 隻）。不可原地升級裝修，欲升級請先拆除再建造高階住宅！',
      cost: { wood: 10 },
      buildTime: 7,
      demolishTime: 4,
      maxWorkers: 0,
      isHouse: true,
      materialTier: 'wood',
      footprintW: 1,
      footprintH: 1,
      requireNear: null,
      housingCapacity: 3,
      housingByLevel: [0, 3]
    },
    house_clay: {
      id: 'house_clay',
      name: '黏土磚房',
      icon: '🏡',
      desc: '黏土磚與石材打造的中型住宅（佔地 2×1，最多指定入住 6 隻），可按 R 旋轉方向！需拆除舊屋後新建。',
      cost: { wood: 10, clay: 8, stone: 6 },
      buildTime: 9,
      demolishTime: 5,
      maxWorkers: 0,
      isHouse: true,
      materialTier: 'clay',
      footprintW: 2,
      footprintH: 1,
      requireNear: null,
      housingCapacity: 6,
      housingByLevel: [0, 6]
    },
    house_stone: {
      id: 'house_stone',
      name: '石鐵大宅',
      icon: '🏰',
      desc: '石頭、鐵礦與黏土築成的豪華大宅（佔地 2×2，最多指定入住 10 隻），固定提升整體幸福值 +5%！需拆除舊屋後新建。',
      cost: { wood: 12, stone: 14, iron: 4, clay: 8 },
      buildTime: 12,
      demolishTime: 6,
      maxWorkers: 0,
      isHouse: true,
      materialTier: 'stone',
      footprintW: 2,
      footprintH: 2,
      happinessBonus: 5,
      happinessCap: 10,
      requireNear: null,
      housingCapacity: 10,
      housingByLevel: [0, 10]
    },
    bridge: {
      id: 'bridge',
      name: '過河木橋',
      icon: '🌉',
      desc: '蓋在河道格子上（可按 R 旋轉橋面方向）！狐狸不可穿過木橋兩側欄杆，必須走上正確的橋面道路方向才能通行過河。',
      cost: { wood: 6 },
      buildTime: 5,
      demolishTime: 3,
      maxWorkers: 0,
      placeOn: 'river',
      requireNear: null
    },
    warehouse: {
      id: 'warehouse',
      name: '物資倉庫',
      icon: '📦',
      desc: '存放狐狸採集回來的新物資！初始物資放置區只能領取、不能存放，必須先蓋好倉庫才能繼續採集與儲存物資。',
      cost: { wood: 12, stone: 6 },
      buildTime: 9,
      demolishTime: 6,
      maxWorkers: 0,
      requireNear: null,
      storageByLevel: [0, 140, 260, 440],
      upgradeCosts: [
        null,
        null,
        { wood: 16, stone: 12, clay: 6 },
        { wood: 26, stone: 18, iron: 8, copper: 6 }
      ]
    },
    forager: {
      id: 'forager',
      name: '食物採集屋',
      icon: '🍓',
      desc: '需設定採集範圍！只會採集該範圍內的野生果樹與果叢（春草莓蘋果、夏藍莓蜜桃、秋柿梨菇、冬雪莓冬橘）。',
      cost: { wood: 6 },
      buildTime: 5,
      demolishTime: 4,
      maxWorkers: 2,
      gatherRadius: 3.0,
      gatherColor: 0x45c466,
      resourceTypes: ['berry', 'fruit_tree'],
      resourceType: 'berry',
      produces: 'food',
      yieldPerTrip: 5,
      requireNear: null
    },
    lumber: {
      id: 'lumber',
      name: '伐木場',
      icon: '🪓',
      desc: '需設定採集範圍！只會砍伐該範圍內的森林樹木以獲取木材。',
      cost: { wood: 6 },
      buildTime: 6,
      demolishTime: 4,
      maxWorkers: 3,
      gatherRadius: 3.0,
      gatherColor: 0xd98a2b,
      resourceTypes: ['tree'],
      resourceType: 'tree',
      produces: 'wood',
      yieldPerTrip: 4,
      requireNear: null
    },
    forester: {
      id: 'forester',
      name: '造林伐木場',
      icon: '🌲',
      desc: '自動種樹＋伐木！會在範圍內空地先種下樹苗，等長成大樹後再砍伐，砍完自動補種，木材生生不息。',
      cost: { wood: 12, clay: 4 },
      buildTime: 8,
      demolishTime: 5,
      maxWorkers: 3,
      gatherRadius: 3.0,
      gatherColor: 0x2f9e44,
      resourceTypes: ['tree'],
      resourceType: 'tree',
      produces: 'wood',
      yieldPerTrip: 4,
      autoPlant: true,
      saplingGrowTime: 22,
      requireNear: null
    },
    mine: {
      id: 'mine',
      name: '採礦洞',
      icon: '⛏️',
      desc: '需設定採集範圍！只會挖掘該範圍內的礦脈與石材（石頭、鐵礦、銅礦）。',
      cost: { wood: 10, stone: 4 },
      buildTime: 10,
      demolishTime: 6,
      maxWorkers: 3,
      gatherRadius: 3.0,
      gatherColor: 0x3b9eff,
      resourceTypes: ['ore'],
      resourceType: 'ore',
      produces: 'ore',
      yieldPerTrip: 3,
      requireNear: null
    },
    claypit: {
      id: 'claypit',
      name: '黏土場',
      icon: '🧱',
      desc: '需設定採集範圍！只會開採該範圍內的河岸與地表黏土，用於建造磚房、診所與醫院。',
      cost: { wood: 8 },
      buildTime: 6,
      demolishTime: 4,
      maxWorkers: 2,
      gatherRadius: 3.0,
      gatherColor: 0xe06d53,
      resourceTypes: ['clay'],
      resourceType: 'clay',
      produces: 'clay',
      yieldPerTrip: 3,
      requireNear: null
    },
    clinic: {
      id: 'clinic',
      name: '狐狸診所',
      icon: '🏥',
      desc: '★ 醫療設施：派駐醫護狐狸看診，大幅降低生病風險並每日治療生病狐狸，防止病死！',
      cost: { wood: 10, stone: 6, clay: 4 },
      buildTime: 8,
      demolishTime: 5,
      maxWorkers: 1,
      healPower: 22,
      sickProtect: 0.55,
      resourceType: null,
      requireNear: null
    },
    hospital: {
      id: 'hospital',
      name: '孤島醫院',
      icon: '🏨',
      desc: '★ 大型醫療設施（佔地 2×1，可按 R 旋轉）：派駐多名醫護狐狸全面守護全島健康，強效治癒重症並固定提升整體幸福值 +6%！',
      cost: { wood: 20, stone: 16, iron: 6, clay: 10 },
      buildTime: 12,
      demolishTime: 6,
      maxWorkers: 3,
      footprintW: 2,
      footprintH: 1,
      healPower: 48,
      sickProtect: 0.9,
      happinessBonus: 6,
      happinessCap: 12,
      resourceType: null,
      requireNear: null
    },
    farm: {
      id: 'farm',
      name: '狐狸農田',
      icon: '🌾',
      desc: '可設定種植作物，顯示適合季節與生長時長（遊戲內 1 個月＝30 天起，依作物不同延長），完整經歷五階段收成！',
      cost: { wood: 10, clay: 4 },
      buildTime: 8,
      demolishTime: 4,
      maxWorkers: 3,
      resourceType: null,
      produces: 'food',
      yieldPerTrip: 14,
      requireNear: null
    },
    orchard: {
      id: 'orchard',
      name: '四季果園',
      icon: '🌳',
      desc: '可圈選範圍（1×1／2×2／3×3），依範圍消耗物資並種植四季果樹與高山茶樹！',
      cost: { wood: 8, clay: 2 },
      buildTime: 7,
      demolishTime: 5,
      maxWorkers: 2,
      scalableArea: true,
      resourceType: null,
      produces: 'food',
      yieldPerTrip: 5,
      requireNear: null
    },
    windmill: {
      id: 'windmill',
      name: '磨粉風車',
      icon: '🌬️',
      desc: '將糧食磨成香甜麵粉，增加食物種類並提升全島狐狸幸福值！',
      cost: { wood: 14, stone: 8, clay: 4 },
      buildTime: 10,
      demolishTime: 6,
      maxWorkers: 2,
      resourceType: null,
      produces: 'flour',
      yieldPerTrip: 4,
      requireNear: null
    },
    fishing: {
      id: 'fishing',
      name: '岸邊漁屋',
      icon: '🎣',
      desc: '需蓋在海邊或河邊，四季都能抓魚提供穩定食物，是過冬神器！',
      cost: { wood: 12, stone: 4 },
      buildTime: 8,
      demolishTime: 5,
      maxWorkers: 2,
      resourceType: null,
      produces: 'food',
      yieldPerTrip: 5,
      requireNear: 'water'
    },
    kitchen: {
      id: 'kitchen',
      name: '狐狸廚房',
      icon: '🍳',
      desc: '★ 室外幸福廚房（圍欄單一出口，內含大鍋子與廚房櫃子）：分派狐狸烹飪與烘焙，有人值班時固定提升整體幸福值 +8%！',
      cost: { wood: 12, stone: 6, clay: 4 },
      buildTime: 8,
      demolishTime: 5,
      maxWorkers: 2,
      happinessBonus: 8,
      happinessCap: 16,
      requiresWorkerForHappy: true,
      resourceType: null,
      produces: 'food',
      yieldPerTrip: 4,
      requireNear: null
    },
    swing: {
      id: 'swing',
      name: '盪鞦韆',
      icon: '🛝',
      desc: '★ 玩樂設施：可愛木頭盪鞦韆，讓大小狐狸玩耍放鬆，固定提升整體幸福值 +6%！',
      cost: { wood: 10, stone: 2 },
      buildTime: 5,
      demolishTime: 3,
      maxWorkers: 0,
      happinessBonus: 6,
      happinessCap: 12,
      requireNear: null
    },
    garden: {
      id: 'garden',
      name: '觀賞花亭',
      icon: '🏮',
      desc: '★ 觀賞設施（佔地 3×2，可按 R 旋轉）：小院子內有涼亭、石燈、花圃與小石徑，固定提升整體幸福值 +8%！',
      cost: { wood: 12, stone: 10, clay: 6 },
      buildTime: 7,
      demolishTime: 4,
      maxWorkers: 0,
      footprintW: 3,
      footprintH: 2,
      happinessBonus: 8,
      happinessCap: 16,
      requireNear: null
    },
    campfire: {
      id: 'campfire',
      name: '溫暖營火',
      icon: '🔥',
      desc: '固定提升整體幸福值 +5% 並減少冬天生病機率，讓狐狸更長壽。',
      cost: { wood: 8, stone: 6 },
      buildTime: 5,
      demolishTime: 3,
      maxWorkers: 0,
      happinessBonus: 5,
      happinessCap: 10,
      requireNear: null
    }
  },

  LIFE_STAGES: {
    child: { id: 'child', label: '孩童', minAge: 0, maxAge: 15, workRate: 0, canBreed: false, scale: 0.62 },
    teen: { id: 'teen', label: '青少年', minAge: 15, maxAge: 30, workRate: 0.5, canBreed: false, scale: 0.82 },
    adult: { id: 'adult', label: '成年', minAge: 30, maxAge: 110, workRate: 1.0, canBreed: true, scale: 1.0 },
    elder: { id: 'elder', label: '老年', minAge: 110, maxAge: 260, workRate: 0, canBreed: false, scale: 0.94 }
  },

  FOX_NAMES_M: ['阿橘', '栗子', '小楓', '木木', '豆豆', '松果', '阿朗', '焦糖', '暖陽', '毛球', '風鈴', '橡果'],
  FOX_NAMES_F: ['小莓', '布丁', '雪球', '蜜桃', '琥珀', '花花', '棉花', '柚子', '星光', '奶昔', '可可', '紅豆'],

  ACHIEVEMENT_TIERS: {
    bronze: { label: '銅', badge: '🥉 銅牌', color: '#b87333' },
    iron: { label: '鐵', badge: '⛓️ 鐵牌', color: '#6b7a8c' },
    gold: { label: '金', badge: '🥇 金牌', color: '#d49b1a' },
    fun: { label: '奇葩', badge: '🤪 奇葩', color: '#8b46d9' }
  },

  // 多階級成就系統（銅 / 鐵 / 金 / 奇葩趣味，共 36 項）
  ACHIEVEMENTS: [
    // 1. 生存天數
    { id: 'survive_bronze', tier: 'bronze', category: '生存天數', icon: '🌱', name: '孤島新手（銅）', desc: '在孤島上生存達到第 15 天' },
    { id: 'survive_iron', tier: 'iron', category: '生存天數', icon: '🧭', name: '四季旅人（鐵）', desc: '在孤島上生存達到第 60 天' },
    { id: 'survive_gold', tier: 'gold', category: '生存天數', icon: '👑', name: '孤島傳奇（金）', desc: '在孤島上生存達到第 120 天（完整一年）' },

    // 2. 狐狸族群規模
    { id: 'pop_bronze', tier: 'bronze', category: '族群規模', icon: '🦊', name: '小小聚落（銅）', desc: '島上狐狸總數達到 8 隻' },
    { id: 'pop_iron', tier: 'iron', category: '族群規模', icon: '👨‍👩‍👧‍👦', name: '熱鬧村莊（鐵）', desc: '島上狐狸總數達到 15 隻' },
    { id: 'pop_gold', tier: 'gold', category: '族群規模', icon: '🏰', name: '狐狸王國（金）', desc: '島上狐狸總數達到 25 隻' },

    // 3. 家族繁衍
    { id: 'born_bronze', tier: 'bronze', category: '家族繁衍', icon: '🍼', name: '新生命誕生（銅）', desc: '在房子裡迎來第 1 隻小狐狸' },
    { id: 'born_iron', tier: 'iron', category: '家族繁衍', icon: '🎀', name: '子孫滿堂（鐵）', desc: '累計誕生 5 隻小狐狸' },
    { id: 'born_gold', tier: 'gold', category: '家族繁衍', icon: '🌟', name: '世代傳承（金）', desc: '累計誕生 12 隻小狐狸' },

    // 4. 聚落建設
    { id: 'build_bronze', tier: 'bronze', category: '聚落建設', icon: '🏗️', name: '孤島起步（銅）', desc: '從零開始累計建造 3 座設施' },
    { id: 'build_iron', tier: 'iron', category: '聚落建設', icon: '📐', name: '聚落建築師（鐵）', desc: '累計建造 12 座設施' },
    { id: 'build_gold', tier: 'gold', category: '聚落建設', icon: '🏛️', name: '孤島大總管（金）', desc: '累計建造 25 座設施' },

    // 5. 住宅發展（打掉重建升級）
    { id: 'house_bronze', tier: 'bronze', category: '住宅發展', icon: '🏠', name: '遮風避雨（銅）', desc: '建造第 1 座木頭小屋並安排狐狸入住' },
    { id: 'house_iron', tier: 'iron', category: '住宅發展', icon: '🏡', name: '磚瓦新居（鐵）', desc: '建造黏土磚房提升居住品質' },
    { id: 'house_gold', tier: 'gold', category: '住宅發展', icon: '🏯', name: '石鐵豪宅（金）', desc: '建造石鐵大宅打造頂級豪宅' },

    // 6. 交通與醫療
    { id: 'infra_bronze', tier: 'bronze', category: '交通醫療', icon: '🌉', name: '逢河架橋（銅）', desc: '建造第 1 座過河木橋打通對岸' },
    { id: 'infra_iron', tier: 'iron', category: '交通醫療', icon: '🏥', name: '狐島守護者（鐵）', desc: '建造狐狸診所防止狐狸病死' },
    { id: 'infra_gold', tier: 'gold', category: '交通醫療', icon: '🏨', name: '醫療重鎮（金）', desc: '建造孤島醫院且累計架設 2 座以上木橋' },

    // 7. 礦業與採集
    { id: 'mine_bronze', tier: 'bronze', category: '礦業採集', icon: '🪨', name: '初探礦脈（銅）', desc: '累計採集鐵礦或銅礦達 5 個以上' },
    { id: 'mine_iron', tier: 'iron', category: '礦業採集', icon: '⛏️', name: '金屬工匠（鐵）', desc: '同時採集到鐵礦與銅礦各 10 個以上' },
    { id: 'mine_gold', tier: 'gold', category: '礦業採集', icon: '💎', name: '礦業大亨（金）', desc: '累計採集鐵礦與銅礦總計達 60 個以上' },

    // 8. 幸福與嚴冬
    { id: 'happy_bronze', tier: 'bronze', category: '幸福嚴冬', icon: '😊', name: '溫馨營地（銅）', desc: '全島平均幸福度達到 80% 以上' },
    { id: 'happy_iron', tier: 'iron', category: '幸福嚴冬', icon: '❄️', name: '寒冬倖存者（鐵）', desc: '成功度過第一個冬天迎來第二年春天' },
    { id: 'happy_gold', tier: 'gold', category: '幸福嚴冬', icon: '🌈', name: '幸福天堂（金）', desc: '全島平均幸福度達 95% 以上且擁有至少 10 隻狐狸' },

    // 9. 奇葩趣味成就（12 項）
    { id: 'quirky_night_owl', tier: 'fun', category: '奇葩趣味', icon: '🦉', name: '半夜不睡覺', desc: '在夜晚時段放置設施開工，孤島肝帝就是你！' },
    { id: 'quirky_speed_demon', tier: 'fun', category: '奇葩趣味', icon: '⚡', name: '時間加速狂魔', desc: '開啟 x16 極速模式，讓狐狸跑出殘影！' },
    { id: 'quirky_bridge_lover', tier: 'fun', category: '奇葩趣味', icon: '🌉', name: '造橋狂魔', desc: '累計建造 5 座以上的過河木橋，河神都認得你了！' },
    { id: 'quirky_stalker', tier: 'fun', category: '奇葩趣味', icon: '👀', name: '狐狸跟蹤狂', desc: '點擊狐狸並開啟鏡頭跟隨累計達 10 秒，偷窺牠的一舉一動！' },
    { id: 'quirky_demolish', tier: 'fun', category: '奇葩趣味', icon: '🧨', name: '拆遷辦主任', desc: '親手下令拆除累計 3 座設施，「這塊地我要都更！」' },
    { id: 'quirky_campfire_party', tier: 'fun', category: '奇葩趣味', icon: '🔥', name: '營火晚會主辦人', desc: '島上同時擁有 3 座以上溫暖營火，暖到冬天像夏天！' },
    { id: 'quirky_swing_park', tier: 'fun', category: '奇葩趣味', icon: '🛝', name: '狐狸遊樂園', desc: '島上同時擁有 3 座以上盪鞦韆，全島狐狸集體翹班去玩！' },
    { id: 'quirky_rotate_frenzy', tier: 'fun', category: '奇葩趣味', icon: '🌀', name: '原地轉圈圈', desc: '建造時累計按旋轉鍵（R）轉建築達 12 次，完美主義強迫症！' },
    { id: 'quirky_homeless_boss', tier: 'fun', category: '奇葩趣味', icon: '⛺', name: '野營大師', desc: '撐到第 10 天還沒蓋任何住宅，全員露宿看星星！' },
    { id: 'quirky_hoarder', tier: 'fun', category: '奇葩趣味', icon: '📦', name: '松鼠囤積癖', desc: '物資倉庫內同時囤積超過 300 份總物資，滿到溢出來！' },
    { id: 'quirky_chef_army', tier: 'fun', category: '奇葩趣味', icon: '🍳', name: '孤島米其林', desc: '同時擁有狐狸廚房、磨粉風車與岸邊漁屋，打造吃貨天堂！' },
    { id: 'quirky_twin_rivals', tier: 'fun', category: '奇葩趣味', icon: '⚔️', name: '隔海叫陣', desc: '在雙人領地競賽的雙島地圖中建造第 1 座設施！' }
  ]
};
