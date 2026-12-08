// 隨機圓弧孤島地形與四季植物／自然資源產生器（支援種子重現與存檔）
window.IslandGenerator = (function () {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function generate(sizeKey, seedInput) {
    const cfg = window.GAME_CONFIG.ISLAND_SIZES[sizeKey] || window.GAME_CONFIG.ISLAND_SIZES.medium;
    const seed = seedInput || Math.floor(Math.random() * 999999) + 1;
    const rand = mulberry32(seed);

    const gridSize = cfg.grid;
    const half = gridSize / 2;
    const baseRadius = cfg.radius;

    // 隨機圓弧島嶼輪廓諧波（讓每座孤島形狀圓潤有機）
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    const p3 = rand() * Math.PI * 2;
    const stretchX = 0.88 + rand() * 0.24;
    const stretchZ = 0.88 + rand() * 0.24;

    // 隨機河川曲線參數
    const riverAngle = rand() * Math.PI;
    const riverOffset = (rand() - 0.5) * 2.8;
    const riverWaveFreq = 0.24 + rand() * 0.18;
    const riverWaveAmp = 1.2 + rand() * 1.3;
    const cosR = Math.cos(riverAngle);
    const sinR = Math.sin(riverAngle);

    // 圓潤的懸崖高地（1~2 座小山丘）
    const cliffCenters = [];
    const cliffCount = sizeKey === 'small' ? 1 : 2;
    for (let i = 0; i < cliffCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = baseRadius * (0.36 + rand() * 0.25);
      cliffCenters.push({
        x: Math.cos(ang) * dist,
        z: Math.sin(ang) * dist,
        r: 2.6 + rand() * 1.5
      });
    }

    // 連續平滑地形取樣函式（同時供給圓弧 3D 地形網格與邏輯格子使用）
    function sampleTerrain(wx, wz) {
      const angle = Math.atan2(wz, wx);
      const ex = wx / stretchX;
      const ez = wz / stretchZ;
      const dist = Math.hypot(ex, ez);
      const shapeRadius =
        baseRadius *
        (1 +
          0.14 * Math.sin(angle * 2 + p1) +
          0.09 * Math.cos(angle * 3 + p2) +
          0.05 * Math.sin(angle * 5 + p3));

      const edgeDist = shapeRadius - dist; // >0 在島內，<0 在海中
      if (edgeDist <= -1.2) {
        return { terrain: 'ocean', height: -0.9 };
      }

      // 柔和的海岸圓弧坡度
      let height = -0.85 + smoothstep(-1.1, 0.45, edgeDist) * 1.15 + smoothstep(0.45, 2.0, edgeDist) * 0.34;
      let terrain = 'ocean';

      if (edgeDist > 0.05) {
        terrain = edgeDist < 1.35 ? 'sand' : 'grass';
      }

      // 蜿蜒河川平滑下凹（貫穿全島，需要蓋橋才能過河！）
      const rx = wx * cosR - wz * sinR;
      const rz = wx * sinR + wz * cosR;
      const riverDist = Math.abs(rz - riverOffset - Math.sin(rx * riverWaveFreq) * riverWaveAmp);
      if (edgeDist > 0.15 && riverDist < 1.38) {
        const carve = 1 - smoothstep(0.38, 1.38, riverDist);
        height -= carve * 0.78;
        if (riverDist < 0.78) {
          terrain = 'river';
        }
      }

      // 陡峭懸崖高地（不可直接通過，需要繞過！）
      if (terrain === 'grass' && Math.hypot(wx, wz) > 2.8) {
        for (const c of cliffCenters) {
          const cd = Math.hypot(wx - c.x, wz - c.z);
          if (cd < c.r) {
            const lift = 1 - smoothstep(0.35, c.r, cd);
            height += lift * 1.65;
            if (cd < c.r * 0.82) terrain = 'cliff';
          }
        }
      }

      // 細微起伏讓草地更自然
      if (terrain === 'grass') {
        height += Math.sin(wx * 0.6 + p1) * Math.cos(wz * 0.6 + p2) * 0.04;
      }

      return { terrain, height };
    }

    const tiles = [];
    const tileMap = new Map();
    const resources = [];
    let resIdCounter = 1;

    for (let gx = 0; gx < gridSize; gx++) {
      for (let gz = 0; gz < gridSize; gz++) {
        const wx = (gx - half + 0.5) * 1.0;
        const wz = (gz - half + 0.5) * 1.0;
        const sampled = sampleTerrain(wx, wz);
        if (sampled.terrain === 'ocean') continue;

        const key = `${gx},${gz}`;
        const tile = {
          gx,
          gz,
          key,
          wx,
          wz,
          terrain: sampled.terrain,
          height: sampled.height,
          buildable: sampled.terrain === 'grass' || sampled.terrain === 'sand',
          buildingId: null,
          resourceId: null
        };
        tiles.push(tile);
        tileMap.set(key, tile);
      }
    }

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    for (const tile of tiles) {
      let nearWater = false;
      for (const [dx, dz] of dirs) {
        const nb = tileMap.get(`${tile.gx + dx},${tile.gz + dz}`);
        if (!nb || nb.terrain === 'river') {
          nearWater = true;
          break;
        }
      }
      tile.nearWater = nearWater;
    }

    const centerCandidates = tiles
      .filter((t) => t.terrain === 'grass' && Math.hypot(t.wx, t.wz) < 4.5)
      .sort((a, b) => Math.hypot(a.wx, a.wz) - Math.hypot(b.wx, b.wz));

    const hubTile = centerCandidates[0] || tiles.find((t) => t.buildable);
    const houseTile =
      centerCandidates.find((t) => t !== hubTile && Math.hypot(t.wx - hubTile.wx, t.wz - hubTile.wz) >= 1.8) ||
      tiles.find((t) => t.buildable && t !== hubTile);

    // 雙人模式 P2 降落點（盡量選在距離 P1 較遠的草地）
    const p2HubTile =
      tiles
        .filter((t) => t.terrain === 'grass' && t.buildable && Math.hypot(t.wx - hubTile.wx, t.wz - hubTile.wz) >= 5.0)
        .sort((a, b) => Math.hypot(b.wx - hubTile.wx, b.wz - hubTile.wz) - Math.hypot(a.wx - hubTile.wx, a.wz - hubTile.wz))[0] ||
      houseTile;

    const springPlants = window.GAME_CONFIG.SEASONAL_PLANTS.spring;
    const springBushes = springPlants.filter((p) => p.shape !== 'fruit_tree');
    const springFruitTrees = springPlants.filter((p) => p.shape === 'fruit_tree');

    // 生成自然資源（森林、果樹、果叢、礦脈、黏土）
    for (const tile of tiles) {
      if (tile === hubTile || tile === houseTile || tile === p2HubTile) continue;
      const distHub = Math.hypot(tile.wx - hubTile.wx, tile.wz - hubTile.wz);
      const distP2 = Math.hypot(tile.wx - p2HubTile.wx, tile.wz - p2HubTile.wz);
      if (distHub < 2.2 || distP2 < 1.8) continue;

      const r = rand();

      if (tile.terrain === 'cliff' && r < 0.42) {
        const oreRoll = rand();
        const subtype = oreRoll < 0.5 ? 'stone' : oreRoll < 0.78 ? 'iron' : 'copper';
        const res = {
          id: resIdCounter++,
          type: 'ore',
          subtype,
          gx: tile.gx,
          gz: tile.gz,
          wx: tile.wx,
          wz: tile.wz,
          height: tile.height,
          amount: subtype === 'stone' ? 32 : 24,
          maxAmount: subtype === 'stone' ? 32 : 24,
          scale: 0.85 + rand() * 0.35
        };
        tile.resourceId = res.id;
        tile.buildable = false;
        resources.push(res);
        continue;
      }

      if ((tile.terrain === 'sand' || (tile.terrain === 'grass' && tile.nearWater)) && r < 0.15) {
        const res = {
          id: resIdCounter++,
          type: 'clay',
          subtype: 'clay',
          gx: tile.gx,
          gz: tile.gz,
          wx: tile.wx,
          wz: tile.wz,
          height: tile.height,
          amount: 26,
          maxAmount: 26,
          scale: 0.9 + rand() * 0.25
        };
        tile.resourceId = res.id;
        tile.buildable = false;
        resources.push(res);
        continue;
      }

      if (tile.terrain === 'grass') {
        if (r < 0.22) {
          const res = {
            id: resIdCounter++,
            type: 'tree',
            subtype: rand() < 0.55 ? 'pine' : 'oak',
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 24,
            maxAmount: 24,
            scale: 0.82 + rand() * 0.42,
            rot: rand() * Math.PI * 2
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        } else if (r < 0.295) {
          // 野生果樹（可採集食物）
          const ft = springFruitTrees[Math.floor(rand() * springFruitTrees.length)] || springPlants[0];
          const res = {
            id: resIdCounter++,
            type: 'fruit_tree',
            subtype: ft.id,
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 30,
            maxAmount: 30,
            scale: 0.88 + rand() * 0.28,
            rot: rand() * Math.PI * 2
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        } else if (r < 0.37) {
          // 野生果叢（可採集食物）
          const plant = springBushes[Math.floor(rand() * springBushes.length)] || springPlants[0];
          const res = {
            id: resIdCounter++,
            type: 'berry',
            subtype: plant.id,
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 24,
            maxAmount: 24,
            scale: 0.9 + rand() * 0.25
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        } else if (r < 0.405) {
          const oreRoll = rand();
          const subtype = oreRoll < 0.55 ? 'stone' : oreRoll < 0.8 ? 'iron' : 'copper';
          const res = {
            id: resIdCounter++,
            type: 'ore',
            subtype,
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 26,
            maxAmount: 26,
            scale: 0.85 + rand() * 0.3
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        }
      }
    }

    return {
      seed,
      sizeKey,
      gridSize,
      tiles,
      tileMap,
      resources,
      hubTile,
      houseTile,
      p2HubTile,
      sampleTerrain,
      nextResourceId: () => resIdCounter++
    };
  }

  return { generate };
})();
