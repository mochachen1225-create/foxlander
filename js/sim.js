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
    if (age < 15) return 'child';
    if (age < 30) return 'teen';
    if (age < 110) return 'adult';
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
      baseLifespan: 135 + Math.floor(Math.random() * 35),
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
      resources: { flour: 0, ...diffCfg.startResources },
      discoveredSeeds: cfg.SEASONAL_PLANTS.spring.map((p) => p.id),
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
    const startAges = [36, 42, 46, 34, 22];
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

    log('🏝️ 5 隻小狐狸登陸孤島！一年 120 天分四季（每季 30 天），可用最高 16× 倍速遊玩！', 'good');
    notifyDirty();
    return state;
  }

  function getTotalStored() {
    const r = state.resources;
    return r.food + (r.flour || 0) + r.wood + r.stone + r.iron + r.copper + r.clay;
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

  function getPlantMeta(plantId) {
    for (const [seasonId, list] of Object.entries(window.GAME_CONFIG.SEASONAL_PLANTS)) {
      const p = list.find((x) => x.id === plantId);
      if (p) return { plant: p, seasonId };
    }
    return null;
  }

  function discoverSeed(plantId) {
    if (!state || !plantId) return;
    if (!state.discoveredSeeds) state.discoveredSeeds = [];
    if (!state.discoveredSeeds.includes(plantId)) {
      state.discoveredSeeds.push(plantId);
      const meta = getPlantMeta(plantId);
      if (meta) log(`🌱 獲得新果實種子：${meta.plant.name}（可在農田種植！）`, 'good');
    }
  }

  function getScaledCost(type, areaSize) {
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!def) return {};
    const size = areaSize || 1;
    if (!def.scalableArea || size <= 1) return { ...def.cost };
    const sizeCfg = window.GAME_CONFIG.ORCHARD_SIZES.find((s) => s.size === size) || { costMult: size };
    const out = {};
    for (const [k, v] of Object.entries(def.cost)) {
      out[k] = Math.ceil(v * sizeCfg.costMult);
    }
    return out;
  }

  function getFootprintTiles(centerTile, areaSize) {
    const size = areaSize || 1;
    if (!centerTile) return [];
    if (size <= 1) return [centerTile];
    const start = -Math.floor((size - 1) / 2);
    const list = [];
    for (let dx = 0; dx < size; dx++) {
      for (let dz = 0; dz < size; dz++) {
        const t = island.tileMap.get(`${centerTile.gx + start + dx},${centerTile.gz + start + dz}`);
        if (!t) return null; // 超出島嶼範圍
        list.push(t);
      }
    }
    return list;
  }

  function canPlaceBuilding(type, tile, areaSize) {
    if (!tile) return false;
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!def) return false;
    const size = def.scalableArea ? areaSize || 1 : 1;
    const footprint = getFootprintTiles(tile, size);
    if (!footprint || footprint.length !== size * size) return false;
    for (const t of footprint) {
      if (!t.buildable || t.buildingId || t.resourceId) return false;
    }
    if (def.requireNear === 'water' && !footprint.some((t) => t.nearWater)) return false;
    return true;
  }

  function getMaxWorkersFor(b) {
    if (b.status === 'building' || b.status === 'demolishing') return 3;
    if (b.type === 'orchard') {
      const sz = window.GAME_CONFIG.ORCHARD_SIZES.find((s) => s.size === (b.areaSize || 1));
      return sz ? sz.maxWorkers : 2;
    }
    return window.GAME_CONFIG.BUILDINGS[b.type].maxWorkers;
  }

  function placeBuildingInternal(type, tile, isFree, options) {
    const def = window.GAME_CONFIG.BUILDINGS[type];
    const areaSize = def.scalableArea ? (options && options.areaSize) || 1 : 1;
    const cost = getScaledCost(type, areaSize);

    if (!isFree) {
      if (!canPlaceBuilding(type, tile, areaSize)) return null;
      if (!canAfford(cost)) {
        toast('物資不足，無法建造！');
        return null;
      }
      spend(cost);
    }

    const footprint = getFootprintTiles(tile, areaSize) || [tile];
    const cx = footprint.reduce((s, t) => s + t.wx, 0) / footprint.length;
    const cz = footprint.reduce((s, t) => s + t.wz, 0) / footprint.length;
    const avgH = footprint.reduce((s, t) => s + t.height, 0) / footprint.length;

    const b = {
      id: state.nextBuildingId++,
      type,
      level: 1,
      areaSize,
      tiles: footprint.map((t) => ({ gx: t.gx, gz: t.gz })),
      costPaid: cost,
      status: isFree ? 'active' : 'building',
      progress: isFree ? 1 : 0,
      lastVisualStep: 0,
      gx: tile.gx,
      gz: tile.gz,
      wx: cx,
      wz: cz,
      height: avgH
    };

    if (type === 'orchard') {
      b.orchardCrop = 'auto';
    } else if (type === 'farm') {
      b.farmCropId = (state.discoveredSeeds && state.discoveredSeeds[0]) || 'strawberry';
      b.farmStage = 'get_seed';
      b.farmProgress = 0;
    }

    for (const t of footprint) {
      t.buildingId = b.id;
      t.buildable = false;
    }
    state.buildings.push(b);
    window.Scene3D.addOrUpdateBuildingMesh(b);

    if (!isFree) {
      const autoAssigned = assignWorker(b.id, true);
      const areaLabel = def.scalableArea ? `（${areaSize}×${areaSize}）` : '';
      log(
        `🏗️ 開始建造「${def.name}${areaLabel}」${autoAssigned ? '（已自動派 1 隻狐狸動工）' : '（請指派狐狸去施工！）'}`,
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
    const paid = b.costPaid || def.cost;

    // 退還 50% 木材、石頭與黏土
    if (paid.wood) addResource('wood', Math.max(1, Math.floor(paid.wood * 0.5)));
    if (paid.stone) addResource('stone', Math.max(1, Math.floor(paid.stone * 0.5)));
    if (paid.clay) addResource('clay', Math.max(1, Math.floor(paid.clay * 0.5)));

    for (const f of state.foxes) {
      if (f.jobBuildingId === b.id) {
        f.jobBuildingId = null;
        f.state = 'idle';
      }
    }
    const occupied = b.tiles && b.tiles.length ? b.tiles : [{ gx: b.gx, gz: b.gz }];
    for (const pos of occupied) {
      const tile = island.tileMap.get(`${pos.gx},${pos.gz}`);
      if (tile) {
        tile.buildingId = null;
        tile.buildable = tile.terrain === 'grass' || tile.terrain === 'sand';
      }
    }
    state.buildings.splice(idx, 1);
    window.Scene3D.removeBuildingMesh(b.id);
    log(`✅ 「${def.name}」拆除完成並回收了部分物資。`, 'warn');
    notifyDirty();
  }

  function setFarmCrop(buildingId, plantId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.type !== 'farm') return false;
    b.farmCropId = plantId;
    b.farmStage = 'get_seed';
    b.farmProgress = 0;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    notifyDirty();
    return true;
  }

  function setOrchardCrop(buildingId, cropId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.type !== 'orchard') return false;
    b.orchardCrop = cropId;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    notifyDirty();
    return true;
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

  function findNearestResource(wx, wz, resType, maxRadius) {
    let best = null;
    let bestDist = Infinity;
    for (const r of island.resources) {
      if (r.type !== resType || r.amount <= 0) continue;
      const d = Math.hypot(r.wx - wx, r.wz - wz);
      if (maxRadius && d > maxRadius) continue;
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  function countResourcesInRadius(wx, wz, resType, radius) {
    let count = 0;
    for (const r of island.resources) {
      if (r.type !== resType || r.amount <= 0) continue;
      if (Math.hypot(r.wx - wx, r.wz - wz) <= radius) count++;
    }
    return count;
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

        // 農田五階段種植過程：取種子 → 種下 → 到達季節 → 生長 → 採摘
        if (b.type === 'farm') {
          const meta = getPlantMeta(b.farmCropId) || getPlantMeta('strawberry');
          const targetSeason = meta ? meta.seasonId : 'spring';
          const isRightSeason = season.id === targetSeason;

          if (!b.farmStage) b.farmStage = 'get_seed';
          if (typeof b.farmProgress !== 'number') b.farmProgress = 0;

          if (b.farmStage === 'waiting_season') {
            if (isRightSeason) {
              b.farmStage = 'growing';
              b.farmProgress = 0;
              window.Scene3D.addOrUpdateBuildingMesh(b);
              notifyDirty();
            } else {
              wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.55);
              continue;
            }
          }

          if (fox.state === 'toWarehouse') {
            const wh = findNearestBuilding(fox.x, fox.z, 'warehouse');
            const tx = wh ? wh.wx : island.hubTile.wx;
            const tz = wh ? wh.wz : island.hubTile.wz;
            if (moveFoxToward(fox, tx + 0.35, tz + 0.35, dt, moveSpeed)) {
              if (fox.carrying > 0 && fox.carryType) {
                addResource(fox.carryType, fox.carrying);
              }
              fox.carrying = 0;
              fox.carryType = null;
              fox.energy = Math.max(0, fox.energy - 5);
              fox.state = 'idle';
              notifyDirty();
            }
            continue;
          }

          const arrived = moveFoxToward(fox, b.wx + 0.3, b.wz + 0.3, dt, moveSpeed);
          if (arrived) {
            fox.isMoving = false;
            fox.energy = Math.max(0, fox.energy - dt * 4.0);
            const stageDurations = { get_seed: 2.8, planting: 3.2, growing: 5.5, harvesting: 2.6 };
            const dur = stageDurations[b.farmStage] || 3.5;
            b.farmProgress += (dt * stageCfg.workRate) / dur;

            if (b.farmProgress >= 1) {
              b.farmProgress = 0;
              if (b.farmStage === 'get_seed') {
                b.farmStage = 'planting';
              } else if (b.farmStage === 'planting') {
                b.farmStage = isRightSeason ? 'growing' : 'waiting_season';
              } else if (b.farmStage === 'growing') {
                b.farmStage = 'harvesting';
              } else if (b.farmStage === 'harvesting') {
                const baseYield = meta ? meta.plant.yield + 3 : def.yieldPerTrip;
                fox.carrying = Math.max(4, Math.round(baseYield * (season.farmMultiplier || 1)));
                fox.carryType = 'food';
                fox.state = 'toWarehouse';
                b.farmStage = 'get_seed';
              }
              window.Scene3D.addOrUpdateBuildingMesh(b);
              notifyDirty();
            }
          }
          continue;
        }

        // 果園依指定果樹／茶樹與季節生長
        if (b.type === 'orchard') {
          const cropCfg = window.GAME_CONFIG.ORCHARD_CROPS.find((c) => c.id === (b.orchardCrop || 'auto'));
          if (cropCfg && cropCfg.season && cropCfg.season !== season.id) {
            fox.state = 'idle';
            wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.55);
            continue;
          }
        }

        if (fox.state === 'idle') {
          if (def.resourceType) {
            const res = findNearestResource(b.wx, b.wz, def.resourceType, def.gatherRadius || null);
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
                // 果子依當季品種決定採集產量，並自動解鎖該果實種子
                if (res.type === 'berry') {
                  discoverSeed(res.subtype);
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
            } else if (b.type === 'orchard') {
              const szCfg = window.GAME_CONFIG.ORCHARD_SIZES.find((s) => s.size === (b.areaSize || 1)) || { yieldMult: 1 };
              yieldAmt = Math.round(def.yieldPerTrip * szCfg.yieldMult);
            } else if (b.type === 'windmill') {
              // 風車磨麵粉：若有糧食則磨出雙倍麵粉，否則磨野生穀物
              if (state.resources.food >= 2) {
                state.resources.food -= 2;
                yieldAmt = 4;
              } else {
                yieldAmt = 2;
              }
              carryType = 'flour';
            } else if (b.type === 'kitchen') {
              // 狐狸廚房煮飯：若有麵粉則烤成美味大餐（+5食物）
              if ((state.resources.flour || 0) >= 1) {
                state.resources.flour -= 1;
                yieldAmt = 5;
              } else {
                yieldAmt = 3;
              }
              carryType = 'food';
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

    // 換季時自動解鎖當季島上果實種子，並刷新果園外觀
    for (const p of plants) discoverSeed(p.id);
    for (const b of state.buildings) {
      if (b.type === 'orchard' || b.type === 'farm') {
        window.Scene3D.addOrUpdateBuildingMesh(b);
      }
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
      log(`🌍 進入了 ${s.name}${newSeasonIdx === 3 ? '（記得備妥存糧、營火與岸邊漁屋！）' : ''}`, newSeasonIdx === 3 ? 'warn' : 'good');
      if (onSeasonChangeCb) onSeasonChangeCb(newSeasonIdx);
    }

    const season = cfg.SEASONS[state.seasonIdx];
    const diffCfg = cfg.DIFFICULTIES[state.difficulty];
    const housingCap = getHousingCapacity();
    const activeB = state.buildings.filter((b) => b.status === 'active');
    const campfires = activeB.filter((b) => b.type === 'campfire').length;
    const swings = activeB.filter((b) => b.type === 'swing').length;
    const gardens = activeB.filter((b) => b.type === 'garden').length;
    const staffedKitchens = activeB.filter((b) => b.type === 'kitchen' && getWorkersOf(b.id).length > 0).length;
    const hasFlourVariety = (state.resources.flour || 0) > 0;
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
      happyDelta += Math.min(10, swings * 5);
      happyDelta += Math.min(8, gardens * 4);
      happyDelta += Math.min(10, staffedKitchens * 6);
      if (hasFlourVariety) happyDelta += 4; // 風車磨麵粉增加食物種類，幸福值提升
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

    // 高倍速（8x / 16x）時分段更新狐狸，避免一次跳太遠
    const steps = state.speed >= 8 ? 4 : state.speed >= 4 ? 2 : 1;
    const subDt = simDt / steps;
    for (let i = 0; i < steps; i++) {
      updateFoxes(subDt);
    }

    state.dayProgress += simDt / window.GAME_CONFIG.SECONDS_PER_DAY;
    while (state.dayProgress >= 1 && !state.ended) {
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

      if (!state.resources.flour) state.resources.flour = 0;
      if (!state.discoveredSeeds) state.discoveredSeeds = window.GAME_CONFIG.SEASONAL_PLANTS.spring.map((p) => p.id);

      for (const b of state.buildings) {
        if (!b.status) b.status = 'active';
        const occupied = b.tiles && b.tiles.length ? b.tiles : [{ gx: b.gx, gz: b.gz }];
        for (const pos of occupied) {
          const t = island.tileMap.get(`${pos.gx},${pos.gz}`);
          if (t) {
            t.buildingId = b.id;
            t.buildable = false;
          }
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
    getScaledCost,
    getFootprintTiles,
    getPlantMeta,
    countResourcesInRadius,
    canAfford,
    canPlaceBuilding,
    placeBuilding: (type, tile, options) => placeBuildingInternal(type, tile, false, options),
    setFarmCrop,
    setOrchardCrop,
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
