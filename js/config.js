// Foxylinders 遊戲核心設定檔
window.GAME_CONFIG = {
  SAVE_KEY: 'foxylinders_save_v1',
  DAYS_PER_SEASON: 7,
  SECONDS_PER_DAY: 14, // 正常速度 1x 下 14 秒為一天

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
      startResources: { food: 48, wood: 42, stone: 20, iron: 6, copper: 6, clay: 14 },
      winterHungerMult: 1.1
    },
    normal: {
      label: '普通',
      startResources: { food: 32, wood: 28, stone: 12, iron: 2, copper: 2, clay: 8 },
      winterHungerMult: 1.35
    },
    hard: {
      label: '困難',
      startResources: { food: 22, wood: 20, stone: 6, iron: 0, copper: 0, clay: 4 },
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
      targetDays: 15,
      difficulty: 'easy',
      size: 'small'
    },
    {
      id: 1,
      name: '四季拓荒島',
      targetDays: 30,
      difficulty: 'normal',
      size: 'medium'
    },
    {
      id: 2,
      name: '極寒孤島',
      targetDays: 50,
      difficulty: 'hard',
      size: 'large'
    }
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
      desc: '挖掘礦脈獲取石頭、鐵礦與銅礦，自然礦產會隨採集消耗完。',
      cost: { wood: 10, stone: 4 },
      buildTime: 10,
      demolishTime: 6,
      maxWorkers: 3,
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
      desc: '穩定種植糧食（夏天豐收，但冬天會結霜停產，請提前存糧！）。',
      cost: { wood: 10, clay: 4 },
      buildTime: 8,
      demolishTime: 4,
      maxWorkers: 3,
      resourceType: null,
      produces: 'food',
      yieldPerTrip: 6,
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
    campfire: {
      id: 'campfire',
      name: '溫暖營火',
      icon: '🔥',
      desc: '提升全島狐狸的幸福值並減少冬天生病機率，讓狐狸更長壽。',
      cost: { wood: 8, stone: 6 },
      buildTime: 5,
      demolishTime: 3,
      maxWorkers: 0,
      requireNear: null
    }
  },

  // 狐狸四個生命階段（完全照筆記）
  LIFE_STAGES: {
    child: { id: 'child', label: '孩童', minAge: 0, maxAge: 5, workRate: 0, canBreed: false, scale: 0.62 },
    teen: { id: 'teen', label: '青少年', minAge: 5, maxAge: 10, workRate: 0.5, canBreed: false, scale: 0.82 },
    adult: { id: 'adult', label: '成年', minAge: 10, maxAge: 34, workRate: 1.0, canBreed: true, scale: 1.0 },
    elder: { id: 'elder', label: '老年', minAge: 34, maxAge: 99, workRate: 0, canBreed: false, scale: 0.94 }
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
