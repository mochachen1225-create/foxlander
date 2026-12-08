// Foxylinders 遊戲核心設定檔
window.GAME_CONFIG = {
  SAVE_KEY: 'foxylinders_save_v2',
  DAYS_PER_YEAR: 120,
  DAYS_PER_SEASON: 30, // 一年 120 天，分四部分過四季（每季 30 天）
  SECONDS_PER_DAY: 10, // 1x 速度下 10 秒為一天，搭配 2x/4x/8x/16x 倍速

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
      foliage: [0x6bb859, 0x83c965, 0xf2a7be], // 春綠＋櫻花粉點綴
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
      foliage: [0xe07834, 0xd44f2c, 0xebb134], // 楓紅與金黃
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
      foliage: [0xcde0e8, 0xe8f3f7, 0x6d9387], // 覆雪松樹
      farmMultiplier: 0.0, // 冬天農田結霜停產，考驗存糧與漁屋
      coldPenalty: 1.0
    }
  ],

  DIFFICULTIES: {
    easy: {
      label: '簡單',
      startResources: { food: 55, flour: 4, wood: 48, stone: 24, iron: 6, copper: 6, clay: 16 },
      winterHungerMult: 1.1
    },
    normal: {
      label: '普通',
      startResources: { food: 38, flour: 0, wood: 34, stone: 14, iron: 2, copper: 2, clay: 10 },
      winterHungerMult: 1.35
    },
    hard: {
      label: '困難',
      startResources: { food: 26, flour: 0, wood: 24, stone: 8, iron: 0, copper: 0, clay: 6 },
      winterHungerMult: 1.6
    }
  },

  ISLAND_SIZES: {
    small: { label: '小島', grid: 22, radius: 9.2 },
    medium: { label: '中島', grid: 26, radius: 11.2 },
    large: { label: '大島', grid: 30, radius: 13.0 }
  },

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

  // 果園可選範圍大小（依圈選範圍決定物資消耗與產量）
  ORCHARD_SIZES: [
    { size: 1, label: '1×1 小果園', costMult: 1, yieldMult: 1.0, maxWorkers: 1 },
    { size: 2, label: '2×2 中果園', costMult: 2.5, yieldMult: 2.2, maxWorkers: 2 },
    { size: 3, label: '3×3 大果園', costMult: 4.5, yieldMult: 3.6, maxWorkers: 3 }
  ],

  // 果園可種植的四季果樹與茶樹
  ORCHARD_CROPS: [
    { id: 'auto', name: '🌈 依四季自動生長', season: null, color: 0xffb3c6 },
    { id: 'cherry_tree', name: '🍒 春櫻果樹（春）', season: 'spring', color: 0xff8fab },
    { id: 'peach_tree', name: '🍑 蜜桃果樹（夏）', season: 'summer', color: 0xff9f68 },
    { id: 'tea_bush', name: '🍵 高山茶樹（秋）', season: 'autumn', color: 0x52b788 },
    { id: 'winter_citrus', name: '🍊 冬橘果樹（冬）', season: 'winter', color: 0xf4a261 }
  ],

  // 農田種植五階段
  FARM_STAGES: [
    { id: 'get_seed', label: '① 取種子' },
    { id: 'planting', label: '② 種下' },
    { id: 'waiting_season', label: '③ 到達季節' },
    { id: 'growing', label: '④ 生長中' },
    { id: 'harvesting', label: '⑤ 採摘' }
  ],

  // 四季專屬果子與植物（隨季節生長變化）
  SEASONAL_PLANTS: {
    spring: [
      { id: 'strawberry', name: '🍓 野生草莓', yield: 5, berryColor: 0xe63946, leafColor: 0x5fb854, accentColor: 0xffffff, shape: 'bush' },
      { id: 'cherry_bush', name: '🍒 春櫻果叢', yield: 6, berryColor: 0xd62839, leafColor: 0x7bc96f, accentColor: 0xffb3c6, shape: 'tall' }
    ],
    summer: [
      { id: 'blueberry', name: '🫐 藍莓灌木', yield: 6, berryColor: 0x3a6fd8, leafColor: 0x479c43, accentColor: 0x90c2ff, shape: 'bush' },
      { id: 'melon', name: '🍈 陽光甜瓜', yield: 7, berryColor: 0x8ac926, leafColor: 0x3b8c36, accentColor: 0xffd166, shape: 'melon' }
    ],
    autumn: [
      { id: 'persimmon', name: '🍊 秋柿果叢', yield: 6, berryColor: 0xf27d16, leafColor: 0xd98a2b, accentColor: 0xf9c74f, shape: 'tall' },
      { id: 'mushroom', name: '🍄 森林香菇', yield: 5, berryColor: 0xc84b31, leafColor: 0x9c6644, accentColor: 0xfff1d0, shape: 'mushroom' }
    ],
    winter: [
      { id: 'snowberry', name: '❄️ 冰霜雪莓', yield: 3, berryColor: 0x72d6f5, leafColor: 0x89a8b2, accentColor: 0xffffff, shape: 'bush' }
    ]
  },

  // 建築定義（含建造時間、拆除時間、房子與倉庫升級）
  BUILDINGS: {
    house: {
      id: 'house',
      name: '狐狸小屋',
      icon: '🏠',
      desc: '提供狐狸居住與休息，一對成年男女住進房子有機率生小狐狸。可升級增加可住人數！',
      cost: { wood: 10, stone: 4 },
      buildTime: 8,
      demolishTime: 5,
      maxWorkers: 0,
      requireNear: null,
      housingByLevel: [0, 3, 5, 8],
      upgradeCosts: [
        null,
        null,
        { wood: 14, stone: 8, clay: 6 },
        { wood: 22, stone: 14, iron: 6, clay: 10 }
      ]
    },
    warehouse: {
      id: 'warehouse',
      name: '物資倉庫',
      icon: '📦',
      desc: '存放狐狸採集回來的物資，建造或升級可大幅增加物資儲存上限。',
      cost: { wood: 12, stone: 6 },
      buildTime: 9,
      demolishTime: 6,
      maxWorkers: 0,
      requireNear: null,
      storageByLevel: [0, 120, 240, 420],
      upgradeCosts: [
        null,
        null,
        { wood: 16, stone: 12, clay: 6 },
        { wood: 26, stone: 18, iron: 8, copper: 6 }
      ]
    },
    lumber: {
      id: 'lumber',
      name: '伐木場',
      icon: '🪓',
      desc: '指派狐狸採集島上森林木材，會持續採集到自然木材用完為止。',
      cost: { wood: 6 },
      buildTime: 6,
      demolishTime: 4,
      maxWorkers: 3,
      resourceType: 'tree',
      produces: 'wood',
      yieldPerTrip: 4,
      requireNear: null
    },
    mine: {
      id: 'mine',
      name: '採礦洞',
      icon: '⛏️',
      desc: '挖掘採集範圍內的礦脈與石材（石頭、鐵礦、銅礦），放置與點選時會標示採集範圍。',
      cost: { wood: 10, stone: 4 },
      buildTime: 10,
      demolishTime: 6,
      maxWorkers: 3,
      gatherRadius: 5.5,
      resourceType: 'ore',
      produces: 'ore',
      yieldPerTrip: 3,
      requireNear: null
    },
    claypit: {
      id: 'claypit',
      name: '黏土場',
      icon: '🧱',
      desc: '開採河岸與地表的黏土資源，用於升級高階房子與倉庫。',
      cost: { wood: 8 },
      buildTime: 6,
      demolishTime: 4,
      maxWorkers: 2,
      resourceType: 'clay',
      produces: 'clay',
      yieldPerTrip: 3,
      requireNear: null
    },
    forager: {
      id: 'forager',
      name: '採集屋',
      icon: '🍓',
      desc: '採集四季不同的野生果子與植物（春草莓、夏藍莓甜瓜、秋柿香菇、冬雪莓）。',
      cost: { wood: 6 },
      buildTime: 5,
      demolishTime: 4,
      maxWorkers: 2,
      resourceType: 'berry',
      produces: 'food',
      yieldPerTrip: 5,
      requireNear: null
    },
    farm: {
      id: 'farm',
      name: '狐狸農田',
      icon: '🌾',
      desc: '依島上已發現的果實種植，完整經歷「取種子 → 種下 → 到達季節 → 生長 → 採摘」流程！',
      cost: { wood: 10, clay: 4 },
      buildTime: 8,
      demolishTime: 4,
      maxWorkers: 3,
      resourceType: null,
      produces: 'food',
      yieldPerTrip: 8,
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
      desc: '★ 幸福設施：分派狐狸去煮飯與烘焙麵粉，做出熱騰騰料理大幅提升幸福值！',
      cost: { wood: 12, stone: 6, clay: 4 },
      buildTime: 8,
      demolishTime: 5,
      maxWorkers: 2,
      happinessBonus: 6,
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
      desc: '★ 玩樂設施：可愛木頭盪鞦韆，讓大小狐狸玩耍放鬆、提升全島幸福值！',
      cost: { wood: 10, stone: 2 },
      buildTime: 5,
      demolishTime: 3,
      maxWorkers: 0,
      happinessBonus: 5,
      requireNear: null
    },
    garden: {
      id: 'garden',
      name: '觀賞花亭',
      icon: '🏮',
      desc: '★ 觀賞設施：石燈與四季花草小亭，美化孤島並持續提升全島幸福值！',
      cost: { wood: 8, stone: 8, clay: 4 },
      buildTime: 6,
      demolishTime: 3,
      maxWorkers: 0,
      happinessBonus: 4,
      requireNear: null
    },
    campfire: {
      id: 'campfire',
      name: '溫暖營火',
      icon: '🔥',
      desc: '提升全島狐狸的幸福值並減少冬天生病機率，讓狐狸更長壽。',
      cost: { wood: 8, stone: 6 },
      buildTime: 5,
      demolishTime: 3,
      maxWorkers: 0,
      happinessBonus: 4,
      requireNear: null
    }
  },

  // 狐狸四個生命階段（配合一年 120 天）
  LIFE_STAGES: {
    child: { id: 'child', label: '孩童', minAge: 0, maxAge: 15, workRate: 0, canBreed: false, scale: 0.62 },
    teen: { id: 'teen', label: '青少年', minAge: 15, maxAge: 30, workRate: 0.5, canBreed: false, scale: 0.82 },
    adult: { id: 'adult', label: '成年', minAge: 30, maxAge: 110, workRate: 1.0, canBreed: true, scale: 1.0 },
    elder: { id: 'elder', label: '老年', minAge: 110, maxAge: 260, workRate: 0, canBreed: false, scale: 0.94 }
  },

  FOX_NAMES_M: ['阿橘', '栗子', '小楓', '木木', '豆豆', '松果', '阿朗', '焦糖', '暖陽', '毛球', '風鈴', '橡果'],
  FOX_NAMES_F: ['小莓', '布丁', '雪球', '蜜桃', '琥珀', '花花', '棉花', '柚子', '星光', '奶昔', '可可', '紅豆'],

  ACHIEVEMENTS: [
    { id: 'first_build', icon: '🏗️', name: '孤島起步', desc: '建造第一座設施' },
    { id: 'first_baby', icon: '🦊', name: '新生命誕生', desc: '在房子裡迎來第一隻小狐狸' },
    { id: 'pop_10', icon: '👨‍👩‍👧‍👦', name: '狐狸大家庭', desc: '島上狐狸總數達到 10 隻' },
    { id: 'upgrade_any', icon: '⬆️', name: '越住越豪華', desc: '將房子或倉庫升級到 Lv.2 以上' },
    { id: 'survive_winter', icon: '❄️', name: '寒冬倖存者', desc: '成功度過第一個冬天迎來第二年春天' },
    { id: 'mine_master', icon: '⛏️', name: '礦業大亨', desc: '累計採集到鐵礦與銅礦' },
    { id: 'happy_island', icon: '😊', name: '幸福狐島', desc: '全島平均幸福度達到 90% 以上' },
    { id: 'day_30', icon: '🌟', name: '三十日傳奇', desc: '在孤島上生存達到第 30 天' }
  ]
};
