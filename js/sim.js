// Fox Lander 孤島聚落生存模擬引擎 (v2.0.0)
// 支援：開局無建築露宿、材料分級住宅、河流架橋與懸崖繞路尋路、採集範圍自訂、診所/醫院防病死、雙人模式
window.FoxSim = (function () {
  let state = null;
  let island = null;
  let onLogCb = null;
  let onToastCb = null;
  let onSeasonChangeCb = null;
  let onGameEndCb = null;
  let onStateDirtyCb = null;
  let pathVersion = 1; // 每次建橋／拆橋遞增，讓狐狸重算路線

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

  function createFox(id, gender, age, x, z, usedNames, owner) {
    const stage = getStageByAge(age);
    const name = randomFoxName(gender, usedNames);
    usedNames.add(name);
    return {
      id,
      owner: owner || 1,
      name,
      gender,
      age,
      baseLifespan: 135 + Math.floor(Math.random() * 35),
      stage,
      hunger: 88,
      health: 100,
      baseHappiness: 75,
      happiness: 75,
      energy: 100,
      isSick: false,
      hasShelter: false,
      homeBuildingId: null,
      autoAssignHome: true,
      sleepingOutside: false,
      jobBuildingId: null,
      state: 'idle',
      action: 'idle_stand',
      idlePose: 'stand',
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
      wanderTimer: 1 + Math.random() * 2,
      path: null,
      pathKey: '',
      pathVer: 0
    };
  }

  function isTwoPlayerVersus() {
    return state && state.mode === 'two_player' && state.twoPlayerSub === 'versus';
  }

  function isTwoPlayer() {
    return state && state.mode === 'two_player';
  }

  function emptyResBucket() {
    return { food: 0, flour: 0, wood: 0, stone: 0, iron: 0, copper: 0, clay: 0 };
  }

  function sumResBucket(r) {
    if (!r) return 0;
    return (r.food || 0) + (r.flour || 0) + (r.wood || 0) + (r.stone || 0) + (r.iron || 0) + (r.copper || 0) + (r.clay || 0);
  }

  function clampStartResources(raw, cap) {
    const keys = ['food', 'flour', 'wood', 'stone', 'iron', 'copper', 'clay'];
    const out = emptyResBucket();
    let total = 0;
    for (const k of keys) {
      out[k] = Math.max(0, Math.floor((raw && raw[k]) || 0));
      total += out[k];
    }
    if (total > cap && total > 0) {
      const ratio = cap / total;
      let nextTotal = 0;
      for (const k of keys) {
        out[k] = Math.floor(out[k] * ratio);
        nextTotal += out[k];
      }
      // 確保總量絕不超過上限
      let overflow = nextTotal - cap;
      for (let i = 0; i < keys.length && overflow > 0; i++) {
        const take = Math.min(out[keys[i]], overflow);
        out[keys[i]] -= take;
        overflow -= take;
      }
    }
    return out;
  }

  function getResBucket(owner) {
    if (!state) return null;
    if (isTwoPlayerVersus() && owner === 2) return state.p2Resources;
    return state.resources;
  }

  function getInitialSupplyZone(owner) {
    if (!state || !Array.isArray(state.initialSupplies)) return null;
    const targetOwner = isTwoPlayerVersus() && owner === 2 ? 2 : 1;
    return state.initialSupplies.find((z) => z.owner === targetOwner) || null;
  }

  function getInitialSupplyTotal(owner) {
    const z = getInitialSupplyZone(owner);
    if (!z || z.exhausted) return 0;
    return sumResBucket(z.resources);
  }

  function getDisplayResources(owner) {
    const own = owner || (state && state.activePlayer) || 1;
    const wh = getResBucket(own) || emptyResBucket();
    const z = getInitialSupplyZone(own);
    const initR = z && !z.exhausted && z.resources ? z.resources : emptyResBucket();
    return {
      food: (wh.food || 0) + (initR.food || 0),
      flour: (wh.flour || 0) + (initR.flour || 0),
      wood: (wh.wood || 0) + (initR.wood || 0),
      stone: (wh.stone || 0) + (initR.stone || 0),
      iron: (wh.iron || 0) + (initR.iron || 0),
      copper: (wh.copper || 0) + (initR.copper || 0),
      clay: (wh.clay || 0) + (initR.clay || 0)
    };
  }

  function checkInitialSupplyExhausted(zone) {
    if (!zone || zone.exhausted) return;
    if (sumResBucket(zone.resources) <= 0) {
      zone.exhausted = true;
      const t = island && island.tileMap.get(`${zone.gx},${zone.gz}`);
      if (t) {
        t.supplyZoneId = null;
        if (!t.buildingId && !t.resourceId) {
          t.buildable = t.terrain === 'grass' || t.terrain === 'sand';
        }
        invalidatePaths();
      }
      if (window.Scene3D && window.Scene3D.syncInitialSupplies) {
        window.Scene3D.syncInitialSupplies(state.initialSupplies);
      }
      const pTag = isTwoPlayerVersus() ? `[P${zone.owner}] ` : '';
      log(`${pTag}📦 初始物資放置區已全部用盡！該地無法再放置物資，請建造「物資倉庫」才能繼續採集與儲存物資。`, 'warn');
    } else if (window.Scene3D && window.Scene3D.syncInitialSupplies) {
      window.Scene3D.syncInitialSupplies(state.initialSupplies);
    }
  }

  function newGame(options) {
    const cfg = window.GAME_CONFIG;
    let mode = options.mode || 'endless';
    let difficulty = options.difficulty || 'normal';
    let sizeKey = options.sizeKey || 'medium';
    let targetDays = null;
    let levelName = null;
    let twoPlayerSub = options.twoPlayerSub || 'coop';

    if (mode === 'goal') {
      const lv = cfg.GOAL_LEVELS[options.levelIdx || 0] || cfg.GOAL_LEVELS[0];
      difficulty = lv.difficulty;
      sizeKey = lv.size;
      targetDays = lv.targetDays;
      levelName = lv.name;
    } else if (mode === 'two_player') {
      sizeKey = options.sizeKey || 'large';
      if (twoPlayerSub === 'versus') {
        targetDays = cfg.TWO_PLAYER_MODES.versus.targetDays;
        levelName = cfg.TWO_PLAYER_MODES.versus.name;
      } else {
        levelName = cfg.TWO_PLAYER_MODES.coop.name;
      }
    }

    const requestedShape = mode === 'two_player' && twoPlayerSub === 'versus' ? 'versus_twin' : (options.shapeKey || 'random');
    island = window.IslandGenerator.generate(sizeKey, options.seed, requestedShape);
    const diffCfg = cfg.DIFFICULTIES[difficulty] || cfg.DIFFICULTIES.normal;
    pathVersion = 1;

    state = {
      mode,
      twoPlayerSub,
      activePlayer: 1,
      difficulty,
      sizeKey,
      shapeKey: island.shapeKey,
      shapeLabel: island.shapeLabel,
      targetDays,
      levelName,
      seed: island.seed,
      day: 1,
      dayProgress: 0,
      seasonIdx: 0,
      speed: 1,
      ended: false,
      resources: emptyResBucket(), // 倉庫內儲存的新物資（蓋好物資倉庫前為 0）
      p2Resources: mode === 'two_player' && twoPlayerSub === 'versus' ? emptyResBucket() : null,
      initialSupplies: [], // 初始物資放置區（僅供領取，用完後無法再存放物資）
      discoveredSeeds: ['strawberry', 'blueberry', 'persimmon', 'snowberry'],
      buildings: [], // 開局島上完全沒有任何建築，全部由玩家自行設置！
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
        bridgesBuilt: 0,
        ironCollected: 0,
        copperCollected: 0,
        survivedWinter: false,
        demolishedCount: 0,
        rotateCount: 0,
        used16x: false,
        builtAtNight: false,
        followSeconds: 0,
        versusBuilt: false
      }
    };

    const usedNames = new Set();
    const initCap = cfg.INITIAL_SUPPLY_CAP || 160;

    function createInitialSupplyAt(owner, nearTile) {
      const candidates = findSafeLandSpawnTiles(nearTile, 12);
      // 挑選緊鄰初始聚落、但不與中心點完全重疊的乾淨陸地格作為初始物資放置區
      const chosen =
        candidates.find((t) => Math.hypot(t.wx - nearTile.wx, t.wz - nearTile.wz) >= 0.9 && Math.hypot(t.wx - nearTile.wx, t.wz - nearTile.wz) <= 2.4 && t.buildable && !t.supplyZoneId) ||
        candidates.find((t) => t.key !== nearTile.key && t.buildable && !t.supplyZoneId) ||
        candidates[0] ||
        nearTile;
      const startRes = clampStartResources(diffCfg.startResources, initCap);
      const zone = {
        id: `init_supply_${owner}`,
        owner,
        gx: chosen.gx,
        gz: chosen.gz,
        wx: chosen.wx,
        wz: chosen.wz,
        height: chosen.height,
        capacity: initCap,
        resources: startRes,
        exhausted: false
      };
      chosen.supplyZoneId = zone.id;
      chosen.buildable = false;
      state.initialSupplies.push(zone);
      return zone;
    }

    function spawnTeam(owner, tile, count) {
      const genders = [];
      for (let i = 0; i < count; i++) genders.push(Math.random() < 0.5 ? 'M' : 'F');
      if (genders.every((g) => g === 'M')) genders[0] = 'F';
      if (genders.every((g) => g === 'F')) genders[0] = 'M';
      const startAges = [36, 42, 46, 34, 22];
      // 初始狐狸聚集在一起：圍繞初始登陸營地緊密排列，且彼此保持安全間距不重疊
      const safeTiles = findSafeLandSpawnTiles(tile, Math.max(count + 4, 9));
      const anchor = safeTiles[0] || tile;
      const placed = [];
      const minGap = 0.58;

      for (let i = 0; i < count; i++) {
        let fx = anchor.wx;
        let fz = anchor.wz;
        let foundSpot = false;
        // 優先在營地中心周圍 0.55~1.35 格內緊密環狀聚集
        for (let ring = 0; ring < 3 && !foundSpot; ring++) {
          const rad = ring === 0 ? 0.58 : ring === 1 ? 0.96 : 1.32;
          const slots = ring === 0 ? Math.max(count, 5) : 10;
          for (let s = 0; s < slots; s++) {
            const ang = (s / slots) * Math.PI * 2 + i * 0.25;
            const cx = anchor.wx + Math.cos(ang) * rad;
            const cz = anchor.wz + Math.sin(ang) * rad;
            const t = worldToTile(cx, cz);
            if (!t || !isDryLandTile(t)) continue;
            if (placed.some((p) => Math.hypot(p.x - cx, p.z - cz) < minGap)) continue;
            fx = cx;
            fz = cz;
            foundSpot = true;
            break;
          }
        }
        if (!foundSpot) {
          const spTile = safeTiles[i % safeTiles.length] || anchor;
          fx = spTile.wx;
          fz = spTile.wz;
        }
        placed.push({ x: fx, z: fz });
        const f = createFox(state.nextFoxId++, genders[i], startAges[i % startAges.length], fx, fz, usedNames, owner);
        f.y = Math.max(0.2, island.sampleTerrain(fx, fz).height);
        state.foxes.push(f);
      }
      return anchor;
    }

    if (mode === 'two_player') {
      const p1Anchor = spawnTeam(1, island.hubTile, 4);
      createInitialSupplyAt(1, p1Anchor);
      const p2Anchor = spawnTeam(2, island.p2HubTile || island.hubTile, 4);
      if (twoPlayerSub === 'versus') {
        createInitialSupplyAt(2, p2Anchor);
      }
    } else {
      const p1Anchor = spawnTeam(1, island.hubTile, 5);
      createInitialSupplyAt(1, p1Anchor);
    }

    assignShelterSlots();

    window.Scene3D.applySeason(0);
    window.Scene3D.buildIsland(island);
    if (window.Scene3D.syncInitialSupplies) window.Scene3D.syncInitialSupplies(state.initialSupplies);
    window.Scene3D.syncFoxes(state.foxes);

    if (mode === 'two_player') {
      log(
        `👥 雙人模式開始（${levelName}｜地圖：${island.shapeLabel}）！初始物資已放在營地旁，快先蓋「物資倉庫」才能開始採集與儲存新物資！`,
        'good'
      );
    } else {
      log(
        `🏝️ 5 隻小狐狸已聚集登陸「${island.shapeLabel}」！初始物資放在營地旁（僅供領取），請先建造「物資倉庫」才能繼續採集與儲存新物資！`,
        'good'
      );
    }
    notifyDirty();
    return state;
  }

  // ==================== 網格尋路（物件碰撞、木橋欄杆方向限制、懸崖繞路、快取加速） ====================
  let reachableCacheVer = -1;
  let reachableCache = new Map();

  function invalidatePaths() {
    pathVersion++;
    reachableCache.clear();
    reachableCacheVer = pathVersion;
  }

  function worldToTile(wx, wz) {
    if (!island) return null;
    const gx = Math.floor(wx + island.gridSize / 2);
    const gz = Math.floor(wz + island.gridSize / 2);
    return island.tileMap.get(`${gx},${gz}`) || null;
  }

  function getActiveBridgeOnTile(tile) {
    if (!tile || !tile.buildingId || !state) return null;
    const b = state.buildings.find((x) => x.id === tile.buildingId);
    return b && b.type === 'bridge' && b.status === 'active' ? b : null;
  }

  function hasActiveBridgeOnTile(tile) {
    return !!getActiveBridgeOnTile(tile);
  }

  function isDryLandTile(tile) {
    if (!tile) return false;
    if (tile.terrain !== 'grass' && tile.terrain !== 'sand') return false;
    if (tile.buildingId || tile.resourceId || tile.supplyZoneId) return false;
    return true;
  }

  function isWalkableTile(tile) {
    if (!tile) return false;
    if (tile.terrain === 'cliff' || tile.terrain === 'ocean') return false; // 懸崖與海面不可通行
    if (tile.terrain === 'river') {
      return hasActiveBridgeOnTile(tile); // 河流沒橋不能過，有完工木橋才可通過！
    }
    if (tile.buildingId) {
      return hasActiveBridgeOnTile(tile); // 一般建築不可穿過！
    }
    if (tile.resourceId || tile.supplyZoneId) return false; // 樹木、果樹、果叢、礦脈、黏土與初始物資放置區不可穿過！
    return true;
  }

  // 檢查兩相鄰格之間是否可通行（木橋不可穿過兩側欄杆，只能沿橋面軸向進出）
  function canStepBetween(fromTile, toTile) {
    if (!fromTile || !toTile) return false;
    const dx = toTile.gx - fromTile.gx;
    const dz = toTile.gz - fromTile.gz;
    if (Math.abs(dx) + Math.abs(dz) !== 1) return false;

    const bFrom = getActiveBridgeOnTile(fromTile);
    if (bFrom) {
      const rot = ((bFrom.rotation || 0) % 4 + 4) % 4;
      // rotation 0/2：欄杆在 ±Z，僅允許沿 X 軸（dx !== 0）進出
      // rotation 1/3：欄杆在 ±X，僅允許沿 Z 軸（dz !== 0）進出
      if ((rot === 0 || rot === 2) && dz !== 0) return false;
      if ((rot === 1 || rot === 3) && dx !== 0) return false;
    }

    const bTo = getActiveBridgeOnTile(toTile);
    if (bTo) {
      const rot = ((bTo.rotation || 0) % 4 + 4) % 4;
      if ((rot === 0 || rot === 2) && dz !== 0) return false;
      if ((rot === 1 || rot === 3) && dx !== 0) return false;
    }

    return true;
  }

  function findSafeLandSpawnTiles(centerTile, count) {
    if (!island) return [];
    let seedTile = isDryLandTile(centerTile) ? centerTile : null;
    if (!seedTile) {
      seedTile = island.tiles
        .filter((t) => isDryLandTile(t))
        .sort((a, b) => Math.hypot(a.wx - (centerTile ? centerTile.wx : 0), a.wz - (centerTile ? centerTile.wz : 0)) - Math.hypot(b.wx - (centerTile ? centerTile.wx : 0), b.wz - (centerTile ? centerTile.wz : 0)))[0];
    }
    if (!seedTile) return centerTile ? [centerTile] : [];

    const result = [];
    const visited = new Set([seedTile.key]);
    const queue = [seedTile];
    let head = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < queue.length && result.length < Math.max(count, 8)) {
      const cur = queue[head++];
      if (isDryLandTile(cur)) result.push(cur);
      for (const [dx, dz] of dirs) {
        const nb = island.tileMap.get(`${cur.gx + dx},${cur.gz + dz}`);
        if (!nb || visited.has(nb.key)) continue;
        if (nb.terrain !== 'grass' && nb.terrain !== 'sand') continue;
        visited.add(nb.key);
        queue.push(nb);
      }
    }
    return result.length ? result : [seedTile];
  }

  function findNearestWalkableTile(wx, wz) {
    const start = worldToTile(wx, wz);
    if (start && isWalkableTile(start)) return start;
    if (!island) return null;
    let best = null;
    let bestDist = Infinity;
    for (const t of island.tiles) {
      if (!isWalkableTile(t)) continue;
      const d = Math.hypot(t.wx - wx, t.wz - wz);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  function nudgeFoxesOutOfTiles(tilesList) {
    if (!state || !tilesList || !tilesList.length) return;
    const blockedKeys = new Set(tilesList.map((t) => t.key));
    for (const f of state.foxes) {
      const cur = worldToTile(f.x, f.z);
      if (cur && blockedKeys.has(cur.key)) {
        const safe = findNearestWalkableTile(f.x, f.z);
        if (safe) {
          f.x = safe.wx;
          f.z = safe.wz;
          f.y = Math.max(0.18, island.sampleTerrain(f.x, f.z).height);
          f.path = null;
        }
      }
    }
  }

  function getAcceptTileKeys(goalTile, allowAdjacent, includeDiagonals) {
    const acceptKey = new Set();
    if (!goalTile) return acceptKey;
    if (isWalkableTile(goalTile)) {
      acceptKey.add(goalTile.key);
    }
    if (allowAdjacent || !acceptKey.size) {
      if (!allowAdjacent) return acceptKey;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      // 若目標屬於多格建築，所有佔地格的外圍相鄰可走格都算到達！
      let sourceTiles = [goalTile];
      if (goalTile.buildingId && state) {
        const b = state.buildings.find((x) => x.id === goalTile.buildingId);
        if (b && b.tiles && b.tiles.length) {
          sourceTiles = b.tiles.map((p) => island.tileMap.get(`${p.gx},${p.gz}`)).filter(Boolean);
        }
      }
      for (const st of sourceTiles) {
        for (const [dx, dz] of dirs) {
          const nb = island.tileMap.get(`${st.gx + dx},${st.gz + dz}`);
          if (nb && isWalkableTile(nb)) acceptKey.add(nb.key);
        }
      }
      // 若上下左右四格全被包圍（或被要求嘗試對角格），允許站到對角相鄰格施工或領物資
      if (includeDiagonals || acceptKey.size === 0) {
        const diags = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (const st of sourceTiles) {
          for (const [dx, dz] of diags) {
            const nb = island.tileMap.get(`${st.gx + dx},${st.gz + dz}`);
            if (nb && isWalkableTile(nb)) acceptKey.add(nb.key);
          }
        }
      }
    }
    return acceptKey;
  }

  function getReachableSet(startTile) {
    if (!startTile) return new Set();
    if (reachableCacheVer !== pathVersion) {
      reachableCache.clear();
      reachableCacheVer = pathVersion;
    }
    const cached = reachableCache.get(startTile.key);
    if (cached) return cached;

    const visited = new Set([startTile.key]);
    const queue = [startTile];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const [dx, dz] of dirs) {
        const nb = island.tileMap.get(`${cur.gx + dx},${cur.gz + dz}`);
        if (!nb || visited.has(nb.key)) continue;
        if (!isWalkableTile(nb)) continue;
        if (!canStepBetween(cur, nb)) continue;
        visited.add(nb.key);
        queue.push(nb);
      }
    }
    // 限制快取大小避免記憶體增長
    if (reachableCache.size > 64) reachableCache.clear();
    reachableCache.set(startTile.key, visited);
    return visited;
  }

  function findPath(startTile, goalTile, allowAdjacent, includeDiagonals) {
    if (!startTile || !goalTile) return null;
    const acceptKey = getAcceptTileKeys(goalTile, !!allowAdjacent, !!includeDiagonals);
    if (acceptKey.size === 0) return null;
    if (acceptKey.has(startTile.key)) return [{ wx: startTile.wx, wz: startTile.wz }];

    const queue = [startTile];
    const cameFrom = new Map();
    cameFrom.set(startTile.key, null);
    let foundTile = null;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      if (acceptKey.has(cur.key)) {
        foundTile = cur;
        break;
      }
      for (const [dx, dz] of dirs) {
        const nb = island.tileMap.get(`${cur.gx + dx},${cur.gz + dz}`);
        if (!nb || cameFrom.has(nb.key)) continue;
        if (!isWalkableTile(nb)) continue;
        if (!canStepBetween(cur, nb)) continue;
        cameFrom.set(nb.key, cur);
        queue.push(nb);
      }
    }

    if (!foundTile) {
      if (allowAdjacent && !includeDiagonals) {
        return findPath(startTile, goalTile, true, true);
      }
      return null;
    }

    const path = [];
    let cur = foundTile;
    while (cur && cur.key !== startTile.key) {
      path.push({ wx: cur.wx, wz: cur.wz });
      cur = cameFrom.get(cur.key);
    }
    path.reverse();
    return path;
  }

  function canFoxReach(fox, tx, tz, allowAdjacent) {
    const stTile = worldToTile(fox.x, fox.z) || findNearestWalkableTile(fox.x, fox.z);
    const gTile = worldToTile(tx, tz);
    if (!stTile || !gTile) return false;
    const reach = getReachableSet(stTile);
    const acceptKey = getAcceptTileKeys(gTile, !!allowAdjacent, false);
    for (const k of acceptKey) {
      if (reach.has(k)) return true;
    }
    if (allowAdjacent) {
      const diagKey = getAcceptTileKeys(gTile, true, true);
      for (const k of diagKey) {
        if (reach.has(k)) return true;
      }
    }
    return false;
  }

  function moveFoxToward(fox, tx, tz, dt, speed, allowAdjacent) {
    let startTile = worldToTile(fox.x, fox.z);
    if (!startTile || !isWalkableTile(startTile)) {
      const safe = findNearestWalkableTile(fox.x, fox.z);
      if (safe) {
        fox.x = safe.wx;
        fox.z = safe.wz;
        fox.y = Math.max(0.18, island.sampleTerrain(fox.x, fox.z).height);
        startTile = safe;
        fox.path = null;
      } else {
        fox.isMoving = false;
        return 'blocked';
      }
    }

    const goalTile = worldToTile(tx, tz);
    if (!goalTile) {
      fox.isMoving = false;
      return 'blocked';
    }

    const acceptKey = getAcceptTileKeys(goalTile, !!allowAdjacent, false);
    if (acceptKey.has(startTile.key)) {
      // 已經站在目標格或緊鄰目標的可通行格上即視為到達，避免防重疊排斥把狐狸推離格心造成永遠無法動工或交貨
      fox.isMoving = false;
      fox.path = null;
      return 'arrived';
    }
    if (allowAdjacent) {
      const reach = getReachableSet(startTile);
      let anyCardinalReachable = false;
      for (const k of acceptKey) {
        if (reach.has(k)) {
          anyCardinalReachable = true;
          break;
        }
      }
      if (!anyCardinalReachable && getAcceptTileKeys(goalTile, true, true).has(startTile.key)) {
        fox.isMoving = false;
        fox.path = null;
        return 'arrived';
      }
    }

    const key = `${goalTile.key}|${allowAdjacent ? 1 : 0}`;
    const staleWaypoint =
      fox.path && fox.path.length > 0 && Math.hypot(fox.path[0].wx - fox.x, fox.path[0].wz - fox.z) > 1.65;
    if (!fox.path || fox.pathKey !== key || fox.pathVer !== pathVersion || staleWaypoint) {
      const computed = findPath(startTile, goalTile, !!allowAdjacent);
      if (!computed) {
        fox.isMoving = false;
        fox.path = null;
        return 'blocked';
      }
      fox.path = computed;
      fox.pathKey = key;
      fox.pathVer = pathVersion;
    }

    if (!fox.path.length) {
      fox.isMoving = false;
      fox.vx = 0;
      fox.vz = 0;
      return 'arrived';
    }

    const wp = fox.path[0];
    const dx = wp.wx - fox.x;
    const dz = wp.wz - fox.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.26) {
      fox.path.shift();
      if (!fox.path.length) {
        fox.isMoving = false;
        fox.vx = 0;
        fox.vz = 0;
        return 'arrived';
      }
      return 'moving';
    }

    const dirX = dx / dist;
    const dirZ = dz / dist;
    // 右手法線向量（靠右禮讓規則：兩隻迎面相遇的狐狸會各自往自己的右側閃避，絕不正面對撞）
    const rightX = -dirZ;
    const rightZ = dirX;

    // 每隻狐狸帶有些微個人車道偏移（±0.10），同向結伴走也不會疊成一直線
    const onBridgeNow = !!(startTile && startTile.terrain === 'river' && hasActiveBridgeOnTile(startTile));
    const laneScale = onBridgeNow ? 0.04 : 0.05;
    const laneOffset = (((fox.id || 1) % 5) - 2) * laneScale;
    let steerX = rightX * laneOffset * 0.45;
    let steerZ = rightZ * laneOffset * 0.45;

    // 前瞻避障：偵測前方 1.05 格內的其他狐狸並平滑繞行
    const avoidRadius = onBridgeNow ? 0.68 : 1.05;
    const foxes = state ? state.foxes : null;
    if (foxes && foxes.length > 1) {
      for (let i = 0; i < foxes.length; i++) {
        const other = foxes[i];
        if (other === fox) continue;
        const rx = other.x - fox.x;
        const rz = other.z - fox.z;
        const d = Math.hypot(rx, rz);
        if (d < 0.001 || d >= avoidRadius) continue;

        const ahead = rx * dirX + rz * dirZ;
        if (ahead < -0.12) continue; // 已在身後不需避讓
        const lat = rx * rightX + rz * rightZ;
        if (Math.abs(lat) > (onBridgeNow ? 0.45 : 0.72)) continue;

        const weight = (1 - d / avoidRadius);
        const strength = weight * (onBridgeNow ? 0.85 : 1.25);
        // 優先靠右禮讓；若對方已明顯在我右側則改往左閃
        const sideSign = lat > 0.18 ? -1 : 1;
        steerX += rightX * sideSign * strength - (rx / d) * weight * 0.25;
        steerZ += rightZ * sideSign * strength - (rz / d) * weight * 0.25;
      }
    }

    let moveDx = dirX + steerX;
    let moveDz = dirZ + steerZ;
    const moveLen = Math.hypot(moveDx, moveDz) || 1;
    moveDx /= moveLen;
    moveDz /= moveLen;

    const step = Math.min(dist, speed * dt);
    let nx = fox.x + moveDx * step;
    let nz = fox.z + moveDz * step;

    // 確認避障後的落點仍在合法可通行地形（絕不踩水或穿牆），否則退回直走格線
    const candTile = worldToTile(nx, nz);
    const steeredValid =
      candTile &&
      isWalkableTile(candTile) &&
      (candTile.key === startTile.key ||
        (Math.abs(startTile.gx - candTile.gx) + Math.abs(startTile.gz - candTile.gz) === 1 &&
          canStepBetween(startTile, candTile)));

    if (!steeredValid) {
      moveDx = dirX;
      moveDz = dirZ;
      nx = fox.x + dirX * step;
      nz = fox.z + dirZ * step;
    }

    fox.x = nx;
    fox.z = nz;
    fox.vx = moveDx * speed;
    fox.vz = moveDz * speed;

    // 平滑插值轉向，閃避動作自然不抽搐
    const targetFacing = Math.atan2(moveDx, moveDz);
    if (typeof fox.facing === 'number') {
      let diff = targetFacing - fox.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      fox.facing += diff * Math.min(1, dt * 12);
    } else {
      fox.facing = targetFacing;
    }
    fox.isMoving = true;

    const tileNow = worldToTile(fox.x, fox.z);
    if (tileNow && tileNow.terrain === 'river' && hasActiveBridgeOnTile(tileNow)) {
      fox.y = 0.36; // 走在橋板上
    } else {
      fox.y = Math.max(0.18, island.sampleTerrain(fox.x, fox.z).height);
    }
    return 'moving';
  }

  // ==================== 資源、倉庫與房子容量 ====================
  function getWarehouseStored(owner) {
    const r = getResBucket(owner || state.activePlayer);
    return sumResBucket(r);
  }

  function getTotalStored(owner) {
    return getWarehouseStored(owner);
  }

  function getStorageCapacity(owner) {
    const cfg = window.GAME_CONFIG.BUILDINGS.warehouse.storageByLevel;
    let cap = 0; // 必須蓋好「物資倉庫」才有可儲存新物資的容量！初始物資放置區僅供領取不可存放
    for (const b of state.buildings) {
      if (b.type === 'warehouse' && b.status === 'active') {
        if (!isTwoPlayerVersus() || b.owner === (owner || state.activePlayer)) {
          cap += cfg[b.level] || 140;
        }
      }
    }
    return cap;
  }

  function canStoreNewResource(owner) {
    const own = owner || (state && state.activePlayer) || 1;
    const cap = getStorageCapacity(own);
    if (cap <= 0) return false;
    return getWarehouseStored(own) < cap;
  }

  function getHouseCapacity(b) {
    if (!b) return 0;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    if (!def || !def.isHouse) return 0;
    if (typeof def.housingCapacity === 'number') return def.housingCapacity;
    return (def.housingByLevel && def.housingByLevel[b.level || 1]) || 3;
  }

  function getResidentsOf(buildingId) {
    if (!state) return [];
    return state.foxes.filter((f) => f.homeBuildingId === buildingId);
  }

  function getHousingCapacity(owner) {
    let cap = 0;
    for (const b of state.buildings) {
      const def = window.GAME_CONFIG.BUILDINGS[b.type];
      if (def && def.isHouse && b.status === 'active') {
        if (!isTwoPlayerVersus() || !owner || b.owner === owner) {
          cap += getHouseCapacity(b);
        }
      }
    }
    return cap;
  }

  // 依據每間房子的人數上限整理入住名單（保留玩家手動指定，不超過每屋人數限制）
  function assignShelterSlots() {
    if (!state) return;
    const activeHouses = state.buildings.filter((b) => {
      const d = window.GAME_CONFIG.BUILDINGS[b.type];
      return d && d.isHouse && b.status === 'active';
    });
    const houseMap = new Map(activeHouses.map((h) => [h.id, h]));
    const countMap = new Map(activeHouses.map((h) => [h.id, 0]));

    // 1. 先驗證已指定入住的狐狸（不得超出該屋人數上限）
    for (const f of state.foxes) {
      if (f.homeBuildingId != null) {
        const h = houseMap.get(f.homeBuildingId);
        const ownerOk = !h ? false : !isTwoPlayerVersus() || h.owner === f.owner;
        if (!h || !ownerOk) {
          f.homeBuildingId = null;
        } else {
          const cur = countMap.get(h.id) || 0;
          const cap = getHouseCapacity(h);
          if (cur < cap) {
            countMap.set(h.id, cur + 1);
          } else {
            f.homeBuildingId = null;
          }
        }
      }
    }

    // 2. 尚未入住且允許自動分配的狐狸，依空床位自動安排入住（手動移出的不會被自動塞回）
    for (const f of state.foxes) {
      if (f.homeBuildingId == null && f.autoAssignHome !== false) {
        const available = activeHouses.find((h) => {
          if (isTwoPlayerVersus() && h.owner !== f.owner) return false;
          return (countMap.get(h.id) || 0) < getHouseCapacity(h);
        });
        if (available) {
          f.homeBuildingId = available.id;
          countMap.set(available.id, (countMap.get(available.id) || 0) + 1);
        }
      }
      f.hasShelter = f.homeBuildingId != null;
    }
  }

  // 手動指定某隻狐狸入住某間房子（嚴格不可超過房子限制人數）
  function assignResident(buildingId, foxId) {
    if (!state) return false;
    const b = state.buildings.find((x) => x.id === buildingId);
    const fox = state.foxes.find((x) => x.id === foxId);
    if (!b || !fox) return false;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    if (!def || !def.isHouse || b.status !== 'active') {
      toast('房子尚未完工，無法指定入住！');
      return false;
    }
    if (isTwoPlayerVersus() && b.owner !== fox.owner) {
      toast('只能指定同隊狐狸入住自己的房子！');
      return false;
    }
    if (fox.homeBuildingId === b.id) return true;

    const cap = getHouseCapacity(b);
    const current = getResidentsOf(b.id);
    if (current.length >= cap) {
      toast(`🚫 「${def.name}」已達居住上限（${current.length}/${cap} 隻），不可超過人數限制！`);
      return false;
    }

    fox.homeBuildingId = b.id;
    fox.hasShelter = true;
    fox.autoAssignHome = true;
    log(`🏠 已指定「${fox.name}」入住「${def.name} #${b.id}」（${current.length + 1}/${cap}）。`, 'good');
    checkAchievements();
    notifyDirty();
    return true;
  }

  // 將指定狐狸移出房子（會改為露宿，直到再次指定入住）
  function removeResident(buildingId, foxId) {
    if (!state) return false;
    const fox = state.foxes.find((x) => x.id === foxId);
    if (!fox || fox.homeBuildingId !== buildingId) return false;
    fox.homeBuildingId = null;
    fox.hasShelter = false;
    fox.autoAssignHome = false;
    log(`⛺ 已將「${fox.name}」移出房子，目前改為露宿外面。`, 'warn');
    notifyDirty();
    return true;
  }

  function getFacilityHappinessBonus(owner) {
    if (!state) return { total: 0, breakdown: [] };
    const activeB = state.buildings.filter((b) => b.status === 'active');
    const teamB = isTwoPlayerVersus() && owner ? activeB.filter((b) => b.owner === owner) : activeB;
    const cfgB = window.GAME_CONFIG.BUILDINGS;
    const items = [
      { type: 'campfire', count: teamB.filter((b) => b.type === 'campfire').length },
      { type: 'swing', count: teamB.filter((b) => b.type === 'swing').length },
      { type: 'garden', count: teamB.filter((b) => b.type === 'garden').length },
      { type: 'house_stone', count: teamB.filter((b) => b.type === 'house_stone').length },
      { type: 'hospital', count: teamB.filter((b) => b.type === 'hospital').length },
      { type: 'kitchen', count: teamB.filter((b) => b.type === 'kitchen' && getWorkersOf(b.id).length > 0).length }
    ];
    let total = 0;
    const breakdown = [];
    for (const it of items) {
      if (it.count <= 0) continue;
      const def = cfgB[it.type];
      if (!def || !def.happinessBonus) continue;
      const cap = def.happinessCap || def.happinessBonus * 2;
      const pct = Math.min(cap, it.count * def.happinessBonus);
      total += pct;
      breakdown.push({ type: it.type, name: def.name, icon: def.icon, count: it.count, pct });
    }
    total = Math.min(60, total);
    return { total, breakdown };
  }

  function recalcFoxHappiness() {
    if (!state) return;
    for (const f of state.foxes) {
      if (typeof f.baseHappiness !== 'number') {
        f.baseHappiness = typeof f.happiness === 'number' ? f.happiness : 75;
      }
      const bonus = getFacilityHappinessBonus(f.owner || 1).total;
      f.happiness = Math.max(0, Math.min(100, Math.round(f.baseHappiness + bonus)));
    }
  }

  function getAverageHappiness(owner) {
    const list = isTwoPlayerVersus() && owner ? state.foxes.filter((f) => f.owner === owner) : state.foxes;
    if (!list.length) return 0;
    const sum = list.reduce((a, f) => a + f.happiness, 0);
    return Math.round(sum / list.length);
  }

  function getPlayerScore(owner) {
    if (!state) return 0;
    const foxes = state.foxes.filter((f) => f.owner === owner);
    const buildings = state.buildings.filter((b) => b.owner === owner && b.status === 'active');
    const r = getResBucket(owner) || state.resources;
    const resScore = (r.food || 0) + (r.wood || 0) + (r.stone || 0) * 2 + (r.iron || 0) * 3;
    return foxes.length * 40 + buildings.length * 25 + Math.round(resScore * 0.5) + getAverageHappiness(owner);
  }

  function canAfford(cost, owner) {
    const r = getDisplayResources(owner || state.activePlayer);
    for (const [k, v] of Object.entries(cost)) {
      if ((r[k] || 0) < v) return false;
    }
    return true;
  }

  function spendWithBreakdown(cost, owner) {
    const own = owner || state.activePlayer || 1;
    const wh = getResBucket(own);
    const zone = getInitialSupplyZone(own);
    const fromInitial = {};
    const fromWarehouse = {};
    let usedInitial = false;

    for (const [k, rawV] of Object.entries(cost)) {
      let need = Math.max(0, rawV || 0);
      if (need <= 0) continue;
      if (zone && !zone.exhausted && zone.resources && (zone.resources[k] || 0) > 0) {
        const takeInit = Math.min(need, zone.resources[k]);
        zone.resources[k] -= takeInit;
        need -= takeInit;
        if (takeInit > 0) {
          fromInitial[k] = takeInit;
          usedInitial = true;
        }
      }
      if (need > 0 && wh) {
        const takeWh = Math.min(need, wh[k] || 0);
        wh[k] = Math.max(0, (wh[k] || 0) - takeWh);
        if (takeWh > 0) fromWarehouse[k] = takeWh;
      }
    }

    if (usedInitial && zone) {
      checkInitialSupplyExhausted(zone);
    }
    return { fromInitial, fromWarehouse };
  }

  function spend(cost, owner) {
    return spendWithBreakdown(cost, owner);
  }

  function consumeOneResource(type, amount, owner) {
    const own = owner || state.activePlayer || 1;
    let remaining = amount;
    let taken = 0;
    const zone = getInitialSupplyZone(own);
    if (zone && !zone.exhausted && zone.resources && (zone.resources[type] || 0) > 0) {
      const takeInit = Math.min(remaining, zone.resources[type]);
      zone.resources[type] -= takeInit;
      remaining -= takeInit;
      taken += takeInit;
      if (takeInit > 0) checkInitialSupplyExhausted(zone);
    }
    if (remaining > 0) {
      const wh = getResBucket(own);
      if (wh && (wh[type] || 0) > 0) {
        const takeWh = Math.min(remaining, wh[type]);
        wh[type] -= takeWh;
        remaining -= takeWh;
        taken += takeWh;
      }
    }
    return taken;
  }

  function addResource(type, amount, owner) {
    const own = owner || state.activePlayer || 1;
    const r = getResBucket(own);
    const cap = getStorageCapacity(own);
    if (cap <= 0) return 0; // 沒有蓋好物資倉庫前不可存入新物資
    const cur = getWarehouseStored(own);
    const space = Math.max(0, cap - cur);
    const actual = Math.min(amount, space);
    if (actual > 0) {
      r[type] = (r[type] || 0) + actual;
      if (type === 'iron') state.stats.ironCollected += actual;
      if (type === 'copper') state.stats.copperCollected += actual;
    }
    return actual;
  }

  function getPlantMeta(plantId) {
    for (const [seasonId, list] of Object.entries(window.GAME_CONFIG.SEASONAL_PLANTS)) {
      const p = list.find((x) => x.id === plantId);
      if (p) {
        return {
          plant: p,
          seasonId,
          growSeasons: p.growSeasons && p.growSeasons.length ? p.growSeasons : [seasonId],
          growDays: p.growDays || window.GAME_CONFIG.DAYS_PER_MONTH || 30,
          farmYield: p.farmYield || (p.yield ? p.yield * 2 + 4 : 14)
        };
      }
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

  function getFootprintDims(type, areaSize, rotation) {
    const def = type ? window.GAME_CONFIG.BUILDINGS[type] : null;
    if (def && def.scalableArea) {
      const sz = areaSize || 1;
      return { w: sz, h: sz };
    }
    const baseW = (def && def.footprintW) || (areaSize || 1);
    const baseH = (def && def.footprintH) || (areaSize || 1);
    const rot = ((rotation || 0) % 4 + 4) % 4;
    if (rot === 1 || rot === 3) {
      return { w: baseH, h: baseW };
    }
    return { w: baseW, h: baseH };
  }

  function getFootprintTiles(centerTile, areaSize, rotation, type) {
    if (!centerTile) return [];
    const dims = type ? getFootprintDims(type, areaSize, rotation) : { w: areaSize || 1, h: areaSize || 1 };
    const { w, h } = dims;
    if (w <= 1 && h <= 1) return [centerTile];
    const startX = -Math.floor((w - 1) / 2);
    const startZ = -Math.floor((h - 1) / 2);
    const list = [];
    for (let dx = 0; dx < w; dx++) {
      for (let dz = 0; dz < h; dz++) {
        const t = island.tileMap.get(`${centerTile.gx + startX + dx},${centerTile.gz + startZ + dz}`);
        if (!t) return null;
        list.push(t);
      }
    }
    return list;
  }

  function canPlaceBuilding(type, tile, areaSize, rotation, ownerOpt) {
    if (!tile) return false;
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!def) return false;
    const own = ownerOpt || (state && state.activePlayer) || 1;

    // 雙人領地競賽（雙島對決）：只允許在自己陣營的孤島上建造
    if (isTwoPlayerVersus() && tile.islandId && tile.islandId !== own) {
      return false;
    }

    // 過河木橋：只能蓋在河道格子上，且該格尚未有橋
    if (def.placeOn === 'river') {
      return tile.terrain === 'river' && !tile.buildingId;
    }

    const size = def.scalableArea ? areaSize || 1 : 1;
    const rot = ((rotation || 0) % 4 + 4) % 4;
    const dims = getFootprintDims(type, size, rot);
    const footprint = getFootprintTiles(tile, size, rot, type);
    if (!footprint || footprint.length !== dims.w * dims.h) return false;
    for (const t of footprint) {
      if (isTwoPlayerVersus() && t.islandId && t.islandId !== own) return false;
      if (!t.buildable || t.buildingId || t.resourceId || t.supplyZoneId) return false;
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

  function buildHaulQueueFromSpend(spendInfo) {
    const haulQueue = [];
    if (!spendInfo) return haulQueue;
    const initSum = sumResBucket(spendInfo.fromInitial);
    const whSum = sumResBucket(spendInfo.fromWarehouse);
    if (initSum > 0) {
      const trips = Math.max(1, Math.min(3, Math.ceil(initSum / 14)));
      const perTrip = Math.max(1, Math.ceil(initSum / trips));
      for (let i = 0; i < trips; i++) {
        haulQueue.push({ id: `i_${i}`, source: 'initial', amount: perTrip, claimedBy: null, delivered: false });
      }
    }
    if (whSum > 0) {
      const trips = Math.max(1, Math.min(3, Math.ceil(whSum / 14)));
      const perTrip = Math.max(1, Math.ceil(whSum / trips));
      for (let i = 0; i < trips; i++) {
        haulQueue.push({ id: `w_${i}`, source: 'warehouse', amount: perTrip, claimedBy: null, delivered: false });
      }
    }
    return haulQueue;
  }

  function placeBuildingInternal(type, tile, isFree, options) {
    const def = window.GAME_CONFIG.BUILDINGS[type];
    const areaSize = def.scalableArea ? (options && options.areaSize) || 1 : 1;
    const rotation = (((options && options.rotation) || 0) % 4 + 4) % 4;
    const dims = getFootprintDims(type, areaSize, rotation);
    const owner = (options && options.owner) || state.activePlayer || 1;
    const cost = getScaledCost(type, areaSize);

    let spendInfo = { fromInitial: {}, fromWarehouse: {} };
    if (!isFree) {
      if (!canPlaceBuilding(type, tile, areaSize, rotation, owner)) {
        if (isTwoPlayerVersus() && tile && tile.islandId && tile.islandId !== owner) {
          toast(`⚠️ 這是 P${tile.islandId} 的孤島！請在 P${owner} 自己的島上建造。`);
        }
        return null;
      }
      if (!canAfford(cost, owner)) {
        toast('物資不足，無法建造！');
        return null;
      }
      spendInfo = spendWithBreakdown(cost, owner);
    }
    if (!isFree && state && state.stats) {
      if (state.dayProgress >= 0.72 || state.dayProgress <= 0.14) {
        state.stats.builtAtNight = true;
      }
      if (isTwoPlayerVersus()) {
        state.stats.versusBuilt = true;
      }
    }

    const haulQueue = isFree ? [] : buildHaulQueueFromSpend(spendInfo);

    const footprint = getFootprintTiles(tile, areaSize, rotation, type) || [tile];
    const cx = footprint.reduce((s, t) => s + t.wx, 0) / footprint.length;
    const cz = footprint.reduce((s, t) => s + t.wz, 0) / footprint.length;
    const avgH = footprint.reduce((s, t) => s + t.height, 0) / footprint.length;

    const b = {
      id: state.nextBuildingId++,
      owner,
      showTeamFlag: isTwoPlayer(),
      type,
      level: 1,
      areaSize,
      rotation,
      footprintW: dims.w,
      footprintH: dims.h,
      tiles: footprint.map((t) => ({ gx: t.gx, gz: t.gz })),
      costPaid: cost,
      haulQueue,
      haulTotal: haulQueue.length,
      haulDelivered: 0,
      materialsReady: isFree || haulQueue.length === 0,
      status: isFree ? 'active' : 'building',
      progress: isFree ? 1 : 0,
      lastVisualStep: 0,
      gx: tile.gx,
      gz: tile.gz,
      wx: cx,
      wz: cz,
      height: avgH
    };

    if (def.gatherRadius) {
      b.gatherCenterX = cx;
      b.gatherCenterZ = cz;
      b.gatherRadius = def.gatherRadius;
    }
    if (type === 'orchard') {
      b.orchardCrop = 'auto';
    } else if (type === 'farm') {
      b.farmCropId = (state.discoveredSeeds && state.discoveredSeeds[0]) || 'strawberry';
      b.farmStage = 'get_seed';
      b.farmProgress = 0;
      b.farmGrowDays = 0;
    }

    for (const t of footprint) {
      t.buildingId = b.id;
      t.buildable = false;
    }
    state.buildings.push(b);
    invalidatePaths();
    nudgeFoxesOutOfTiles(footprint);
    window.Scene3D.addOrUpdateBuildingMesh(b);

    if (!isFree && !(options && options.silentLog)) {
      const autoAssigned = assignWorker(b.id, true);
      const areaLabel = def.scalableArea ? `（${areaSize}×${areaSize}）` : '';
      const pTag = isTwoPlayer() ? `[P${owner}] ` : '';
      const anyReachable = state.foxes.some((f) => (!isTwoPlayer() || f.owner === owner) && canFoxReach(f, b.wx, b.wz, true));
      if (!anyReachable) {
        toast('⚠️ 狐狸目前無法走到該工地（可能被河流或障礙阻擋，請先架設木橋！）');
        log(`${pTag}🏗️ 已放置「${def.name}${areaLabel}」（⚠️ 目前被河流或障礙擋住，架橋後狐狸就會過去施工！）`, 'warn');
      } else {
        log(
          `${pTag}🏗️ 開始建造「${def.name}${areaLabel}」${autoAssigned ? '（已自動派 1 隻狐狸動工）' : '（目前狐狸都在忙，忙完會自動過來施工）'}`,
          'good'
        );
      }
      checkAchievements();
      notifyDirty();
    } else if (!isFree) {
      assignWorker(b.id, true);
    }
    return b;
  }

  // 計算長按拖曳「畫一大格」的批次建造計畫（不扣除資源，僅預覽）
  function computeBatchPlan(type, startTile, endTile, areaSize, owner, rotation) {
    if (!state || !island || !startTile || !endTile) {
      return { width: 0, height: 0, items: [], buildableTiles: [], totalCost: {}, affordableCount: 0, totalValidTerrain: 0 };
    }
    const def = window.GAME_CONFIG.BUILDINGS[type];
    const sz = def && def.scalableArea ? areaSize || 1 : 1;
    const rot = ((rotation || 0) % 4 + 4) % 4;
    const dims = getFootprintDims(type, sz, rot);
    const stepX = Math.max(1, dims.w);
    const stepZ = Math.max(1, dims.h);
    const pOwner = owner || state.activePlayer || 1;
    const unitCost = getScaledCost(type, sz);

    const minX = Math.min(startTile.gx, endTile.gx);
    const maxX = Math.max(startTile.gx, endTile.gx);
    const minZ = Math.min(startTile.gz, endTile.gz);
    const maxZ = Math.max(startTile.gz, endTile.gz);

    const width = Math.floor((maxX - minX) / stepX) + 1;
    const height = Math.floor((maxZ - minZ) / stepZ) + 1;

    const bucket = getDisplayResources(pOwner);
    const rem = { ...bucket };
    const totalCost = {};
    const items = [];
    const buildableTiles = [];
    let affordableCount = 0;
    let totalValidTerrain = 0;
    const MAX_BATCH = 64;

    for (let gx = minX; gx <= maxX; gx += stepX) {
      for (let gz = minZ; gz <= maxZ; gz += stepZ) {
        if (items.length >= MAX_BATCH) break;
        const t = island.tileMap.get(`${gx},${gz}`);
        if (!t) continue;
        const okTerrain = canPlaceBuilding(type, t, sz, rot, pOwner);
        if (!okTerrain) {
          items.push({ tile: t, state: 'invalid', areaSize: sz, w: dims.w, h: dims.h, rotation: rot });
          continue;
        }
        totalValidTerrain++;
        let enough = true;
        for (const [k, v] of Object.entries(unitCost)) {
          if ((rem[k] || 0) < v) {
            enough = false;
            break;
          }
        }
        if (enough) {
          for (const [k, v] of Object.entries(unitCost)) {
            rem[k] = (rem[k] || 0) - v;
            totalCost[k] = (totalCost[k] || 0) + v;
          }
          affordableCount++;
          buildableTiles.push(t);
          items.push({ tile: t, state: 'ok', areaSize: sz, w: dims.w, h: dims.h, rotation: rot });
        } else {
          items.push({ tile: t, state: 'nofund', areaSize: sz, w: dims.w, h: dims.h, rotation: rot });
        }
      }
      if (items.length >= MAX_BATCH) break;
    }

    return {
      width,
      height,
      items,
      buildableTiles,
      totalCost,
      affordableCount,
      totalValidTerrain
    };
  }

  // 批次建造多個連續設施（支援長按畫大格與雙人聯機同步）
  function placeBuildingBatch(type, tileCoords, options) {
    if (!state || !island || !Array.isArray(tileCoords) || !tileCoords.length) return [];
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!def) return [];
    const sz = def.scalableArea ? (options && options.areaSize) || 1 : 1;
    const rot = (((options && options.rotation) || 0) % 4 + 4) % 4;
    const owner = (options && options.owner) || state.activePlayer || 1;
    const built = [];
    for (const coord of tileCoords) {
      const tile = island.tileMap.get(`${coord.gx},${coord.gz}`);
      if (!tile) continue;
      if (!canPlaceBuilding(type, tile, sz, rot)) continue;
      const cost = getScaledCost(type, sz);
      if (!canAfford(cost, owner)) break;
      const b = placeBuildingInternal(type, tile, false, { areaSize: sz, rotation: rot, owner, silentLog: true });
      if (b) built.push(b);
    }
    if (built.length > 0) {
      const areaLabel = def.scalableArea ? `（${sz}×${sz}）` : '';
      const pTag = isTwoPlayer() ? `[P${owner}] ` : '';
      log(`${pTag}📐 批次建造「${def.icon} ${def.name}${areaLabel}」× ${built.length} 座！`, 'good');
      if (window.Scene3D && window.Scene3D.refreshBuildGridColors) {
        window.Scene3D.refreshBuildGridColors(type);
      }
      notifyDirty();
    }
    return built;
  }

  function setGatherZone(buildingId, wx, wz, radius) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    if (!def || !def.gatherRadius) return false;
    if (typeof wx === 'number') b.gatherCenterX = wx;
    if (typeof wz === 'number') b.gatherCenterZ = wz;
    if (typeof radius === 'number') b.gatherRadius = radius;
    // 讓該設施的工人重新挑範圍內目標
    for (const w of getWorkersOf(b.id)) {
      if (w.state === 'toResource' || w.state === 'toPlant' || w.state === 'planting_tree') {
        w.targetResId = null;
        w.plantTileKey = null;
        w.state = 'idle';
      }
    }
    notifyDirty();
    return true;
  }

  function upgradeBuilding(buildingId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.status !== 'active') return false;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    if (def.isHouse) {
      toast('🏠 房子無法原地升級裝修！請先拆除舊屋，再建造高階住宅設施。');
      return false;
    }
    if (!def.upgradeCosts || b.level >= 3) return false;
    const cost = def.upgradeCosts[b.level + 1];
    if (!cost || !canAfford(cost, b.owner)) {
      toast('升級所需物資不足！');
      return false;
    }
    const spendInfo = spendWithBreakdown(cost, b.owner);
    const haulQueue = buildHaulQueueFromSpend(spendInfo);
    b.level += 1;
    b.status = 'building';
    b.progress = 0;
    b.lastVisualStep = 0;
    b.haulQueue = haulQueue;
    b.haulTotal = haulQueue.length;
    b.haulDelivered = 0;
    b.materialsReady = haulQueue.length === 0;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    assignWorker(b.id, true);
    log(`⬆️ 「${def.name}」開始升級施工至 Lv.${b.level}！`, 'good');
    notifyDirty();
    return true;
  }

  function startDemolishBuilding(buildingId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.status === 'demolishing') return false;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    const prevStatus = b.status;
    const prevProgress = typeof b.progress === 'number' ? Math.max(0, Math.min(1, b.progress)) : 1;

    if (prevStatus === 'building') {
      // 建造中途拆除：若幾乎尚未動工直接拆除完成；否則依當時的建造進度直接往回拆，不會先跳到完整體！
      if (prevProgress <= 0.02) {
        finishDemolishBuilding(b);
        return true;
      }
      b.demolishFromStatus = 'building';
      b.status = 'demolishing';
      b.progress = 1 - prevProgress; // 剩餘結構 = 1 - progress = prevProgress
      b.lastVisualStep = Math.floor(b.progress * 4);
    } else {
      b.demolishFromStatus = 'active';
      b.status = 'demolishing';
      b.progress = 0;
      b.lastVisualStep = 0;
      recalcFoxHappiness();
    }

    window.Scene3D.addOrUpdateBuildingMesh(b);
    if (getWorkersOf(b.id).length === 0) {
      assignWorker(b.id, true);
    }
    if (state && state.stats) {
      state.stats.demolishedCount = (state.stats.demolishedCount || 0) + 1;
      checkAchievements();
    }
    const pctLeft = Math.round((1 - b.progress) * 100);
    log(`🧨 開始拆除「${def.name}」（從目前結構 ${pctLeft}% 直接拆除），等待狐狸拆除完工…`, 'warn');
    notifyDirty();
    return true;
  }

  function cancelDemolishBuilding(buildingId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.status !== 'demolishing') return false;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    const remainingStructure = Math.max(0, Math.min(1, 1 - (b.progress || 0)));

    if (b.demolishFromStatus === 'building' || (b.progress || 0) >= 0.05) {
      // 建造中途拆除後取消，或已拆掉一部分：回到施工中狀態並保留剩餘進度，絕不會跳成完成品！
      b.status = 'building';
      b.progress = remainingStructure;
      b.lastVisualStep = Math.floor(b.progress * 4);
    } else {
      b.status = 'active';
      b.progress = 1;
      if (def.maxWorkers === 0) {
        for (const f of getWorkersOf(b.id)) {
          f.jobBuildingId = null;
          f.state = 'idle';
        }
      }
    }
    delete b.demolishFromStatus;
    window.Scene3D.addOrUpdateBuildingMesh(b);
    recalcFoxHappiness();
    log(
      b.status === 'building'
        ? `↩️ 已取消拆除「${def.name}」，恢復為施工中（進度 ${Math.round(b.progress * 100)}%）。`
        : `↩️ 已取消拆除「${def.name}」。`,
      'good'
    );
    notifyDirty();
    return true;
  }

  function finishDemolishBuilding(b) {
    const idx = state.buildings.findIndex((x) => x.id === b.id);
    if (idx < 0) return;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    const paid = b.costPaid || def.cost;

    if (paid.wood) addResource('wood', Math.max(1, Math.floor(paid.wood * 0.5)), b.owner);
    if (paid.stone) addResource('stone', Math.max(1, Math.floor(paid.stone * 0.5)), b.owner);
    if (paid.iron) addResource('iron', Math.max(1, Math.floor(paid.iron * 0.5)), b.owner);
    if (paid.copper) addResource('copper', Math.max(1, Math.floor(paid.copper * 0.5)), b.owner);
    if (paid.clay) addResource('clay', Math.max(1, Math.floor(paid.clay * 0.5)), b.owner);

    for (const f of state.foxes) {
      if (f.jobBuildingId === b.id) {
        f.jobBuildingId = null;
        f.state = 'idle';
      }
      if (f.homeBuildingId === b.id) {
        f.homeBuildingId = null;
        f.hasShelter = false;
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
    invalidatePaths();
    assignShelterSlots();
    recalcFoxHappiness();
    log(`✅ 「${def.name}」拆除完成並回收了部分物資。`, 'warn');
    notifyDirty();
  }

  function setFarmCrop(buildingId, plantId) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b || b.type !== 'farm') return false;
    b.farmCropId = plantId;
    b.farmStage = 'get_seed';
    b.farmProgress = 0;
    b.farmGrowDays = 0;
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

  function getIdleWorkableFoxes(owner) {
    return state.foxes.filter((f) => {
      if (f.jobBuildingId) return false;
      if (window.GAME_CONFIG.LIFE_STAGES[f.stage].workRate <= 0) return false;
      if (isTwoPlayer() && owner && f.owner !== owner) return false;
      return true;
    });
  }

  function assignWorker(buildingId, silent) {
    const b = state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    const maxW = getMaxWorkersFor(b);
    const current = getWorkersOf(buildingId);
    if (current.length >= maxW) return false;

    const idle = getIdleWorkableFoxes(isTwoPlayer() ? b.owner : null).sort((a, bFox) => {
      // 優先選「沒在休息」且「走得到工地」的最近狐狸，避免派到睡覺中或隔河過不去的狐狸
      const aRest = a.state === 'resting' ? 1 : 0;
      const bRest = bFox.state === 'resting' ? 1 : 0;
      if (aRest !== bRest) return aRest - bRest;
      const aReach = canFoxReach(a, b.wx, b.wz, true) ? 0 : 1;
      const bReach = canFoxReach(bFox, b.wx, b.wz, true) ? 0 : 1;
      if (aReach !== bReach) return aReach - bReach;
      const aDist = Math.hypot(a.x - b.wx, a.z - b.wz);
      const bDist = Math.hypot(bFox.x - b.wx, bFox.z - b.wz);
      if (Math.abs(aDist - bDist) > 0.5) return aDist - bDist;
      return window.GAME_CONFIG.LIFE_STAGES[bFox.stage].workRate - window.GAME_CONFIG.LIFE_STAGES[a.stage].workRate;
    });
    if (!idle.length) {
      if (!silent) toast('目前沒有空閒的可工作狐狸（孩童與老年無法工作）');
      return false;
    }
    const chosen = idle[0];
    if (silent && !canFoxReach(chosen, b.wx, b.wz, true)) return false;
    chosen.jobBuildingId = b.id;
    if (chosen.state !== 'resting') chosen.state = 'idle';
    chosen.targetResId = null;
    chosen.plantTileKey = null;
    chosen.carrying = 0;
    chosen.carryType = null;
    chosen.path = null;
    recalcFoxHappiness();
    notifyDirty();
    return true;
  }

  function assignSpecificWorker(buildingId, foxId) {
    if (!state) return false;
    const b = state.buildings.find((x) => x.id === buildingId);
    const fox = state.foxes.find((x) => x.id === foxId);
    if (!b || !fox) return false;
    const stg = window.GAME_CONFIG.LIFE_STAGES[fox.stage];
    if (!stg || stg.workRate <= 0) {
      toast('孩童與老年狐狸無法指派工作！');
      return false;
    }
    if (isTwoPlayer() && b.owner !== fox.owner) {
      toast('只能指派同隊狐狸到此設施工作！');
      return false;
    }
    if (fox.jobBuildingId === b.id) return true;

    const maxW = getMaxWorkersFor(b);
    const current = getWorkersOf(b.id);
    if (current.length >= maxW) {
      toast(`此設施工作人數已達上限（${current.length}/${maxW} 隻）！`);
      return false;
    }

    fox.jobBuildingId = b.id;
    fox.state = 'idle';
    fox.targetResId = null;
    fox.plantTileKey = null;
    fox.carrying = 0;
    fox.carryType = null;
    recalcFoxHappiness();
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    log(`💼 已指派「${fox.name}」前往「${def.name} #${b.id}」工作。`, 'good');
    notifyDirty();
    return true;
  }

  function unassignSpecificWorker(buildingId, foxId) {
    if (!state) return false;
    const fox = state.foxes.find((x) => x.id === foxId);
    if (!fox || (buildingId != null && fox.jobBuildingId !== buildingId)) return false;
    fox.jobBuildingId = null;
    fox.state = 'idle';
    fox.targetResId = null;
    fox.plantTileKey = null;
    fox.carrying = 0;
    fox.carryType = null;
    recalcFoxHappiness();
    notifyDirty();
    return true;
  }

  function unassignWorker(buildingId) {
    const workers = getWorkersOf(buildingId);
    if (!workers.length) return false;
    const f = workers[workers.length - 1];
    f.jobBuildingId = null;
    f.state = 'idle';
    f.targetResId = null;
    f.plantTileKey = null;
    f.carrying = 0;
    f.carryType = null;
    recalcFoxHappiness();
    notifyDirty();
    return true;
  }

  function matchResourceTypes(res, types) {
    if (Array.isArray(types)) return types.includes(res.type);
    return res.type === types;
  }

  function findNearestResourceInZone(cx, cz, resTypes, maxRadius, fox) {
    let best = null;
    let bestDist = Infinity;
    for (const r of island.resources) {
      if (!matchResourceTypes(r, resTypes) || r.amount <= 0) continue;
      const distFromZone = Math.hypot(r.wx - cx, r.wz - cz);
      if (maxRadius && distFromZone > maxRadius) continue; // 嚴格限制只採集設定範圍內的資源！
      if (fox && !canFoxReach(fox, r.wx, r.wz, true)) continue; // 無法過河（無橋）的資源不選
      const d = fox ? Math.hypot(r.wx - fox.x, r.wz - fox.z) : distFromZone;
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  function countResourcesInRadius(cx, cz, resTypes, radius) {
    let count = 0;
    for (const r of island.resources) {
      if (!matchResourceTypes(r, resTypes) || r.amount <= 0) continue;
      if (Math.hypot(r.wx - cx, r.wz - cz) <= radius) count++;
    }
    return count;
  }

  function findPlantableTileInZone(cx, cz, radius, fox) {
    const reserved = new Set();
    for (const f of state.foxes) {
      if (f.id !== fox.id && f.plantTileKey) reserved.add(f.plantTileKey);
    }
    const candidates = [];
    for (const t of island.tiles) {
      if (t.terrain !== 'grass' || !t.buildable || t.buildingId || t.resourceId) continue;
      if (Math.hypot(t.wx - cx, t.wz - cz) > radius) continue;
      const key = `${t.gx},${t.gz}`;
      if (reserved.has(key)) continue;
      if (fox && !canFoxReach(fox, t.wx, t.wz, true)) continue;
      candidates.push(t);
    }
    if (!candidates.length) return null;
    // 優先挑選離中心適中且隨機分布的空草地，避免全部擠在邊緣
    candidates.sort((a, b) => Math.hypot(a.wx - cx, a.wz - cz) - Math.hypot(b.wx - cx, b.wz - cz));
    const pool = candidates.slice(0, Math.min(6, candidates.length));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function updateSaplings(dt) {
    if (!island || !state) return;
    const foresterDef = window.GAME_CONFIG.BUILDINGS.forester;
    const growTime = (foresterDef && foresterDef.saplingGrowTime) || 22;
    const seasonMult = state.seasonIdx === 3 ? 0.7 : 1.0;
    let maturedAny = false;
    for (const r of island.resources) {
      if (r.type !== 'sapling' || r.amount <= 0) continue;
      r.growth = (r.growth || 0) + (dt * seasonMult) / growTime;
      if (r.growth >= 1) {
        r.type = 'tree';
        r.subtype = Math.random() < 0.55 ? 'pine' : 'oak';
        r.amount = 16;
        r.maxAmount = 16;
        r.growth = 1;
        r.scale = 0.92 + Math.random() * 0.22;
        window.Scene3D.removeResourceMesh(r.id);
        window.Scene3D.addResourceMesh(r);
        maturedAny = true;
      } else {
        const sc = 0.72 + r.growth * 0.58;
        r.scale = sc;
        if (window.Scene3D.setResourceScale) {
          window.Scene3D.setResourceScale(r.id, sc);
        }
      }
    }
    if (maturedAny) notifyDirty();
  }

  function updateFarms(simDt) {
    if (!state || !island) return;
    const season = window.GAME_CONFIG.SEASONS[state.seasonIdx];
    const dayDelta = simDt / window.GAME_CONFIG.SECONDS_PER_DAY;
    let changed = false;

    for (const b of state.buildings) {
      if (b.type !== 'farm' || b.status !== 'active') continue;
      const meta = getPlantMeta(b.farmCropId) || getPlantMeta('strawberry');
      const growSeasons = meta ? meta.growSeasons : ['spring', 'summer'];
      const growDays = meta ? meta.growDays : 30;
      const isRightSeason = growSeasons.includes(season.id);

      if (b.farmStage === 'waiting_season' && isRightSeason) {
        b.farmStage = 'growing';
        window.Scene3D.addOrUpdateBuildingMesh(b);
        changed = true;
      } else if (b.farmStage === 'growing') {
        if (!isRightSeason) {
          b.farmStage = 'waiting_season';
          window.Scene3D.addOrUpdateBuildingMesh(b);
          changed = true;
          continue;
        }
        const workers = getWorkersOf(b.id).length;
        // 基礎生長速度：遊戲內 1 天長 1 天（基礎作物 30 天＝1 個月長出一份；無人照料時以 0.85x 緩慢生長）
        const rate = workers > 0 ? 1.0 : 0.85;
        b.farmGrowDays = (b.farmGrowDays || 0) + dayDelta * rate;
        b.farmProgress = Math.min(1, b.farmGrowDays / growDays);
        if (b.farmGrowDays >= growDays) {
          b.farmStage = 'harvesting';
          b.farmProgress = 0;
          window.Scene3D.addOrUpdateBuildingMesh(b);
          changed = true;
        }
      }
    }
    if (changed) notifyDirty();
  }

  function findNearestBuilding(wx, wz, filterFn, fox) {
    let best = null;
    let bestDist = Infinity;
    for (const b of state.buildings) {
      if (b.status !== 'active') continue;
      if (!filterFn(b)) continue;
      if (fox && !canFoxReach(fox, b.wx, b.wz, true)) continue;
      const d = Math.hypot(b.wx - wx, b.wz - wz);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  function getTeamDropPoint(fox) {
    const wh = findNearestBuilding(
      fox.x,
      fox.z,
      (b) => b.type === 'warehouse' && b.status === 'active' && (!isTwoPlayerVersus() || b.owner === fox.owner),
      fox
    );
    if (wh) return { x: wh.wx, z: wh.wz, buildingId: wh.id };
    return null; // 沒有蓋好物資倉庫前不可存放新物資！
  }

  function findNearestReachableTileNear(fox, tx, tz) {
    const stTile = worldToTile(fox.x, fox.z) || findNearestWalkableTile(fox.x, fox.z);
    if (!stTile || !island) return null;
    const reach = getReachableSet(stTile);
    let best = null;
    let bestDist = Infinity;
    for (const key of reach) {
      const t = island.tileMap.get(key);
      if (!t || !isWalkableTile(t)) continue;
      const d = Math.hypot(t.wx - tx, t.wz - tz);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  function getMaterialSourcePoint(fox, source) {
    if (source === 'initial') {
      const z = getInitialSupplyZone(fox.owner);
      if (z) {
        if (canFoxReach(fox, z.wx, z.wz, true)) return { x: z.wx, z: z.wz, label: '初始物資放置區' };
        const nearZ = findNearestReachableTileNear(fox, z.wx, z.wz);
        if (nearZ) return { x: nearZ.wx, z: nearZ.wz, label: '初始物資放置區旁' };
      }
    }
    const wh = findNearestBuilding(
      fox.x,
      fox.z,
      (b) => b.type === 'warehouse' && b.status === 'active' && (!isTwoPlayerVersus() || b.owner === fox.owner),
      fox
    );
    if (wh) return { x: wh.wx, z: wh.wz, label: '物資倉庫' };
    const zFallback = getInitialSupplyZone(fox.owner);
    if (zFallback) {
      if (canFoxReach(fox, zFallback.wx, zFallback.wz, true)) return { x: zFallback.wx, z: zFallback.wz, label: '初始物資放置區' };
      const nearZ = findNearestReachableTileNear(fox, zFallback.wx, zFallback.wz);
      if (nearZ) return { x: nearZ.wx, z: nearZ.wz, label: '初始物資放置區旁' };
    }
    const homeTile = fox.owner === 2 && island.p2HubTile ? island.p2HubTile : island.hubTile;
    const nearHome = findNearestReachableTileNear(fox, homeTile.wx, homeTile.wz);
    if (nearHome) return { x: nearHome.wx, z: nearHome.wz, label: '營地' };
    return { x: fox.x, z: fox.z, label: '營地' };
  }

  // 自動把空閒且清醒的成年／青少年狐狸派往無人施工（或尚缺人手）的建造／拆除工地，避免蓋多棟或忙完後放著不蓋
  function autoDispatchIdleBuilders() {
    if (!state || !island) return;
    const sites = state.buildings.filter((b) => b.status === 'building' || b.status === 'demolishing');
    if (!sites.length) return;
    let changed = false;
    for (const fox of state.foxes) {
      if (fox.jobBuildingId) continue;
      if (fox.state === 'resting') continue;
      const stg = window.GAME_CONFIG.LIFE_STAGES[fox.stage];
      if (!stg || stg.workRate <= 0) continue;

      let bestSite = null;
      let bestScore = Infinity;
      for (const b of sites) {
        if (isTwoPlayer() && b.owner !== fox.owner) continue;
        const workers = getWorkersOf(b.id);
        const maxW = getMaxWorkersFor(b);
        if (workers.length >= maxW) continue;
        if (!canFoxReach(fox, b.wx, b.wz, true)) continue;
        // 沒人施工的工地優先級最高（-1000），再依距離遠近派工
        const dist = Math.hypot(fox.x - b.wx, fox.z - b.wz);
        const score = (workers.length === 0 ? -1000 : workers.length * 100) + dist;
        if (score < bestScore) {
          bestScore = score;
          bestSite = b;
        }
      }
      if (bestSite) {
        fox.jobBuildingId = bestSite.id;
        fox.state = 'idle';
        fox.targetResId = null;
        fox.plantTileKey = null;
        fox.carrying = 0;
        fox.carryType = null;
        fox.path = null;
        changed = true;
      }
    }
    if (changed) notifyDirty();
  }

  // 狐狸防重疊排斥＋對撞側向滑移：確保任何兩隻狐狸不會疊在一起或正面頂牛，同時絕不推出可通行陸地或橋樑護欄
  function resolveFoxSeparation() {
    if (!state || !island || state.foxes.length < 2) return;
    const foxes = state.foxes;
    for (let i = 0; i < foxes.length; i++) {
      for (let j = i + 1; j < foxes.length; j++) {
        const a = foxes[i];
        const b = foxes[j];
        let dx = a.x - b.x;
        let dz = a.z - b.z;
        let dist = Math.hypot(dx, dz);

        const ta = worldToTile(a.x, a.z);
        const tb = worldToTile(b.x, b.z);
        const onBridge =
          (ta && ta.terrain === 'river' && hasActiveBridgeOnTile(ta)) ||
          (tb && tb.terrain === 'river' && hasActiveBridgeOnTile(tb));
        const minDist = onBridge ? 0.36 : 0.56;

        if (dist >= minDist) continue;
        if (dist < 0.001) {
          const ang = ((a.id * 1.618 + b.id * 2.399) % (Math.PI * 2));
          dx = Math.cos(ang);
          dz = Math.sin(ang);
          dist = 1;
        }
        const push = (minDist - dist) * 0.52;
        const ux = dx / dist;
        const uz = dz / dist;
        // 側向切線滑移（靠右錯身），避免兩隻迎面相遇的狐狸只被往後推而原地頂牛
        const tx = -uz;
        const tz = ux;
        const slide = (a.isMoving && b.isMoving) ? push * 0.42 : push * 0.18;

        const tryNudge = (f, nx, nz) => {
          const fromT = worldToTile(f.x, f.z);
          const toT = worldToTile(nx, nz);
          if (!toT || !isWalkableTile(toT)) return;
          if (fromT && fromT.key !== toT.key) {
            if (Math.abs(fromT.gx - toT.gx) + Math.abs(fromT.gz - toT.gz) !== 1 || !canStepBetween(fromT, toT)) return;
          }
          f.x = nx;
          f.z = nz;
          if (toT.terrain === 'river' && hasActiveBridgeOnTile(toT)) {
            f.y = 0.36;
          } else {
            f.y = Math.max(0.18, island.sampleTerrain(f.x, f.z).height);
          }
        };

        tryNudge(a, a.x + ux * push + tx * slide, a.z + uz * push + tz * slide);
        tryNudge(b, b.x - ux * push - tx * slide, b.z - uz * push - tz * slide);
      }
    }
  }

  function updateFoxes(dt) {
    const season = window.GAME_CONFIG.SEASONS[state.seasonIdx];

    // 先把空閒清醒的狐狸自動派去支援尚未完工的工地
    autoDispatchIdleBuilders();

    for (const fox of state.foxes) {
      const stageCfg = window.GAME_CONFIG.LIFE_STAGES[fox.stage];
      const sickMult = fox.isSick ? 0.55 : 1.0;
      const moveSpeed = (fox.stage === 'elder' ? 1.05 : fox.stage === 'child' ? 1.55 : 1.78) * sickMult;
      const effectiveWorkRate = stageCfg.workRate * sickMult;

      if (fox.energy < 20 && fox.state !== 'resting') {
        if (fox.state === 'haul_to_site' || fox.state === 'haul_to_source') {
          fox.carrying = 0;
          fox.carryType = null;
        }
        fox.state = 'resting';
        fox.sleepingOutside = false;
      }

      if (fox.state === 'resting') {
        // 只回自己被指定入住的那間房子休息；未指定或隔河走不到就在外面露宿！
        const assignedHouse =
          fox.hasShelter && fox.homeBuildingId != null
            ? state.buildings.find((b) => b.id === fox.homeBuildingId && b.status === 'active')
            : null;
        const house =
          assignedHouse && canFoxReach(fox, assignedHouse.wx, assignedHouse.wz, true)
            ? assignedHouse
            : null;

        if (house) {
          fox.sleepingOutside = false;
          const res = moveFoxToward(fox, house.wx, house.wz, dt, moveSpeed, true);
          if (res === 'arrived') {
            fox.energy = Math.min(100, fox.energy + dt * 28);
            if (fox.energy >= 94) fox.state = 'idle';
          }
        } else {
          // 沒有被安排入住房子或無法到達 → 直接在外面露宿睡覺
          fox.isMoving = false;
          fox.sleepingOutside = true;
          fox.energy = Math.min(100, fox.energy + dt * 15);
          if (fox.energy >= 82) {
            fox.sleepingOutside = false;
            fox.state = 'idle';
          }
        }
        continue;
      }
      fox.sleepingOutside = false;

      if (fox.jobBuildingId && effectiveWorkRate > 0) {
        const b = state.buildings.find((x) => x.id === fox.jobBuildingId);
        if (!b) {
          fox.jobBuildingId = null;
          fox.state = 'idle';
          continue;
        }
        const def = window.GAME_CONFIG.BUILDINGS[b.type];

        // 施工中或拆除中（施工前需先去初始放置區或倉庫搬材料，搬完才開始動工；橋樑允許站在河岸相鄰格施工）
        if (b.status === 'building' || b.status === 'demolishing') {
          if (b.status === 'building' && b.materialsReady === false && Array.isArray(b.haulQueue) && b.haulQueue.length) {
            // 釋放已經離職、休息中或死亡狐狸認領的搬運單，避免卡死
            for (const trip of b.haulQueue) {
              if (!trip.delivered && trip.claimedBy != null) {
                const holder = state.foxes.find((f) => f.id === trip.claimedBy);
                if (!holder || holder.jobBuildingId !== b.id || holder.state === 'resting') {
                  trip.claimedBy = null;
                }
              }
            }

            let myTrip = b.haulQueue.find((t) => !t.delivered && t.claimedBy === fox.id);
            if (!myTrip) {
              myTrip = b.haulQueue.find((t) => !t.delivered && t.claimedBy == null);
              if (myTrip) {
                myTrip.claimedBy = fox.id;
                fox.state = 'haul_to_source';
              }
            }

            if (myTrip) {
              if (fox.state === 'haul_to_site') {
                const mvSite = moveFoxToward(fox, b.wx, b.wz, dt, moveSpeed, true);
                if (mvSite === 'arrived') {
                  myTrip.delivered = true;
                  myTrip.claimedBy = null;
                  fox.carrying = 0;
                  fox.carryType = null;
                  fox.energy = Math.max(0, fox.energy - 3.5);
                  b.haulDelivered = b.haulQueue.filter((t) => t.delivered).length;
                  if (b.haulDelivered >= b.haulQueue.length) {
                    b.materialsReady = true;
                  }
                  fox.state = 'idle';
                  notifyDirty();
                } else if (mvSite === 'blocked') {
                  myTrip.claimedBy = null;
                  fox.carrying = 0;
                  fox.carryType = null;
                  fox.state = 'idle';
                  wanderAround(fox, fox.x, fox.z, dt, moveSpeed * 0.5);
                }
                continue;
              } else {
                fox.state = 'haul_to_source';
                const src = getMaterialSourcePoint(fox, myTrip.source);
                const mvSrc = moveFoxToward(fox, src.x, src.z, dt, moveSpeed, true);
                if (mvSrc === 'arrived') {
                  fox.carrying = myTrip.amount || 6;
                  fox.carryType = 'wood';
                  fox.state = 'haul_to_site';
                } else if (mvSrc === 'blocked') {
                  myTrip.claimedBy = null;
                  fox.state = 'idle';
                  wanderAround(fox, fox.x, fox.z, dt, moveSpeed * 0.5);
                }
                continue;
              }
            } else {
              // 所有搬運趟次都已有人在搬，其他施工狐狸先到工地旁待命
              moveFoxToward(fox, b.wx, b.wz, dt, moveSpeed, true);
              continue;
            }
          }

          const mv = moveFoxToward(fox, b.wx, b.wz, dt, moveSpeed, true);
          if (mv === 'arrived') {
            fox.isMoving = false;
            fox.energy = Math.max(0, fox.energy - dt * 4.5);
            const totalTime = b.status === 'building' ? def.buildTime : def.demolishTime;
            b.progress = Math.min(1, b.progress + (dt * effectiveWorkRate) / totalTime);

            const step = Math.floor(b.progress * 4);
            if (step !== b.lastVisualStep && b.progress < 1) {
              b.lastVisualStep = step;
              window.Scene3D.addOrUpdateBuildingMesh(b);
              notifyDirty();
            }

            if (b.progress >= 1) {
              if (b.status === 'building') {
                b.status = 'active';
                delete b.demolishFromStatus;
                state.stats.builtCount++;
                if (b.type === 'bridge') {
                  state.stats.bridgesBuilt++;
                }
                invalidatePaths();
                window.Scene3D.addOrUpdateBuildingMesh(b);
                for (const f of state.foxes) {
                  if (typeof f.homeBuildingId === 'undefined') f.homeBuildingId = null;
                  if (typeof f.autoAssignHome === 'undefined') f.autoAssignHome = true;
                }

                assignShelterSlots();
                recalcFoxHappiness();
                if (def.maxWorkers === 0) {
                  for (const w of getWorkersOf(b.id)) {
                    w.jobBuildingId = null;
                    w.state = 'idle';
                  }
                } else {
                  for (const w of getWorkersOf(b.id)) w.state = 'idle';
                }
                log(`🎉 「${def.name}${def.upgradeCosts ? ` Lv.${b.level}` : ''}」施工完成！`, 'good');
                checkAchievements();
                notifyDirty();
              } else {
                finishDemolishBuilding(b);
              }
            }
          } else if (mv === 'blocked') {
            wanderAround(fox, fox.x, fox.z, dt, moveSpeed * 0.5);
          }
          continue;
        }

        // 診所／醫院醫護狐狸：駐守醫療設施看診
        if (b.type === 'clinic' || b.type === 'hospital') {
          const mv = moveFoxToward(fox, b.wx, b.wz, dt, moveSpeed, true);
          if (mv === 'arrived') {
            fox.isMoving = false;
            fox.energy = Math.max(0, fox.energy - dt * 2.2);
          }
          continue;
        }

        // 農田五階段種植過程（基礎生長時長＝遊戲內 1 個月／30 天，依作物不同延長）
        if (b.type === 'farm') {
          const meta = getPlantMeta(b.farmCropId) || getPlantMeta('strawberry');
          const growSeasons = meta ? meta.growSeasons : ['spring', 'summer'];
          const isRightSeason = growSeasons.includes(season.id);

          if (!b.farmStage) b.farmStage = 'get_seed';
          if (typeof b.farmProgress !== 'number') b.farmProgress = 0;
          if (typeof b.farmGrowDays !== 'number') b.farmGrowDays = 0;

          if (b.farmStage === 'waiting_season') {
            if (isRightSeason) {
              b.farmStage = 'growing';
              window.Scene3D.addOrUpdateBuildingMesh(b);
              notifyDirty();
            } else {
              wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.55);
              continue;
            }
          }

          if (fox.state === 'toWarehouse') {
            const dp = getTeamDropPoint(fox);
            if (!dp || !canStoreNewResource(fox.owner)) {
              fox.isMoving = false;
              wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.4);
              continue;
            }
            const mvWh = moveFoxToward(fox, dp.x, dp.z, dt, moveSpeed, true);
            if (mvWh === 'arrived') {
              if (fox.carrying > 0 && fox.carryType) {
                const stored = addResource(fox.carryType, fox.carrying, fox.owner);
                fox.carrying = Math.max(0, fox.carrying - stored);
                if (fox.carrying <= 0) fox.carryType = null;
              }
              if (fox.carrying <= 0) {
                fox.energy = Math.max(0, fox.energy - 5);
                fox.state = 'idle';
              }
              notifyDirty();
            } else if (mvWh === 'blocked') {
              wanderAround(fox, fox.x, fox.z, dt, moveSpeed * 0.4);
            }
            continue;
          }

          // 生長階段由 updateFarms 依遊戲天數推進，狐狸在農田旁照料即可
          if (b.farmStage === 'growing') {
            const mv = moveFoxToward(fox, b.wx, b.wz, dt, moveSpeed, true);
            if (mv === 'arrived') {
              fox.isMoving = false;
              fox.energy = Math.max(0, fox.energy - dt * 1.4);
            }
            continue;
          }

          const mv = moveFoxToward(fox, b.wx, b.wz, dt, moveSpeed, true);
          if (mv === 'arrived') {
            fox.isMoving = false;
            fox.energy = Math.max(0, fox.energy - dt * 4.0);
            const stageDurations = { get_seed: 2.8, planting: 3.2, harvesting: 3.0 };
            const dur = stageDurations[b.farmStage] || 3.0;
            b.farmProgress += (dt * effectiveWorkRate) / dur;

            if (b.farmProgress >= 1) {
              b.farmProgress = 0;
              if (b.farmStage === 'get_seed') b.farmStage = 'planting';
              else if (b.farmStage === 'planting') {
                b.farmGrowDays = 0;
                b.farmStage = isRightSeason ? 'growing' : 'waiting_season';
              } else if (b.farmStage === 'harvesting') {
                if (!canStoreNewResource(fox.owner)) {
                  b.farmProgress = 1; // 倉庫滿或尚未蓋倉庫時先保留熟果不浪費
                  continue;
                }
                const baseYield = meta ? meta.farmYield : def.yieldPerTrip;
                fox.carrying = Math.max(8, Math.round(baseYield));
                fox.carryType = 'food';
                fox.state = 'toWarehouse';
                b.farmStage = 'get_seed';
                b.farmGrowDays = 0;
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

        // 造林伐木場：先種樹苗 → 等樹長大 → 砍伐運回倉庫 → 砍完自動補種
        if (b.type === 'forester') {
          const zcx = typeof b.gatherCenterX === 'number' ? b.gatherCenterX : b.wx;
          const zcz = typeof b.gatherCenterZ === 'number' ? b.gatherCenterZ : b.wz;
          const zRad = b.gatherRadius || def.gatherRadius || 3.0;

          if (fox.state === 'toPlant') {
            const tile = fox.plantTileKey ? island.tileMap.get(fox.plantTileKey) : null;
            if (!tile || !tile.buildable || tile.buildingId || tile.resourceId || tile.supplyZoneId) {
              fox.plantTileKey = null;
              fox.state = 'idle';
              continue;
            }
            const mv = moveFoxToward(fox, tile.wx, tile.wz, dt, moveSpeed, true);
            if (mv === 'arrived') {
              fox.state = 'planting_tree';
              fox.workTimer = 2.2 / effectiveWorkRate;
            } else if (mv === 'blocked') {
              fox.plantTileKey = null;
              fox.state = 'idle';
            }
            continue;
          } else if (fox.state === 'planting_tree') {
            fox.isMoving = false;
            fox.energy = Math.max(0, fox.energy - dt * 4.0);
            fox.workTimer -= dt;
            if (fox.workTimer <= 0) {
              const tile = fox.plantTileKey ? island.tileMap.get(fox.plantTileKey) : null;
              if (tile && tile.terrain === 'grass' && tile.buildable && !tile.buildingId && !tile.resourceId) {
                const sap = {
                  id: island.nextResourceId(),
                  type: 'sapling',
                  subtype: 'sapling',
                  gx: tile.gx,
                  gz: tile.gz,
                  wx: tile.wx,
                  wz: tile.wz,
                  height: tile.height,
                  amount: 1,
                  maxAmount: 1,
                  growth: 0,
                  scale: 0.72,
                  plantedByForester: true
                };
                tile.resourceId = sap.id;
                tile.buildable = false;
                island.resources.push(sap);
                invalidatePaths();
                nudgeFoxesOutOfTiles([tile]);
                window.Scene3D.addResourceMesh(sap);
                b.needReplant = false;
                notifyDirty();
              }
              fox.plantTileKey = null;
              fox.state = 'idle';
            }
            continue;
          } else if (fox.state === 'idle') {
            const matureCount = countResourcesInRadius(zcx, zcz, ['tree'], zRad);
            const saplingCount = countResourcesInRadius(zcx, zcz, ['sapling'], zRad);
            const targetForest = Math.max(5, Math.min(18, Math.round(zRad * zRad * 0.85)));
            const needMoreTrees = matureCount + saplingCount < targetForest;
            const shouldPlantFirst = needMoreTrees && (matureCount === 0 || saplingCount < 2 || b.needReplant);

            if (shouldPlantFirst) {
              const spot = findPlantableTileInZone(zcx, zcz, zRad, fox);
              if (spot) {
                fox.plantTileKey = `${spot.gx},${spot.gz}`;
                fox.state = 'toPlant';
                continue;
              }
            }

            if (canStoreNewResource(fox.owner)) {
              const matureTree = findNearestResourceInZone(zcx, zcz, ['tree'], zRad, fox);
              if (matureTree) {
                fox.targetResId = matureTree.id;
                fox.state = 'toResource';
                continue;
              }
            }

            if (needMoreTrees) {
              const spot = findPlantableTileInZone(zcx, zcz, zRad, fox);
              if (spot) {
                fox.plantTileKey = `${spot.gx},${spot.gz}`;
                fox.state = 'toPlant';
                continue;
              }
            }

            wanderAround(fox, zcx, zcz, dt, moveSpeed * 0.5);
            continue;
          }
          // toResource / harvesting / toWarehouse 共用下方標準伐木搬運流程
        }

        if (fox.state === 'idle') {
          // 必須先有物資倉庫且倉庫未滿，才可開始採集或生產物資！
          if (!canStoreNewResource(fox.owner)) {
            wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.45);
            continue;
          }
          if (def.resourceTypes || def.resourceType) {
            const types = def.resourceTypes || [def.resourceType];
            const zcx = typeof b.gatherCenterX === 'number' ? b.gatherCenterX : b.wx;
            const zcz = typeof b.gatherCenterZ === 'number' ? b.gatherCenterZ : b.wz;
            const zRad = b.gatherRadius || def.gatherRadius || 3.0;
            const res = findNearestResourceInZone(zcx, zcz, types, zRad, fox);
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
          let tx = b.wx;
          let tz = b.wz;
          if (fox.targetResId) {
            const res = island.resources.find((r) => r.id === fox.targetResId && r.amount > 0);
            if (!res) {
              fox.state = 'idle';
              continue;
            }
            tx = res.wx;
            tz = res.wz;
          }
          const mv = moveFoxToward(fox, tx, tz, dt, moveSpeed, true);
          if (mv === 'arrived') {
            fox.state = 'harvesting';
            fox.workTimer = 3.0 / effectiveWorkRate;
          } else if (mv === 'blocked') {
            fox.targetResId = null;
            fox.state = 'idle';
          }
        } else if (fox.state === 'harvesting') {
          fox.isMoving = false;
          fox.energy = Math.max(0, fox.energy - dt * 5.2);
          fox.workTimer -= dt;
          if (fox.workTimer <= 0) {
            if (!canStoreNewResource(fox.owner)) {
              fox.state = 'idle';
              continue;
            }
            let yieldAmt = def.yieldPerTrip;
            let carryType = def.produces;

            if (fox.targetResId) {
              const res = island.resources.find((r) => r.id === fox.targetResId);
              if (res && res.amount > 0) {
                if (res.type === 'berry' || res.type === 'fruit_tree') {
                  discoverSeed(res.subtype);
                  const meta = getPlantMeta(res.subtype);
                  if (meta) yieldAmt = meta.plant.yield;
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
                    invalidatePaths();
                  }
                  if (b.type === 'forester' && res.type === 'tree') {
                    b.needReplant = true;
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
              const ate = consumeOneResource('food', 2, fox.owner);
              yieldAmt = ate >= 2 ? 4 : 2;
              carryType = 'flour';
            } else if (b.type === 'kitchen') {
              const ateFlour = consumeOneResource('flour', 1, fox.owner);
              yieldAmt = ateFlour >= 1 ? 5 : 3;
              carryType = 'food';
            }

            fox.carrying = yieldAmt;
            fox.carryType = carryType;
            fox.state = 'toWarehouse';
          }
        } else if (fox.state === 'toWarehouse') {
          const dp = getTeamDropPoint(fox);
          if (!dp || !canStoreNewResource(fox.owner)) {
            fox.isMoving = false;
            wanderAround(fox, b.wx, b.wz, dt, moveSpeed * 0.4);
            continue;
          }
          const mv = moveFoxToward(fox, dp.x, dp.z, dt, moveSpeed, true);
          if (mv === 'arrived') {
            if (fox.carrying > 0 && fox.carryType) {
              const stored = addResource(fox.carryType, fox.carrying, fox.owner);
              fox.carrying = Math.max(0, fox.carrying - stored);
              if (fox.carrying <= 0) fox.carryType = null;
              if (stored === 0) {
                toast('📦 倉庫已滿！請建造或升級物資倉庫。');
              }
            }
            if (fox.carrying <= 0) {
              fox.energy = Math.max(0, fox.energy - 6);
              fox.state = 'idle';
            }
            notifyDirty();
          } else if (mv === 'blocked') {
            wanderAround(fox, fox.x, fox.z, dt, moveSpeed * 0.4);
          }
        }
      } else {
        const home = fox.owner === 2 && island.p2HubTile ? island.p2HubTile : island.hubTile;
        wanderAround(fox, home.wx, home.wz, dt, moveSpeed * 0.65);
      }
    }

    // 防止任何兩隻狐狸重疊在一起
    resolveFoxSeparation();

    // 同步每隻狐狸的 7 大視覺動作狀態（站立 / 四肢行走 / 趴下 / 睡覺 / 砍樹 / 煮飯 / 搬運）
    for (const fox of state.foxes) {
      fox.action = computeFoxAction(fox);
    }
  }

  function computeFoxAction(fox) {
    if (fox.sleepingOutside) return 'sleep';
    if (fox.state === 'resting' && !fox.isMoving) return 'sleep';
    if (fox.carrying > 0) return 'carry';
    if (fox.isMoving) return 'walk_quadruped';

    if (fox.jobBuildingId) {
      const b = state.buildings.find((x) => x.id === fox.jobBuildingId);
      if (b) {
        if (b.status === 'building' || b.status === 'demolishing') return 'chop';
        if (fox.state === 'planting_tree') return 'chop';
        if (fox.state === 'harvesting') {
          if (b.type === 'kitchen' || b.type === 'windmill') return 'cook';
          return 'chop';
        }
        if (b.type === 'farm' && b.farmStage && b.farmStage !== 'waiting_season' && b.farmStage !== 'growing') {
          return 'chop';
        }
      }
    }

    if (fox.idlePose === 'lie') return 'lie_down';
    return 'idle_stand';
  }

  function wanderAround(fox, cx, cz, dt, speed) {
    fox.wanderTimer -= dt;
    if (fox.wanderTimer <= 0) {
      const roll = Math.random();
      if (roll < 0.34) {
        // 原地趴下歇息一會兒
        fox.wanderX = fox.x;
        fox.wanderZ = fox.z;
        fox.idlePose = 'lie';
        fox.wanderTimer = 3.2 + Math.random() * 3.0;
      } else if (roll < 0.58) {
        // 原地直立站著東張西望
        fox.wanderX = fox.x;
        fox.wanderZ = fox.z;
        fox.idlePose = 'stand';
        fox.wanderTimer = 2.0 + Math.random() * 2.2;
      } else {
        fox.idlePose = 'stand';
        const ang = Math.random() * Math.PI * 2;
        const dist = 1.0 + Math.random() * 3.0;
        const nx = cx + Math.cos(ang) * dist;
        const nz = cz + Math.sin(ang) * dist;
        const t = worldToTile(nx, nz);
        if (t && isWalkableTile(t) && canFoxReach(fox, nx, nz, false)) {
          fox.wanderX = nx;
          fox.wanderZ = nz;
        }
        fox.wanderTimer = 2.6 + Math.random() * 3.2;
      }
    }
    moveFoxToward(fox, fox.wanderX, fox.wanderZ, dt, speed, false);
  }

  function updateSeasonalPlants(seasonIdx) {
    const seasonId = window.GAME_CONFIG.SEASONS[seasonIdx].id;
    const plants = window.GAME_CONFIG.SEASONAL_PLANTS[seasonId];
    const bushes = plants.filter((p) => p.shape !== 'fruit_tree');
    const fruitTrees = plants.filter((p) => p.shape === 'fruit_tree');

    for (const r of island.resources) {
      if (r.type === 'berry' && r.amount > 0 && bushes.length) {
        const pick = bushes[Math.floor(Math.random() * bushes.length)];
        r.subtype = pick.id;
        window.Scene3D.removeResourceMesh(r.id);
        window.Scene3D.addResourceMesh(r);
      } else if (r.type === 'fruit_tree' && r.amount > 0 && fruitTrees.length) {
        const pick = fruitTrees[Math.floor(Math.random() * fruitTrees.length)];
        r.subtype = pick.id;
        r.amount = Math.min(r.maxAmount, r.amount + 10);
        window.Scene3D.removeResourceMesh(r.id);
        window.Scene3D.addResourceMesh(r);
      }
    }

    const spawnCount = seasonId === 'winter' ? 3 : 6;
    const freeGrass = island.tiles.filter(
      (t) =>
        t.terrain === 'grass' &&
        t.buildable &&
        !t.buildingId &&
        !t.resourceId &&
        Math.hypot(t.wx - island.hubTile.wx, t.wz - island.hubTile.wz) > 2.4
    );
    for (let i = 0; i < spawnCount && freeGrass.length > 0; i++) {
      const pickIdx = Math.floor(Math.random() * freeGrass.length);
      const tile = freeGrass.splice(pickIdx, 1)[0];
      const spawnTree = Math.random() < 0.42 && fruitTrees.length > 0;
      const plant = spawnTree
        ? fruitTrees[Math.floor(Math.random() * fruitTrees.length)]
        : bushes[Math.floor(Math.random() * bushes.length)] || plants[0];
      const res = {
        id: island.nextResourceId(),
        type: spawnTree ? 'fruit_tree' : 'berry',
        subtype: plant.id,
        gx: tile.gx,
        gz: tile.gz,
        wx: tile.wx,
        wz: tile.wz,
        height: tile.height,
        amount: spawnTree ? 28 : seasonId === 'winter' ? 14 : 24,
        maxAmount: spawnTree ? 30 : 24,
        scale: 0.9 + Math.random() * 0.25
      };
      tile.resourceId = res.id;
      tile.buildable = false;
      island.resources.push(res);
      invalidatePaths();
      nudgeFoxesOutOfTiles([tile]);
      window.Scene3D.addResourceMesh(res);
    }

    for (const p of plants) discoverSeed(p.id);
    for (const b of state.buildings) {
      if (b.type === 'orchard' || b.type === 'farm') {
        window.Scene3D.addOrUpdateBuildingMesh(b);
      }
    }

    const plantNames = plants.map((p) => p.name).join('、');
    log(`🌱 島上長出了當季果樹與果叢：${plantNames}！`, 'good');
  }

  function getMedicalStats(owner) {
    let healPower = 0;
    let sickProtect = 0;
    for (const b of state.buildings) {
      if (b.status !== 'active') continue;
      if (b.type !== 'clinic' && b.type !== 'hospital') continue;
      if (isTwoPlayerVersus() && b.owner !== owner) continue;
      const workers = getWorkersOf(b.id).length;
      if (workers <= 0) continue; // 診所／醫院需要醫護狐狸值班才發揮完整效果
      const def = window.GAME_CONFIG.BUILDINGS[b.type];
      healPower += def.healPower * (0.6 + workers * 0.4);
      sickProtect = Math.min(0.95, sickProtect + def.sickProtect);
    }
    return { healPower, sickProtect };
  }

  function processNewDay() {
    const cfg = window.GAME_CONFIG;
    state.day += 1;
    assignShelterSlots();

    const newSeasonIdx = Math.floor(((state.day - 1) / cfg.DAYS_PER_SEASON) % 4);
    if (newSeasonIdx !== state.seasonIdx) {
      if (state.seasonIdx === 3 && newSeasonIdx === 0) {
        state.stats.survivedWinter = true;
      }
      state.seasonIdx = newSeasonIdx;
      const s = cfg.SEASONS[newSeasonIdx];
      window.Scene3D.applySeason(newSeasonIdx);
      updateSeasonalPlants(newSeasonIdx);
      log(`🌍 進入了 ${s.name}${newSeasonIdx === 3 ? '（記得備妥存糧、房子、營火與診所！）' : ''}`, newSeasonIdx === 3 ? 'warn' : 'good');
      if (onSeasonChangeCb) onSeasonChangeCb(newSeasonIdx);
    }

    const season = cfg.SEASONS[state.seasonIdx];
    const diffCfg = cfg.DIFFICULTIES[state.difficulty];
    const activeB = state.buildings.filter((b) => b.status === 'active');

    const deadFoxes = [];

    for (const fox of state.foxes) {
      const own = fox.owner || 1;
      const dispRes = getDisplayResources(own);
      const teamB = isTwoPlayerVersus() ? activeB.filter((b) => b.owner === own) : activeB;
      const campfires = teamB.filter((b) => b.type === 'campfire').length;
      const hasFlourVariety = (dispRes.flour || 0) > 0;
      const med = getMedicalStats(own);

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
      const ateAmt = consumeOneResource('food', foodNeed, own);
      let ateWell = false;
      if (ateAmt >= foodNeed) {
        fox.hunger = Math.min(100, fox.hunger + 22);
        ateWell = true;
      } else if (ateAmt > 0) {
        fox.hunger = Math.max(0, fox.hunger - 12);
      } else {
        fox.hunger = Math.max(0, fox.hunger - 28);
      }

      // 露宿（沒房子或超過房子人數限制）會扣基礎幸福值；幸福設施改為「固定整體幸福值百分比加成」，不再每日疊加！
      if (typeof fox.baseHappiness !== 'number') fox.baseHappiness = fox.happiness || 75;
      let baseDelta = ateWell ? 3 : -14;
      if (!fox.hasShelter) baseDelta -= 10;
      else baseDelta += 2;
      if (hasFlourVariety) baseDelta += 2;
      if (season.coldPenalty > 0 && campfires === 0) baseDelta -= 4;
      fox.baseHappiness = Math.max(0, Math.min(100, fox.baseHappiness + baseDelta));
      const facilityBonusPct = getFacilityHappinessBonus(own).total;
      fox.happiness = Math.max(0, Math.min(100, Math.round(fox.baseHappiness + facilityBonusPct)));

      // 生病與診所／醫院醫療機制
      let catchChance = 0.03; // 基礎偶發風寒
      if (!fox.hasShelter) catchChance += 0.14;
      if (season.coldPenalty > 0 && !fox.hasShelter) catchChance += 0.22;
      if (fox.hunger < 35) catchChance += 0.16;
      if (campfires > 0) catchChance *= 0.65;
      catchChance *= 1 - med.sickProtect;

      if (!fox.isSick && Math.random() < catchChance) {
        fox.isSick = true;
        log(`🤒 ${fox.name} 生病了！${med.healPower > 0 ? '（診所／醫院醫護正在治療中）' : '（快蓋診所或醫院防止病死！）'}`, 'warn');
      }

      let healthDelta = 0;
      if (fox.isSick) {
        healthDelta -= 18;
      } else if (fox.hunger < 30) {
        healthDelta -= 12;
      } else if (ateWell && fox.hasShelter) {
        healthDelta += 8;
      }

      if (med.healPower > 0 && (fox.isSick || fox.health < 95)) {
        healthDelta += med.healPower;
        if (fox.isSick && fox.health + healthDelta >= 70) {
          fox.isSick = false;
          log(`💊 ${fox.name} 經過診所／醫院照護後康復了！`, 'good');
        }
      }

      fox.health = Math.max(0, Math.min(100, fox.health + healthDelta));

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
      for (const f of state.foxes) {
        if (typeof f.homeBuildingId === 'undefined') f.homeBuildingId = null;
        if (typeof f.autoAssignHome === 'undefined') f.autoAssignHome = true;
        if (typeof f.baseHappiness !== 'number') f.baseHappiness = typeof f.happiness === 'number' ? f.happiness : 75;
        const tNow = worldToTile(f.x, f.z);
        if (!tNow || !isWalkableTile(tNow)) {
          const safe = findNearestWalkableTile(f.x, f.z);
          if (safe) {
            f.x = safe.wx;
            f.z = safe.wz;
            f.y = Math.max(0.18, island.sampleTerrain(f.x, f.z).height);
          }
        }
      }

      invalidatePaths();
      assignShelterSlots();
      recalcFoxHappiness();
    }

    // 繁殖：房子有空床位＋有成年公母狐狸
    const teamsToBreed = isTwoPlayerVersus() ? [1, 2] : [1];
    for (const own of teamsToBreed) {
      const teamFoxes = isTwoPlayerVersus() ? state.foxes.filter((f) => f.owner === own) : state.foxes;
      const cap = getHousingCapacity(isTwoPlayerVersus() ? own : null);
      const adultM = teamFoxes.filter((f) => f.stage === 'adult' && f.gender === 'M');
      const adultF = teamFoxes.filter((f) => f.stage === 'adult' && f.gender === 'F');
      const openHouses = state.buildings.filter((b) => {
        const d = cfg.BUILDINGS[b.type];
        if (!d || !d.isHouse || b.status !== 'active') return false;
        if (isTwoPlayerVersus() && b.owner !== own) return false;
        return getResidentsOf(b.id).length < getHouseCapacity(b);
      });
      if (openHouses.length > 0 && teamFoxes.length < cap && adultM.length > 0 && adultF.length > 0) {
        const avgHappy = getAverageHappiness(isTwoPlayerVersus() ? own : null);
        const breedChance = avgHappy >= 75 ? 0.34 : avgHappy >= 55 ? 0.2 : 0.08;
        if (Math.random() < breedChance) {
          const home = openHouses[Math.floor(Math.random() * openHouses.length)];
          const gender = Math.random() < 0.5 ? 'M' : 'F';
          const usedNames = new Set(state.foxes.map((f) => f.name));
          const safeSpawn = findNearestWalkableTile(home.wx, home.wz) || island.hubTile;
          const baby = createFox(state.nextFoxId++, gender, 0, safeSpawn.wx, safeSpawn.wz, usedNames, own);
          baby.y = Math.max(0.18, island.sampleTerrain(safeSpawn.wx, safeSpawn.wz).height);
          baby.homeBuildingId = home.id;
          baby.hasShelter = true;
          state.foxes.push(baby);
          recalcFoxHappiness();
          state.stats.born++;
          for (const f of state.foxes) {
        if (typeof f.homeBuildingId === 'undefined') f.homeBuildingId = null;
        if (typeof f.autoAssignHome === 'undefined') f.autoAssignHome = true;
        if (typeof f.baseHappiness !== 'number') f.baseHappiness = typeof f.happiness === 'number' ? f.happiness : 75;
        const tNow = worldToTile(f.x, f.z);
        if (!tNow || !isWalkableTile(tNow)) {
          const safe = findNearestWalkableTile(f.x, f.z);
          if (safe) {
            f.x = safe.wx;
            f.z = safe.wz;
            f.y = Math.max(0.18, island.sampleTerrain(f.x, f.z).height);
          }
        }
      }

      invalidatePaths();
      assignShelterSlots();
      recalcFoxHappiness();
          log(`🍼 喜訊！小屋裡誕生了一隻可愛的小狐狸「${baby.name}（${gender === 'M' ? '♂' : '♀'}）」！`, 'good');
        }
      }
    }

    checkAchievements();
    checkEndConditions();
    notifyDirty();
  }

  function checkAchievements() {
    const tiers = window.GAME_CONFIG.ACHIEVEMENT_TIERS || {};
    const unlock = (id) => {
      if (state.achievements.includes(id)) return;
      state.achievements.push(id);
      const a = window.GAME_CONFIG.ACHIEVEMENTS.find((x) => x.id === id);
      if (a) {
        const tBadge = tiers[a.tier] ? tiers[a.tier].badge : '🏆';
        toast(`${tBadge} 解鎖成就：${a.name}！`);
      }
    };

    const activeBuildings = state.buildings.filter((b) => b.status === 'active');
    const avgHappy = getAverageHappiness();
    const totalMetal = (state.stats.ironCollected || 0) + (state.stats.copperCollected || 0);

    // 1. 生存天數（銅 15 / 鐵 60 / 金 120）
    if (state.day >= 15) unlock('survive_bronze');
    if (state.day >= 60) unlock('survive_iron');
    if (state.day >= 120) unlock('survive_gold');

    // 2. 族群規模（銅 8 / 鐵 15 / 金 25）
    if (state.foxes.length >= 8) unlock('pop_bronze');
    if (state.foxes.length >= 15) unlock('pop_iron');
    if (state.foxes.length >= 25) unlock('pop_gold');

    // 3. 家族繁衍（銅 1 / 鐵 5 / 金 12）
    if (state.stats.born >= 1) unlock('born_bronze');
    if (state.stats.born >= 5) unlock('born_iron');
    if (state.stats.born >= 12) unlock('born_gold');

    // 4. 聚落建設（銅 3 / 鐵 12 / 金 25）
    if (state.stats.builtCount >= 3) unlock('build_bronze');
    if (state.stats.builtCount >= 12) unlock('build_iron');
    if (state.stats.builtCount >= 25) unlock('build_gold');

    // 5. 住宅發展（木屋 / 磚房 / 石鐵大宅）
    if (activeBuildings.some((b) => b.type === 'house') && state.foxes.some((f) => f.hasShelter)) unlock('house_bronze');
    if (activeBuildings.some((b) => b.type === 'house_clay')) unlock('house_iron');
    if (activeBuildings.some((b) => b.type === 'house_stone')) unlock('house_gold');

    // 6. 交通與醫療
    if (state.stats.bridgesBuilt >= 1) unlock('infra_bronze');
    if (activeBuildings.some((b) => b.type === 'clinic' || b.type === 'hospital')) unlock('infra_iron');
    if (activeBuildings.some((b) => b.type === 'hospital') && state.stats.bridgesBuilt >= 2) unlock('infra_gold');

    // 7. 礦業與採集
    if (totalMetal >= 5) unlock('mine_bronze');
    if ((state.stats.ironCollected || 0) >= 10 && (state.stats.copperCollected || 0) >= 10) unlock('mine_iron');
    if (totalMetal >= 60) unlock('mine_gold');

    // 8. 幸福與嚴冬
    if (avgHappy >= 80 && state.foxes.length > 0) unlock('happy_bronze');
    if (state.stats.survivedWinter) unlock('happy_iron');
    if (avgHappy >= 95 && state.foxes.length >= 10) unlock('happy_gold');

    // 9. 奇葩趣味成就（12 項）
    if (state.stats.builtAtNight) unlock('quirky_night_owl');
    if (state.stats.used16x || state.speed >= 16) unlock('quirky_speed_demon');
    if ((state.stats.bridgesBuilt || 0) >= 5) unlock('quirky_bridge_lover');
    if ((state.stats.followSeconds || 0) >= 10) unlock('quirky_stalker');
    if ((state.stats.demolishedCount || 0) >= 3) unlock('quirky_demolish');
    if (activeBuildings.filter((b) => b.type === 'campfire').length >= 3) unlock('quirky_campfire_party');
    if (activeBuildings.filter((b) => b.type === 'swing').length >= 3) unlock('quirky_swing_park');
    if ((state.stats.rotateCount || 0) >= 12) unlock('quirky_rotate_frenzy');
    const hasAnyHouse = state.buildings.some((b) => {
      const d = window.GAME_CONFIG.BUILDINGS[b.type];
      return d && d.isHouse;
    });
    if (state.day >= 10 && !hasAnyHouse && state.foxes.length > 0) unlock('quirky_homeless_boss');
    if (getWarehouseStored(1) >= 300 || (isTwoPlayerVersus() && getWarehouseStored(2) >= 300)) unlock('quirky_hoarder');
    const hasKitchen = activeBuildings.some((b) => b.type === 'kitchen');
    const hasWindmill = activeBuildings.some((b) => b.type === 'windmill');
    const hasFishing = activeBuildings.some((b) => b.type === 'fishing');
    if (hasKitchen && hasWindmill && hasFishing) unlock('quirky_chef_army');
    if (state.stats.versusBuilt) unlock('quirky_twin_rivals');
  }

  function recordQuirkyStat(kind, delta) {
    if (!state || !state.stats) return;
    if (kind === 'rotate') {
      state.stats.rotateCount = (state.stats.rotateCount || 0) + (delta || 1);
      if (state.stats.rotateCount >= 12) checkAchievements();
    } else if (kind === 'followSeconds') {
      state.stats.followSeconds = (state.stats.followSeconds || 0) + (delta || 0);
      if (state.stats.followSeconds >= 10 && !state.achievements.includes('quirky_stalker')) {
        checkAchievements();
      }
    } else if (kind === 'used16x') {
      state.stats.used16x = true;
      checkAchievements();
    }
  }

  function checkEndConditions() {
    if (state.ended) return;
    if (state.foxes.length === 0) {
      state.ended = true;
      state.speed = 0;
      if (onGameEndCb) onGameEndCb(false, state);
    } else if ((state.mode === 'goal' || isTwoPlayerVersus()) && state.targetDays && state.day >= state.targetDays) {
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

    const steps = state.speed >= 8 ? 4 : state.speed >= 4 ? 2 : 1;
    const subDt = simDt / steps;
    for (let i = 0; i < steps; i++) {
      updateFoxes(subDt);
    }
    updateSaplings(simDt);
    updateFarms(simDt);

    state.dayProgress += simDt / window.GAME_CONFIG.SECONDS_PER_DAY;
    while (state.dayProgress >= 1 && !state.ended) {
      state.dayProgress -= 1;
      processNewDay();
    }

    window.Scene3D.syncFoxes(state.foxes);
  }

  function saveGame() {
    if (!state || !island) return false;
    const cleanFoxes = state.foxes.map((f) => ({ ...f, path: null }));
    const payload = {
      state: { ...state, foxes: cleanFoxes },
      islandResources: island.resources.map((r) => ({
        id: r.id,
        amount: r.amount,
        maxAmount: r.maxAmount,
        subtype: r.subtype,
        type: r.type,
        gx: r.gx,
        gz: r.gz,
        wx: r.wx,
        wz: r.wz,
        height: r.height,
        scale: r.scale,
        growth: r.growth,
        plantedByForester: r.plantedByForester
      }))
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
      island = window.IslandGenerator.generate(state.sizeKey, state.seed, state.shapeKey || 'round');
      state.shapeKey = island.shapeKey;
      state.shapeLabel = island.shapeLabel;
      pathVersion = 1;

      const resMap = new Map(payload.islandResources.map((x) => [x.id, x]));
      const existingIds = new Set();
      for (const r of island.resources) {
        existingIds.add(r.id);
        const saved = resMap.get(r.id);
        if (saved) {
          r.amount = saved.amount;
          if (saved.type) r.type = saved.type;
          if (saved.subtype) r.subtype = saved.subtype;
          if (typeof saved.growth === 'number') r.growth = saved.growth;
          if (typeof saved.scale === 'number') r.scale = saved.scale;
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
      // 還原動態種植或季節新長出的資源（如造林伐木場種下的樹苗與大樹）
      for (const saved of payload.islandResources) {
        if (existingIds.has(saved.id) || !saved.amount || saved.amount <= 0) continue;
        if (typeof saved.gx !== 'number' || typeof saved.gz !== 'number') continue;
        const t = island.tileMap.get(`${saved.gx},${saved.gz}`);
        if (!t || t.buildingId || t.resourceId) continue;
        const restored = {
          id: saved.id,
          type: saved.type,
          subtype: saved.subtype,
          gx: saved.gx,
          gz: saved.gz,
          wx: typeof saved.wx === 'number' ? saved.wx : t.wx,
          wz: typeof saved.wz === 'number' ? saved.wz : t.wz,
          height: typeof saved.height === 'number' ? saved.height : t.height,
          amount: saved.amount,
          maxAmount: saved.maxAmount || saved.amount,
          scale: saved.scale || 1,
          growth: saved.growth,
          plantedByForester: !!saved.plantedByForester
        };
        t.resourceId = restored.id;
        t.buildable = false;
        island.resources.push(restored);
      }

      if (!state.resources.flour) state.resources.flour = 0;
      if (!Array.isArray(state.initialSupplies)) state.initialSupplies = [];
      if (!state.discoveredSeeds) state.discoveredSeeds = window.GAME_CONFIG.SEASONAL_PLANTS.spring.map((p) => p.id);
      if (!state.stats) state.stats = {};
      state.stats.demolishedCount = state.stats.demolishedCount || 0;
      state.stats.rotateCount = state.stats.rotateCount || 0;
      state.stats.followSeconds = state.stats.followSeconds || 0;

      for (const z of state.initialSupplies) {
        if (!z.exhausted) {
          const t = island.tileMap.get(`${z.gx},${z.gz}`);
          if (t) {
            t.supplyZoneId = z.id;
            t.buildable = false;
          }
        }
      }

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

      for (const f of state.foxes) {
        if (typeof f.homeBuildingId === 'undefined') f.homeBuildingId = null;
        if (typeof f.autoAssignHome === 'undefined') f.autoAssignHome = true;
        if (typeof f.baseHappiness !== 'number') f.baseHappiness = typeof f.happiness === 'number' ? f.happiness : 75;
        const tNow = worldToTile(f.x, f.z);
        if (!tNow || !isWalkableTile(tNow)) {
          const safe = findNearestWalkableTile(f.x, f.z);
          if (safe) {
            f.x = safe.wx;
            f.z = safe.wz;
            f.y = Math.max(0.18, island.sampleTerrain(f.x, f.z).height);
          }
        }
      }

      invalidatePaths();
      assignShelterSlots();
      recalcFoxHappiness();
      window.Scene3D.applySeason(state.seasonIdx);
      window.Scene3D.buildIsland(island);
      if (window.Scene3D.syncInitialSupplies) window.Scene3D.syncInitialSupplies(state.initialSupplies);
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

  function setActivePlayer(p) {
    if (!state || !isTwoPlayer()) return;
    state.activePlayer = p === 2 ? 2 : 1;
    notifyDirty();
  }

  // 匯出聯機同步快照（由房主 P1 定期或於指令後傳給訪客 P2）
  function exportSnapshot() {
    if (!state || !island) return null;
    const cleanFoxes = state.foxes.map((f) => ({
      id: f.id,
      owner: f.owner,
      name: f.name,
      gender: f.gender,
      age: f.age,
      baseLifespan: f.baseLifespan,
      stage: f.stage,
      hunger: f.hunger,
      baseHappiness: f.baseHappiness,
      happiness: f.happiness,
      health: f.health,
      energy: f.energy,
      isSick: f.isSick,
      hasShelter: f.hasShelter,
      sleepingOutside: f.sleepingOutside,
      isMoving: f.isMoving,
      x: f.x,
      y: f.y,
      z: f.z,
      facing: f.facing,
      state: f.state,
      jobBuildingId: f.jobBuildingId,
      homeBuildingId: f.homeBuildingId,
      autoAssignHome: f.autoAssignHome,
      carryType: f.carryType,
      carrying: f.carrying
    }));
    return {
      state: { ...state, foxes: cleanFoxes },
      islandResources: island.resources.map((r) => ({
        id: r.id,
        amount: r.amount,
        maxAmount: r.maxAmount,
        subtype: r.subtype,
        type: r.type,
        gx: r.gx,
        gz: r.gz,
        wx: r.wx,
        wz: r.wz,
        height: r.height,
        scale: r.scale,
        growth: r.growth,
        plantedByForester: r.plantedByForester
      }))
    };
  }

  // 訪客端套用房主傳來的同步快照（不重設鏡頭、增量更新 3D 場景）
  let lastNetSeedKey = '';
  let lastNetSeasonIdx = -1;
  let lastNetBuildingSig = new Map();

  function applyNetworkSnapshot(payload, localPlayerNum) {
    if (!payload || !payload.state) return false;
    const incoming = payload.state;
    const seedKey = `${incoming.sizeKey}|${incoming.seed}|${incoming.shapeKey || 'round'}`;
    const needRebuildIsland = !island || lastNetSeedKey !== seedKey;

    state = incoming;
    state.activePlayer = localPlayerNum || 2;

    if (needRebuildIsland) {
      island = window.IslandGenerator.generate(state.sizeKey, state.seed, state.shapeKey || 'round');
      state.shapeKey = island.shapeKey;
      state.shapeLabel = island.shapeLabel;
      lastNetSeedKey = seedKey;
      lastNetSeasonIdx = state.seasonIdx;
      lastNetBuildingSig = new Map();

      const resMap = new Map((payload.islandResources || []).map((x) => [x.id, x]));
      for (const r of island.resources) {
        const saved = resMap.get(r.id);
        if (saved) {
          r.amount = saved.amount;
          if (saved.subtype) r.subtype = saved.subtype;
        } else {
          r.amount = 0;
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
      window.Scene3D.applySeason(state.seasonIdx);
      window.Scene3D.buildIsland(island);
    } else {
      // 增量同步資源（含造林伐木場新種樹苗與成熟大樹）
      const resMap = new Map((payload.islandResources || []).map((x) => [x.id, x]));
      const nextRes = [];
      const seenResIds = new Set();
      for (const r of island.resources) {
        const saved = resMap.get(r.id);
        if (!saved || saved.amount <= 0) {
          const t = island.tileMap.get(`${r.gx},${r.gz}`);
          if (t) {
            t.resourceId = null;
            if (!t.buildingId) t.buildable = t.terrain === 'grass' || t.terrain === 'sand';
          }
          window.Scene3D.removeResourceMesh(r.id);
        } else {
          seenResIds.add(r.id);
          const typeChanged = saved.type && saved.type !== r.type;
          r.amount = saved.amount;
          if (saved.type) r.type = saved.type;
          if (saved.subtype) r.subtype = saved.subtype;
          if (typeof saved.growth === 'number') r.growth = saved.growth;
          if (typeof saved.scale === 'number') r.scale = saved.scale;
          if (typeChanged) {
            window.Scene3D.removeResourceMesh(r.id);
            window.Scene3D.addResourceMesh(r);
          } else if (r.type === 'sapling' && typeof r.scale === 'number' && window.Scene3D.setResourceScale) {
            window.Scene3D.setResourceScale(r.id, r.scale);
          }
          nextRes.push(r);
        }
      }
      for (const saved of payload.islandResources || []) {
        if (seenResIds.has(saved.id) || !saved.amount || saved.amount <= 0) continue;
        if (typeof saved.gx !== 'number' || typeof saved.gz !== 'number') continue;
        const t = island.tileMap.get(`${saved.gx},${saved.gz}`);
        if (!t || t.buildingId || t.resourceId) continue;
        const added = {
          id: saved.id,
          type: saved.type,
          subtype: saved.subtype,
          gx: saved.gx,
          gz: saved.gz,
          wx: typeof saved.wx === 'number' ? saved.wx : t.wx,
          wz: typeof saved.wz === 'number' ? saved.wz : t.wz,
          height: typeof saved.height === 'number' ? saved.height : t.height,
          amount: saved.amount,
          maxAmount: saved.maxAmount || saved.amount,
          scale: saved.scale || 1,
          growth: saved.growth,
          plantedByForester: !!saved.plantedByForester
        };
        t.resourceId = added.id;
        t.buildable = false;
        nextRes.push(added);
        window.Scene3D.addResourceMesh(added);
      }
      island.resources = nextRes;

      if (lastNetSeasonIdx !== state.seasonIdx) {
        lastNetSeasonIdx = state.seasonIdx;
        window.Scene3D.applySeason(state.seasonIdx);
      }
    }

    // 同步格子佔用與建築 3D 模型
    for (const t of island.tiles) {
      t.buildingId = null;
      t.supplyZoneId = null;
      if (!t.resourceId) {
        t.buildable = t.terrain === 'grass' || t.terrain === 'sand';
      }
    }
    if (!Array.isArray(state.initialSupplies)) state.initialSupplies = [];
    for (const z of state.initialSupplies) {
      if (!z.exhausted) {
        const t = island.tileMap.get(`${z.gx},${z.gz}`);
        if (t) {
          t.supplyZoneId = z.id;
          t.buildable = false;
        }
      }
    }
    if (window.Scene3D.syncInitialSupplies) window.Scene3D.syncInitialSupplies(state.initialSupplies);
    const seenIds = new Set();
    for (const b of state.buildings) {
      seenIds.add(b.id);
      const occupied = b.tiles && b.tiles.length ? b.tiles : [{ gx: b.gx, gz: b.gz }];
      for (const pos of occupied) {
        const t = island.tileMap.get(`${pos.gx},${pos.gz}`);
        if (t) {
          t.buildingId = b.id;
          t.buildable = false;
        }
      }
      const progStep = Math.floor((b.progress || 0) * 10);
      const sig = `${b.type}|${b.level}|${b.status}|${progStep}|${b.areaSize || 1}|${b.rotation || 0}|${b.farmStage || ''}|${b.farmCropId || ''}`;
      if (needRebuildIsland || lastNetBuildingSig.get(b.id) !== sig) {
        window.Scene3D.addOrUpdateBuildingMesh(b);
        lastNetBuildingSig.set(b.id, sig);
      }
    }
    for (const oldId of Array.from(lastNetBuildingSig.keys())) {
      if (!seenIds.has(oldId)) {
        window.Scene3D.removeBuildingMesh(oldId);
        lastNetBuildingSig.delete(oldId);
      }
    }

    window.Scene3D.syncFoxes(state.foxes);
    notifyDirty();
    return true;
  }

  // 房主執行來自遠端玩家（例如 P2）的操作指令
  function executeRemoteAction(action, fromPlayer) {
    if (!state || !island || !action || !action.kind) return { ok: false, error: '尚未開始遊戲' };
    const p = fromPlayer === 2 ? 2 : 1;
    const prevActive = state.activePlayer;
    state.activePlayer = p;
    let res = { ok: true };
    try {
      switch (action.kind) {
        case 'placeBuilding': {
          const tile = island.tileMap.get(`${action.gx},${action.gz}`);
          const b = tile ? placeBuildingInternal(action.type, tile, false, { areaSize: action.areaSize || 1, rotation: action.rotation || 0, owner: p }) : null;
          res = b ? { ok: true, buildingId: b.id } : { ok: false, error: '無法在此處建造或物資不足' };
          break;
        }
        case 'placeBuildingBatch': {
          const built = placeBuildingBatch(action.type, action.coords || [], { areaSize: action.areaSize || 1, rotation: action.rotation || 0, owner: p });
          res = { ok: built.length > 0, count: built.length };
          break;
        }
        case 'setGatherZone':
          setGatherZone(action.buildingId, action.wx, action.wz, action.radius);
          break;
        case 'setFarmCrop':
          setFarmCrop(action.buildingId, action.cropId);
          break;
        case 'setOrchardCrop':
          setOrchardCrop(action.buildingId, action.cropId);
          break;
        case 'startDemolishBuilding':
          startDemolishBuilding(action.buildingId);
          break;
        case 'cancelDemolishBuilding':
          cancelDemolishBuilding(action.buildingId);
          break;
        case 'upgradeBuilding':
          upgradeBuilding(action.buildingId);
          break;
        case 'assignWorker':
          assignWorker(action.buildingId, false);
          break;
        case 'unassignWorker':
          unassignWorker(action.buildingId);
          break;
        case 'assignSpecificWorker':
          assignSpecificWorker(action.buildingId, action.foxId);
          break;
        case 'unassignSpecificWorker':
          unassignSpecificWorker(action.buildingId, action.foxId);
          break;
        case 'assignResident':
          assignResident(action.buildingId, action.foxId);
          break;
        case 'removeResident':
          removeResident(action.buildingId, action.foxId);
          break;
        case 'setSpeed':
          state.speed = Number(action.speed) || 0;
          break;
        default:
          res = { ok: false, error: '未知指令' };
      }
    } finally {
      state.activePlayer = prevActive;
    }
    notifyDirty();
    return res;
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
    isTwoPlayer,
    isTwoPlayerVersus,
    setActivePlayer,
    getResBucket,
    getDisplayResources,
    getInitialSupplyZone,
    getInitialSupplyTotal,
    getWarehouseStored,
    canStoreNewResource,
    getPlayerScore,
    getTotalStored,
    getStorageCapacity,
    getHouseCapacity,
    getResidentsOf,
    assignResident,
    removeResident,
    getHousingCapacity,
    getAverageHappiness,
    getFacilityHappinessBonus,
    getMedicalStats,
    getMaxWorkersFor,
    getScaledCost,
    getFootprintDims,
    getFootprintTiles,
    getPlantMeta,
    countResourcesInRadius,
    canAfford,
    canPlaceBuilding,
    computeBatchPlan,
    placeBuilding: (type, tile, options) => placeBuildingInternal(type, tile, false, options),
    placeBuildingBatch,
    setGatherZone,
    setFarmCrop,
    setOrchardCrop,
    upgradeBuilding,
    startDemolishBuilding,
    cancelDemolishBuilding,
    getWorkersOf,
    getIdleWorkableFoxes,
    assignWorker,
    unassignWorker,
    assignSpecificWorker,
    unassignSpecificWorker,
    continueAsEndless,
    saveGame,
    hasSave,
    loadGame,
    exportSnapshot,
    applyNetworkSnapshot,
    executeRemoteAction,
    recordQuirkyStat,
    setSpeed: (sp) => {
      if (state) {
        state.speed = sp;
        if (sp >= 16 && state.stats) {
          state.stats.used16x = true;
          checkAchievements();
        }
      }
    }
  };
})();
