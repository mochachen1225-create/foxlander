// Foxylinders 孤島聚落生存模擬引擎（含人力施工、人力拆除與四季植物輪替）
window.FoxSim = (function () {
  let state = null;
  let island = null;
  let onLogCb = null;
  let onToastCb = null;
  let onSeasonChangeCb = null;
  let onGameEndCb = null;
  let onStateDirtyCb = null;

  function setCallbacks(cbs) {
    onLogCb = cbs.onLog;
    onToastCb = cbs.onToast;
    onSeasonChangeCb = cbs.onSeasonChange;
    onGameEndCb = cbs.onGameEnd;
    onStateDirtyCb = cbs.onStateDirty;
  }

  function getStageByAge(age) {
    if (age < 5) return 'child';
    if (age < 10) return 'teen';
    if (age < 34) return 'adult';
    return 'elder';
  }

  function randomFoxName(gender, usedNames) {
    const pool = gender === 'M' ? window.GAME_CONFIG.FOX_NAMES_M : window.GAME_CONFIG.FOX_NAMES_F;
    const avail = pool.filter((n) => !usedNames.has(n));
    const pickFrom = avail.length ? avail : pool;
    const base = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    return avail.length ? base : `${base}${Math.floor(Math.random() * 9 + 1)}`;
  }

  function createFox(id, gender, age, x, z, usedNames) {
    const stage = getStageByAge(age);
    const name = randomFoxName(gender, usedNames);
    usedNames.add(name);
    return {
      id,
      name,
      gender,
      age,
      baseLifespan: 42 + Math.floor(Math.random() * 10),
      stage,
      hunger: 88,
      health: 100,
      happiness: 80,
      energy: 100,
      jobBuildingId: null,
      state: 'idle', // idle | toResource | harvesting | toWarehouse | resting | toSite | workingSite
      targetResId: null,
      workTimer: 0,
      carrying: 0,
      carryType: null,
      x,
      y: 0.55,
      z,
      facing: Math.random() * Math.PI * 2,
      isMoving: false,
      wanderX: x,
      wanderZ: z,
      wanderTimer: 1 + Math.random() * 2
    };
  }

  function newGame(options) {
    const cfg = window.GAME_CONFIG;
    let mode = options.mode || 'endless';
    let difficulty = options.difficulty || 'normal';
    let sizeKey = options.sizeKey || 'medium';
    let targetDays = null;
    let levelName = null;

    if (mode === 'goal') {
      const lv = cfg.GOAL_LEVELS[options.levelIdx || 0] || cfg.GOAL_LEVELS[0];
      difficulty = lv.difficulty;
      sizeKey = lv.size;
      targetDays = lv.targetDays;
      levelName = lv.name;
    }

    island = window.IslandGenerator.generate(sizeKey, options.seed);
    const diffCfg = cfg.DIFFICULTIES[difficulty] || cfg.DIFFICULTIES.normal;

    state = {
      mode,
      difficulty,
      sizeKey,
      targetDays,
      levelName,
      seed: island.seed,
      day: 1,
      dayProgress: 0,
      seasonIdx: 0,
      speed: 1,
      ended: false,
      resources: { ...diffCfg.startResources },
      buildings: [],
      foxes: [],
      nextBuildingId: 1,
      nextFoxId: 1,
      achievements: [],
      stats: {
        born: 0,
        diedOld: 0,
        diedStarve: 0,
        diedSick: 0,
        builtCount: 0,
        ironCollected: 0,
        copperCollected: 0,
        survivedWinter: false
      }
    };

    // 初始倉庫與小屋直接完工
    placeBuildingInternal('warehouse', island.hubTile, true);
    placeBuildingInternal('house', island.houseTile, true);

    const genders = [];
    for (let i = 0; i < 5; i++) genders.push(Math.random() < 0.5 ? 'M' : 'F');
    if (genders.every((g) => g === 'M')) genders[Math.floor(Math.random() * 5)] = 'F';
    if (genders.every((g) => g === 'F')) genders[Math.floor(Math.random() * 5)] = 'M';

    const usedNames = new Set();
    const startAges = [12, 14, 15, 11, 8];
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const fx = island.hubTile.wx + Math.cos(ang) * 1.4;
      const fz = island.hubTile.wz + Math.sin(ang) * 1.4;
      const f = createFox(state.nextFoxId++, genders[i], startAges[i], fx, fz, usedNames);
      f.y = island.sampleTerrain(fx, fz).height;
      state.foxes.push(f);
    }

    window.Scene3D.applySeason(0);
    window.Scene3D.buildIsland(island);
    for (const b of state.buildings) window.Scene3D.addOrUpdateBuildingMesh(b);
    window.Scene3D.syncFoxes(state.foxes);

    log('🏝️ 5 隻小狐狸登陸孤島！春天長滿了草莓與春櫻果，蓋設施會派狐狸動工喔！', 'good');
    notifyDirty();
    return state;
  }

  function getTotalStored() {
    const r = state.resources;
    return r.food + r.wood + r.stone + r.iron + r.copper + r.clay;
  }

  function getStorageCapacity() {
    const cfg = window.GAME_CONFIG.BUILDINGS.warehouse.storageByLevel;
    let cap = 40;
    for (const b of state.buildings) {
      if (b.type === 'warehouse' && b.status === 'active') cap += cfg[b.level] || 120;
    }
    return cap;
  }

  function getHousingCapacity() {
    const cfg = window.GAME_CONFIG.BUILDINGS.house.housingByLevel;
    let cap = 0;
    for (const b of state.buildings) {
      if (b.type === 'house' && b.status === 'active') cap += cfg[b.level] || 3;
    }
    return cap;
  }

  function getAverageHappiness() {
    if (!state.foxes.length) return 0;
    const sum = state.foxes.reduce((a, f) => a + f.happiness, 0);
    return Math.round(sum / state.foxes.length);
  }

  function canAfford(cost) {
    for (const [k, v] of Object.entries(cost)) {
      if ((state.resources[k] || 0) < v) return false;
    }
    return true;
  }

  function spend(cost) {
    for (const [k, v] of Object.entries(cost)) {
      state.resources[k] = Math.max(0, (state.resources[k] || 0) - v);
    }
  }

  function addResource(type, amount) {
    const cap = getStorageCapacity();
    const cur = getTotalStored();
    const space = Math.max(0, cap - cur);
    const actual = Math.min(amount, space);
    if (actual > 0) {
      state.resources[type] = (state.resources[type] || 0) + actual;
      if (type === 'iron') state.stats.ironCollected += actual;
      if (type === 'copper') state.stats.copperCollected += actual;
    }
    return actual;
  }

  function canPlaceBuilding(type, tile) {
    if (!tile || !tile.buildable || tile.buildingId || tile.resourceId) return false;
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!def) return false;
    if (def.requireNear === 'water' && !tile.nearWater) return false;
    return true;
  }

  function getMaxWorkersFor(b) {
    if (b.status === 'building' || b.status === 'demolishing') return 3;
    return window.GAME_CONFIG.BUILDINGS[b.type].maxWorkers;
  }

  function placeBuildingInternal(type, tile, isFree) {
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!isFree) {
      if (!canPlaceBuilding(type, tile)) return null;
      if (!canAfford(def.cost)) {
        toast('物資不足，無法建造！');
        return null;
      }
      spend(def.cost);
    }

    const b = {
      id: state.nextBuildingId++,
      type,
      level: 1,
      status: isFree ? 'active' : 'building',
      progress: isFree ? 1 : 0,
      lastVisualStep: 0,
      gx: tile.gx,
      gz: tile.gz,
      wx: tile.wx,
      wz: tile.wz,
      height: tile.height
    };
    tile.buildingId = b.id;
    tile.buildable = false;
    state.buildings.push(b);
    window.Scene3D.addOrUpdateBuildingMesh(b);

    if (!isFree) {
      // 自動指派 1 隻空閒狐狸開始動工（可再手動增減人力）
      const autoAssigned = assignWorker(b.id, true);
      log(
        `🏗️ 開始建造「${def.name}」${autoAssigned ? '（已自動派 1 隻狐狸動工）' : '（請指派狐狸去施工！）'}`,
        'good'
      );
      notifyDirty();
    }
    return b;
  }

  function upgradeBuilding(buildingId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.status !== 'active') return false;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    if (!def.upgradeCosts || b.level >= 3) return false;
    const cost = def.upgradeCosts[b.level + 1];
    if (!cost || !canAfford(cost)) {
      toast('升級所需物資不足！');
      return false;
    }
    spend(cost);
    b.level += 1;
    b.status = 'building';
    b.progress = 0;
    b.lastVisualStep = 0;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    assignWorker(b.id, true);
    log(`⬆️ 「${def.name}」開始升級施工至 Lv.${b.level}！`, 'good');
    notifyDirty();
    return true;
  }

  // 拆除需要人力與時間！
  function startDemolishBuilding(buildingId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    if (b.type === 'warehouse' && state.buildings.filter((x) => x.type === 'warehouse' && x.status !== 'demolishing').length <= 1) {
      toast('島上至少要保留一座物資倉庫！');
      return false;
    }
    b.status = 'demolishing';
    b.progress = 0;
    b.lastVisualStep = 0;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    if (getWorkersOf(b.id).length === 0) {
      assignWorker(b.id, true);
    }
    log(`🧨 開始拆除「${window.GAME_CONFIG.BUILDINGS[b.type].name}」，等待狐狸拆除完工…`, 'warn');
    notifyDirty();
    return true;
  }

  function cancelDemolishBuilding(buildingId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.status !== 'demolishing') return false;
    b.status = 'active';
    b.progress = 1;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    // 若非生產建築則釋放人力
    if (window.GAME_CONFIG.BUILDINGS[b.type].maxWorkers === 0) {
      for (const f of getWorkersOf(b.id)) {
        f.jobBuildingId = null;
        f.state = 'idle';
      }
    }
    log(`已取消拆除「${window.GAME_CONFIG.BUILDINGS[b.type].name}」。`, 'good');
    notifyDirty();
    return true;
  }

  function finishDemolishBuilding(b) {
    const idx = state.buildings.findIndex((x) => x.id === b.id);
    if (idx < 0) return;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];

    // 退還 50% 木材與石頭
    if (def.cost.wood) addResource('wood', Math.max(1, Math.floor(def.cost.wood * 0.5)));
    if (def.cost.stone) addResource('stone', Math.max(1, Math.floor(def.cost.stone * 0.5)));

    for (const f of state.foxes) {
      if (f.jobBuildingId === b.id) {
        f.jobBuildingId = null;
        f.state = 'idle';
      }
    }
    const tile = island.tileMap.get(`${b.gx},${b.gz}`);
    if (tile) {
      tile.buildingId = null;
      tile.buildable = tile.terrain === 'grass' || tile.terrain === 'sand';
    }
    state.buildings.splice(idx, 1);
    window.Scene3D.removeBuildingMesh(b.id);
    log(`✅ 「${def.name}」拆除完成並回收了部分物資。`, 'warn');
    notifyDirty();
  }

  function getWorkersOf(buildingId) {
    return state.foxes.filter((f) => f.jobBuildingId === buildingId);
  }

  function getIdleWorkableFoxes() {
    return state.foxes.filter(
      (f) => !f.jobBuildingId && window.GAME_CONFIG.LIFE_STAGES[f.stage].workRate > 0
    );
  }

  function assignWorker(buildingId, silent) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    const maxW = getMaxWorkersFor(b);
    const current = getWorkersOf(buildingId);
    if (current.length >= maxW) return false;

    const idle = getIdleWorkableFoxes().sort((a, bFox) => {
      return window.GAME_CONFIG.LIFE_STAGES[bFox.stage].workRate - window.GAME_CONFIG.LIFE_STAGES[a.stage].workRate;
    });
    if (!idle.length) {
      if (!silent) toast('目前沒有空閒的可工作狐狸（孩童與老年無法工作）');
      return false;
    }
    const chosen = idle[0];
    chosen.jobBuildingId = b.id;
    chosen.state = 'idle';
    notifyDirty();
    return true;
  }

  function unassignWorker(buildingId) {
    const workers = getWorkersOf(buildingId);
    if (!workers.length) return false;
    const f = workers[workers.length - 1];
    f.jobBuildingId = null;
    f.state = 'idle';
    f.carrying = 0;
    notifyDirty();
    return true;
  }

  function findNearestResource(wx, wz, resType) {
    let best = null;
    let bestDist = Infinity;
    for (const r of island.resources) {
      if (r.type !== resType || r.amount <= 0) continue;
      const d = Math.hypot(r.wx - wx, r.wz - wz);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  function findNearestBuilding(wx, wz, type) {
    let best = null;
    let bestDist = Infinity;
    for (const b of state.buildings) {
      if (b.type !== type || b.status !== 'active') continue;
      const d = Math.hypot(b.wx - wx, b.wz - wz);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  function moveFoxToward(fox, tx, tz, dt, speed) {
    const dx = tx - fox.x;
    const dz = tz - fox.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.28) {
      fox.isMoving = false;
      return true;
    }
    const step = Math.min(dist, speed * dt);
    fox.x += (dx / dist) * step;
    fox.z += (dz / dist) * step;
    fox.facing = Math.atan2(dx, dz);
    fox.isMoving = true;
    fox.y = Math.max(0.15, island.sampleTerrain(fox.x, fox.z).height);
    return false;
  }

  function updateFoxes(dt) {
    const season = window.GAME_CONFIG.SEASONS[state.seasonIdx];

    for (const fox of state.foxes) {
      const stageCfg = window.GAME_CONFIG.LIFE_STAGES[fox.stage];
      const moveSpeed = fox.stage === 'elder' ? 1.05 : fox.stage === 'child' ? 1.55 : 1.78;

      if (fox.energy < 20 && fox.state !== 'resting') {
        fox.state = 'resting';
      }

      if (fox.state === 'resting') {
        const house = findNearestBuilding(fox.x, fox.z, 'house');
        if (house) {
          const arrived = moveFoxToward(fox, house.wx + 0.35, house.wz + 0.35, dt, moveSpeed);
          if (arrived) {
            fox.energy = Math.min(100, fox.energy + dt * 26);
            if (fox.energy >= 92) fox.state = 'idle';
          }
        } else {
          fox.isMoving = false;
          fox.energy = Math.min(100, fox.energy + dt * 16);
          if (fox.energy >= 80) fox.state = 'idle';
        }
        continue;
      }

      if (fox.jobBuildingId && stageCfg.workRate > 0) {
        const b = state.buildings.find((x) => x.id === fox.jobBuildingId);
        if (!b) {
          fox.jobBuildingId = null;
          fox.state = 'idle';
          continue;
        }
        const def = window.GAME_CONFIG.BUILDINGS[b.type];

        // 施工中或拆除中：狐狸走到工地投入時間與人力！
        if (b.status === 'building' || b.status === 'demolishing') {
          const arrived = moveFoxToward(fox, b.wx + 0.42, b.wz + 0.42, dt, moveSpeed);
          if (arrived) {
            fox.isMoving = false;
            fox.energy = Math.max(0, fox.energy - dt * 4.5);
            const totalTime = b.status === 'building' ? def.buildTime : def.demolishTime;
            b.progress = Math.min(1, b.progress + (dt * stageCfg.workRate) / totalTime);

            const step = Math.floor(b.progress * 4);
            if (step !== b.lastVisualStep && b.progress < 1) {
              b.lastVisualStep = step;
              window.Scene3D.addOrUpdateBuildingMesh(b);
              notifyDirty();
            }

            if (b.progress >= 1) {
              if (b.status === 'building') {
                b.status = 'active';
                state.stats.builtCount++;
                window.Scene3D.addOrUpdateBuildingMesh(b);
                // 完工後，若是無固定工位設施（房子/倉庫/營火），釋放施工狐狸
                if (def.maxWorkers === 0) {
                  for (const w of getWorkersOf(b.id)) {
                    w.jobBuildingId = null;
                    w.state = 'idle';
                  }
                } else {
                  for (const w of getWorkersOf(b.id)) w.state = 'idle';
                }
                log(`🎉 「${def.name} Lv.${b.level}」施工完成！`, 'good');
                checkAchievements();
                notifyDirty();
              } else {
                finishDemolishBuilding(b);
              }
            }
          }
          continue;
        }

        // 冬天農田結霜停產
        if (b.type === 'farm' && season.farmMultiplier <= 0) {
          fox.state = 'idle';
          wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.6);
          continue;
        }

        if (fox.state === 'idle') {
          if (def.resourceType) {
            const res = findNearestResource(b.wx, b.wz, def.resourceType);
            if (res) {
              fox.targetResId = res.id;
              fox.state = 'toResource';
            } else {
              wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.5);
            }
          } else {
            fox.targetResId = null;
            fox.state = 'toResource';
          }
        } else if (fox.state === 'toResource') {
          let tx = b.wx + 0.3;
          let tz = b.wz + 0.3;
          if (fox.targetResId) {
            const res = island.resources.find((r) => r.id === fox.targetResId && r.amount > 0);
            if (!res) {
              fox.state = 'idle';
              continue;
            }
            tx = res.wx;
            tz = res.wz;
          }
          if (moveFoxToward(fox, tx, tz, dt, moveSpeed)) {
            fox.state = 'harvesting';
            fox.workTimer = 3.2 / stageCfg.workRate;
          }
        } else if (fox.state === 'harvesting') {
          fox.isMoving = false;
          fox.energy = Math.max(0, fox.energy - dt * 5.5);
          fox.workTimer -= dt;
          if (fox.workTimer <= 0) {
            let yieldAmt = def.yieldPerTrip;
            let carryType = def.produces;

            if (fox.targetResId) {
              const res = island.resources.find((r) => r.id === fox.targetResId);
              if (res && res.amount > 0) {
                // 果子依當季品種決定採集產量
                if (res.type === 'berry') {
                  for (const list of Object.values(window.GAME_CONFIG.SEASONAL_PLANTS)) {
                    const p = list.find((x) => x.id === res.subtype);
                    if (p) yieldAmt = p.yield;
                  }
                }
                const take = Math.min(res.amount, yieldAmt);
                res.amount -= take;
                yieldAmt = take;
                if (res.type === 'ore') carryType = res.subtype;
                if (res.amount <= 0) {
                  window.Scene3D.removeResourceMesh(res.id);
                  const tile = island.tileMap.get(`${res.gx},${res.gz}`);
                  if (tile) {
                    tile.resourceId = null;
                    tile.buildable = tile.terrain === 'grass' || tile.terrain === 'sand';
                  }
                }
              } else {
                fox.state = 'idle';
                continue;
              }
            } else if (b.type === 'farm') {
              yieldAmt = Math.max(1, Math.round(yieldAmt * season.farmMultiplier));
            }

            fox.carrying = yieldAmt;
            fox.carryType = carryType;
            fox.state = 'toWarehouse';
          }
        } else if (fox.state === 'toWarehouse') {
          const wh = findNearestBuilding(fox.x, fox.z, 'warehouse');
          const tx = wh ? wh.wx : island.hubTile.wx;
          const tz = wh ? wh.wz : island.hubTile.wz;
          if (moveFoxToward(fox, tx + 0.35, tz + 0.35, dt, moveSpeed)) {
            if (fox.carrying > 0 && fox.carryType) {
              const stored = addResource(fox.carryType, fox.carrying);
              if (stored < fox.carrying) {
                toast('📦 倉庫已滿！請建造或升級倉庫。');
              }
            }
            fox.carrying = 0;
            fox.carryType = null;
            fox.energy = Math.max(0, fox.energy - 6);
            fox.state = 'idle';
            notifyDirty();
          }
        }
      } else {
        wanderAround(fox, island.hubTile.wx, island.hubTile.wz, dt, moveSpeed * 0.65);
      }
    }
  }

  function wanderAround(fox, cx, cz, dt, speed) {
    fox.wanderTimer -= dt;
    if (fox.wanderTimer <= 0) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 1.0 + Math.random() * 3.5;
      const nx = cx + Math.cos(ang) * dist;
      const nz = cz + Math.sin(ang) * dist;
      const gx = Math.floor(nx + island.gridSize / 2);
      const gz = Math.floor(nz + island.gridSize / 2);
      const t = island.tileMap.get(`${gx},${gz}`);
      if (t && t.terrain !== 'river') {
        fox.wanderX = nx;
        fox.wanderZ = nz;
      }
      fox.wanderTimer = 2.2 + Math.random() * 3.5;
    }
    moveFoxToward(fox, fox.wanderX, fox.wanderZ, dt, speed);
  }

  // 換季時長出該季節的專屬植物與果子！
  function updateSeasonalPlants(seasonIdx) {
    const seasonId = window.GAME_CONFIG.SEASONS[seasonIdx].id;
    const plants = window.GAME_CONFIG.SEASONAL_PLANTS[seasonId];

    // 1. 將現存果叢轉換為當季果子品種
    for (const r of island.resources) {
      if (r.type === 'berry' && r.amount > 0) {
        const pick = plants[Math.floor(Math.random() * plants.length)];
        r.subtype = pick.id;
        window.Scene3D.removeResourceMesh(r.id);
        window.Scene3D.addResourceMesh(r);
      }
    }

    // 2. 在空草地上新長出幾叢當季植物（冬天長得較少）
    const spawnCount = seasonId === 'winter' ? 3 : 6;
    const freeGrass = island.tiles.filter(
      (t) =>
        t.terrain === 'grass' &&
        t.buildable &&
        !t.buildingId &&
        !t.resourceId &&
        Math.hypot(t.wx - island.hubTile.wx, t.wz - island.hubTile.wz) > 2.6
    );
    for (let i = 0; i < spawnCount && freeGrass.length > 0; i++) {
      const pickIdx = Math.floor(Math.random() * freeGrass.length);
      const tile = freeGrass.splice(pickIdx, 1)[0];
      const plant = plants[Math.floor(Math.random() * plants.length)];
      const res = {
        id: island.nextResourceId(),
        type: 'berry',
        subtype: plant.id,
        gx: tile.gx,
        gz: tile.gz,
        wx: tile.wx,
        wz: tile.wz,
        height: tile.height,
        amount: seasonId === 'winter' ? 14 : 24,
        maxAmount: 24,
        scale: 0.9 + Math.random() * 0.25
      };
      tile.resourceId = res.id;
      tile.buildable = false;
      island.resources.push(res);
      window.Scene3D.addResourceMesh(res);
    }

    const plantNames = plants.map((p) => p.name).join('、');
    log(`🌱 島上長出了當季植物：${plantNames}！`, 'good');
  }

  function processNewDay() {
    const cfg = window.GAME_CONFIG;
    state.day += 1;

    const newSeasonIdx = Math.floor(((state.day - 1) / cfg.DAYS_PER_SEASON) % 4);
    if (newSeasonIdx !== state.seasonIdx) {
      if (state.seasonIdx === 3 && newSeasonIdx === 0) {
        state.stats.survivedWinter = true;
      }
      state.seasonIdx = newSeasonIdx;
      const s = cfg.SEASONS[newSeasonIdx];
      window.Scene3D.applySeason(newSeasonIdx);
      updateSeasonalPlants(newSeasonIdx);
      log(`🌍 進入了 ${s.name}${newSeasonIdx === 3 ? '（農田結霜停產，請靠倉庫與漁屋！）' : ''}`, newSeasonIdx === 3 ? 'warn' : 'good');
      if (onSeasonChangeCb) onSeasonChangeCb(newSeasonIdx);
    }

    const season = cfg.SEASONS[state.seasonIdx];
    const diffCfg = cfg.DIFFICULTIES[state.difficulty];
    const housingCap = getHousingCapacity();
    const campfires = state.buildings.filter((b) => b.type === 'campfire' && b.status === 'active').length;
    const isHomeless = state.foxes.length > housingCap;

    const deadFoxes = [];

    for (const fox of state.foxes) {
      fox.age += 1;
      const nextStage = getStageByAge(fox.age);
      if (nextStage !== fox.stage) {
        fox.stage = nextStage;
        const label = cfg.LIFE_STAGES[nextStage].label;
        if (nextStage === 'elder' && fox.jobBuildingId) {
          fox.jobBuildingId = null;
          fox.state = 'idle';
          log(`👴 ${fox.name} 步入老年，從工作退休了。`, 'warn');
        } else {
          log(`🎂 ${fox.name} 長大進入「${label}」時期！`, 'good');
        }
      }

      const foodNeed = state.seasonIdx === 3 ? Math.round(2 * diffCfg.winterHungerMult) : 2;
      let ateWell = false;
      if (state.resources.food >= foodNeed) {
        state.resources.food -= foodNeed;
        fox.hunger = Math.min(100, fox.hunger + 22);
        ateWell = true;
      } else if (state.resources.food > 0) {
        state.resources.food = 0;
        fox.hunger = Math.max(0, fox.hunger - 12);
      } else {
        fox.hunger = Math.max(0, fox.hunger - 28);
      }

      let happyDelta = ateWell ? 4 : -14;
      if (isHomeless) happyDelta -= 10;
      else happyDelta += 3;
      happyDelta += Math.min(8, campfires * 4);
      if (season.coldPenalty > 0 && campfires === 0) happyDelta -= 4;
      fox.happiness = Math.max(0, Math.min(100, fox.happiness + happyDelta));

      let sickRisk = 0;
      if (fox.hunger < 30) sickRisk += 14;
      if (season.coldPenalty > 0 && isHomeless) sickRisk += 16;
      if (fox.happiness < 35) sickRisk += 8;
      if (sickRisk > 0) fox.health = Math.max(0, fox.health - sickRisk);
      else if (ateWell && !isHomeless) fox.health = Math.min(100, fox.health + 10);

      const happyBonus = fox.happiness >= 75 && ateWell ? 10 : fox.happiness >= 60 ? 5 : 0;
      const effectiveLifespan = fox.baseLifespan + happyBonus;

      if (fox.hunger <= 0) {
        deadFoxes.push({ fox, reason: '餓死' });
        state.stats.diedStarve++;
      } else if (fox.health <= 0) {
        deadFoxes.push({ fox, reason: '病死' });
        state.stats.diedSick++;
      } else if (fox.age >= effectiveLifespan) {
        deadFoxes.push({ fox, reason: '老死' });
        state.stats.diedOld++;
      }
    }

    if (deadFoxes.length) {
      const deadIds = new Set(deadFoxes.map((d) => d.fox.id));
      state.foxes = state.foxes.filter((f) => !deadIds.has(f.id));
      for (const d of deadFoxes) {
        log(`🕯️ ${d.fox.name}（${cfg.LIFE_STAGES[d.fox.stage].label}）因「${d.reason}」離開了孤島…`, 'bad');
      }
    }

    const adultM = state.foxes.filter((f) => f.stage === 'adult' && f.gender === 'M');
    const adultF = state.foxes.filter((f) => f.stage === 'adult' && f.gender === 'F');
    const houses = state.buildings.filter((b) => b.type === 'house' && b.status === 'active');
    if (houses.length > 0 && state.foxes.length < housingCap && adultM.length > 0 && adultF.length > 0) {
      const avgHappy = getAverageHappiness();
      const breedChance = avgHappy >= 75 ? 0.34 : avgHappy >= 55 ? 0.2 : 0.08;
      if (Math.random() < breedChance) {
        const home = houses[Math.floor(Math.random() * houses.length)];
        const gender = Math.random() < 0.5 ? 'M' : 'F';
        const usedNames = new Set(state.foxes.map((f) => f.name));
        const baby = createFox(state.nextFoxId++, gender, 0, home.wx + 0.4, home.wz + 0.4, usedNames);
        baby.y = home.height;
        state.foxes.push(baby);
        state.stats.born++;
        log(`🍼 喜訊！小屋裡誕生了一隻可愛的小狐狸「${baby.name}（${gender === 'M' ? '♂' : '♀'}）」！`, 'good');
      }
    }

    checkAchievements();
    checkEndConditions();
    notifyDirty();
  }

  function checkAchievements() {
    const unlock = (id) => {
      if (state.achievements.includes(id)) return;
      state.achievements.push(id);
      const a = window.GAME_CONFIG.ACHIEVEMENTS.find((x) => x.id === id);
      if (a) toast(`🏆 解鎖成就：${a.name}！`);
    };

    if (state.stats.builtCount >= 1) unlock('first_build');
    if (state.stats.born >= 1) unlock('first_baby');
    if (state.foxes.length >= 10) unlock('pop_10');
    if (state.buildings.some((b) => b.level >= 2 && b.status === 'active')) unlock('upgrade_any');
    if (state.stats.survivedWinter) unlock('survive_winter');
    if (state.stats.ironCollected > 0 && state.stats.copperCollected > 0) unlock('mine_master');
    if (getAverageHappiness() >= 90 && state.foxes.length > 0) unlock('happy_island');
    if (state.day >= 30) unlock('day_30');
  }

  function checkEndConditions() {
    if (state.ended) return;
    if (state.foxes.length === 0) {
      state.ended = true;
      state.speed = 0;
      if (onGameEndCb) onGameEndCb(false, state);
    } else if (state.mode === 'goal' && state.targetDays && state.day >= state.targetDays) {
      state.ended = true;
      state.speed = 0;
      if (onGameEndCb) onGameEndCb(true, state);
    }
  }

  function continueAsEndless() {
    if (!state) return;
    state.mode = 'endless';
    state.targetDays = null;
    state.ended = false;
    state.speed = 1;
    log('∞ 已轉為無限模式，繼續帶領狐狸家族繁榮下去吧！', 'good');
    notifyDirty();
  }

  function tick(realDt) {
    if (!state || state.ended || state.speed === 0) return;
    const simDt = Math.min(realDt, 0.1) * state.speed;

    updateFoxes(simDt);

    state.dayProgress += simDt / window.GAME_CONFIG.SECONDS_PER_DAY;
    if (state.dayProgress >= 1) {
      state.dayProgress -= 1;
      processNewDay();
    }

    window.Scene3D.syncFoxes(state.foxes);
  }

  function saveGame() {
    if (!state || !island) return false;
    const payload = {
      state,
      islandResources: island.resources.map((r) => ({ id: r.id, amount: r.amount, subtype: r.subtype }))
    };
    localStorage.setItem(window.GAME_CONFIG.SAVE_KEY, JSON.stringify(payload));
    toast('💾 進度已存檔！下次開啟可繼續遊玩。');
    return true;
  }

  function hasSave() {
    return !!localStorage.getItem(window.GAME_CONFIG.SAVE_KEY);
  }

  function loadGame() {
    const raw = localStorage.getItem(window.GAME_CONFIG.SAVE_KEY);
    if (!raw) return false;
    try {
      const payload = JSON.parse(raw);
      state = payload.state;
      island = window.IslandGenerator.generate(state.sizeKey, state.seed);

      const resMap = new Map(payload.islandResources.map((x) => [x.id, x]));
      for (const r of island.resources) {
        const saved = resMap.get(r.id);
        if (saved) {
          r.amount = saved.amount;
          if (saved.subtype) r.subtype = saved.subtype;
        }
        if (r.amount <= 0) {
          const t = island.tileMap.get(`${r.gx},${r.gz}`);
          if (t) {
            t.resourceId = null;
            t.buildable = t.terrain === 'grass' || t.terrain === 'sand';
          }
        }
      }
      island.resources = island.resources.filter((r) => r.amount > 0);

      for (const b of state.buildings) {
        if (!b.status) b.status = 'active';
        const t = island.tileMap.get(`${b.gx},${b.gz}`);
        if (t) {
          t.buildingId = b.id;
          t.buildable = false;
        }
      }

      window.Scene3D.applySeason(state.seasonIdx);
      window.Scene3D.buildIsland(island);
      for (const b of state.buildings) window.Scene3D.addOrUpdateBuildingMesh(b);
      window.Scene3D.syncFoxes(state.foxes);
      log(`💾 已讀取存檔（第 ${state.day} 天）！`, 'good');
      notifyDirty();
      return true;
    } catch (e) {
      toast('存檔讀取失敗，請開啟新孤島。');
      return false;
    }
  }

  function log(msg, tone) {
    if (onLogCb) onLogCb(msg, tone || 'good');
  }

  function toast(msg) {
    if (onToastCb) onToastCb(msg);
  }

  function notifyDirty() {
    if (onStateDirtyCb) onStateDirtyCb();
  }

  return {
    setCallbacks,
    newGame,
    tick,
    getState: () => state,
    getIsland: () => island,
    getTotalStored,
    getStorageCapacity,
    getHousingCapacity,
    getAverageHappiness,
    getMaxWorkersFor,
    canAfford,
    canPlaceBuilding,
    placeBuilding: (type, tile) => placeBuildingInternal(type, tile, false),
    upgradeBuilding,
    startDemolishBuilding,
    cancelDemolishBuilding,
    getWorkersOf,
    getIdleWorkableFoxes,
    assignWorker,
    unassignWorker,
    continueAsEndless,
    saveGame,
    hasSave,
    loadGame,
    setSpeed: (sp) => {
      if (state) state.speed = sp;
    }
  };
})();
