// Fox Lander UI 互動與主迴圈 (v2.0.0)
(function () {
  let selectedMode = 'endless';
  let selectedDiff = 'normal';
  let selectedSize = 'medium';
  let selectedShape = 'random';
  let selectedGoalLevel = 0;
  let selectedTwoPlayerSub = 'coop';
  let selectedTwoPlayerStyle = 'local'; // 'local' | 'online'
  let activeAchTier = 'all';

  let activeBuildType = null;
  let activeAreaSize = 1;
  let activeRotation = 0; // 0:0°, 1:90°, 2:180°, 3:270°
  const splitBuildType = { 1: null, 2: null };
  const splitRotation = { 1: 0, 2: 0 };
  let lastHoverTile = null;
  let pendingTouchTile = null;
  let batchDrawEnabled = false;
  let rezoneBuildingId = null; // 正在重新設定採集範圍中心的建築 ID
  let inspectedEntity = null; // { kind: 'building'|'fox', id }
  let lastFrameTime = performance.now();

  const keysHeld = new Set();
  const $ = (id) => document.getElementById(id);

  function isLocalSplitScreen() {
    return !!(window.FoxSim && window.FoxSim.isTwoPlayer && window.FoxSim.isTwoPlayer() && !(window.FoxNet && window.FoxNet.isOnline()));
  }

  function formatCostShort(cost) {
    const emoji = { wood: '🪵', stone: '🪨', iron: '⛓️', copper: '🟠', clay: '🧱', food: '🍎', flour: '🌾' };
    return Object.entries(cost || {})
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${emoji[k] || k}${v}`)
      .join(' ');
  }

  // 統一動作分派：線上訪客(P2)傳給房主執行；本機或房主(P1)直接執行並即時同步
  function dispatchAction(action, localFn) {
    if (window.FoxNet && window.FoxNet.isGuest()) {
      if (!window.FoxNet.isConnected()) {
        showToast('🔴 尚未連線至房主，無法操作');
        return null;
      }
      window.FoxNet.sendAction(action);
      return true;
    }
    const res = localFn ? localFn() : null;
    if (window.FoxNet && window.FoxNet.isHost() && window.FoxNet.isConnected()) {
      window.FoxNet.sendSnapshot(window.FoxSim.exportSnapshot(), true);
    }
    return res;
  }

  function syncNetHudBar() {
    const bar = $('net-status-bar');
    if (!bar || !window.FoxNet) return;
    const online = window.FoxNet.isOnline();
    bar.classList.toggle('hidden', !online);
    if (!online) {
      $('net-chat-bar').classList.add('hidden');
      return;
    }
    $('net-room-code').textContent = window.FoxNet.getRoomCode() || '------';
    $('net-dot').textContent = window.FoxNet.isConnected() ? '🟢' : '🟡';
  }

  function init() {
    window.Scene3D.init($('canvas-wrap'), {
      onTileHover: handleTileHover,
      onTileClick: handleTileClick,
      onEntityClick: handleEntityClick,
      onDragBuildChange: handleDragBuildChange,
      onDragBuildCommit: handleDragBuildCommit,
      onDragBuildCancel: handleDragBuildCancel,
      onFollowChange: updateFollowPillUI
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

    if (window.FoxNet) {
      window.FoxNet.init({
        onStatus: (info) => {
          const stEl = $('online-lobby-status');
          if (stEl && info.text) stEl.textContent = info.text;
          syncNetHudBar();
        },
        onPeerJoined: ({ transport }) => {
          syncNetHudBar();
          if (window.FoxNet.isHost()) {
            const snap = window.FoxSim.exportSnapshot();
            if (snap) window.FoxNet.sendSnapshot(snap, true);
            const via = transport === 'peerjs' ? '跨裝置 P2P' : '同機雙分頁';
            appendLog(`🌐 P2 藍狐隊已加入房間（${via}）！`, 'good');
            showToast(`🎉 P2 藍狐隊已連線加入！`);
          } else {
            showToast('🟢 已連線至房主，正在同步孤島…');
          }
        },
        onPeerLeft: () => {
          syncNetHudBar();
          appendLog('🔴 聯機隊友已離開房間或斷線。', 'warn');
          showToast('🔴 聯機隊友已斷線');
        },
        onSnapshot: (payload) => {
          const wasInMenu = !$('start-screen').classList.contains('hidden');
          window.FoxSim.applyNetworkSnapshot(payload, 2);
          if (wasInMenu) {
            enterGameUI();
            appendLog(`🌐 已加入房間 ${window.FoxNet.getRoomCode()}（你是 P2 藍狐隊）！`, 'good');
            showToast('🦊 已進入孤島！你操作 P2 藍狐隊');
          }
        },
        onRemoteAction: (action, fromPlayer) => {
          const result = window.FoxSim.executeRemoteAction(action, fromPlayer);
          const snap = window.FoxSim.exportSnapshot();
          if (snap) window.FoxNet.sendSnapshot(snap, true);
          return result;
        },
        onChat: (msg) => {
          const tag = msg.fromPlayer === 1 ? '🦊 P1' : '🦊 P2';
          appendLog(`💬 [${tag}] ${msg.text}`, 'good');
          if (msg.fromPlayer !== window.FoxNet.getLocalPlayer()) {
            showToast(`💬 ${tag}：${msg.text}`);
          }
        },
        onError: (errMsg) => {
          showToast(errMsg);
        }
      });
    }

    buildDockUI();
    bindStartMenu();
    bindHudControls();
    initSettings();
    initHudLayoutObserver();

    if (window.FoxSim.hasSave()) {
      $('btn-continue-save').classList.remove('hidden');
    }

    requestAnimationFrame(loop);
  }

  function processCameraKeys(dt) {
    if (!window.FoxSim.getState()) return;
    const panSpeed = 12 * dt;

    if (isLocalSplitScreen()) {
      // 同機雙人分割畫面：鍵盤切半（左半 P1：WASD + QE + ZX；右半 P2：IJKL/方向鍵 + UO + NM）
      let p1Fwd = 0, p1Right = 0;
      if (keysHeld.has('KeyW')) p1Fwd += panSpeed;
      if (keysHeld.has('KeyS')) p1Fwd -= panSpeed;
      if (keysHeld.has('KeyD')) p1Right += panSpeed;
      if (keysHeld.has('KeyA')) p1Right -= panSpeed;
      if (p1Fwd !== 0 || p1Right !== 0) window.Scene3D.panCamera(p1Fwd, p1Right, 0);
      if (keysHeld.has('KeyQ')) window.Scene3D.rotateCamera(-1.4 * dt, 0);
      if (keysHeld.has('KeyE')) window.Scene3D.rotateCamera(1.4 * dt, 0);
      if (keysHeld.has('KeyZ')) window.Scene3D.zoomCamera(-14 * dt, 0);
      if (keysHeld.has('KeyX')) window.Scene3D.zoomCamera(14 * dt, 0);

      let p2Fwd = 0, p2Right = 0;
      if (keysHeld.has('KeyI') || keysHeld.has('ArrowUp')) p2Fwd += panSpeed;
      if (keysHeld.has('KeyK') || keysHeld.has('ArrowDown')) p2Fwd -= panSpeed;
      if (keysHeld.has('KeyL') || keysHeld.has('ArrowRight')) p2Right += panSpeed;
      if (keysHeld.has('KeyJ') || keysHeld.has('ArrowLeft')) p2Right -= panSpeed;
      if (p2Fwd !== 0 || p2Right !== 0) window.Scene3D.panCamera(p2Fwd, p2Right, 1);
      if (keysHeld.has('KeyU')) window.Scene3D.rotateCamera(-1.4 * dt, 1);
      if (keysHeld.has('KeyO')) window.Scene3D.rotateCamera(1.4 * dt, 1);
      if (keysHeld.has('KeyN') || keysHeld.has('Equal') || keysHeld.has('NumpadAdd')) window.Scene3D.zoomCamera(-14 * dt, 1);
      if (keysHeld.has('KeyM') || keysHeld.has('Minus') || keysHeld.has('NumpadSubtract')) window.Scene3D.zoomCamera(14 * dt, 1);
      return;
    }

    let fwd = 0;
    let right = 0;
    if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) fwd += panSpeed;
    if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) fwd -= panSpeed;
    if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) right += panSpeed;
    if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) right -= panSpeed;
    if (fwd !== 0 || right !== 0) window.Scene3D.panCamera(fwd, right, 0);

    if (keysHeld.has('KeyQ')) window.Scene3D.rotateCamera(-1.4 * dt, 0);
    if (keysHeld.has('KeyE')) window.Scene3D.rotateCamera(1.4 * dt, 0);
    if (keysHeld.has('Equal') || keysHeld.has('NumpadAdd')) window.Scene3D.zoomCamera(-14 * dt, 0);
    if (keysHeld.has('Minus') || keysHeld.has('NumpadSubtract')) window.Scene3D.zoomCamera(14 * dt, 0);
  }

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    try {
      const stLoop = window.FoxSim.getState();
      if (stLoop) {
        processCameraKeys(dt);
        // 統計鏡頭跟隨狐狸秒數（奇葩成就：狐狸跟蹤狂）
        if (window.Scene3D && window.Scene3D.getFollowFox) {
          const following = window.Scene3D.getFollowFox(0) != null || (isLocalSplitScreen() && window.Scene3D.getFollowFox(1) != null);
          if (following && window.FoxSim.recordQuirkyStat) {
            window.FoxSim.recordQuirkyStat('followSeconds', dt);
          }
        }
        // 線上訪客端由房主權威模擬並同步快照；本機或房主端正常 tick
        if (!(window.FoxNet && window.FoxNet.isGuest())) {
          window.FoxSim.tick(dt);
          if (window.FoxNet && window.FoxNet.isHost() && window.FoxNet.isConnected()) {
            window.FoxNet.sendSnapshot(window.FoxSim.exportSnapshot());
          }
        }
        if (window.Scene3D.applyTimeOfDay) {
          window.Scene3D.applyTimeOfDay(stLoop.dayProgress || 0);
        }
      } else {
        window.Scene3D.rotateCamera(dt * 0.14);
      }

      window.Scene3D.render(dt);
    } catch (err) {
      console.error('[Fox Lander loop error]', err);
    }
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
        updateStartButtonsForMode();
      });
    });

    function updateStartButtonsForMode() {
      const isOnlineLobby = selectedMode === 'two_player' && selectedTwoPlayerStyle === 'online';
      $('online-lobby-box').classList.toggle('hidden', !isOnlineLobby);
      $('tp-local-hint').classList.toggle('hidden', isOnlineLobby);
      $('btn-start-new').classList.toggle('hidden', isOnlineLobby);
    }

    const tpStyleGroup = $('tp-play-style-group');
    if (tpStyleGroup) {
      tpStyleGroup.querySelectorAll('.pill').forEach((p) => {
        p.addEventListener('click', () => {
          tpStyleGroup.querySelectorAll('.pill').forEach((x) => x.classList.remove('active'));
          p.classList.add('active');
          selectedTwoPlayerStyle = p.dataset.val;
          updateStartButtonsForMode();
        });
      });
    }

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

    const shapeGroup = $('shape-group');
    if (shapeGroup) {
      shapeGroup.querySelectorAll('.pill').forEach((p) => {
        p.addEventListener('click', () => {
          shapeGroup.querySelectorAll('.pill').forEach((x) => x.classList.remove('active'));
          p.classList.add('active');
          selectedShape = p.dataset.val;
          if (!window.FoxSim.getState()) {
            const preview = window.IslandGenerator.generate(selectedSize, null, selectedShape);
            window.Scene3D.buildIsland(preview);
          }
        });
      });
    }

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
      if (window.FoxNet) window.FoxNet.leaveRoom(true);
      $('event-log').innerHTML = '';
      window.FoxSim.newGame({
        mode: selectedMode,
        difficulty: selectedDiff,
        sizeKey: selectedMode === 'two_player' ? 'large' : selectedSize,
        shapeKey: selectedMode === 'endless' ? selectedShape : 'random',
        levelIdx: selectedGoalLevel,
        twoPlayerSub: selectedTwoPlayerSub
      });
      enterGameUI();
    });

    const hostBtn = $('btn-host-room');
    if (hostBtn) {
      hostBtn.addEventListener('click', async () => {
        if (!window.FoxNet) return;
        hostBtn.disabled = true;
        hostBtn.textContent = '⏳ 正在建立聯機房間…';
        try {
          $('event-log').innerHTML = '';
          window.FoxSim.newGame({
            mode: 'two_player',
            difficulty: selectedDiff,
            sizeKey: 'large',
            shapeKey: 'random',
            twoPlayerSub: selectedTwoPlayerSub
          });
          window.FoxSim.setActivePlayer(1);
          const { roomCode } = await window.FoxNet.createRoom();
          enterGameUI();
          syncNetHudBar();
          appendLog(`🏠 已建立雙人聯機房間「${roomCode}」！把房間碼傳給朋友即可一起玩。`, 'good');
          showToast(`🏠 房間碼：${roomCode}（點上方 📋 可複製）`);
        } finally {
          hostBtn.disabled = false;
          hostBtn.textContent = '🏠 我當房主（P1 開房）';
        }
      });
    }

    const joinBtn = $('btn-join-room');
    const codeInput = $('input-room-code');
    if (joinBtn && codeInput) {
      const doJoin = async () => {
        if (!window.FoxNet) return;
        const code = codeInput.value.trim().toUpperCase();
        if (code.length < 4) {
          showToast('請先輸入 6 碼房間碼！');
          return;
        }
        joinBtn.disabled = true;
        joinBtn.textContent = '⏳ 連線中…';
        try {
          $('event-log').innerHTML = '';
          await window.FoxNet.joinRoom(code);
          syncNetHudBar();
        } catch (err) {
          showToast(err && err.message ? err.message : '加入房間失敗');
        } finally {
          joinBtn.disabled = false;
          joinBtn.textContent = '🚪 加入房間';
        }
      };
      joinBtn.addEventListener('click', doJoin);
      codeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doJoin();
      });
    }

    $('btn-continue-save').addEventListener('click', () => {
      if (window.FoxNet) window.FoxNet.leaveRoom(true);
      $('event-log').innerHTML = '';
      if (window.FoxSim.loadGame()) {
        enterGameUI();
      }
    });
  }

  function closeAllOverlays() {
    cancelBuildMode();
    closeInspector();
    setMobileDockOpen(false);
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
    const chatBar = $('net-chat-bar');
    if (chatBar) chatBar.classList.add('hidden');
  }

  function returnToStartMenu() {
    closeAllOverlays();
    splitBuildType[1] = null;
    splitBuildType[2] = null;
    document.body.classList.remove('split-screen-mode');
    if ($('split-hud')) $('split-hud').classList.add('hidden');
    if (window.Scene3D && window.Scene3D.clearFollowFox) {
      window.Scene3D.clearFollowFox(0);
      window.Scene3D.clearFollowFox(1);
    }
    if (window.Scene3D && window.Scene3D.setSplitScreen) {
      window.Scene3D.setSplitScreen(false);
    }
    updateFollowPillUI();
    $('game-hud').classList.add('hidden');
    $('start-screen').classList.remove('hidden');
  }

  function populateSplitBuildDropdowns() {
    const opts = ['<option value="">🔨 建造 ▾</option>'];
    for (const def of Object.values(window.GAME_CONFIG.BUILDINGS)) {
      const costStr = formatCostShort(def.cost);
      opts.push(`<option value="${def.id}">${def.icon} ${def.name}（${costStr}）</option>`);
    }
    const html = opts.join('');
    if ($('split-build-p1')) $('split-build-p1').innerHTML = html;
    if ($('split-build-p2')) $('split-build-p2').innerHTML = html;
  }

  function updateSplitReticles() {
    const r1 = $('split-reticle-p1');
    const r2 = $('split-reticle-p2');
    if (r1) r1.classList.toggle('hidden', !(isLocalSplitScreen() && splitBuildType[1]));
    if (r2) r2.classList.toggle('hidden', !(isLocalSplitScreen() && splitBuildType[2]));
  }

  function setSplitBuildForPlayer(playerNum, type) {
    const p = playerNum === 2 ? 2 : 1;
    splitBuildType[p] = type || null;
    splitRotation[p] = 0;
    const sel = $(p === 1 ? 'split-build-p1' : 'split-build-p2');
    if (sel) sel.value = splitBuildType[p] || '';
    updateSplitReticles();
    if (splitBuildType[p]) {
      const def = window.GAME_CONFIG.BUILDINGS[splitBuildType[p]];
      window.FoxSim.setActivePlayer(p);
      activeBuildType = splitBuildType[p];
      activeRotation = splitRotation[p];
      activeAreaSize = 1;
      window.Scene3D.setPlacementGhost(activeBuildType, 1, activeRotation);
      showToast(`🦊 P${p} 準備建造「${def.icon} ${def.name}」（點擊己方畫面或按 ${p === 1 ? 'F' : 'Enter'} 放置）`);
    } else if (!splitBuildType[1] && !splitBuildType[2]) {
      cancelBuildMode();
    }
  }

  function placeSplitAtCenter(playerNum) {
    const p = playerNum === 2 ? 2 : 1;
    const bType = splitBuildType[p];
    if (!bType) {
      showToast(`🦊 P${p} 請先從上方「🔨 建造」下拉選單選擇設施！`);
      if (window.FoxAudio) window.FoxAudio.playSfx('error');
      return;
    }
    const tile = window.Scene3D.getCameraTargetTile ? window.Scene3D.getCameraTargetTile(p - 1) : null;
    if (!tile) {
      showToast(`⚠️ P${p} 鏡頭中心目前在海面上，請先移動鏡頭到陸地空地！`);
      if (window.FoxAudio) window.FoxAudio.playSfx('error');
      return;
    }
    placeBuildingForPlayer(p, bType, tile, 1, splitRotation[p] || 0);
  }

  function enterGameUI() {
    closeAllOverlays();
    $('start-screen').classList.add('hidden');
    $('game-hud').classList.remove('hidden');
    const split = isLocalSplitScreen();
    document.body.classList.toggle('split-screen-mode', split);
    if ($('split-hud')) $('split-hud').classList.toggle('hidden', !split);
    if (window.Scene3D && window.Scene3D.setSplitScreen) {
      window.Scene3D.setSplitScreen(split);
      window.Scene3D.resetCamera();
    }
    if (split) {
      splitBuildType[1] = null;
      splitBuildType[2] = null;
      populateSplitBuildDropdowns();
      updateSplitReticles();
    }
    const curSp = window.FoxSim.getState() ? window.FoxSim.getState().speed : 1;
    syncSpeedButtons(curSp);
    updateHud();
    updateFollowPillUI();
    requestAnimationFrame(updateHudLayout);
  }

  function syncSpeedButtons(sp) {
    document.querySelectorAll('.speed-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.speed) === Number(sp));
    });
  }

  // 已就緒的 2D 建築選單圖示清單（避免未產出的圖示在開發者工具噴 404；
  // 之後 20 張圖示全部放入 assets/icons/<id>.png 時，直接改成 'all' 即可全自動啟用）
  const AVAILABLE_BUILDING_ICONS = new Set(['house']);

  function hasBuildingCustomIcon(id) {
    const cfgOverride = window.GAME_CONFIG && window.GAME_CONFIG.AVAILABLE_BUILDING_ICONS;
    const source = cfgOverride || AVAILABLE_BUILDING_ICONS;
    if (source === 'all') return true;
    if (Array.isArray(source)) return source.includes(id);
    if (source instanceof Set) return source.has(id);
    return false;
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
      const sizeBadge =
        (def.footprintW && def.footprintW > 1) || (def.footprintH && def.footprintH > 1)
          ? ` (${def.footprintW || 1}×${def.footprintH || 1})`
          : '';
      btn.innerHTML = `
        <div class="b-icon"><span class="b-icon-emoji">${def.icon}</span></div>
        <div class="b-name">${def.name}${sizeBadge}</div>
        <div class="b-cost">${costStr}</div>
      `;

      if (hasBuildingCustomIcon(def.id)) {
        const iconWrap = btn.querySelector('.b-icon');
        const emojiEl = iconWrap.querySelector('.b-icon-emoji');
        const img = document.createElement('img');
        img.className = 'b-icon-img';
        img.alt = def.name;
        img.decoding = 'async';
        img.style.display = 'none';
        img.onload = () => {
          img.style.display = 'block';
          if (emojiEl) emojiEl.classList.add('hidden');
        };
        img.onerror = () => {
          img.remove();
          if (emojiEl) emojiEl.classList.remove('hidden');
        };
        img.src = `assets/icons/${def.id}.png`;
        iconWrap.appendChild(img);
      }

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
        window.Scene3D.setPlacementGhost('orchard', activeAreaSize, activeRotation);
      });
      picker.appendChild(btn);
    }
  }

  function updateRotateBtnUI() {
    const rotBtn = $('btn-rotate-build');
    if (rotBtn) {
      rotBtn.textContent = `🔄 旋轉 (R) ${activeRotation * 90}°`;
    }
  }

  function rotateActiveBuild(playerNum) {
    if (isLocalSplitScreen() && playerNum) {
      const p = playerNum === 2 ? 2 : 1;
      if (!splitBuildType[p]) return;
      splitRotation[p] = ((splitRotation[p] || 0) + 1) % 4;
      activeRotation = splitRotation[p];
      if (window.FoxAudio) window.FoxAudio.playSfx('rotate');
      if (window.FoxSim.recordQuirkyStat) window.FoxSim.recordQuirkyStat('rotate', 1);
      window.Scene3D.setPlacementGhost(splitBuildType[p], 1, splitRotation[p]);
      showToast(`🦊 P${p} 建築旋轉：${splitRotation[p] * 90}°`);
      return;
    }
    if (!activeBuildType) return;
    activeRotation = (activeRotation + 1) % 4;
    if (window.FoxAudio) window.FoxAudio.playSfx('rotate');
    if (window.FoxSim.recordQuirkyStat) window.FoxSim.recordQuirkyStat('rotate', 1);
    updateRotateBtnUI();
    if (lastHoverTile) {
      const valid = window.FoxSim.canPlaceBuilding(activeBuildType, lastHoverTile, activeAreaSize, activeRotation);
      window.Scene3D.updatePlacementGhost(lastHoverTile, valid, activeRotation);
    } else {
      window.Scene3D.setPlacementGhost(activeBuildType, activeAreaSize, activeRotation);
    }
  }

  function toggleBuildMode(type) {
    if (activeBuildType === type) {
      cancelBuildMode();
      return;
    }
    const def = window.GAME_CONFIG.BUILDINGS[type];
    activeAreaSize = 1;
    activeRotation = 0;
    rezoneBuildingId = null;
    const cost = window.FoxSim.getScaledCost(type, activeAreaSize);
    if (!window.FoxSim.canAfford(cost)) {
      showToast(`物資不足，無法建造「${def.name}」`);
      return;
    }
    activeBuildType = type;
    pendingTouchTile = null;
    setMobileDockOpen(false);
    closeInspector();
    const confirmBtn = $('btn-confirm-build');
    if (confirmBtn) confirmBtn.classList.add('hidden');
    document.querySelectorAll('.build-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === type);
    });
    const extra =
      def.placeOn === 'river'
        ? '（請點擊河道綠色格架橋，按 R 旋轉橋面方向，黃色箭頭為通行道路、不可穿過欄杆）'
        : def.requireNear === 'water'
        ? '（需蓋在海邊或河邊）'
        : def.gatherRadius
        ? `（圓圈為採集範圍，蓋好後可隨時移動範圍位置與大小）`
        : def.scalableArea
        ? '（可切換範圍大小，物資依範圍計算）'
        : (def.footprintW > 1 || def.footprintH > 1)
        ? `（佔地 ${def.footprintW}×${def.footprintH}，按 R 旋轉面向）`
        : '';
    $('build-banner-text').textContent = `放置「${def.icon} ${def.name}」${extra} — 按 R 旋轉面向｜長按拖曳「畫一大格」（右鍵 / ESC 取消）`;
    $('build-banner').classList.remove('hidden');
    const rotBtn = $('btn-rotate-build');
    if (rotBtn) {
      rotBtn.classList.remove('hidden');
      updateRotateBtnUI();
    }
    const batchBtn = $('btn-toggle-batch');
    if (batchBtn) {
      batchBtn.classList.remove('hidden');
      batchBtn.classList.toggle('active', batchDrawEnabled);
    }
    renderOrchardSizePicker();
    window.Scene3D.setPlacementGhost(type, activeAreaSize, activeRotation);
    window.Scene3D.setBatchDrawMode(batchDrawEnabled);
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
    const rotBtn = $('btn-rotate-build');
    if (rotBtn) rotBtn.classList.add('hidden');
    const batchBtn = $('btn-toggle-batch');
    if (batchBtn) batchBtn.classList.add('hidden');
    $('build-banner-text').textContent = `🎯 點擊島上任意位置，為「${def.icon} ${def.name}」設定新的採集範圍中心（右鍵或 ESC 取消）`;
    $('build-banner').classList.remove('hidden');
    window.Scene3D.setPlacementGhost(null);
  }

  function setMobileDockOpen(open) {
    const dock = $('bottom-dock');
    const fab = $('btn-mobile-build-toggle');
    if (!dock || !fab) return;
    const next = !!open;
    dock.classList.toggle('mobile-open', next);
    fab.classList.toggle('dock-opened', next);
    fab.setAttribute('aria-expanded', next ? 'true' : 'false');
    if (next) closeInspector();
  }

  function cancelBuildMode() {
    activeBuildType = null;
    activeAreaSize = 1;
    activeRotation = 0;
    lastHoverTile = null;
    pendingTouchTile = null;
    batchDrawEnabled = false;
    rezoneBuildingId = null;
    document.querySelectorAll('.build-btn').forEach((b) => b.classList.remove('active'));
    $('build-banner').classList.add('hidden');
    $('orchard-size-picker').classList.add('hidden');
    const confirmBtn = $('btn-confirm-build');
    if (confirmBtn) confirmBtn.classList.add('hidden');
    const batchBtn = $('btn-toggle-batch');
    if (batchBtn) batchBtn.classList.remove('active');
    window.Scene3D.setBatchDrawMode(false);
    window.Scene3D.setPlacementGhost(null);
    if (inspectedEntity && inspectedEntity.kind === 'building') {
      refreshInspector();
    } else {
      window.Scene3D.hideRangeIndicator();
    }
  }

  function handleDragBuildChange(startTile, endTile) {
    if (!activeBuildType || !startTile || !endTile) return;
    const def = window.GAME_CONFIG.BUILDINGS[activeBuildType];
    const st = window.FoxSim.getState();
    const owner = (st && st.activePlayer) || 1;
    const plan = window.FoxSim.computeBatchPlan(activeBuildType, startTile, endTile, activeAreaSize, owner, activeRotation);
    window.Scene3D.updateBatchPreview(plan.items);
    const costTxt = formatCostShort(plan.totalCost) || '免費';
    const warnShort =
      plan.totalValidTerrain > plan.affordableCount
        ? `（物資僅夠蓋 ${plan.affordableCount}/${plan.totalValidTerrain} 座）`
        : '';
    $('build-banner-text').textContent = `📐 畫大格「${def.icon} ${def.name}」${plan.width}×${plan.height}：可建 ${plan.affordableCount} 座｜總花費 ${costTxt}${warnShort} — 放開立即建造，右鍵取消`;
  }

  function handleDragBuildCommit(startTile, endTile) {
    if (!activeBuildType || !startTile || !endTile) return;
    const def = window.GAME_CONFIG.BUILDINGS[activeBuildType];
    const st = window.FoxSim.getState();
    const owner = (st && st.activePlayer) || 1;
    const plan = window.FoxSim.computeBatchPlan(activeBuildType, startTile, endTile, activeAreaSize, owner, activeRotation);
    if (!plan.buildableTiles.length) {
      if (plan.totalValidTerrain > 0) {
        showToast('物資不足，無法建造目前框選的區域！');
      } else {
        showToast('框選範圍內沒有可建造的合法空地！');
      }
      return;
    }
    const coords = plan.buildableTiles.map((t) => ({ gx: t.gx, gz: t.gz }));
    const res = dispatchAction(
      { kind: 'placeBuildingBatch', type: activeBuildType, coords, areaSize: activeAreaSize, rotation: activeRotation },
      () => window.FoxSim.placeBuildingBatch(activeBuildType, coords, { areaSize: activeAreaSize, rotation: activeRotation, owner })
    );
    if (res) {
      if (window.FoxAudio) window.FoxAudio.playSfx('bo');
      showToast(`📐 批次建造「${def.icon} ${def.name}」× ${coords.length} 座！`);
      if (window.Scene3D.refreshBuildGridColors) {
        window.Scene3D.refreshBuildGridColors(activeBuildType);
      }
    } else if (window.FoxAudio) {
      window.FoxAudio.playSfx('error');
    }
  }

  function handleDragBuildCancel() {
    // 取消框選時維持目前建造模式與面向
  }

  function handleTileHover(tile, slot) {
    lastHoverTile = tile || null;
    if (rezoneBuildingId && tile) {
      const st = window.FoxSim.getState();
      const b = st && st.buildings.find((x) => x.id === rezoneBuildingId);
      if (b) {
        const def = window.GAME_CONFIG.BUILDINGS[b.type];
        window.Scene3D.showRangeIndicator(tile.wx, tile.wz, tile.height, b.gatherRadius || def.gatherRadius, def.gatherColor || 0x3b9eff);
      }
      return;
    }
    if (isLocalSplitScreen()) {
      const p = slot === 1 ? 2 : 1;
      const bType = splitBuildType[p];
      if (!bType) return;
      const rot = splitRotation[p] || 0;
      const valid = window.FoxSim.canPlaceBuilding(bType, tile, 1, rot, p);
      window.Scene3D.updatePlacementGhost(tile, valid, rot);
      return;
    }
    if (!activeBuildType) return;
    const valid = window.FoxSim.canPlaceBuilding(activeBuildType, tile, activeAreaSize, activeRotation);
    window.Scene3D.updatePlacementGhost(tile, valid, activeRotation);
  }

  function placeBuildingForPlayer(owner, type, tile, areaSize, rotation) {
    const cost = window.FoxSim.getScaledCost(type, areaSize);
    if (!window.FoxSim.canAfford(cost, owner)) {
      if (window.FoxAudio) window.FoxAudio.playSfx('error');
      showToast(`🦊 P${owner} 物資不足，無法建造！`);
      return null;
    }
    if (!window.FoxSim.canPlaceBuilding(type, tile, areaSize, rotation, owner)) {
      if (window.FoxAudio) window.FoxAudio.playSfx('error');
      const def = window.GAME_CONFIG.BUILDINGS[type];
      if (window.FoxSim.isTwoPlayerVersus() && tile.islandId && tile.islandId !== owner) {
        showToast(`⚠️ 這是 P${tile.islandId} 的孤島！請在 P${owner} 自己的孤島建造。`);
      } else {
        showToast(
          def.placeOn === 'river'
            ? '木橋必須架設在河道格子上！'
            : '這裡不能建造（請選足夠大的平坦空地，避開懸崖與河流；可按旋轉調整方向）'
        );
      }
      return null;
    }
    const built = dispatchAction(
      { kind: 'placeBuilding', type, gx: tile.gx, gz: tile.gz, areaSize, rotation },
      () => window.FoxSim.placeBuilding(type, tile, { areaSize, rotation, owner })
    );
    if (built) {
      if (window.FoxAudio) window.FoxAudio.playSfx('bo');
    }
    return built;
  }

  function commitPlaceBuildingOnTile(tile, slot) {
    if (isLocalSplitScreen()) {
      const p = slot === 1 ? 2 : 1;
      const bType = splitBuildType[p];
      if (!bType || !tile) return;
      const built = placeBuildingForPlayer(p, bType, tile, 1, splitRotation[p] || 0);
      if (built) {
        setSplitBuildForPlayer(p, null);
      }
      return;
    }
    if (!activeBuildType || !tile) return;
    const st = window.FoxSim.getState();
    const owner = (st && st.activePlayer) || 1;
    const built = placeBuildingForPlayer(owner, activeBuildType, tile, activeAreaSize, activeRotation);
    if (built) {
      cancelBuildMode();
      if (built && built.id) openInspector({ kind: 'building', id: built.id });
    }
  }

  function handleTileClick(tile, pointerType, slot) {
    if (rezoneBuildingId && tile) {
      const targetId = rezoneBuildingId;
      dispatchAction(
        { kind: 'setGatherZone', buildingId: targetId, wx: tile.wx, wz: tile.wz },
        () => window.FoxSim.setGatherZone(targetId, tile.wx, tile.wz)
      );
      rezoneBuildingId = null;
      $('build-banner').classList.add('hidden');
      showToast('🎯 已更新採集範圍位置！狐狸只會採集這塊範圍內的物品。');
      openInspector({ kind: 'building', id: targetId });
      return;
    }
    if (isLocalSplitScreen()) {
      const p = slot === 1 ? 2 : 1;
      if (!splitBuildType[p]) return;
      commitPlaceBuildingOnTile(tile, slot);
      return;
    }
    if (!activeBuildType) return;

    // 手機觸控：先點一下預覽位置，再點「✅ 確認建造」或同格點第二次才正式建造（防誤觸）
    if (pointerType === 'touch') {
      const sameTile = pendingTouchTile && pendingTouchTile.gx === tile.gx && pendingTouchTile.gz === tile.gz;
      if (!sameTile) {
        pendingTouchTile = tile;
        lastHoverTile = tile;
        const valid = window.FoxSim.canPlaceBuilding(activeBuildType, tile, activeAreaSize, activeRotation);
        window.Scene3D.updatePlacementGhost(tile, valid, activeRotation);
        const confirmBtn = $('btn-confirm-build');
        if (confirmBtn) confirmBtn.classList.remove('hidden');
        const def = window.GAME_CONFIG.BUILDINGS[activeBuildType];
        $('build-banner-text').textContent = valid
          ? `📍 已預覽「${def.icon} ${def.name}」— 點「✅ 確認建造」或再點同格完成建造`
          : `⚠️ 此格無法放置「${def.icon} ${def.name}」，請點其他綠色空地或旋轉面向`;
        return;
      }
    }

    commitPlaceBuildingOnTile(tile, slot);
  }

  function updateFollowPillUI() {
    const pill = $('follow-pill');
    const txt = $('follow-pill-text');
    if (!pill || !txt || !window.Scene3D || !window.Scene3D.getFollowFox) return;
    const st = window.FoxSim.getState();
    if (!st) {
      pill.classList.add('hidden');
      return;
    }
    const f0 = window.Scene3D.getFollowFox(0);
    const f1 = isLocalSplitScreen() ? window.Scene3D.getFollowFox(1) : null;
    const parts = [];
    if (f0 != null) {
      const fox = st.foxes.find((x) => x.id === f0);
      if (fox) parts.push(`${isLocalSplitScreen() ? 'P1 ' : ''}🦊 ${fox.name}`);
    }
    if (f1 != null) {
      const fox = st.foxes.find((x) => x.id === f1);
      if (fox) parts.push(`P2 🦊 ${fox.name}`);
    }
    if (parts.length) {
      txt.textContent = `📍 鏡頭跟隨中：${parts.join(' ｜ ')}`;
      pill.classList.remove('hidden');
    } else {
      pill.classList.add('hidden');
    }
    if (inspectedEntity && inspectedEntity.kind === 'fox') {
      const btn = $('btn-ins-toggle-follow');
      if (btn) {
        const isFol = f0 === inspectedEntity.id || f1 === inspectedEntity.id;
        btn.classList.toggle('active', isFol);
        btn.textContent = isFol ? '📍 停止鏡頭跟隨' : '📍 鏡頭跟隨這隻狐狸';
      }
    }
  }

  function handleEntityClick(ud, slot) {
    const pSlot = slot === 1 && isLocalSplitScreen() ? 1 : 0;
    if (isLocalSplitScreen()) {
      if (splitBuildType[pSlot + 1] || rezoneBuildingId) return false;
    } else if (activeBuildType || rezoneBuildingId) {
      return false;
    }
    if (ud.kind === 'building') {
      if (window.FoxAudio) window.FoxAudio.playSfx('click');
      openInspector({ kind: 'building', id: ud.buildingId });
      return true;
    }
    if (ud.kind === 'fox') {
      if (window.FoxAudio) window.FoxAudio.playSfx('fox');
      if (window.Scene3D && window.Scene3D.setFollowFox) {
        window.Scene3D.setFollowFox(ud.foxId, pSlot);
      }
      openInspector({ kind: 'fox', id: ud.foxId, slot: pSlot });
      return true;
    }
    return false;
  }

  function openInspector(ent) {
    inspectedEntity = ent;
    setMobileDockOpen(false);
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
        const hauling = b.status === 'building' && b.materialsReady === false && (b.haulTotal || 0) > 0;
        const haulPct = hauling ? Math.round(((b.haulDelivered || 0) / b.haulTotal) * 100) : 100;
        const hasInitSrc = hauling && Array.isArray(b.haulQueue) && b.haulQueue.some((t) => !t.delivered && t.source === 'initial');
        const hasWhSrc = hauling && Array.isArray(b.haulQueue) && b.haulQueue.some((t) => !t.delivered && t.source === 'warehouse');
        const srcText = hasInitSrc && hasWhSrc ? '初始物資放置區與物資倉庫' : hasInitSrc ? '初始物資放置區' : '物資倉庫';
        const label = hauling
          ? `🚚 搬運建材中（${b.haulDelivered || 0}/${b.haulTotal} 趟）`
          : b.status === 'building'
          ? '🏗️ 建造進度'
          : '🧨 拆除進度';
        const barColor = hauling ? '#d98a2b' : b.status === 'building' ? '#e46f2c' : '#c84b3e';
        const shownPct = hauling ? haulPct : pct;
        html += `
          <div class="info-row"><span>${label}</span><strong>${shownPct}%</strong></div>
          <div class="bar-wrap"><div class="bar-fill" style="width:${shownPct}%;background:${barColor}"></div></div>
          <div style="font-size:11px;color:#7a614e;margin-bottom:8px">${
            hauling
              ? `狐狸正前往「${srcText}」搬運建材到工地，搬齊後即開始施工！`
              : '需要指派狐狸到現場動工，人越多越快完成！'
          }</div>
        `;
      } else if (def.isHouse) {
        const cap = window.FoxSim.getHouseCapacity(b);
        const residents = window.FoxSim.getResidentsOf(b.id);
        const isFull = residents.length >= cap;
        const candidates = st.foxes
          .filter((f) => f.homeBuildingId !== b.id && (!window.FoxSim.isTwoPlayerVersus() || f.owner === b.owner))
          .sort((a, c) => (a.homeBuildingId == null ? -1 : 1) - (c.homeBuildingId == null ? -1 : 1));

        html += `
          <div class="info-row">
            <span>居住人數上限</span>
            <strong>${residents.length} / ${cap} 隻${isFull ? '（已滿）' : ''}</strong>
          </div>
          <div class="resident-box">
            <div class="resident-title">🛏️ 指定入住名單</div>
            ${
              residents.length
                ? `<div class="resident-list">
                    ${residents
                      .map((rf) => {
                        const stg = window.GAME_CONFIG.LIFE_STAGES[rf.stage];
                        return `
                          <div class="resident-row">
                            <span>🦊 ${rf.name}（${rf.gender === 'M' ? '♂' : '♀'}・${stg.label}）</span>
                            <button type="button" class="resident-remove-btn" data-fox-id="${rf.id}">搬出</button>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
                : `<div class="resident-empty">目前尚未有狐狸入住</div>`
            }
            <div class="resident-add-row">
              <select id="ins-resident-select" class="crop-select" style="margin:0;flex:1" ${isFull || candidates.length === 0 ? 'disabled' : ''}>
                ${
                  candidates.length
                    ? candidates
                        .map((cf) => {
                          const tag = cf.homeBuildingId == null ? '⛺露宿' : `🏠住#${cf.homeBuildingId}`;
                          return `<option value="${cf.id}">${cf.name}（${cf.gender === 'M' ? '♂' : '♀'}・${tag}）</option>`;
                        })
                        .join('')
                    : '<option value="">沒有可指定的狐狸</option>'
                }
              </select>
              <button type="button" id="ins-resident-add" class="resident-add-btn" ${isFull || candidates.length === 0 ? 'disabled' : ''}>
                ${isFull ? '已達上限' : '＋ 入住'}
              </button>
            </div>
          </div>
          <div class="rebuild-note">
            🔨 <strong>住宅升級規則</strong>：房子不可原地裝修升級；若要換成更高階的住宅（如黏土磚房 6 隻、石鐵大宅 10 隻），請先拆除本屋後重新建造新設施！
          </div>
        `;
      } else if (b.type === 'warehouse') {
        const cap = def.storageByLevel[b.level];
        html += `<div class="info-row"><span>提供儲存容量</span><strong>+${cap}</strong></div>`;
      } else if (b.type === 'bridge') {
        const rot = ((b.rotation || 0) % 4 + 4) % 4;
        const dirText = rot === 0 || rot === 2 ? '↔️ 東西向通行（南北有欄杆）' : '↕️ 南北向通行（東西有欄杆）';
        html += `<div class="info-row"><span>通行狀態</span><strong>✅ 已打通河道</strong></div>`;
        html += `<div class="info-row"><span>橋面方向</span><strong>${dirText}</strong></div>`;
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
        const saplingInRange = b.type === 'forester' ? window.FoxSim.countResourcesInRadius(zcx, zcz, ['sapling'], zRad) : 0;
        const targetLabel =
          b.type === 'forager'
            ? '果樹與果叢'
            : b.type === 'lumber' || b.type === 'forester'
            ? '樹木'
            : b.type === 'mine'
            ? '礦脈'
            : '黏土堆';
        const rangeTitle = b.type === 'forester' ? `🌲 造林與伐木範圍（半徑 ${zRad} 格）` : `📍 採集範圍（半徑 ${zRad} 格）`;
        const rangeDesc =
          b.type === 'forester'
            ? `範圍內成熟樹木：<strong>${inRange}</strong> 棵｜成長中樹苗：<strong>${saplingInRange}</strong> 棵（先種再砍，砍完自動補種）`
            : `範圍內可採集${targetLabel}：<strong>${inRange}</strong> 處（僅採集此區內）`;
        html += `
          <div class="zone-box">
            <div style="font-size:12px;font-weight:700;color:#24527a">${rangeTitle}</div>
            <div style="font-size:12px;color:#4a6b8a;margin-top:2px">${rangeDesc}</div>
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
        const seasonNames = { spring: '🌸 春', summer: '☀️ 夏', autumn: '🍁 秋', winter: '❄️ 冬' };
        const formatSeasons = (arr) => (arr && arr.length ? arr.map((s) => seasonNames[s] || s).join('・') : '🌸 春');
        const growSeasonsStr = meta ? formatSeasons(meta.growSeasons) : '🌸 春・☀️ 夏';
        const growDays = meta ? meta.growDays : 30;
        const growMonths = (growDays / (window.GAME_CONFIG.DAYS_PER_MONTH || 30)).toFixed(1).replace(/\.0$/, '');
        const curGrowDays = Math.min(growDays, b.farmGrowDays || 0);
        const growPct = Math.round((curGrowDays / growDays) * 100);

        html += `<label style="font-size:12px;font-weight:700;color:#6d5440">設定種植作物（標示生長季節與時長）</label>`;
        html += `<select id="ins-farm-crop" class="crop-select">`;
        for (const sid of seeds) {
          const m = window.FoxSim.getPlantMeta(sid);
          if (!m) continue;
          html += `<option value="${sid}" ${sid === curCrop ? 'selected' : ''}>${m.plant.name}（${formatSeasons(m.growSeasons)}｜${m.growDays}天）</option>`;
        }
        html += `</select>`;
        html += `<div class="info-row"><span>適合生長季節</span><strong>${growSeasonsStr}</strong></div>`;
        html += `<div class="info-row"><span>生長時長</span><strong>${growDays} 天（約 ${growMonths} 個月）</strong></div>`;
        html += `<div class="info-row"><span>每次收成量</span><strong>+${meta ? meta.farmYield : 14} 食物</strong></div>`;
        if (b.farmStage === 'growing' || b.farmStage === 'waiting_season') {
          html += `
            <div class="info-row"><span>目前生長進度</span><strong>${curGrowDays.toFixed(1)} / ${growDays} 天（${growPct}%）</strong></div>
            <div class="bar-wrap"><div class="bar-fill" style="width:${growPct}%;background:#52b788"></div></div>
          `;
        }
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
        html += `<div class="info-row"><span>功能</span><strong>磨麵粉（增加食物多樣性，基礎幸福 +2/日）</strong></div>`;
      } else if (def.happinessBonus) {
        const extraNote = def.requiresWorkerForHappy ? '（需派狐狸煮飯生效）' : '（完工即固定生效）';
        const capPct = def.happinessCap || def.happinessBonus * 2;
        const teamBonus = window.FoxSim.getFacilityHappinessBonus(b.owner || 1).total;
        html += `<div class="info-row"><span>整體幸福值固定加成</span><strong>+${def.happinessBonus}%（同類上限 +${capPct}%）${extraNote}</strong></div>`;
        html += `<div class="info-row"><span>目前全島設施總加成</span><strong>+${teamBonus}%</strong></div>`;
      }

      const maxW = window.FoxSim.getMaxWorkersFor(b);
      if (maxW > 0) {
        const workers = window.FoxSim.getWorkersOf(b.id);
        const isFull = workers.length >= maxW;
        const idleCount = window.FoxSim.getIdleWorkableFoxes(window.FoxSim.isTwoPlayer() ? b.owner : null).length;
        const roleLabel =
          b.status === 'building'
            ? '指派施工狐狸'
            : b.status === 'demolishing'
            ? '指派拆除狐狸'
            : b.type === 'clinic' || b.type === 'hospital'
            ? '指派醫護狐狸'
            : '指派工作狐狸';
        const workCandidates = st.foxes
          .filter((f) => {
            if (f.jobBuildingId === b.id) return false;
            const stg = window.GAME_CONFIG.LIFE_STAGES[f.stage];
            if (!stg || stg.workRate <= 0) return false;
            if (window.FoxSim.isTwoPlayer() && f.owner !== b.owner) return false;
            return true;
          })
          .sort((a, c) => (a.jobBuildingId == null ? -1 : 1) - (c.jobBuildingId == null ? -1 : 1));
        html += `
          <div class="worker-assign">
            <div>
              <strong>${roleLabel}</strong>
              <div style="font-size:11px;color:#7a614e">空閒可工作：${idleCount} 隻</div>
            </div>
            <div class="worker-btns">
              <button type="button" id="ins-w-minus" ${workers.length <= 0 ? 'disabled' : ''}>－</button>
              <strong>${workers.length}/${maxW}</strong>
              <button type="button" id="ins-w-plus" ${isFull || idleCount <= 0 ? 'disabled' : ''}>＋</button>
            </div>
          </div>
          <div class="resident-box" style="margin-top:6px">
            <div class="resident-title">👷 指定工作人員名單</div>
            ${
              workers.length
                ? `<div class="resident-list">
                    ${workers
                      .map((wf) => {
                        const stg = window.GAME_CONFIG.LIFE_STAGES[wf.stage];
                        return `
                          <div class="resident-row">
                            <span>🦊 ${wf.name}（${wf.gender === 'M' ? '♂' : '♀'}・${stg.label} ${Math.round(stg.workRate * 100)}%）</span>
                            <button type="button" class="worker-remove-btn resident-remove-btn" data-fox-id="${wf.id}">離職</button>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
                : `<div class="resident-empty">目前尚未指派狐狸</div>`
            }
            <div class="resident-add-row">
              <select id="ins-worker-select" class="crop-select" style="margin:0;flex:1" ${isFull || workCandidates.length === 0 ? 'disabled' : ''}>
                ${
                  workCandidates.length
                    ? workCandidates
                        .map((cf) => {
                          const stg = window.GAME_CONFIG.LIFE_STAGES[cf.stage];
                          const curJob = cf.jobBuildingId ? st.buildings.find((x) => x.id === cf.jobBuildingId) : null;
                          const tag = curJob
                            ? `調任自 ${window.GAME_CONFIG.BUILDINGS[curJob.type].name}#${curJob.id}`
                            : '✨空閒';
                          return `<option value="${cf.id}">${cf.name}（${stg.label}・${tag}）</option>`;
                        })
                        .join('')
                    : '<option value="">沒有可指派的狐狸</option>'
                }
              </select>
              <button type="button" id="ins-worker-add" class="resident-add-btn" ${isFull || workCandidates.length === 0 ? 'disabled' : ''}>
                ${isFull ? '已額滿' : '＋ 指派'}
              </button>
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
      if (minusBtn) minusBtn.onclick = () => dispatchAction({ kind: 'unassignWorker', buildingId: b.id }, () => window.FoxSim.unassignWorker(b.id));
      if (plusBtn) plusBtn.onclick = () => dispatchAction({ kind: 'assignWorker', buildingId: b.id }, () => window.FoxSim.assignWorker(b.id));
      if (upBtn) upBtn.onclick = () => dispatchAction({ kind: 'upgradeBuilding', buildingId: b.id }, () => window.FoxSim.upgradeBuilding(b.id));
      if (delBtn) delBtn.onclick = () => dispatchAction({ kind: 'startDemolishBuilding', buildingId: b.id }, () => window.FoxSim.startDemolishBuilding(b.id));
      if (cancelDelBtn) cancelDelBtn.onclick = () => dispatchAction({ kind: 'cancelDemolishBuilding', buildingId: b.id }, () => window.FoxSim.cancelDemolishBuilding(b.id));
      if (farmSel) farmSel.onchange = (e) => dispatchAction({ kind: 'setFarmCrop', buildingId: b.id, cropId: e.target.value }, () => window.FoxSim.setFarmCrop(b.id, e.target.value));
      if (orchardSel) orchardSel.onchange = (e) => dispatchAction({ kind: 'setOrchardCrop', buildingId: b.id, cropId: e.target.value }, () => window.FoxSim.setOrchardCrop(b.id, e.target.value));
      if (rezoneBtn) rezoneBtn.onclick = () => startRezoneMode(b.id);

      document.querySelectorAll('.zone-rad-btn').forEach((btn) => {
        btn.onclick = () => {
          const rad = Number(btn.dataset.rad);
          dispatchAction({ kind: 'setGatherZone', buildingId: b.id, radius: rad }, () => window.FoxSim.setGatherZone(b.id, undefined, undefined, rad));
        };
      });

      const addWorkerBtn = $('ins-worker-add');
      const addWorkerSel = $('ins-worker-select');
      if (addWorkerBtn && addWorkerSel) {
        addWorkerBtn.onclick = () => {
          const fid = Number(addWorkerSel.value);
          if (fid) {
            dispatchAction(
              { kind: 'assignSpecificWorker', buildingId: b.id, foxId: fid },
              () => window.FoxSim.assignSpecificWorker(b.id, fid)
            );
          }
        };
      }
      document.querySelectorAll('.worker-remove-btn').forEach((btn) => {
        btn.onclick = () => {
          const fid = Number(btn.dataset.foxId);
          dispatchAction(
            { kind: 'unassignSpecificWorker', buildingId: b.id, foxId: fid },
            () => window.FoxSim.unassignSpecificWorker(b.id, fid)
          );
        };
      });

      const addResBtn = $('ins-resident-add');
      const addResSel = $('ins-resident-select');
      if (addResBtn && addResSel) {
        addResBtn.onclick = () => {
          const fid = Number(addResSel.value);
          if (fid) dispatchAction({ kind: 'assignResident', buildingId: b.id, foxId: fid }, () => window.FoxSim.assignResident(b.id, fid));
        };
      }
      document.querySelectorAll('.resident-remove-btn').forEach((btn) => {
        btn.onclick = () => {
          const fid = Number(btn.dataset.foxId);
          dispatchAction({ kind: 'removeResident', buildingId: b.id, foxId: fid }, () => window.FoxSim.removeResident(b.id, fid));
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
      const homeB = st.buildings.find((b) => b.id === f.homeBuildingId && b.status === 'active');
      const homeName = homeB ? `${window.GAME_CONFIG.BUILDINGS[homeB.type].name} #${homeB.id}` : '⛺ 露宿外面';
      const pTag = window.FoxSim.isTwoPlayer() ? `[P${f.owner || 1}] ` : '';
      const shelterTxt = f.hasShelter
        ? `<span class="status-tag shelter">🏠 ${homeName}</span>`
        : '<span class="status-tag outdoor">⛺ 露宿外面</span>';
      const sickTxt = f.isSick
        ? '<span class="status-tag sick">🤒 生病中</span>'
        : '<span class="status-tag shelter">💚 健康</span>';
      const houses = st.buildings.filter((b) => {
        const d = window.GAME_CONFIG.BUILDINGS[b.type];
        return d && d.isHouse && b.status === 'active' && (!window.FoxSim.isTwoPlayerVersus() || b.owner === f.owner);
      });
      const workplaces = st.buildings.filter((b) => {
        if (window.FoxSim.getMaxWorkersFor(b) <= 0) return false;
        if (window.FoxSim.isTwoPlayer() && b.owner !== f.owner) return false;
        return true;
      });
      const facBonus = window.FoxSim.getFacilityHappinessBonus(f.owner || 1).total;
      const baseHap = typeof f.baseHappiness === 'number' ? Math.round(f.baseHappiness) : Math.round(f.happiness);
      const followSlot = isLocalSplitScreen() ? (inspectedEntity.slot === 1 ? 1 : (f.owner === 2 ? 1 : 0)) : 0;
      const isFollowingNow = !!(window.Scene3D && window.Scene3D.getFollowFox && window.Scene3D.getFollowFox(followSlot) === f.id);
      $('inspector-title').textContent = `${pTag}🦊 ${f.name}（${f.gender === 'M' ? '♂ 公' : '♀ 母'}）`;
      $('inspector-body').innerHTML = `
        <button id="btn-ins-toggle-follow" class="follow-btn-inline ${isFollowingNow ? 'active' : ''}" type="button">
          ${isFollowingNow ? '📍 停止鏡頭跟隨' : '📍 鏡頭跟隨這隻狐狸'}
        </button>
        <div style="margin-bottom:8px">${shelterTxt}${sickTxt}</div>
        <div class="info-row"><span>成長時期</span><strong>${stg.label}（${f.age} 天大）</strong></div>
        <div class="info-row"><span>居住安排</span><strong>${homeName}</strong></div>
        <div class="info-row"><span>工作能力</span><strong>${Math.round(stg.workRate * 100)}%</strong></div>
        <div class="info-row"><span>目前工作</span><strong>${jobName}</strong></div>
        <div class="info-row"><span>飽食度</span><strong>${Math.round(f.hunger)}%</strong></div>
        <div class="info-row"><span>健康度</span><strong>${Math.round(f.health)}%</strong></div>
        <div class="info-row"><span>幸福值</span><strong>${Math.round(f.happiness)}%（基礎 ${baseHap}% + 設施 +${facBonus}%）</strong></div>
        <div class="info-row"><span>體力</span><strong>${Math.round(f.energy)}%</strong></div>
        ${
          stg.workRate > 0 && workplaces.length
            ? `<div class="resident-box" style="margin-top:8px">
                <div class="resident-title">💼 指定工作崗位</div>
                <select id="ins-fox-job-select" class="crop-select" style="margin:4px 0 0">
                  <option value="0" ${f.jobBuildingId == null ? 'selected' : ''}>🌿 待命（不指派工作）</option>
                  ${workplaces
                    .map((wb) => {
                      const wd = window.GAME_CONFIG.BUILDINGS[wb.type];
                      const wCnt = window.FoxSim.getWorkersOf(wb.id).length;
                      const wCap = window.FoxSim.getMaxWorkersFor(wb);
                      const full = wCnt >= wCap && f.jobBuildingId !== wb.id;
                      const stTag = wb.status === 'building' ? '施工' : wb.status === 'demolishing' ? '拆除' : '';
                      return `<option value="${wb.id}" ${f.jobBuildingId === wb.id ? 'selected' : ''} ${full ? 'disabled' : ''}>${wd.icon} ${wd.name} #${wb.id}${stTag ? `(${stTag})` : ''}（${wCnt}/${wCap}${full ? ' 已滿' : ''}）</option>`;
                    })
                    .join('')}
                </select>
              </div>`
            : ''
        }
        ${
          houses.length
            ? `<div class="resident-box" style="margin-top:8px">
                <div class="resident-title">🏠 指定入住房子</div>
                <select id="ins-fox-home-select" class="crop-select" style="margin:4px 0 0">
                  <option value="0" ${f.homeBuildingId == null ? 'selected' : ''}>⛺ 移出房子（露宿外面）</option>
                  ${houses
                    .map((hb) => {
                      const hd = window.GAME_CONFIG.BUILDINGS[hb.type];
                      const rCnt = window.FoxSim.getResidentsOf(hb.id).length;
                      const hCap = window.FoxSim.getHouseCapacity(hb);
                      const full = rCnt >= hCap && f.homeBuildingId !== hb.id;
                      return `<option value="${hb.id}" ${f.homeBuildingId === hb.id ? 'selected' : ''} ${full ? 'disabled' : ''}>${hd.icon} ${hd.name} #${hb.id}（${rCnt}/${hCap}${full ? ' 已滿' : ''}）</option>`;
                    })
                    .join('')}
                </select>
              </div>`
            : ''
        }
      `;
      const toggleFollowBtn = $('btn-ins-toggle-follow');
      if (toggleFollowBtn) {
        toggleFollowBtn.onclick = () => {
          if (!window.Scene3D || !window.Scene3D.setFollowFox) return;
          const cur = window.Scene3D.getFollowFox(followSlot);
          if (cur === f.id) {
            window.Scene3D.clearFollowFox(followSlot);
          } else {
            window.Scene3D.setFollowFox(f.id, followSlot);
            if (window.FoxAudio) window.FoxAudio.playSfx('fox');
          }
          updateFollowPillUI();
        };
      }
      const foxJobSel = $('ins-fox-job-select');
      if (foxJobSel) {
        foxJobSel.onchange = (e) => {
          const targetId = Number(e.target.value);
          if (targetId === 0) {
            if (f.jobBuildingId != null) {
              dispatchAction(
                { kind: 'unassignSpecificWorker', buildingId: f.jobBuildingId, foxId: f.id },
                () => window.FoxSim.unassignSpecificWorker(f.jobBuildingId, f.id)
              );
            }
          } else {
            dispatchAction(
              { kind: 'assignSpecificWorker', buildingId: targetId, foxId: f.id },
              () => window.FoxSim.assignSpecificWorker(targetId, f.id)
            );
          }
        };
      }
      const foxHomeSel = $('ins-fox-home-select');
      if (foxHomeSel) {
        foxHomeSel.onchange = (e) => {
          const targetId = Number(e.target.value);
          if (targetId === 0) {
            if (f.homeBuildingId != null) {
              dispatchAction(
                { kind: 'removeResident', buildingId: f.homeBuildingId, foxId: f.id },
                () => window.FoxSim.removeResident(f.homeBuildingId, f.id)
              );
            }
          } else {
            dispatchAction(
              { kind: 'assignResident', buildingId: targetId, foxId: f.id },
              () => window.FoxSim.assignResident(targetId, f.id)
            );
          }
        };
      }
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

    const shapeEl = $('hud-shape');
    if (shapeEl) {
      shapeEl.textContent = st.shapeLabel || '🏝️ 經典圓島';
    }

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

    const rBucket = window.FoxSim.getDisplayResources ? window.FoxSim.getDisplayResources(st.activePlayer) : window.FoxSim.getResBucket(st.activePlayer);
    $('res-food').textContent = rBucket.food;
    $('res-flour').textContent = rBucket.flour || 0;
    $('res-wood').textContent = rBucket.wood;
    $('res-stone').textContent = rBucket.stone;
    $('res-iron').textContent = rBucket.iron;
    $('res-copper').textContent = rBucket.copper;
    $('res-clay').textContent = rBucket.clay;

    const stored = window.FoxSim.getTotalStored(st.activePlayer);
    const cap = window.FoxSim.getStorageCapacity(st.activePlayer);
    const initLeft = window.FoxSim.getInitialSupplyTotal ? window.FoxSim.getInitialSupplyTotal(st.activePlayer) : 0;
    const storEl = $('res-storage');
    if (cap <= 0) {
      storEl.textContent = initLeft > 0 ? `0/0 (初始${initLeft})` : '0/0 (需倉庫)';
      storEl.classList.add('storage-full');
      if (storEl.parentElement) {
        storEl.parentElement.title = `尚未建造物資倉庫！初始物資放置區尚餘 ${initLeft}（僅供領取，用完無法再放），請先建造「物資倉庫」才能採集與儲存新物資。`;
      }
    } else {
      storEl.textContent = `${stored}/${cap}`;
      storEl.classList.toggle('storage-full', stored >= cap);
      if (storEl.parentElement) {
        storEl.parentElement.title = `倉庫已存 ${stored}/${cap}${initLeft > 0 ? `（初始放置區尚餘 ${initLeft}）` : ''}；倉庫滿後狐狸將停止採集。`;
      }
    }

    const teamPop = window.FoxSim.isTwoPlayerVersus()
      ? st.foxes.filter((f) => f.owner === st.activePlayer).length
      : st.foxes.length;
    $('hud-pop').textContent = teamPop;
    $('hud-happy').textContent = `${window.FoxSim.getAverageHappiness(window.FoxSim.isTwoPlayerVersus() ? st.activePlayer : null)}%`;

    // 同機雙人分割畫面頂部精簡下拉列同步
    if (isLocalSplitScreen()) {
      const sDay = $('split-day-badge');
      if (sDay) sDay.textContent = `${season.name} 第 ${st.day} 天${st.speed === 0 ? ' ⏸' : ` x${st.speed}`}`;
      const isVs = window.FoxSim.isTwoPlayerVersus();
      const p1ScoreEl = $('split-p1-score');
      const p2ScoreEl = $('split-p2-score');
      if (p1ScoreEl) p1ScoreEl.textContent = isVs ? `${window.FoxSim.getPlayerScore(1)}分` : '';
      if (p2ScoreEl) p2ScoreEl.textContent = isVs ? `${window.FoxSim.getPlayerScore(2)}分` : '';
      const r1 = window.FoxSim.getDisplayResources(1);
      const r2 = window.FoxSim.getDisplayResources(2);
      const pop1 = st.foxes.filter((f) => f.owner === 1).length;
      const pop2 = st.foxes.filter((f) => f.owner === 2).length;
      const hap1 = window.FoxSim.getAverageHappiness(isVs ? 1 : null);
      const hap2 = window.FoxSim.getAverageHappiness(isVs ? 2 : null);
      const res1El = $('split-p1-res');
      const res2El = $('split-p2-res');
      if (res1El) res1El.textContent = `🍎${r1.food} 🪵${r1.wood} 🪨${r1.stone} 🦊${pop1} 😊${hap1}%`;
      if (res2El) res2El.textContent = `🍎${r2.food} 🪵${r2.wood} 🪨${r2.stone} 🦊${pop2} 😊${hap2}%`;
    }
  }

  function bindHudControls() {
    $('btn-cancel-build').addEventListener('click', cancelBuildMode);
    $('btn-close-inspector').addEventListener('click', closeInspector);

    const stopFollowBtn = $('btn-stop-follow');
    if (stopFollowBtn) {
      stopFollowBtn.addEventListener('click', () => {
        if (window.Scene3D && window.Scene3D.clearFollowFox) {
          window.Scene3D.clearFollowFox(0);
          window.Scene3D.clearFollowFox(1);
        }
        updateFollowPillUI();
        if (window.FoxAudio) window.FoxAudio.playSfx('click');
      });
    }

    // 同機雙人分割畫面下拉選單綁定（P1 建造/操作、P2 建造/操作、中央系統選單）
    const bindSplitPlayer = (pNum) => {
      const bSel = $(pNum === 1 ? 'split-build-p1' : 'split-build-p2');
      const aSel = $(pNum === 1 ? 'split-action-p1' : 'split-action-p2');
      if (bSel) {
        bSel.addEventListener('change', () => {
          if (window.FoxAudio) window.FoxAudio.playSfx('dropdown');
          setSplitBuildForPlayer(pNum, bSel.value || null);
          bSel.blur();
        });
      }
      if (aSel) {
        aSel.addEventListener('change', () => {
          const val = aSel.value;
          aSel.value = '';
          aSel.blur();
          if (!val) return;
          if (window.FoxAudio) window.FoxAudio.playSfx('dropdown');
          if (val === 'foxes') {
            openFoxModal();
          } else if (val === 'home') {
            window.Scene3D.resetCamera(pNum - 1);
          } else if (val === 'rotate') {
            rotateActiveBuild(pNum);
          } else if (val === 'place_center') {
            placeSplitAtCenter(pNum);
          } else if (val === 'cancel') {
            setSplitBuildForPlayer(pNum, null);
          }
        });
      }
    };
    bindSplitPlayer(1);
    bindSplitPlayer(2);

    const splitSysSel = $('split-sys-select');
    if (splitSysSel) {
      splitSysSel.addEventListener('change', () => {
        const val = splitSysSel.value;
        splitSysSel.value = '';
        splitSysSel.blur();
        if (!val) return;
        if (window.FoxAudio) window.FoxAudio.playSfx('dropdown');
        if (val.startsWith('speed:')) {
          const sp = Number(val.split(':')[1]);
          if (sp > 0) lastNonZeroSpeed = sp;
          syncSpeedButtons(sp);
          window.FoxSim.setSpeed(sp);
          updateHud();
        } else if (val === 'ach') {
          openAchModal();
        } else if (val === 'settings') {
          openSettingsModal();
        } else if (val === 'keys') {
          showToast('⌨️ 左半 P1：WASD 移／Q E 轉／Z X 縮／R 轉向／F 放｜右半 P2：IJKL 或方向鍵移／U O 轉／N M 縮／P 轉向／Enter 放');
        } else if (val === 'save') {
          window.FoxSim.saveGame();
          if (window.FoxAudio) window.FoxAudio.playSfx('save');
          $('btn-continue-save').classList.remove('hidden');
        } else if (val === 'menu') {
          window.FoxSim.saveGame();
          $('btn-continue-save').classList.remove('hidden');
          window.FoxSim.setSpeed(0);
          returnToStartMenu();
        }
      });
    }

    const confirmBuildBtn = $('btn-confirm-build');
    if (confirmBuildBtn) {
      confirmBuildBtn.addEventListener('click', () => {
        if (pendingTouchTile) commitPlaceBuildingOnTile(pendingTouchTile);
      });
    }

    const mobileBuildBtn = $('btn-mobile-build-toggle');
    if (mobileBuildBtn) {
      mobileBuildBtn.addEventListener('click', () => {
        const dock = $('bottom-dock');
        const isOpen = dock && dock.classList.contains('mobile-open');
        setMobileDockOpen(!isOpen);
      });
    }

    const closeMobileDockBtn = $('btn-close-mobile-dock');
    if (closeMobileDockBtn) {
      closeMobileDockBtn.addEventListener('click', () => setMobileDockOpen(false));
    }

    const mobileCamBtn = $('btn-mobile-cam-toggle');
    if (mobileCamBtn) {
      mobileCamBtn.addEventListener('click', () => {
        const camCtrl = document.querySelector('.camera-controls');
        if (!camCtrl) return;
        const next = !camCtrl.classList.contains('mobile-open');
        camCtrl.classList.toggle('mobile-open', next);
        mobileCamBtn.classList.toggle('active', next);
        mobileCamBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
      });
    }

    const rotateBtn = $('btn-rotate-build');
    if (rotateBtn) {
      rotateBtn.addEventListener('click', rotateActiveBuild);
    }

    // 底部設施工具列支援滑鼠滾輪左右捲動（並阻止事件傳到 3D 畫面縮放）
    const bottomDock = document.querySelector('.bottom-dock');
    const dockScroll = $('build-dock');
    if (bottomDock && dockScroll) {
      bottomDock.addEventListener(
        'wheel',
        (e) => {
          const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          if (delta !== 0) {
            e.preventDefault();
            e.stopPropagation();
            dockScroll.scrollLeft += delta;
          }
        },
        { passive: false }
      );
    }

    const batchToggleBtn = $('btn-toggle-batch');
    if (batchToggleBtn) {
      batchToggleBtn.addEventListener('click', () => {
        batchDrawEnabled = !batchDrawEnabled;
        batchToggleBtn.classList.toggle('active', batchDrawEnabled);
        window.Scene3D.setBatchDrawMode(batchDrawEnabled);
        showToast(batchDrawEnabled ? '📐 畫大格模式已開啟：直接左鍵拖曳即可批次框選！' : '📐 畫大格模式已切回長按觸發（長按 0.22 秒拖曳）');
      });
    }

    $('btn-p1').addEventListener('click', () => {
      if (window.FoxNet && window.FoxNet.isOnline()) {
        showToast(`🌐 線上聯機模式固定由你操作 P${window.FoxNet.getLocalPlayer()} 隊！`);
        return;
      }
      window.FoxSim.setActivePlayer(1);
    });
    $('btn-p2').addEventListener('click', () => {
      if (window.FoxNet && window.FoxNet.isOnline()) {
        showToast(`🌐 線上聯機模式固定由你操作 P${window.FoxNet.getLocalPlayer()} 隊！`);
        return;
      }
      window.FoxSim.setActivePlayer(2);
    });

    const copyRoomBtn = $('btn-copy-room');
    if (copyRoomBtn) {
      copyRoomBtn.addEventListener('click', async () => {
        const code = window.FoxNet && window.FoxNet.getRoomCode();
        if (!code) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(code);
          }
          showToast(`📋 已複製房間碼「${code}」，快傳給朋友加入！`);
        } catch (e) {
          showToast(`🏠 房間碼：${code}`);
        }
      });
    }

    const toggleChatBtn = $('btn-toggle-chat');
    if (toggleChatBtn) {
      toggleChatBtn.addEventListener('click', () => {
        $('net-chat-bar').classList.toggle('hidden');
      });
    }

    document.querySelectorAll('.net-quick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.FoxNet && window.FoxNet.isConnected()) {
          window.FoxNet.sendChat(btn.dataset.msg || btn.textContent);
        } else {
          showToast('🟡 等待對方加入房間後才能傳訊息！');
        }
      });
    });

    const sendChatBtn = $('btn-send-chat');
    const chatInput = $('net-chat-input');
    if (sendChatBtn && chatInput) {
      const doSendChat = () => {
        const text = chatInput.value.trim();
        if (!text) return;
        if (window.FoxNet && window.FoxNet.isConnected()) {
          window.FoxNet.sendChat(text);
          chatInput.value = '';
        } else {
          showToast('🟡 等待對方加入房間後才能傳訊息！');
        }
      };
      sendChatBtn.addEventListener('click', doSendChat);
      chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doSendChat();
      });
    }

    document.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sp = Number(btn.dataset.speed);
        syncSpeedButtons(sp);
        if (window.FoxAudio) window.FoxAudio.playSfx('click');
        dispatchAction({ kind: 'setSpeed', speed: sp }, () => window.FoxSim.setSpeed(sp));
      });
    });

    $('btn-save').addEventListener('click', () => {
      if (window.FoxNet && window.FoxNet.isGuest()) {
        showToast('💾 線上聯機由房主（P1）負責存檔！');
        return;
      }
      window.FoxSim.saveGame();
      if (window.FoxAudio) window.FoxAudio.playSfx('save');
      $('btn-continue-save').classList.remove('hidden');
    });

    $('btn-menu').addEventListener('click', () => {
      if (window.FoxAudio) window.FoxAudio.playSfx('click');
      if (window.FoxNet && window.FoxNet.isOnline()) {
        window.FoxNet.leaveRoom(false);
        syncNetHudBar();
      } else {
        window.FoxSim.saveGame();
        $('btn-continue-save').classList.remove('hidden');
      }
      window.FoxSim.setSpeed(0);
      returnToStartMenu();
    });

    $('btn-open-foxes').addEventListener('click', openFoxModal);
    $('btn-open-ach').addEventListener('click', openAchModal);
    const openSettingsBtn = $('btn-open-settings');
    if (openSettingsBtn) openSettingsBtn.addEventListener('click', openSettingsModal);

    const achFilterRow = $('ach-filter-row');
    if (achFilterRow) {
      achFilterRow.querySelectorAll('.ach-filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          achFilterRow.querySelectorAll('.ach-filter-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          activeAchTier = btn.dataset.tier || 'all';
          renderAchList();
        });
      });
    }

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.closeModal).classList.add('hidden'));
    });

    // 點擊彈窗外部深色背景也可關閉（結局彈窗除外）
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      if (backdrop.id === 'end-modal') return;
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    $('btn-end-continue').addEventListener('click', () => {
      $('end-modal').classList.add('hidden');
      window.FoxSim.continueAsEndless();
    });

    $('btn-end-restart').addEventListener('click', () => {
      window.FoxSim.setSpeed(0);
      returnToStartMenu();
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
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        const openModal = document.querySelector('.modal-backdrop:not(.hidden):not(#end-modal)');
        if (openModal) {
          openModal.classList.add('hidden');
          return;
        }
        if (activeBuildType || rezoneBuildingId) {
          cancelBuildMode();
          return;
        }
        if (!$('inspector-panel').classList.contains('hidden')) {
          closeInspector();
          return;
        }
        return;
      }
      // Space 空白鍵快速暫停／恢復遊戲
      if (e.code === 'Space' && window.FoxSim.getState() && $('start-screen').classList.contains('hidden')) {
        e.preventDefault();
        const stCur = window.FoxSim.getState();
        const nextSp = stCur.speed === 0 ? (lastNonZeroSpeed || 1) : 0;
        if (stCur.speed > 0) lastNonZeroSpeed = stCur.speed;
        syncSpeedButtons(nextSp);
        if (window.FoxAudio) window.FoxAudio.playSfx('click');
        dispatchAction({ kind: 'setSpeed', speed: nextSp }, () => window.FoxSim.setSpeed(nextSp));
        return;
      }
      // 數字鍵 1~5 快速切換 x1 / x2 / x4 / x8 / x16 倍速
      const speedKeyMap = { Digit1: 1, Digit2: 2, Digit3: 4, Digit4: 8, Digit5: 16 };
      if (speedKeyMap[e.code] && window.FoxSim.getState() && $('start-screen').classList.contains('hidden')) {
        const nextSp = speedKeyMap[e.code];
        lastNonZeroSpeed = nextSp;
        syncSpeedButtons(nextSp);
        if (window.FoxAudio) window.FoxAudio.playSfx('click');
        dispatchAction({ kind: 'setSpeed', speed: nextSp }, () => window.FoxSim.setSpeed(nextSp));
        return;
      }
      if (isLocalSplitScreen() && window.FoxSim.getState() && $('start-screen').classList.contains('hidden')) {
        if (e.code === 'KeyR' && splitBuildType[1]) {
          e.preventDefault();
          rotateActiveBuild(1);
          return;
        }
        if (e.code === 'KeyF' && splitBuildType[1]) {
          e.preventDefault();
          placeSplitAtCenter(1);
          return;
        }
        if (e.code === 'KeyP' && splitBuildType[2]) {
          e.preventDefault();
          rotateActiveBuild(2);
          return;
        }
        if (e.code === 'Enter' && splitBuildType[2]) {
          e.preventDefault();
          placeSplitAtCenter(2);
          return;
        }
      }
      if ((e.key === 'r' || e.key === 'R') && activeBuildType) {
        e.preventDefault();
        rotateActiveBuild();
        return;
      }
      if (e.key === 'Tab' && window.FoxSim.isTwoPlayer()) {
        e.preventDefault();
        if (window.FoxNet && window.FoxNet.isOnline()) {
          showToast(`🌐 線上聯機模式固定操作 P${window.FoxNet.getLocalPlayer()} 隊！`);
          return;
        }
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
          <div class="fox-card clickable" data-fox-id="${f.id}" title="點擊定位這隻狐狸">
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
    body.querySelectorAll('.fox-card[data-fox-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const fid = Number(card.dataset.foxId);
        const targetFox = st.foxes.find((x) => x.id === fid);
        if (!targetFox) return;
        $('fox-modal').classList.add('hidden');
        const slot = isLocalSplitScreen() && targetFox.owner === 2 ? 1 : 0;
        if (window.Scene3D && window.Scene3D.focusOn) {
          window.Scene3D.focusOn(targetFox.x, targetFox.z, slot);
        }
        handleEntityClick({ kind: 'fox', foxId: fid }, slot);
      });
    });
    $('fox-modal').classList.remove('hidden');
  }

  function renderAchList() {
    const st = window.FoxSim.getState();
    if (!st) return;
    const all = window.GAME_CONFIG.ACHIEVEMENTS;
    const tiers = window.GAME_CONFIG.ACHIEVEMENT_TIERS || {};
    const countByTier = (t) => {
      const list = all.filter((a) => a.tier === t);
      const done = list.filter((a) => st.achievements.includes(a.id)).length;
      return `${done}/${list.length}`;
    };
    const totalDone = all.filter((a) => st.achievements.includes(a.id)).length;
    const sumEl = $('ach-summary');
    if (sumEl) {
      sumEl.innerHTML = `總進度 <strong>${totalDone}/${all.length}</strong>｜<span class="tier-pill bronze">🥉 銅 ${countByTier('bronze')}</span> <span class="tier-pill iron">⛓️ 鐵 ${countByTier('iron')}</span> <span class="tier-pill gold">🥇 金 ${countByTier('gold')}</span> <span class="tier-pill fun">🤪 奇葩 ${countByTier('fun')}</span>`;
    }

    const filtered = activeAchTier === 'all' ? all : all.filter((a) => a.tier === activeAchTier);
    $('ach-list-body').innerHTML = filtered
      .map((a) => {
        const ok = st.achievements.includes(a.id);
        const tMeta = tiers[a.tier] || { badge: '🏆' };
        return `
          <div class="ach-item tier-${a.tier || 'bronze'} ${ok ? 'unlocked' : ''}">
            <div class="ach-icon">${ok ? a.icon : '🔒'}</div>
            <div style="flex:1">
              <div class="ach-head-row">
                <strong>${a.name}</strong>
                <span class="ach-tier-tag ${a.tier || 'bronze'}">${tMeta.badge}</span>
              </div>
              <div style="font-size:12px;color:#6e5745">${a.desc}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function openAchModal() {
    const st = window.FoxSim.getState();
    if (!st) return;
    renderAchList();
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

  // ==================== 遊戲設定與動態 HUD 防重疊 ====================
  const SETTINGS_STORAGE_KEY = 'foxylinders_settings_v1';
  const DEFAULT_SETTINGS = {
    muted: false,
    masterVol: 70,
    bgmVol: 35,
    sfxVol: 65,
    showLogs: true,
    logCount: 5,
    logAutoFade: true,
    showCamControls: true,
    powerSaver: false
  };
  let userSettings = { ...DEFAULT_SETTINGS };
  let lastNonZeroSpeed = 1;

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        userSettings = { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch (e) {}
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(userSettings));
    } catch (e) {}
  }

  function applySettings() {
    if (window.FoxAudio) {
      window.FoxAudio.configure({
        muted: !!userSettings.muted,
        master: (Number(userSettings.masterVol) || 0) / 100,
        bgm: (Number(userSettings.bgmVol) || 0) / 100,
        sfx: (Number(userSettings.sfxVol) || 0) / 100
      });
    }
    const logEl = $('event-log');
    if (logEl) {
      logEl.classList.toggle('hidden', !userSettings.showLogs);
      const maxLogs = Math.max(1, Number(userSettings.logCount) || 5);
      while (logEl.children.length > maxLogs) logEl.removeChild(logEl.firstChild);
    }
    const camEl = document.querySelector('.camera-controls');
    if (camEl) {
      camEl.classList.toggle('hidden', !userSettings.showCamControls);
    }
    if (window.Scene3D && window.Scene3D.setPowerSaver) {
      window.Scene3D.setPowerSaver(!!userSettings.powerSaver);
    }
    syncSettingsUI();
  }

  function syncSettingsUI() {
    const setVal = (id, val) => { const el = $(id); if (el) el.value = val; };
    const setChk = (id, val) => { const el = $(id); if (el) el.checked = !!val; };
    const setTxt = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
    setChk('set-muted', userSettings.muted);
    setVal('set-master-vol', userSettings.masterVol);
    setVal('set-bgm-vol', userSettings.bgmVol);
    setVal('set-sfx-vol', userSettings.sfxVol);
    setTxt('val-master-vol', `${userSettings.masterVol}%`);
    setTxt('val-bgm-vol', `${userSettings.bgmVol}%`);
    setTxt('val-sfx-vol', `${userSettings.sfxVol}%`);
    setChk('set-show-logs', userSettings.showLogs);
    setVal('set-log-count', String(userSettings.logCount));
    setChk('set-log-autofade', userSettings.logAutoFade);
    setChk('set-show-cam', userSettings.showCamControls);
    setChk('set-power-saver', userSettings.powerSaver);
  }

  function openSettingsModal() {
    if (window.FoxAudio) window.FoxAudio.playSfx('click');
    syncSettingsUI();
    const infoBox = $('settings-game-info');
    if (infoBox) {
      const st = window.FoxSim.getState();
      const isl = window.FoxSim.getIsland();
      if (st && isl) {
        const season = window.GAME_CONFIG.SEASONS[st.seasonIdx];
        infoBox.innerHTML = `
          <div><strong>Fox Lander</strong> · 版本 <strong>v2.0.0</strong>｜地圖：<strong>${isl.shapeLabel || '🏝️ 經典圓島'}</strong>（${isl.gridSize}×${isl.gridSize}）</div>
          <div>進度：<strong>${season ? season.name : ''}・第 ${st.day} 天</strong>｜人口 <strong>${st.foxes.length}</strong> 隻｜建築 <strong>${st.buildings.length}</strong> 棟</div>
        `;
      } else {
        infoBox.innerHTML = '<div><strong>Fox Lander</strong> · 版本 <strong>v2.0.0</strong></div>';
      }
    }
    $('settings-modal').classList.remove('hidden');
  }

  function initSettings() {
    loadSettings();
    applySettings();

    const bindRange = (id, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        userSettings[key] = Number(el.value);
        saveSettings();
        applySettings();
      });
    };
    const bindChk = (id, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => {
        userSettings[key] = !!el.checked;
        saveSettings();
        applySettings();
        if (window.FoxAudio) window.FoxAudio.playSfx('click');
      });
    };

    bindChk('set-muted', 'muted');
    bindRange('set-master-vol', 'masterVol');
    bindRange('set-bgm-vol', 'bgmVol');
    bindRange('set-sfx-vol', 'sfxVol');
    bindChk('set-show-logs', 'showLogs');
    bindChk('set-log-autofade', 'logAutoFade');
    bindChk('set-show-cam', 'showCamControls');
    bindChk('set-power-saver', 'powerSaver');

    const logCountEl = $('set-log-count');
    if (logCountEl) {
      logCountEl.addEventListener('change', () => {
        userSettings.logCount = Number(logCountEl.value) || 5;
        saveSettings();
        applySettings();
      });
    }

    const testSfxBtn = $('btn-test-sfx');
    if (testSfxBtn) {
      testSfxBtn.addEventListener('click', () => {
        if (window.FoxAudio) {
          window.FoxAudio.unlock();
          window.FoxAudio.playSfx('complete');
        }
      });
    }

    const clearLogsBtn = $('btn-clear-logs');
    if (clearLogsBtn) {
      clearLogsBtn.addEventListener('click', () => {
        $('event-log').innerHTML = '';
        showToast('🧹 已清除畫面上的事件訊息');
      });
    }

    const resetBtn = $('btn-reset-settings');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        userSettings = { ...DEFAULT_SETTINGS };
        saveSettings();
        applySettings();
        if (window.FoxAudio) window.FoxAudio.playSfx('click');
        showToast('↺ 已恢復預設設定');
      });
    }
  }

  function updateHudLayout() {
    const topBar = document.querySelector('.top-bar');
    const bottomDock = $('bottom-dock');
    const root = document.documentElement;
    if (topBar) {
      const rect = topBar.getBoundingClientRect();
      if (rect.height > 0) {
        root.style.setProperty('--hud-top-offset', `${Math.ceil(rect.bottom + 10)}px`);
      }
    }
    if (bottomDock) {
      const rect = bottomDock.getBoundingClientRect();
      if (rect.height > 0) {
        root.style.setProperty('--hud-bottom-offset', `${Math.ceil(window.innerHeight - rect.top + 12)}px`);
      } else {
        root.style.setProperty('--hud-bottom-offset', '72px');
      }
    }
  }

  function initHudLayoutObserver() {
    window.addEventListener('resize', updateHudLayout, { passive: true });
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(updateHudLayout);
      const topBar = document.querySelector('.top-bar');
      const bottomDock = $('bottom-dock');
      if (topBar) ro.observe(topBar);
      if (bottomDock) ro.observe(bottomDock);
    }
    requestAnimationFrame(updateHudLayout);
  }

  function appendLog(msg, tone) {
    if (window.FoxAudio) {
      if (msg.indexOf('施工完成') !== -1) window.FoxAudio.playSfx('complete');
      else if (msg.indexOf('解鎖成就') !== -1) window.FoxAudio.playSfx('ach');
      else if (msg.indexOf('開始拆除') !== -1) window.FoxAudio.playSfx('demolish');
      else if (tone === 'bad' || tone === 'warn') window.FoxAudio.playSfx('warn');
    }
    if (!userSettings.showLogs) return;
    const wrap = $('event-log');
    if (!wrap) return;
    const div = document.createElement('div');
    div.className = `log-entry ${tone || ''}`;
    div.textContent = msg;
    wrap.appendChild(div);
    const maxLogs = Math.max(1, Number(userSettings.logCount) || 5);
    while (wrap.children.length > maxLogs) wrap.removeChild(wrap.firstChild);

    if (userSettings.logAutoFade) {
      setTimeout(() => {
        if (!div.parentNode) return;
        div.classList.add('fading');
        setTimeout(() => {
          if (div.parentNode) div.remove();
        }, 480);
      }, 12000);
    }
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
