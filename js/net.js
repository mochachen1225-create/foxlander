// 雙人線上聯機模組（WebRTC PeerJS 跨裝置 P2P ＋ 同機雙分頁 BroadcastChannel 備援，零架設伺服器）
window.FoxNet = (function () {
  const PEER_PREFIX = 'foxylinders-room-v1-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  let role = null; // 'host' | 'guest' | null
  let localPlayer = 1; // 1 = 房主橘狐隊, 2 = 訪客藍狐隊
  let roomCode = '';
  let connected = false;
  let transport = 'none'; // 'peerjs' | 'local' | 'none'

  let peer = null;
  let conn = null;
  let bc = null;
  let lastSnapSentAt = 0;

  let cbs = {
    onStatus: null,
    onPeerJoined: null,
    onPeerLeft: null,
    onSnapshot: null,
    onRemoteAction: null,
    onChat: null,
    onError: null
  };

  function init(callbacks) {
    cbs = { ...cbs, ...(callbacks || {}) };
  }

  function generateRoomCode() {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return code;
  }

  function normalizeCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
  }

  function emitStatus(text, tone) {
    if (cbs.onStatus) {
      cbs.onStatus({
        active: !!role,
        role,
        localPlayer,
        roomCode,
        connected,
        transport,
        text: text || '',
        tone: tone || 'info'
      });
    }
  }

  function handleIncoming(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello' && role === 'host') {
      connected = true;
      emitStatus(`🟢 P2 藍狐隊已加入房間（${transport === 'peerjs' ? '線上 P2P' : '同機雙分頁'}）`, 'good');
      sendRaw({ type: 'welcome', roomCode, hostPlayer: 1, guestPlayer: 2 });
      if (cbs.onPeerJoined) cbs.onPeerJoined({ transport });
      return;
    }
    if (msg.type === 'welcome' && role === 'guest') {
      connected = true;
      emitStatus(`🟢 已連線至房間 ${roomCode}（你是 P2 藍狐隊）`, 'good');
      if (cbs.onPeerJoined) cbs.onPeerJoined({ transport });
      return;
    }
    if (msg.type === 'snapshot' && role === 'guest') {
      if (cbs.onSnapshot) cbs.onSnapshot(msg.payload);
      return;
    }
    if (msg.type === 'action' && role === 'host') {
      if (cbs.onRemoteAction) {
        const result = cbs.onRemoteAction(msg.action, 2);
        if (result && result.error) {
          sendRaw({ type: 'action_error', message: result.error });
        }
      }
      return;
    }
    if (msg.type === 'action_error' && role === 'guest') {
      if (cbs.onError) cbs.onError(msg.message || '操作失敗');
      return;
    }
    if (msg.type === 'chat') {
      if (cbs.onChat) cbs.onChat(msg);
      return;
    }
    if (msg.type === 'bye') {
      connected = false;
      emitStatus('🔴 對方已離開房間', 'warn');
      if (cbs.onPeerLeft) cbs.onPeerLeft();
    }
  }

  function sendRaw(data) {
    if (transport === 'peerjs' && conn && conn.open) {
      try {
        conn.send(data);
        return true;
      } catch (e) {
        return false;
      }
    }
    if (transport === 'local' && bc) {
      try {
        bc.postMessage({ ...data, _senderRole: role });
        return true;
      } catch (e) {
        return false;
      }
    }
    return false;
  }

  function setupLocalChannel(code, isHost) {
    if (typeof BroadcastChannel === 'undefined') return;
    if (bc) {
      try { bc.close(); } catch (e) {}
    }
    bc = new BroadcastChannel(`foxylinders-bc-${code}`);
    bc.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg._senderRole === role) return;
      if (isHost && msg.type === 'hello') {
        transport = 'local';
      }
      handleIncoming(msg);
    };
  }

  function createRoom() {
    leaveRoom(true);
    role = 'host';
    localPlayer = 1;
    roomCode = generateRoomCode();
    connected = false;
    transport = 'local';

    // 同機雙分頁隨時待命（免外網也能開兩個分頁測試！）
    setupLocalChannel(roomCode, true);

    return new Promise((resolve) => {
      if (typeof window.Peer !== 'function') {
        emitStatus(`🟡 房間 ${roomCode} 已開啟（僅本機雙分頁模式，PeerJS 未載入）`, 'warn');
        resolve({ roomCode, transport: 'local' });
        return;
      }

      let settled = false;
      const done = (tr, msg, tone) => {
        if (settled) return;
        settled = true;
        emitStatus(msg, tone);
        resolve({ roomCode, transport: tr });
      };

      try {
        peer = new window.Peer(`${PEER_PREFIX}${roomCode}`, {
          debug: 0
        });

        const fallbackTimer = setTimeout(() => {
          done('local', `🟡 房間 ${roomCode} 已開啟（同機雙分頁可用；線上信令連線逾時）`, 'warn');
        }, 4500);

        peer.on('open', () => {
          clearTimeout(fallbackTimer);
          transport = 'peerjs';
          done('peerjs', `🟢 房間 ${roomCode} 已建立！等待 P2 輸入房間碼加入…`, 'good');
        });

        peer.on('connection', (incomingConn) => {
          if (conn && conn.open) {
            try { conn.close(); } catch (e) {}
          }
          conn = incomingConn;
          transport = 'peerjs';
          conn.on('open', () => {
            connected = true;
            emitStatus(`🟢 P2 藍狐隊已透過線上 P2P 加入！`, 'good');
            sendRaw({ type: 'welcome', roomCode, hostPlayer: 1, guestPlayer: 2 });
            if (cbs.onPeerJoined) cbs.onPeerJoined({ transport: 'peerjs' });
          });
          conn.on('data', (data) => handleIncoming(data));
          conn.on('close', () => {
            connected = false;
            emitStatus('🔴 P2 已斷線，等待重新連線…', 'warn');
            if (cbs.onPeerLeft) cbs.onPeerLeft();
          });
        });

        peer.on('error', (err) => {
          clearTimeout(fallbackTimer);
          const reason = err && err.type ? err.type : 'network';
          done('local', `🟡 房間 ${roomCode} 已開啟（線上信令異常：${reason}，仍可用同機雙分頁連線）`, 'warn');
        });
      } catch (e) {
        done('local', `🟡 房間 ${roomCode} 已開啟（本機雙分頁模式）`, 'warn');
      }
    });
  }

  function joinRoom(rawCode) {
    const code = normalizeCode(rawCode);
    if (code.length < 4) {
      return Promise.reject(new Error('請輸入 6 碼房間碼'));
    }
    leaveRoom(true);
    role = 'guest';
    localPlayer = 2;
    roomCode = code;
    connected = false;
    transport = 'none';

    emitStatus(`⏳ 正在連線至房間 ${code}…`, 'info');

    return new Promise((resolve, reject) => {
      let resolved = false;
      const succeed = (tr) => {
        if (resolved) return;
        resolved = true;
        transport = tr;
        connected = true;
        resolve({ roomCode: code, transport: tr });
      };
      const fail = (errMsg) => {
        if (resolved) return;
        resolved = true;
        leaveRoom(true);
        emitStatus(`🔴 ${errMsg}`, 'warn');
        reject(new Error(errMsg));
      };

      // 1) 先嘗試同機 BroadcastChannel（350ms 內有回應即秒連）
      let localMatched = false;
      if (typeof BroadcastChannel !== 'undefined') {
        setupLocalChannel(code, false);
        const origOnMsg = bc.onmessage;
        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (msg && msg.type === 'welcome' && !localMatched) {
            localMatched = true;
            transport = 'local';
            succeed('local');
          }
          origOnMsg(ev);
        };
        bc.postMessage({ type: 'hello', _senderRole: 'guest' });
      }

      // 2) 若 350ms 內沒有本機分頁回應，改走 PeerJS 跨裝置 P2P 連線
      setTimeout(() => {
        if (localMatched || resolved) return;
        if (typeof window.Peer !== 'function') {
          fail('找不到該房間（未載入線上聯機函式庫，請確認網路連線或在同一瀏覽器開房）');
          return;
        }
        try {
          peer = new window.Peer(undefined, { debug: 0 });
          const timeoutId = setTimeout(() => {
            fail(`連線房間 ${code} 逾時，請確認房主已開房且房間碼正確`);
          }, 8000);

          peer.on('open', () => {
            conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
            conn.on('open', () => {
              clearTimeout(timeoutId);
              transport = 'peerjs';
              sendRaw({ type: 'hello' });
              succeed('peerjs');
            });
            conn.on('data', (data) => handleIncoming(data));
            conn.on('close', () => {
              connected = false;
              emitStatus('🔴 與房主的連線已中斷', 'warn');
              if (cbs.onPeerLeft) cbs.onPeerLeft();
            });
            conn.on('error', () => {
              clearTimeout(timeoutId);
              fail('無法連接房主，請確認房間碼是否正確');
            });
          });

          peer.on('error', (err) => {
            clearTimeout(timeoutId);
            const t = err && err.type ? err.type : '連線失敗';
            fail(`線上聯機失敗（${t}），請確認房間碼與網路狀態`);
          });
        } catch (e) {
          fail('建立線上聯機失敗，請重試');
        }
      }, 350);
    });
  }

  function sendSnapshot(payload, force) {
    if (role !== 'host' || !connected || !payload) return;
    const now = performance.now();
    if (!force && now - lastSnapSentAt < 200) return;
    lastSnapSentAt = now;
    sendRaw({ type: 'snapshot', payload });
  }

  function sendAction(action) {
    if (role !== 'guest' || !connected) return false;
    return sendRaw({ type: 'action', action });
  }

  function sendChat(text) {
    if (!role || !connected) return false;
    const clean = String(text || '').trim().slice(0, 60);
    if (!clean) return false;
    const msg = { type: 'chat', fromPlayer: localPlayer, text: clean, ts: Date.now() };
    sendRaw(msg);
    if (cbs.onChat) cbs.onChat(msg);
    return true;
  }

  function leaveRoom(silent) {
    if (connected && !silent) {
      sendRaw({ type: 'bye' });
    }
    if (conn) {
      try { conn.close(); } catch (e) {}
      conn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch (e) {}
      peer = null;
    }
    if (bc) {
      try { bc.close(); } catch (e) {}
      bc = null;
    }
    role = null;
    localPlayer = 1;
    roomCode = '';
    connected = false;
    transport = 'none';
    if (!silent) {
      emitStatus('', 'info');
    }
  }

  return {
    init,
    createRoom,
    joinRoom,
    sendSnapshot,
    sendAction,
    sendChat,
    leaveRoom,
    isOnline: () => !!role,
    isHost: () => role === 'host',
    isGuest: () => role === 'guest',
    isConnected: () => connected,
    getLocalPlayer: () => localPlayer,
    getRoomCode: () => roomCode,
    getTransport: () => transport
  };
})();
