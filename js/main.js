// Foxylinders UI 互動與主迴圈 (v1.3.0)
(function () {
  let selectedMode = 'endless';
  let selectedDiff = 'normal';
  let selectedSize = 'medium';
  let selectedGoalLevel = 0;
  let selectedTwoPlayerSub = 'coop';

  let activeBuildType = null;
  let activeAreaSize = 1;
  let rezoneBuildingId = null; // 正在重新設定採集範圍中心的建築 ID
  let inspectedEntity = null; // { kind: 'building'|'fox', id }
  let lastFrameTime = performance.now();

  const keysHeld = new Set();
  const $ = (id) => document.getElementById(id);

  function init() {
    window.Scene3D.init($('canvas-wrap'), {
      onTileHover: handleTileHover,
      onTileClick: handleTileClick,
      onEntityClick: handleEntityClick
    });

    const previewIsland = window.IslandGenerator.generate('medium', 202612);
    window.Scene3D.buildIsland(previewIsland);

    window.FoxSim.setCallbacks({
      onLog: appendLog,
      onToast: showToast,
      onSeasonChange: () => updateHud(),
      onGameEnd: showEndModal,
      onStateDirty: () => {
        updateHud();
        refreshInspector();
      }
    });

    buildDockUI();
    bindStartMenu();
    bindHudControls();

    if (window.FoxSim.hasSave()) {
      $('btn-continue-save').classList.remove('hidden');
    }

    requestAnimationFrame(loop);
  }

  function processCameraKeys(dt) {
    if (!window.FoxSim.getState()) return;
    const panSpeed = 12 * dt;
    let fwd = 0;
    let right = 0;
    if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) fwd += panSpeed;
    if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) fwd -= panSpeed;
    if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) right += panSpeed;
    if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) right -= panSpeed;
    if (fwd !== 0 || right !== 0) window.Scene3D.panCamera(fwd, right);

    if (keysHeld.has('KeyQ')) window.Scene3D.rotateCamera(-1.4 * dt);
    if (keysHeld.has('KeyE')) window.Scene3D.rotateCamera(1.4 * dt);
    if (keysHeld.has('Equal') || keysHeld.has('NumpadAdd')) window.Scene3D.zoomCamera(-14 * dt);
    if (keysHeld.has('Minus') || keysHeld.has('NumpadSubtract')) window.Scene3D.zoomCamera(14 * dt);
  }

  function loop(now) {
    const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (window.FoxSim.getState()) {
      processCameraKeys(dt);
      window.FoxSim.tick(dt);
    } else {
      window.Scene3D.rotateCamera(dt * 0.14);
    }

    window.Scene3D.render(dt);
    requestAnimationFrame(loop);
  }

  function bindStartMenu() {
    document.querySelectorAll('.mode-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedMode = btn.dataset.mode;
        $('endless-options').classList.toggle('hidden', selectedMode !== 'endless');
        $('goal-options').classList.toggle('hidden', selectedMode !== 'goal');
        $('two-player-options').classList.toggle('hidden', selectedMode !== 'two_player');
      });
    });

    $('diff-group').querySelectorAll('.pill').forEach((p) => {
      p.addEventListener('click', () => {
        $('diff-group').querySelectorAll('.pill').forEach((x) => x.classList.remove('active'));
        p.classList.add('active');
        selectedDiff = p.dataset.val;
      });
    });

    $('size-group').querySelectorAll('.pill').forEach((p) => {
      p.addEventListener('click', () => {
        $('size-group').querySelectorAll('.pill').forEach((x) => x.classList.remove('active'));
        p.classList.add('active');
        selectedSize = p.dataset.val;
      });
    });

    $('goal-level-list').querySelectorAll('.level-card').forEach((card) => {
      card.addEventListener('click', () => {
        $('goal-level-list').querySelectorAll('.level-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        selectedGoalLevel = Number(card.dataset.level);
      });
    });

    $('two-player-list').querySelectorAll('.level-card').forEach((card) => {
      card.addEventListener('click', () => {
        $('two-player-list').querySelectorAll('.level-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        selectedTwoPlayerSub = card.dataset.sub;
      });
    });

    $('btn-start-new').addEventListener('click', () => {
      $('event-log').innerHTML = '';
      window.FoxSim.newGame({
        mode: selectedMode,
        difficulty: selectedDiff,
        sizeKey: selectedMode === 'two_player' ? 'large' : selectedSize,
        levelIdx: selectedGoalLevel,
        twoPlayerSub: selectedTwoPlayerSub
      });
      enterGameUI();
    });

    $('btn-continue-save').addEventListener('click', () => {
      $('event-log').innerHTML = '';
      if (window.FoxSim.loadGame()) {
        enterGameUI();
      }
    });
  }

  function enterGameUI() {
    $('start-screen').classList.add('hidden');
    $('game-hud').classList.remove('hidden');
    $('end-modal').classList.add('hidden');
    cancelBuildMode();
    closeInspector();
    // 重置速度按鈕為 x1
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b.dataset.speed === '1'));
    updateHud();
  }

  function buildDockUI() {
    const dock = $('build-dock');
    dock.innerHTML = '';
    const resEmoji = { wood: '🪵', stone: '🪨', iron: '⛓️', copper: '🟠', clay: '🧱' };

    for (const def of Object.values(window.GAME_CONFIG.BUILDINGS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'build-btn';
      btn.dataset.type = def.id;
      btn.title = def.desc;
      const costStr = Object.entries(def.cost)
        .map(([k, v]) => `${resEmoji[k] || ''}${v}`)
        .join(' ');
      btn.innerHTML = `
        <div class="b-icon">${def.icon}</div>
        <div class="b-name">${def.name}</div>
        <div class="b-cost">${costStr}</div>
      `;
      btn.addEventListener('click', () => toggleBuildMode(def.id));
      dock.appendChild(btn);
    }
  }

  function renderOrchardSizePicker() {
    const picker = $('orchard-size-picker');
    if (activeBuildType !== 'orchard') {
      picker.classList.add('hidden');
      picker.innerHTML = '';
      return;
    }
    picker.classList.remove('hidden');
    picker.innerHTML = '';
    const resEmoji = { wood: '🪵', stone: '🪨', iron: '⛓️', copper: '🟠', clay: '🧱' };
    for (const sz of window.GAME_CONFIG.ORCHARD_SIZES) {
      const cost = window.FoxSim.getScaledCost('orchard', sz.size);
      const costTxt = Object.entries(cost)
        .map(([k, v]) => `${resEmoji[k] || ''}${v}`)
        .join('');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `orchard-size-btn${activeAreaSize === sz.size ? ' active' : ''}`;
      btn.textContent = `${sz.label} (${costTxt})`;
      btn.addEventListener('click', () => {
        activeAreaSize = sz.size;
        renderOrchardSizePicker();
        window.Scene3D.setPlacementGhost('orchard', activeAreaSize);
      });
      picker.appendChild(btn);
    }
  }

  function toggleBuildMode(type) {
    if (activeBuildType === type) {
      cancelBuildMode();
      return;
    }
    const def = window.GAME_CONFIG.BUILDINGS[type];
    activeAreaSize = 1;
    rezoneBuildingId = null;
    const cost = window.FoxSim.getScaledCost(type, activeAreaSize);
    if (!window.FoxSim.canAfford(cost)) {
      showToast(`物資不足，無法建造「${def.name}」`);
      return;
    }
    activeBuildType = type;
    closeInspector();
    document.querySelectorAll('.build-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === type);
    });
    const extra =
      def.placeOn === 'river'
        ? '（請點擊河道綠色格架設過河木橋）'
        : def.requireNear === 'water'
        ? '（需蓋在海邊或河邊）'
        : def.gatherRadius
        ? `（圓圈為採集範圍，蓋好後可隨時移動範圍位置與大小）`
        : def.scalableArea
        ? '（可切換範圍大小，物資依範圍計算）'
        : '';
    $('build-banner-text').textContent = `放置「${def.icon} ${def.name}」${extra} — 點擊綠格建造，右鍵或 ESC 取消`;
    $('build-banner').classList.remove('hidden');
    renderOrchardSizePicker();
    window.Scene3D.setPlacementGhost(type, activeAreaSize);
  }

  function startRezoneMode(buildingId) {
    const st = window.FoxSim.getState();
    const b = st && st.buildings.find((x) => x.id === buildingId);
    if (!b) return;
    const def = window.GAME_CONFIG.BUILDINGS[b.type];
    activeBuildType = null;
    rezoneBuildingId = buildingId;
    document.querySelectorAll('.build-btn').forEach((btn) => btn.classList.remove('active'));
    $('orchard-size-picker').classList.add('hidden');
    $('build-banner-text').textContent = `🎯 點擊島上任意位置，為「${def.icon} ${def.name}」設定新的採集範圍中心（右鍵或 ESC 取消）`;
    $('build-banner').classList.remove('hidden');
    window.Scene3D.setPlacementGhost(null);
  }

  function cancelBuildMode() {
    activeBuildType = null;
    activeAreaSize = 1;
    rezoneBuildingId = null;
    document.querySelectorAll('.build-btn').forEach((b) => b.classList.remove('active'));
    $('build-banner').classList.add('hidden');
    $('orchard-size-picker').classList.add('hidden');
    window.Scene3D.setPlacementGhost(null);
    if (inspectedEntity && inspectedEntity.kind === 'building') {
      refreshInspector();
    } else {
      window.Scene3D.hideRangeIndicator();
    }
  }

  function handleTileHover(tile) {
    if (rezoneBuildingId && tile) {
      const st = window.FoxSim.getState();
      const b = st && st.buildings.find((x) => x.id === rezoneBuildingId);
      if (b) {
        const def = window.GAME_CONFIG.BUILDINGS[b.type];
        window.Scene3D.showRangeIndicator(tile.wx, tile.wz, tile.height, b.gatherRadius || def.gatherRadius, def.gatherColor || 0x3b9eff);
      }
      return;
    }
    if (!activeBuildType) return;
    const valid = window.FoxSim.canPlaceBuilding(activeBuildType, tile, activeAreaSize);
    window.Scene3D.updatePlacementGhost(tile, valid);
  }

  function handleTileClick(tile) {
    if (rezoneBuildingId && tile) {
      const targetId = rezoneBuildingId;
      window.FoxSim.setGatherZone(targetId, tile.wx, tile.wz);
      rezoneBuildingId = null;
      $('build-banner').classList.add('hidden');
      showToast('🎯 已更新採集範圍位置！狐狸只會採集這塊範圍內的物品。');
      openInspector({ kind: 'building', id: targetId });
      return;
    }
    if (!activeBuildType) return;
    const cost = window.FoxSim.getScaledCost(activeBuildType, activeAreaSize);
    if (!window.FoxSim.canAfford(cost)) {
      showToast('物資不足，無法建造目前圈選的範圍！');
      return;
    }
    if (!window.FoxSim.canPlaceBuilding(activeBuildType, tile, activeAreaSize)) {
      const def = window.GAME_CONFIG.BUILDINGS[activeBuildType];
      showToast(
        def.placeOn === 'river'
          ? '木橋必須架設在河道格子上！'
          : '這裡不能建造（請選平坦空地，避開懸崖與河流；漁屋需靠水邊）'
      );
      return;
    }
    const built = window.FoxSim.placeBuilding(activeBuildType, tile, { areaSize: activeAreaSize });
    if (built) {
      cancelBuildMode();
      openInspector({ kind: 'building', id: built.id });
    }
  }

  function handleEntityClick(ud) {
    if (activeBuildType || rezoneBuildingId) return false;
    if (ud.kind === 'building') {
      openInspector({ kind: 'building', id: ud.buildingId });
      return true;
    }
    if (ud.kind === 'fox') {
      openInspector({ kind: 'fox', id: ud.foxId });
      return true;
    }
    return false;
  }

  function openInspector(ent) {
    inspectedEntity = ent;
    $('inspector-panel').classList.remove('hidden');
    refreshInspector();
  }

  function closeInspector() {
    inspectedEntity = null;
    $('inspector-panel').classList.add('hidden');
    if (!activeBuildType && !rezoneBuildingId) window.Scene3D.hideRangeIndicator();
  }

  function refreshInspector() {
    if (!inspectedEntity) return;
    const st = window.FoxSim.getState();
    if (!st) return;

    if (inspectedEntity.kind === 'building') {
      const b = st.buildings.find((x) => x.id === inspectedEntity.id);
      if (!b) {
        closeInspector();
        return;
      }
      const def = window.GAME_CONFIG.BUILDINGS[b.type];
      const statusBadge =
        b.status === 'building'
          ? '（施工中）'
          : b.status === 'demolishing'
          ? '（拆除中）'
          : def.upgradeCosts
          ? ` Lv.${b.level}`
          : '';
      const pBadge = window.FoxSim.isTwoPlayer() ? `[P${b.owner || 1}] ` : '';
      $('inspector-title').textContent = `${pBadge}${def.icon} ${def.name}${statusBadge}`;

      let html = `<p style="margin-top:0;color:#6d5440">${def.desc}</p>`;

      if (def.gatherRadius && !rezoneBuildingId) {
        const zcx = typeof b.gatherCenterX === 'number' ? b.gatherCenterX : b.wx;
        const zcz = typeof b.gatherCenterZ === 'number' ? b.gatherCenterZ : b.wz;
        const zRad = b.gatherRadius || def.gatherRadius;
        window.Scene3D.showRangeIndicator(zcx, zcz, b.height, zRad, def.gatherColor || 0x3b9eff);
      } else if (!rezoneBuildingId) {
        window.Scene3D.hideRangeIndicator();
      }

      if (b.status === 'building' || b.status === 'demolishing') {
        const pct = Math.round((b.progress || 0) * 100);
        const label = b.status === 'building' ? '🏗️ 建造進度' : '🧨 拆除進度';
        const barColor = b.status === 'building' ? '#e46f2c' : '#c84b3e';
        html += `
          <div class="info-row"><span>${label}</span><strong>${pct}%</strong></div>
          <div class="bar-wrap"><div class="bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
          <div style="font-size:11px;color:#7a614e;margin-bottom:8px">需要指派狐狸到現場動工，人越多越快完成！</div>
        `;
      } else if (def.isHouse) {
        const cap = def.housingByLevel[b.level];
        html += `<div class="info-row"><span>可入住狐狸數</span><strong>${cap} 隻</strong></div>`;
      } else if (b.type === 'warehouse') {
        const cap = def.storageByLevel[b.level];
        html += `<div class="info-row"><span>提供儲存容量</span><strong>+${cap}</strong></div>`;
      } else if (b.type === 'bridge') {
        html += `<div class="info-row"><span>通行狀態</span><strong>✅ 已打通河道，狐狸可安全過河</strong></div>`;
      } else if (b.type === 'clinic' || b.type === 'hospital') {
        const workers = window.FoxSim.getWorkersOf(b.id).length;
        html += `
          <div class="info-row"><span>防病保護力</span><strong>${workers > 0 ? Math.round(def.sickProtect * 100) + '%' : '需指派醫護狐狸'}</strong></div>
          <div class="info-row"><span>每日治療回血</span><strong>${workers > 0 ? '+' + Math.round(def.healPower * (0.6 + workers * 0.4)) + ' 健康度' : '未值班'}</strong></div>
        `;
      } else if (def.gatherRadius) {
        const zcx = typeof b.gatherCenterX === 'number' ? b.gatherCenterX : b.wx;
        const zcz = typeof b.gatherCenterZ === 'number' ? b.gatherCenterZ : b.wz;
        const zRad = b.gatherRadius || def.gatherRadius;
        const types = def.resourceTypes || [def.resourceType];
        const inRange = window.FoxSim.countResourcesInRadius(zcx, zcz, types, zRad);
        const targetLabel =
          b.type === 'forager'
            ? '果樹與果叢'
            : b.type === 'lumber'
            ? '樹木'
            : b.type === 'mine'
            ? '礦脈'
            : '黏土堆';
        html += `
          <div class="zone-box">
            <div style="font-size:12px;font-weight:700;color:#24527a">📍 採集範圍（半徑 ${zRad} 格）</div>
            <div style="font-size:12px;color:#4a6b8a;margin-top:2px">範圍內可採集${targetLabel}：<strong>${inRange}</strong> 處（僅採集此區內）</div>
            <div class="zone-radius-row">
              ${window.GAME_CONFIG.GATHER_RADIUS_OPTIONS.map(
                (opt) =>
                  `<button type="button" class="zone-rad-btn${Math.abs(zRad - opt.radius) < 0.1 ? ' active' : ''}" data-rad="${opt.radius}">${opt.label}</button>`
              ).join('')}
            </div>
            <button type="button" id="ins-rezone" class="zone-move-btn">🎯 重新設定採集範圍位置</button>
          </div>
        `;
      } else if (b.type === 'farm') {
        const seeds = st.discoveredSeeds && st.discoveredSeeds.length ? st.discoveredSeeds : ['strawberry'];
        const curCrop = b.farmCropId || seeds[0];
        const stageList = window.GAME_CONFIG.FARM_STAGES;
        const curStageIdx = Math.max(0, stageList.findIndex((s) => s.id === (b.farmStage || 'get_seed')));
        const meta = window.FoxSim.getPlantMeta(curCrop);
        const seasonNames = { spring: '🌸 春天', summer: '☀️ 夏天', autumn: '🍁 秋天', winter: '❄️ 冬天' };
        const needSeason = meta ? seasonNames[meta.seasonId] : '🌸 春天';

        html += `<label style="font-size:12px;font-weight:700;color:#6d5440">種植果實（島上已發現種子）</label>`;
        html += `<select id="ins-farm-crop" class="crop-select">`;
        for (const sid of seeds) {
          const m = window.FoxSim.getPlantMeta(sid);
          if (!m) continue;
          html += `<option value="${sid}" ${sid === curCrop ? 'selected' : ''}>${m.plant.name}（${seasonNames[m.seasonId]}生長）</option>`;
        }
        html += `</select>`;
        html += `<div class="info-row"><span>適合生長季節</span><strong>${needSeason}</strong></div>`;
        html += `<div class="farm-steps">`;
        stageList.forEach((sg, idx) => {
          const cls = idx < curStageIdx ? 'done' : idx === curStageIdx ? 'active' : '';
          html += `<span class="farm-step ${cls}">${sg.label}</span>`;
        });
        html += `</div>`;
      } else if (b.type === 'orchard') {
        const sz = b.areaSize || 1;
        html += `<div class="info-row"><span>果園範圍</span><strong>${sz}×${sz}（佔地 ${sz * sz} 格）</strong></div>`;
        html += `<label style="font-size:12px;font-weight:700;color:#6d5440">果園種植樹種（果樹／茶）</label>`;
        html += `<select id="ins-orchard-crop" class="crop-select">`;
        for (const c of window.GAME_CONFIG.ORCHARD_CROPS) {
          html += `<option value="${c.id}" ${(b.orchardCrop || 'auto') === c.id ? 'selected' : ''}>${c.name}</option>`;
        }
        html += `</select>`;
      } else if (b.type === 'windmill') {
        html += `<div class="info-row"><span>功能</span><strong>磨麵粉（食物種類＋幸福值 +4）</strong></div>`;
      } else if (def.happinessBonus) {
        const extraNote = def.requiresWorkerForHappy ? '（需派狐狸煮飯）' : '（自動生效）';
        html += `<div class="info-row"><span>每日幸福值加成</span><strong>+${def.happinessBonus}${extraNote}</strong></div>`;
      }

      const maxW = window.FoxSim.getMaxWorkersFor(b);
      if (maxW > 0) {
        const workers = window.FoxSim.getWorkersOf(b.id);
        const idleCount = window.FoxSim.getIdleWorkableFoxes(window.FoxSim.isTwoPlayer() ? b.owner : null).length;
        const roleLabel =
          b.status === 'building'
            ? '指派施工狐狸'
            : b.status === 'demolishing'
            ? '指派拆除狐狸'
            : b.type === 'clinic' || b.type === 'hospital'
            ? '指派醫護狐狸'
            : '指派工作狐狸';
        html += `
          <div class="worker-assign">
            <div>
              <strong>${roleLabel}</strong>
              <div style="font-size:11px;color:#7a614e">空閒可工作：${idleCount} 隻</div>
            </div>
            <div class="worker-btns">
              <button type="button" id="ins-w-minus" ${workers.length <= 0 ? 'disabled' : ''}>－</button>
              <strong>${workers.length}/${maxW}</strong>
              <button type="button" id="ins-w-plus" ${workers.length >= maxW || idleCount <= 0 ? 'disabled' : ''}>＋</button>
            </div>
          </div>
        `;
      }

      if (b.status === 'active' && def.upgradeCosts && b.level < 3) {
        const nextCost = def.upgradeCosts[b.level + 1];
        const canUp = window.FoxSim.canAfford(nextCost, b.owner);
        const resEmoji = { wood: '🪵', stone: '🪨', iron: '⛓️', copper: '🟠', clay: '🧱' };
        const costText = Object.entries(nextCost)
          .map(([k, v]) => `${resEmoji[k]}${v}`)
          .join(' ');
        const bonusText = def.isHouse
          ? `可住人數 ${def.housingByLevel[b.level]} → ${def.housingByLevel[b.level + 1]} 隻`
          : `儲存容量 ${def.storageByLevel[b.level]} → ${def.storageByLevel[b.level + 1]}`;
        html += `
          <div class="upgrade-box">
            <div><strong>升級至 Lv.${b.level + 1}</strong>（${bonusText}）</div>
            <div style="font-size:12px;margin-top:3px">花費：${costText}（需狐狸施工）</div>
            <button type="button" id="ins-upgrade" ${canUp ? '' : 'disabled'}>⬆️ 開始升級施工</button>
          </div>
        `;
      }

      if (b.status === 'demolishing') {
        html += `<button type="button" id="ins-cancel-demolish" class="btn-secondary" style="width:100%;margin-top:10px">↩️ 取消拆除</button>`;
      } else {
        html += `<button type="button" id="ins-demolish" class="demolish-btn">🧨 派狐狸拆除（回收50%物資）</button>`;
      }
      $('inspector-body').innerHTML = html;

      const minusBtn = $('ins-w-minus');
      const plusBtn = $('ins-w-plus');
      const upBtn = $('ins-upgrade');
      const delBtn = $('ins-demolish');
      const cancelDelBtn = $('ins-cancel-demolish');
      const farmSel = $('ins-farm-crop');
      const orchardSel = $('ins-orchard-crop');
      const rezoneBtn = $('ins-rezone');
      if (minusBtn) minusBtn.onclick = () => window.FoxSim.unassignWorker(b.id);
      if (plusBtn) plusBtn.onclick = () => window.FoxSim.assignWorker(b.id);
      if (upBtn) upBtn.onclick = () => window.FoxSim.upgradeBuilding(b.id);
      if (delBtn) delBtn.onclick = () => window.FoxSim.startDemolishBuilding(b.id);
      if (cancelDelBtn) cancelDelBtn.onclick = () => window.FoxSim.cancelDemolishBuilding(b.id);
      if (farmSel) farmSel.onchange = (e) => window.FoxSim.setFarmCrop(b.id, e.target.value);
      if (orchardSel) orchardSel.onchange = (e) => window.FoxSim.setOrchardCrop(b.id, e.target.value);
      if (rezoneBtn) rezoneBtn.onclick = () => startRezoneMode(b.id);

      document.querySelectorAll('.zone-rad-btn').forEach((btn) => {
        btn.onclick = () => {
          window.FoxSim.setGatherZone(b.id, undefined, undefined, Number(btn.dataset.rad));
        };
      });
    } else if (inspectedEntity.kind === 'fox') {
      const f = st.foxes.find((x) => x.id === inspectedEntity.id);
      if (!f) {
        closeInspector();
        return;
      }
      const stg = window.GAME_CONFIG.LIFE_STAGES[f.stage];
      const jobB = st.buildings.find((b) => b.id === f.jobBuildingId);
      const jobName = jobB ? window.GAME_CONFIG.BUILDINGS[jobB.type].name : stg.workRate === 0 ? '無法工作' : '待命中';
      const pTag = window.FoxSim.isTwoPlayer() ? `[P${f.owner || 1}] ` : '';
      const shelterTxt = f.hasShelter
        ? '<span class="status-tag shelter">🏠 住房子</span>'
        : '<span class="status-tag outdoor">⛺ 露宿外面</span>';
      const sickTxt = f.isSick
        ? '<span class="status-tag sick">🤒 生病中</span>'
        : '<span class="status-tag shelter">💚 健康</span>';
      $('inspector-title').textContent = `${pTag}🦊 ${f.name}（${f.gender === 'M' ? '♂ 公' : '♀ 母'}）`;
      $('inspector-body').innerHTML = `
        <div style="margin-bottom:8px">${shelterTxt}${sickTxt}</div>
        <div class="info-row"><span>成長時期</span><strong>${stg.label}（${f.age} 天大）</strong></div>
        <div class="info-row"><span>工作能力</span><strong>${Math.round(stg.workRate * 100)}%</strong></div>
        <div class="info-row"><span>目前工作</span><strong>${jobName}</strong></div>
        <div class="info-row"><span>飽食度</span><strong>${Math.round(f.hunger)}%</strong></div>
        <div class="info-row"><span>健康度</span><strong>${Math.round(f.health)}%</strong></div>
        <div class="info-row"><span>幸福值</span><strong>${Math.round(f.happiness)}%</strong></div>
        <div class="info-row"><span>體力</span><strong>${Math.round(f.energy)}%</strong></div>
      `;
    }
  }

  function updateHud() {
    const st = window.FoxSim.getState();
    if (!st) return;

    const season = window.GAME_CONFIG.SEASONS[st.seasonIdx];
    const pill = $('hud-season');
    pill.textContent = season.name;
    pill.style.background = season.pillBg;
    pill.style.color = season.pillColor;

    const daysPerYear = window.GAME_CONFIG.DAYS_PER_YEAR || 120;
    const yearNum = Math.floor((st.day - 1) / daysPerYear) + 1;
    const dayInYear = ((st.day - 1) % daysPerYear) + 1;
    $('hud-day').textContent = `第 ${yearNum} 年 · ${dayInYear}/${daysPerYear} 天`;

    const goalBadge = $('hud-goal');
    if (st.targetDays) {
      goalBadge.classList.remove('hidden');
      goalBadge.textContent = `目標：${st.targetDays} 天`;
    } else {
      goalBadge.classList.add('hidden');
    }

    // 雙人模式切換列
    const tpBar = $('two-player-bar');
    if (window.FoxSim.isTwoPlayer()) {
      tpBar.classList.remove('hidden');
      $('btn-p1').classList.toggle('active', st.activePlayer === 1);
      $('btn-p2').classList.toggle('active', st.activePlayer === 2);
      if (window.FoxSim.isTwoPlayerVersus()) {
        $('p1-score').textContent = `(${window.FoxSim.getPlayerScore(1)}分)`;
        $('p2-score').textContent = `(${window.FoxSim.getPlayerScore(2)}分)`;
      } else {
        $('p1-score').textContent = '';
        $('p2-score').textContent = '';
      }
    } else {
      tpBar.classList.add('hidden');
    }

    const rBucket = window.FoxSim.getResBucket(st.activePlayer);
    $('res-food').textContent = rBucket.food;
    $('res-flour').textContent = rBucket.flour || 0;
    $('res-wood').textContent = rBucket.wood;
    $('res-stone').textContent = rBucket.stone;
    $('res-iron').textContent = rBucket.iron;
    $('res-copper').textContent = rBucket.copper;
    $('res-clay').textContent = rBucket.clay;

    const stored = window.FoxSim.getTotalStored(st.activePlayer);
    const cap = window.FoxSim.getStorageCapacity(st.activePlayer);
    const storEl = $('res-storage');
    storEl.textContent = `${stored}/${cap}`;
    storEl.classList.toggle('storage-full', stored >= cap);

    const teamPop = window.FoxSim.isTwoPlayerVersus()
      ? st.foxes.filter((f) => f.owner === st.activePlayer).length
      : st.foxes.length;
    $('hud-pop').textContent = teamPop;
    $('hud-housing').textContent = window.FoxSim.getHousingCapacity(window.FoxSim.isTwoPlayerVersus() ? st.activePlayer : null);
    $('hud-happy').textContent = `${window.FoxSim.getAverageHappiness(window.FoxSim.isTwoPlayerVersus() ? st.activePlayer : null)}%`;
  }

  function bindHudControls() {
    $('btn-cancel-build').addEventListener('click', cancelBuildMode);
    $('btn-close-inspector').addEventListener('click', closeInspector);

    $('btn-p1').addEventListener('click', () => window.FoxSim.setActivePlayer(1));
    $('btn-p2').addEventListener('click', () => window.FoxSim.setActivePlayer(2));

    document.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        window.FoxSim.setSpeed(Number(btn.dataset.speed));
      });
    });

    $('btn-save').addEventListener('click', () => {
      window.FoxSim.saveGame();
      $('btn-continue-save').classList.remove('hidden');
    });

    $('btn-menu').addEventListener('click', () => {
      window.FoxSim.saveGame();
      window.FoxSim.setSpeed(0);
      $('btn-continue-save').classList.remove('hidden');
      $('start-screen').classList.remove('hidden');
      $('game-hud').classList.add('hidden');
    });

    $('btn-open-foxes').addEventListener('click', openFoxModal);
    $('btn-open-ach').addEventListener('click', openAchModal);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.closeModal).classList.add('hidden'));
    });

    $('btn-end-continue').addEventListener('click', () => {
      $('end-modal').classList.add('hidden');
      window.FoxSim.continueAsEndless();
    });

    $('btn-end-restart').addEventListener('click', () => {
      $('end-modal').classList.add('hidden');
      $('game-hud').classList.add('hidden');
      $('start-screen').classList.remove('hidden');
    });

    // 視角輔助鍵：前後左右平移 + 旋轉 + 放大縮小 + 重設
    $('cam-pan-f').addEventListener('click', () => window.Scene3D.panCamera(2.5, 0));
    $('cam-pan-b').addEventListener('click', () => window.Scene3D.panCamera(-2.5, 0));
    $('cam-pan-l').addEventListener('click', () => window.Scene3D.panCamera(0, -2.5));
    $('cam-pan-r').addEventListener('click', () => window.Scene3D.panCamera(0, 2.5));
    $('cam-rot-l').addEventListener('click', () => window.Scene3D.rotateCamera(-0.45));
    $('cam-rot-r').addEventListener('click', () => window.Scene3D.rotateCamera(0.45));
    $('cam-zoom-in').addEventListener('click', () => window.Scene3D.zoomCamera(-3.5));
    $('cam-zoom-out').addEventListener('click', () => window.Scene3D.zoomCamera(3.5));
    $('cam-reset').addEventListener('click', () => window.Scene3D.resetCamera());

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (e.key === 'Escape') {
        cancelBuildMode();
        return;
      }
      if (e.key === 'Tab' && window.FoxSim.isTwoPlayer()) {
        e.preventDefault();
        const st = window.FoxSim.getState();
        window.FoxSim.setActivePlayer(st.activePlayer === 1 ? 2 : 1);
        showToast(`已切換操作玩家：P${window.FoxSim.getState().activePlayer}`);
        return;
      }
      keysHeld.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      keysHeld.delete(e.code);
    });
    window.addEventListener('blur', () => keysHeld.clear());

    window.addEventListener('contextmenu', () => {
      if (activeBuildType || rezoneBuildingId) cancelBuildMode();
    });
  }

  function openFoxModal() {
    const st = window.FoxSim.getState();
    if (!st) return;
    const body = $('fox-list-body');
    body.innerHTML = st.foxes
      .map((f) => {
        const stg = window.GAME_CONFIG.LIFE_STAGES[f.stage];
        const jobB = st.buildings.find((b) => b.id === f.jobBuildingId);
        const jobTxt = jobB ? window.GAME_CONFIG.BUILDINGS[jobB.type].name : stg.workRate === 0 ? '不工作' : '空閒';
        const pTag = window.FoxSim.isTwoPlayer() ? `[P${f.owner || 1}] ` : '';
        const shelterTag = f.hasShelter
          ? '<span class="status-tag shelter">🏠 有房</span>'
          : '<span class="status-tag outdoor">⛺ 露宿</span>';
        const sickTag = f.isSick ? '<span class="status-tag sick">🤒 生病</span>' : '';
        return `
          <div class="fox-card">
            <div class="fox-card-head">
              <span>${pTag}🦊 ${f.name} ${f.gender === 'M' ? '♂' : '♀'}</span>
              <span>${stg.label}・${f.age}天</span>
            </div>
            <div style="margin:4px 0">${shelterTag}${sickTag}</div>
            <div>工作：<strong>${jobTxt}</strong>（效率 ${Math.round(stg.workRate * 100)}%）</div>
            <div>健康 ${Math.round(f.health)}%｜飽食 ${Math.round(f.hunger)}%</div>
            <div class="bar-wrap"><div class="bar-fill" style="width:${f.health}%;background:${f.isSick ? '#e63946' : '#4caf50'}"></div></div>
            <div>幸福 ${Math.round(f.happiness)}%</div>
            <div class="bar-wrap"><div class="bar-fill" style="width:${f.happiness}%;background:#5fa859"></div></div>
          </div>
        `;
      })
      .join('');
    $('fox-modal').classList.remove('hidden');
  }

  function openAchModal() {
    const st = window.FoxSim.getState();
    if (!st) return;
    $('ach-list-body').innerHTML = window.GAME_CONFIG.ACHIEVEMENTS.map((a) => {
      const ok = st.achievements.includes(a.id);
      return `
        <div class="ach-item ${ok ? 'unlocked' : ''}">
          <div class="ach-icon">${ok ? a.icon : '🔒'}</div>
          <div>
            <strong>${a.name}</strong>
            <div style="font-size:12px;color:#6e5745">${a.desc}</div>
          </div>
        </div>
      `;
    }).join('');
    $('ach-modal').classList.remove('hidden');
  }

  function showEndModal(isWin, st) {
    if (window.FoxSim.isTwoPlayerVersus() && isWin) {
      const s1 = window.FoxSim.getPlayerScore(1);
      const s2 = window.FoxSim.getPlayerScore(2);
      const winner = s1 > s2 ? 'P1 橘狐隊 獲勝！' : s2 > s1 ? 'P2 藍狐隊 獲勝！' : '雙方平手！';
      $('end-icon').textContent = '🏆';
      $('end-title').textContent = `雙人競賽結算：${winner}`;
      $('end-desc').textContent = `30 天拓荒競賽結束！`;
      $('end-stats').innerHTML = `
        🦊 P1 橘狐隊總分：<strong>${s1} 分</strong><br/>
        🦊 P2 藍狐隊總分：<strong>${s2} 分</strong><br/>
        誕生小狐狸：<strong>${st.stats.born} 隻</strong>｜解鎖成就：<strong>${st.achievements.length} 個</strong>
      `;
      $('btn-end-continue').classList.remove('hidden');
      $('end-modal').classList.remove('hidden');
      return;
    }

    $('end-icon').textContent = isWin ? '🏆' : '🕯️';
    $('end-title').textContent = isWin ? '孤島生存挑戰成功！' : '狐狸家族全滅了…';
    $('end-desc').textContent = isWin
      ? `恭喜你在「${st.levelName}」帶領狐狸家族成功存活滿 ${st.targetDays} 天！`
      : '島上的所有狐狸都已離開，下一次記得提早蓋房子、診所並存糧！';
    $('end-stats').innerHTML = `
      生存天數：<strong>${st.day} 天</strong><br/>
      誕生小狐狸：<strong>${st.stats.born} 隻</strong>｜解鎖成就：<strong>${st.achievements.length} 個</strong><br/>
      離世統計：老死 ${st.stats.diedOld}｜餓死 ${st.stats.diedStarve}｜病死 ${st.stats.diedSick}
    `;
    $('btn-end-continue').classList.toggle('hidden', !isWin);
    $('end-modal').classList.remove('hidden');
  }

  function appendLog(msg, tone) {
    const wrap = $('event-log');
    const div = document.createElement('div');
    div.className = `log-entry ${tone}`;
    div.textContent = msg;
    wrap.appendChild(div);
    while (wrap.children.length > 5) wrap.removeChild(wrap.firstChild);
  }

  function showToast(msg) {
    const wrap = $('toast-container');
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    wrap.appendChild(div);
    setTimeout(() => div.remove(), 2600);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
