// Foxylinders UI 互動與主迴圈
(function () {
  let selectedMode = 'endless';
  let selectedDiff = 'normal';
  let selectedSize = 'medium';
  let selectedGoalLevel = 0;

  let activeBuildType = null;
  let inspectedEntity = null; // { kind: 'building'|'fox', id }
  let lastFrameTime = performance.now();

  const $ = (id) => document.getElementById(id);

  function init() {
    window.Scene3D.init($('canvas-wrap'), {
      onTileHover: handleTileHover,
      onTileClick: handleTileClick,
      onEntityClick: handleEntityClick
    });

    // 背景先生成一座預覽孤島，讓開局畫面超漂亮！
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

  function loop(now) {
    const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (window.FoxSim.getState()) {
      window.FoxSim.tick(dt);
    } else {
      // 主選單時緩慢旋轉孤島展示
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

    $('btn-start-new').addEventListener('click', () => {
      $('event-log').innerHTML = '';
      window.FoxSim.newGame({
        mode: selectedMode,
        difficulty: selectedDiff,
        sizeKey: selectedSize,
        levelIdx: selectedGoalLevel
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

  function toggleBuildMode(type) {
    if (activeBuildType === type) {
      cancelBuildMode();
      return;
    }
    const def = window.GAME_CONFIG.BUILDINGS[type];
    if (!window.FoxSim.canAfford(def.cost)) {
      showToast(`物資不足，無法建造「${def.name}」`);
      return;
    }
    activeBuildType = type;
    closeInspector();
    document.querySelectorAll('.build-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === type);
    });
    const extra = def.requireNear === 'water' ? '（需蓋在海邊或河邊）' : '';
    $('build-banner-text').textContent = `放置「${def.icon} ${def.name}」${extra} — 點擊綠格建造，右鍵或 ESC 取消`;
    $('build-banner').classList.remove('hidden');
    window.Scene3D.setPlacementGhost(type);
  }

  function cancelBuildMode() {
    activeBuildType = null;
    document.querySelectorAll('.build-btn').forEach((b) => b.classList.remove('active'));
    $('build-banner').classList.add('hidden');
    window.Scene3D.setPlacementGhost(null);
  }

  function handleTileHover(tile) {
    if (!activeBuildType) return;
    const valid = window.FoxSim.canPlaceBuilding(activeBuildType, tile);
    window.Scene3D.updatePlacementGhost(tile, valid);
  }

  function handleTileClick(tile) {
    if (!activeBuildType) return;
    if (!window.FoxSim.canPlaceBuilding(activeBuildType, tile)) {
      showToast('這裡不能建造（請選平坦空地，漁屋需靠水邊）');
      return;
    }
    const built = window.FoxSim.placeBuilding(activeBuildType, tile);
    if (built) {
      cancelBuildMode();
      openInspector({ kind: 'building', id: built.id });
    }
  }

  function handleEntityClick(ud) {
    if (activeBuildType) return false;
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
          : ` Lv.${b.level}`;
      $('inspector-title').textContent = `${def.icon} ${def.name}${statusBadge}`;

      let html = `<p style="margin-top:0;color:#6d5440">${def.desc}</p>`;

      if (b.status === 'building' || b.status === 'demolishing') {
        const pct = Math.round((b.progress || 0) * 100);
        const label = b.status === 'building' ? '🏗️ 建造進度' : '🧨 拆除進度';
        const barColor = b.status === 'building' ? '#e46f2c' : '#c84b3e';
        html += `
          <div class="info-row"><span>${label}</span><strong>${pct}%</strong></div>
          <div class="bar-wrap"><div class="bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
          <div style="font-size:11px;color:#7a614e;margin-bottom:8px">需要指派狐狸到現場動工，人越多越快完成！</div>
        `;
      } else if (b.type === 'house') {
        const cap = def.housingByLevel[b.level];
        html += `<div class="info-row"><span>可居住狐狸數</span><strong>${cap} 隻</strong></div>`;
      } else if (b.type === 'warehouse') {
        const cap = def.storageByLevel[b.level];
        html += `<div class="info-row"><span>提供儲存容量</span><strong>+${cap}</strong></div>`;
      }

      const maxW = window.FoxSim.getMaxWorkersFor(b);
      if (maxW > 0) {
        const workers = window.FoxSim.getWorkersOf(b.id);
        const idleCount = window.FoxSim.getIdleWorkableFoxes().length;
        const roleLabel =
          b.status === 'building'
            ? '指派施工狐狸'
            : b.status === 'demolishing'
            ? '指派拆除狐狸'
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

      // 完工狀態下才顯示升級按鈕
      if (b.status === 'active' && def.upgradeCosts && b.level < 3) {
        const nextCost = def.upgradeCosts[b.level + 1];
        const canUp = window.FoxSim.canAfford(nextCost);
        const resEmoji = { wood: '🪵', stone: '🪨', iron: '⛓️', copper: '🟠', clay: '🧱' };
        const costText = Object.entries(nextCost)
          .map(([k, v]) => `${resEmoji[k]}${v}`)
          .join(' ');
        const bonusText =
          b.type === 'house'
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
      if (minusBtn) minusBtn.onclick = () => window.FoxSim.unassignWorker(b.id);
      if (plusBtn) plusBtn.onclick = () => window.FoxSim.assignWorker(b.id);
      if (upBtn) upBtn.onclick = () => window.FoxSim.upgradeBuilding(b.id);
      if (delBtn) delBtn.onclick = () => window.FoxSim.startDemolishBuilding(b.id);
      if (cancelDelBtn) cancelDelBtn.onclick = () => window.FoxSim.cancelDemolishBuilding(b.id);
    } else if (inspectedEntity.kind === 'fox') {
      const f = st.foxes.find((x) => x.id === inspectedEntity.id);
      if (!f) {
        closeInspector();
        return;
      }
      const stg = window.GAME_CONFIG.LIFE_STAGES[f.stage];
      const jobB = st.buildings.find((b) => b.id === f.jobBuildingId);
      const jobName = jobB ? window.GAME_CONFIG.BUILDINGS[jobB.type].name : stg.workRate === 0 ? '無法工作' : '待命中';
      $('inspector-title').textContent = `🦊 ${f.name}（${f.gender === 'M' ? '♂ 公' : '♀ 母'}）`;
      $('inspector-body').innerHTML = `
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

    $('hud-day').textContent = `第 ${st.day} 天`;
    const goalBadge = $('hud-goal');
    if (st.mode === 'goal' && st.targetDays) {
      goalBadge.classList.remove('hidden');
      goalBadge.textContent = `目標：${st.targetDays} 天`;
    } else {
      goalBadge.classList.add('hidden');
    }

    $('res-food').textContent = st.resources.food;
    $('res-wood').textContent = st.resources.wood;
    $('res-stone').textContent = st.resources.stone;
    $('res-iron').textContent = st.resources.iron;
    $('res-copper').textContent = st.resources.copper;
    $('res-clay').textContent = st.resources.clay;

    const stored = window.FoxSim.getTotalStored();
    const cap = window.FoxSim.getStorageCapacity();
    const storEl = $('res-storage');
    storEl.textContent = `${stored}/${cap}`;
    storEl.classList.toggle('storage-full', stored >= cap);

    $('hud-pop').textContent = st.foxes.length;
    $('hud-housing').textContent = window.FoxSim.getHousingCapacity();
    $('hud-happy').textContent = `${window.FoxSim.getAverageHappiness()}%`;
  }

  function bindHudControls() {
    $('btn-cancel-build').addEventListener('click', cancelBuildMode);
    $('btn-close-inspector').addEventListener('click', closeInspector);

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

    // 鏡頭輔助鍵
    $('cam-rot-l').addEventListener('click', () => window.Scene3D.rotateCamera(-0.45));
    $('cam-rot-r').addEventListener('click', () => window.Scene3D.rotateCamera(0.45));
    $('cam-zoom-in').addEventListener('click', () => window.Scene3D.zoomCamera(-3.5));
    $('cam-zoom-out').addEventListener('click', () => window.Scene3D.zoomCamera(3.5));
    $('cam-reset').addEventListener('click', () => window.Scene3D.resetCamera());

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') cancelBuildMode();
    });
    window.addEventListener('contextmenu', () => {
      if (activeBuildType) cancelBuildMode();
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
        return `
          <div class="fox-card">
            <div class="fox-card-head">
              <span>🦊 ${f.name} ${f.gender === 'M' ? '♂' : '♀'}</span>
              <span>${stg.label}・${f.age}天</span>
            </div>
            <div>工作：<strong>${jobTxt}</strong>（效率 ${Math.round(stg.workRate * 100)}%）</div>
            <div>飽食 ${Math.round(f.hunger)}%</div>
            <div class="bar-wrap"><div class="bar-fill" style="width:${f.hunger}%;background:#e48c2c"></div></div>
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
    $('end-icon').textContent = isWin ? '🏆' : '🕯️';
    $('end-title').textContent = isWin ? '孤島生存挑戰成功！' : '狐狸家族全滅了…';
    $('end-desc').textContent = isWin
      ? `恭喜你在「${st.levelName}」帶領狐狸家族成功存活滿 ${st.targetDays} 天！`
      : '島上的所有狐狸都已離開，下一次記得提早存糧並升級小屋！';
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
