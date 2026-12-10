// 貓咪和湯：瑪琅鎮（Fluffy Town）粉彩繪本 3D 孤島渲染器（Three.js）
window.Scene3D = (function () {
  let scene, camera, camera2, renderer, raycaster;
  let splitScreenEnabled = false;
  let activeCamSlot = 0;
  let wheelSlot = 0;
  let dirLight, hemiLight, ambientLight;
  let oceanMesh, terrainMesh, islandGroup, buildGridGroup, batchPreviewGroup, resourceGroup, buildingGroup, supplyGroup, foxGroup, particleSystem, cloudGroup;
  let watercolorTex = null;
  let ghostMesh = null;
  let rangeIndicator = null;
  let ghostBuildingType = null;
  let ghostAreaSize = 1;
  let ghostRotation = 0;
  let currentIsland = null;
  let batchDrawLocked = false;
  let sunMesh = null;
  let moonMesh = null;
  let starField = null;
  let currentDayProgress = 0.28;
  let currentNightFactor = 0;

  const dragBuild = {
    active: false,
    startTile: null,
    endTile: null,
    timer: null,
    downX: 0,
    downY: 0
  };

  const foliageMeshes = []; // { mesh, colorIndex }
  const resourceMeshes = new Map(); // resId -> Group
  const buildingMeshes = new Map(); // buildingId -> Group
  const supplyMeshes = new Map(); // supplyId -> Group
  const foxMeshes = new Map(); // foxId -> Group
  const campfireLights = [];
  const windmillBlades = [];
  const swingSeats = [];

  // ============================================================
  // 3D GLB 模型預載、快取、等比例縮放與安全降級系統
  // ============================================================
  let gltfLoader = null;
  const glbCache = new Map(); // url -> { status: 'loading'|'ready'|'missing', scene: Group|null, cbs: [] }
  const PILOT_PRELOAD_MODELS = [
    'assets/models/buildings/house.glb',
    'assets/models/buildings/house_clay.glb',
    'assets/models/buildings/warehouse.glb',
    'assets/models/characters/fox_adult_p1.glb',
    'assets/models/characters/fox_adult_p1_walk.glb'
  ];
  const BUILDING_MODEL_FILL_RATIO = 0.85; // 建築佔格寬度比例（82%~88%，留出微幅邊距）
  const FOX_GLB_TARGET_HEIGHT = 0.78;     // 直立純動物成年狐狸（scale=1.0）場景目標高度
  const FOX_WALK_GLB_TARGET_HEIGHT = 0.56;// 四足純動物成年狐狸場景目標高度（與直立款比例一致）
  let lastGhostTint = null;

  // 手繪線條繪本風：柔和深棕墨線輪廓（延遲建立並共用單一材質以維持低 Draw-Call 與高流暢度）
  let inkLineMat = null;
  function getInkLineMat() {
    if (!inkLineMat && typeof THREE !== 'undefined') {
      inkLineMat = new THREE.LineBasicMaterial({
        color: 0x4a3528,
        transparent: true,
        opacity: 0.48
      });
    }
    return inkLineMat;
  }

  function addInkOutline(mesh, thresholdAngle) {
    const mat = getInkLineMat();
    if (!mesh || !mesh.geometry || !mat) return mesh;
    const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle || 28);
    const line = new THREE.LineSegments(edges, mat);
    line.raycast = function () {}; // 輪廓線不攔截滑鼠點擊拾取
    mesh.add(line);
    return mesh;
  }

  function cloneGlbWithSkeleton(source) {
    let hasSkinned = false;
    source.traverse((o) => {
      if (o.isSkinnedMesh) hasSkinned = true;
    });
    if (!hasSkinned) return source.clone(true);

    // 支援 Three.js r147 無需外部 SkeletonUtils 的 SkinnedMesh 安全複製
    const sourceLookup = new Map();
    const cloneLookup = new Map();
    const clone = source.clone(true);

    const parallelTraverse = (a, b, cb) => {
      cb(a, b);
      for (let i = 0; i < a.children.length; i++) {
        if (b.children[i]) parallelTraverse(a.children[i], b.children[i], cb);
      }
    };
    parallelTraverse(source, clone, (sNode, cNode) => {
      sourceLookup.set(cNode, sNode);
      cloneLookup.set(sNode, cNode);
    });

    clone.traverse((node) => {
      if (!node.isSkinnedMesh) return;
      const srcMesh = sourceLookup.get(node);
      if (!srcMesh || !srcMesh.skeleton) return;
      const newBones = srcMesh.skeleton.bones.map((b) => cloneLookup.get(b) || b);
      node.bind(new THREE.Skeleton(newBones, srcMesh.skeleton.boneInverses.slice()), node.matrixWorld);
    });
    return clone;
  }

  function getGltfLoader() {
    if (!gltfLoader && typeof THREE !== 'undefined' && typeof THREE.GLTFLoader === 'function') {
      gltfLoader = new THREE.GLTFLoader();
    }
    return gltfLoader;
  }

  function normalizeGlbMaterials(root) {
    const maxAniso =
      renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function'
        ? Math.min(16, renderer.capabilities.getMaxAnisotropy())
        : 8;
    root.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ('metalness' in mat) mat.metalness = 0;
        if ('roughness' in mat) {
          mat.roughness = Math.max(typeof mat.roughness === 'number' ? mat.roughness : 0.9, 0.85);
        }
        for (const texKey of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) {
          const tex = mat[texKey];
          if (tex) {
            tex.anisotropy = maxAniso;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.needsUpdate = true;
          }
        }
        mat.needsUpdate = true;
      }
    });
  }

  function getCachedGlbScene(url) {
    const entry = glbCache.get(url);
    return entry && entry.status === 'ready' ? entry.scene : null;
  }

  function getCachedGlbAnimations(url) {
    const entry = glbCache.get(url);
    return entry && entry.status === 'ready' && Array.isArray(entry.animations) ? entry.animations : [];
  }

  function isGlbMissing(url) {
    const entry = glbCache.get(url);
    return !!(entry && entry.status === 'missing');
  }

  function requestGlbModel(url, onDone) {
    const loader = getGltfLoader();
    if (!loader || !url) {
      if (onDone) onDone(null);
      return;
    }
    const existing = glbCache.get(url);
    if (existing) {
      if (existing.status === 'ready') {
        if (onDone) onDone(existing.scene);
      } else if (existing.status === 'missing') {
        if (onDone) onDone(null);
      } else if (onDone) {
        existing.cbs.push(onDone);
      }
      return;
    }

    const entry = { status: 'loading', scene: null, animations: [], cbs: onDone ? [onDone] : [] };
    glbCache.set(url, entry);

    loader.load(
      url,
      (gltf) => {
        const modelRoot = gltf && gltf.scene ? gltf.scene : null;
        if (!modelRoot) {
          entry.status = 'missing';
          const cbs = entry.cbs.splice(0);
          for (const cb of cbs) cb(null);
          return;
        }
        normalizeGlbMaterials(modelRoot);
        entry.status = 'ready';
        entry.scene = modelRoot;
        entry.animations = Array.isArray(gltf.animations) ? gltf.animations : [];
        const cbs = entry.cbs.splice(0);
        for (const cb of cbs) cb(modelRoot);
      },
      undefined,
      () => {
        // 404 或尚未產出的模型：靜默標記為不可用，維持程式積木降級，不報錯
        entry.status = 'missing';
        entry.scene = null;
        const cbs = entry.cbs.splice(0);
        for (const cb of cbs) cb(null);
      }
    );
  }

  function requestFirstAvailableGlb(urls, onDone) {
    let idx = 0;
    function next() {
      while (idx < urls.length && isGlbMissing(urls[idx])) {
        idx++;
      }
      if (idx >= urls.length) {
        if (onDone) onDone(null, null);
        return;
      }
      const url = urls[idx++];
      const cached = getCachedGlbScene(url);
      if (cached) {
        if (onDone) onDone(cached, url);
        return;
      }
      requestGlbModel(url, (loaded) => {
        if (loaded) {
          if (onDone) onDone(loaded, url);
        } else {
          next();
        }
      });
    }
    next();
  }

  function preloadPilotGlbModels() {
    for (const url of PILOT_PRELOAD_MODELS) {
      requestGlbModel(url);
    }
  }

  function getBuildingGlbUrl(type) {
    return `assets/models/buildings/${type}.glb`;
  }

  function getFoxTeamKey(fox) {
    if (fox && (fox.team === 'p2' || fox.team === 2 || fox.owner === 2)) return 'p2';
    return 'p1';
  }

  function getFoxModelCandidates(fox) {
    const team = getFoxTeamKey(fox);
    const stage = (fox && fox.stage) || 'adult';
    const list = [];
    const pushUnique = (u) => {
      if (!list.includes(u)) list.push(u);
    };
    pushUnique(`assets/models/characters/fox_${stage}_${team}.glb`);
    pushUnique(`assets/models/characters/fox_adult_${team}.glb`);
    pushUnique('assets/models/characters/fox_adult_p1.glb');
    return list;
  }

  function getFoxWalkModelCandidates(fox) {
    const team = getFoxTeamKey(fox);
    const stage = (fox && fox.stage) || 'adult';
    const list = [];
    const pushUnique = (u) => {
      if (!list.includes(u)) list.push(u);
    };
    pushUnique(`assets/models/characters/fox_${stage}_${team}_walk.glb`);
    pushUnique(`assets/models/characters/fox_adult_${team}_walk.glb`);
    pushUnique('assets/models/characters/fox_adult_p1_walk.glb');
    return list;
  }

  function buildNormalizedBuildingGlb(templateScene, type, level, extra) {
    const wrapper = new THREE.Group();
    const clone = templateScene.clone(true);
    const def = window.GAME_CONFIG.BUILDINGS[type];
    const bw = (def && def.scalableArea)
      ? ((extra && extra.areaSize) || 1)
      : ((def && (def.footprintW || def.w)) || 1);
    const bh = (def && def.scalableArea)
      ? ((extra && extra.areaSize) || 1)
      : ((def && (def.footprintH || def.h)) || 1);

    clone.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(clone);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const fillRatio = type === 'warehouse'
      ? Math.min(0.92, BUILDING_MODEL_FILL_RATIO + ((level || 1) - 1) * 0.04)
      : BUILDING_MODEL_FILL_RATIO;
    const targetW = bw * fillRatio;
    const targetD = bh * fillRatio;

    const scaleX = rawSize.x > 1e-4 ? targetW / rawSize.x : 1;
    const scaleZ = rawSize.z > 1e-4 ? targetD / rawSize.z : 1;
    const uniformScale = Math.min(scaleX, scaleZ);
    clone.scale.multiplyScalar(uniformScale);

    clone.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(clone);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    // 水平置中於 (0, 0)，底部精準貼地 y = 0
    clone.position.x -= scaledCenter.x;
    clone.position.z -= scaledCenter.z;
    clone.position.y -= scaledBox.min.y;

    wrapper.add(clone);
    wrapper.userData.isGlbModel = true;
    return wrapper;
  }

  function buildNormalizedFoxGlb(templateScene, animations, targetHeight) {
    const wrapper = new THREE.Group();
    const clone = cloneGlbWithSkeleton(templateScene);
    clone.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(clone);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const desiredH = targetHeight || FOX_GLB_TARGET_HEIGHT;
    const uniformScale = rawSize.y > 1e-4 ? desiredH / rawSize.y : 1;
    clone.scale.multiplyScalar(uniformScale);

    clone.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(clone);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    clone.position.x -= scaledCenter.x;
    clone.position.z -= scaledCenter.z;
    clone.position.y -= scaledBox.min.y;

    wrapper.add(clone);
    wrapper.userData.isGlbModel = true;

    // 若 .glb 內含綁骨動畫片段（idle_stand / walk_quadruped / lie_down / sleep / chop / cook / carry）自動掛載 AnimationMixer
    if (Array.isArray(animations) && animations.length > 0) {
      const mixer = new THREE.AnimationMixer(clone);
      const actions = {};
      for (const clip of animations) {
        if (!clip || !clip.name) continue;
        const key = clip.name.toLowerCase().trim();
        actions[key] = mixer.clipAction(clip);
      }
      wrapper.userData.animCtrl = {
        mixer,
        actions,
        currentName: null
      };
    }

    return wrapper;
  }

  function applyGhostMaterial(root, opacity) {
    root.traverse((c) => {
      if (!c.isMesh || !c.material || (c.userData && c.userData.isGhostArrow)) return;
      if (Array.isArray(c.material)) {
        c.material = c.material.map((m) => {
          const cloned = m.clone();
          cloned.transparent = true;
          cloned.opacity = opacity;
          return cloned;
        });
      } else {
        c.material = c.material.clone();
        c.material.transparent = true;
        c.material.opacity = opacity;
      }
    });
  }

  function applyGhostTint(root, tintHex) {
    root.traverse((c) => {
      if (!c.isMesh || !c.material || (c.userData && c.userData.isGhostArrow)) return;
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      for (const m of mats) {
        if (m && m.emissive) {
          m.emissive.setHex(tintHex);
          m.emissiveIntensity = 0.4;
        }
      }
    });
  }

  const camState = {
    yaw: Math.PI * 0.25,
    pitch: 0.72,
    distance: 23,
    target: new THREE.Vector3(0, 0.5, 0),
    isDragging: false,
    isPanning: false,
    lastX: 0,
    lastY: 0,
    movedDist: 0
  };

  const camState2 = {
    yaw: Math.PI * 0.25,
    pitch: 0.72,
    distance: 23,
    target: new THREE.Vector3(0, 0.5, 0),
    isDragging: false,
    isPanning: false,
    lastX: 0,
    lastY: 0,
    movedDist: 0
  };

  const followFoxIds = [null, null];
  let onFollowChangeCb = null;

  function getCamState(slot) {
    return slot === 1 && splitScreenEnabled ? camState2 : camState;
  }

  function getCamera(slot) {
    return slot === 1 && splitScreenEnabled && camera2 ? camera2 : camera;
  }

  function getSlotAtX(clientX) {
    if (!splitScreenEnabled) return 0;
    return clientX >= window.innerWidth * 0.5 ? 1 : 0;
  }

  function getMaxPan() {
    return currentIsland ? Math.max(18, currentIsland.gridSize * 0.56) : 28;
  }

  function clampTarget(cs) {
    const maxPan = getMaxPan();
    cs.target.x = Math.max(-maxPan, Math.min(maxPan, cs.target.x));
    cs.target.z = Math.max(-maxPan, Math.min(maxPan, cs.target.z));
  }

  let currentSeasonIdx = 0;
  let clockTime = 0;
  let onTileClickCb = null;
  let onEntityClickCb = null;
  let onTileHoverCb = null;
  let onDragBuildChangeCb = null;
  let onDragBuildCommitCb = null;
  let onDragBuildCancelCb = null;
  const mouseNdc = new THREE.Vector2();

  function init(container, callbacks) {
    onTileClickCb = callbacks.onTileClick;
    onEntityClickCb = callbacks.onEntityClick;
    onTileHoverCb = callbacks.onTileHover;
    onDragBuildChangeCb = callbacks.onDragBuildChange;
    onDragBuildCommitCb = callbacks.onDragBuildCommit;
    onDragBuildCancelCb = callbacks.onDragBuildCancel;
    onFollowChangeCb = callbacks.onFollowChange || null;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbce8fa);
    scene.fog = new THREE.FogExp2(0xd6f1fc, 0.0042);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 280);
    camera2 = new THREE.PerspectiveCamera(42, (window.innerWidth * 0.5) / window.innerHeight, 0.5, 280);
    updateCameraTransform(0);
    updateCameraTransform(1);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    raycaster = new THREE.Raycaster();

    // 瑪琅鎮柔和粉彩光影：高明度暖奶油補光，讓陰影溫柔不發黑
    hemiLight = new THREE.HemisphereLight(0xecf9ff, 0x99cc84, 0.96);
    scene.add(hemiLight);

    ambientLight = new THREE.AmbientLight(0xfff8eb, 0.38);
    scene.add(ambientLight);

    dirLight = new THREE.DirectionalLight(0xfff8e6, 1.02);
    dirLight.position.set(18, 28, 16);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 4096;
    dirLight.shadow.mapSize.height = 4096;
    dirLight.shadow.camera.near = 4;
    dirLight.shadow.camera.far = 120;
    const d = 34;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0004;
    scene.add(dirLight);

    // 馬卡龍薄荷藍平滑海水（穿過低窪河道自動形成柔和水面）
    const oceanGeo = new THREE.PlaneGeometry(280, 280, 48, 48);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x69d2de,
      roughness: 0.22,
      metalness: 0.04,
      flatShading: false,
      transparent: true,
      opacity: 0.9
    });
    oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.y = 0.06;
    oceanMesh.receiveShadow = true;
    scene.add(oceanMesh);

    islandGroup = new THREE.Group();
    buildGridGroup = new THREE.Group();
    buildGridGroup.visible = false; // 平時隱藏格子，只有建造模式才顯示！
    batchPreviewGroup = new THREE.Group();
    resourceGroup = new THREE.Group();
    buildingGroup = new THREE.Group();
    supplyGroup = new THREE.Group();
    foxGroup = new THREE.Group();
    cloudGroup = new THREE.Group();
    scene.add(islandGroup, buildGridGroup, batchPreviewGroup, resourceGroup, buildingGroup, supplyGroup, foxGroup, cloudGroup);

    createSeasonalParticles();
    createSkyCelestials();
    createFluffyClouds();
    preloadPilotGlbModels();
    bindInputEvents(renderer.domElement);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => {
      setTimeout(onResize, 120);
      setTimeout(onResize, 320);
    });
  }

  function createSkyCelestials() {
    // 太陽（暖金球體）
    const sunGeo = new THREE.SphereGeometry(2.2, 16, 16);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, fog: false });
    sunMesh = new THREE.Mesh(sunGeo, sunMat);
    scene.add(sunMesh);

    // 月亮（銀白光球）
    const moonGeo = new THREE.SphereGeometry(1.65, 16, 16);
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xe6f0ff, fog: false });
    moonMesh = new THREE.Mesh(moonGeo, moonMat);
    scene.add(moonMesh);

    // 夜間滿天星斗
    const starCount = 360;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44 + 0.04;
      const r = 82 + Math.random() * 14;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.72,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false
    });
    starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);
  }

  function createSeasonalParticles() {
    const count = 220;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = Math.random() * 16 + 1;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffd1e0,
      size: 0.22,
      transparent: true,
      opacity: 0.85
    });
    particleSystem = new THREE.Points(geo, mat);
    scene.add(particleSystem);
  }

  function clearWorld() {
    const disposeGroup = (grp) => {
      while (grp.children.length) grp.remove(grp.children[0]);
    };
    disposeGroup(islandGroup);
    disposeGroup(buildGridGroup);
    disposeGroup(batchPreviewGroup);
    disposeGroup(resourceGroup);
    disposeGroup(buildingGroup);
    if (supplyGroup) disposeGroup(supplyGroup);
    disposeGroup(foxGroup);
    terrainMesh = null;
    foliageMeshes.length = 0;
    resourceMeshes.clear();
    buildingMeshes.clear();
    supplyMeshes.clear();
    foxMeshes.clear();
    campfireLights.length = 0;
    windmillBlades.length = 0;
    swingSeats.length = 0;
    hideRangeIndicator();
    setPlacementGhost(null);
  }

  function createPastelWatercolorTexture() {
    if (watercolorTex) return watercolorTex;
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f6f6f3';
    ctx.fillRect(0, 0, size, size);

    // 柔和手繪水彩紙紋與草地柔霧筆觸（乘上頂點色後呈現細緻繪本粉彩感）
    for (let i = 0; i < 420; i++) {
      const x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * size;
      const y = (Math.sin(i * 78.233 + 1.3) * 0.5 + 0.5) * size;
      const r = 14 + (i % 7) * 8;
      const bright = i % 2 === 0;
      ctx.fillStyle = bright ? 'rgba(255,255,250,0.16)' : 'rgba(220,232,216,0.14)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 650; i++) {
      const x = (Math.sin(i * 45.164 + 2.1) * 0.5 + 0.5) * size;
      const y = (Math.sin(i * 93.719 + 0.7) * 0.5 + 0.5) * size;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,252,240,0.22)' : 'rgba(205,222,198,0.16)';
      ctx.fillRect(x, y, 3, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    if (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function') {
      tex.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    }
    watercolorTex = tex;
    return tex;
  }

  function createFluffyClouds() {
    if (!cloudGroup) return;
    while (cloudGroup.children.length) cloudGroup.remove(cloudGroup.children[0]);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.9
    });
    const puffGeo = new THREE.SphereGeometry(1.0, 14, 12);
    for (let i = 0; i < 12; i++) {
      const c = new THREE.Group();
      const ang = (i / 12) * Math.PI * 2 + 0.25;
      const rad = 36 + (i % 3) * 14;
      c.position.set(Math.cos(ang) * rad, 13 + (i % 4) * 2.4, Math.sin(ang) * rad);
      const sc = 1.4 + (i % 3) * 0.55;
      for (const [px, py, pz, pr] of [[-1.1, 0, 0, 0.85], [0, 0.35, 0.1, 1.15], [1.15, 0.05, -0.05, 0.82], [0.45, -0.1, 0.65, 0.72]]) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(px, py, pz);
        puff.scale.set(pr, pr * 0.72, pr);
        c.add(puff);
      }
      c.scale.setScalar(sc);
      c.userData = { baseAngle: ang, radius: rad, speed: 0.008 + (i % 3) * 0.004, baseY: c.position.y, phase: i * 1.3 };
      cloudGroup.add(c);
    }
  }

  // 建立《貓咪和湯：瑪琅鎮》柔和平滑水彩粉彩孤島
  function buildIsland(islandData) {
    clearWorld();
    currentIsland = islandData;

    const span = islandData.gridSize + 6;
    const segs = Math.min(136, Math.max(96, Math.round(span * 2.4)));
    const geo = new THREE.PlaneGeometry(span, span, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const terrainTypes = new Array(posAttr.count);

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const s = islandData.sampleTerrain(vx, vz);
      posAttr.setY(i, s.height);
      terrainTypes[i] = s.terrain;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: createPastelWatercolorTexture(),
      roughness: 0.92,
      metalness: 0.0,
      flatShading: false
    });

    terrainMesh = new THREE.Mesh(geo, mat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = true;
    terrainMesh.userData = { terrainTypes };
    islandGroup.add(terrainMesh);

    paintTerrainForSeason(currentSeasonIdx);
    addMeadowFlowers(islandData);
    buildPlacementGridOverlay(islandData);

    for (const res of islandData.resources) {
      addResourceMesh(res);
    }

    const shadowHalf = Math.max(26, islandData.gridSize * 0.65);
    if (dirLight && dirLight.shadow && dirLight.shadow.camera) {
      dirLight.shadow.camera.left = -shadowHalf;
      dirLight.shadow.camera.right = shadowHalf;
      dirLight.shadow.camera.top = shadowHalf;
      dirLight.shadow.camera.bottom = -shadowHalf;
      dirLight.shadow.camera.updateProjectionMatrix();
    }

    camState.target.set(0, 0.5, 0);
    camState.distance = islandData.sizeKey === 'large' ? 42 : islandData.sizeKey === 'small' ? 30 : 36;
    updateCameraTransform();
  }

  function addMeadowFlowers(islandData) {
    // 瑪琅鎮療癒草地細節：隨機點綴極輕量粉彩小花與柔圓小草球
    const petalColors = [0xfff9e6, 0xffcad4, 0xffe699, 0xd8f3dc, 0xe0c3fc];
    const flowerGeo = new THREE.SphereGeometry(0.055, 7, 6);
    const centerGeo = new THREE.SphereGeometry(0.025, 6, 5);
    const centerMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.7 });
    const flowerMats = petalColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));

    let count = 0;
    for (let i = 0; i < islandData.tiles.length && count < 110; i++) {
      const t = islandData.tiles[i];
      if (t.terrain !== 'grass' || t.resourceId || t.buildingId) continue;
      const hash = Math.sin(t.gx * 12.9898 + t.gz * 78.233) * 43758.5453;
      const frac = hash - Math.floor(hash);
      if (frac > 0.22) continue;
      count++;
      const ox = ((frac * 17.3) % 1 - 0.5) * 0.65;
      const oz = ((frac * 31.7) % 1 - 0.5) * 0.65;
      const fl = new THREE.Mesh(flowerGeo, flowerMats[count % flowerMats.length]);
      fl.scale.set(1.15, 0.55, 1.15);
      fl.position.set(t.wx + ox, t.height + 0.03, t.wz + oz);
      const mid = new THREE.Mesh(centerGeo, centerMat);
      mid.position.set(0, 0.035, 0);
      fl.add(mid);
      islandGroup.add(fl);
    }
  }

  function paintTerrainForSeason(seasonIdx) {
    if (!terrainMesh) return;
    const s = window.GAME_CONFIG.SEASONS[seasonIdx];
    const types = terrainMesh.userData.terrainTypes;
    const colorAttr = terrainMesh.geometry.attributes.color;
    const posAttr = terrainMesh.geometry.attributes.position;
    const tmp = new THREE.Color();
    const colA = new THREE.Color(s.grass);
    const colB = new THREE.Color(s.grassAlt);

    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      const vx = posAttr.getX(i);
      const y = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      if (t === 'sand' || y < 0.34) tmp.setHex(s.sand);
      else if (t === 'cliff' || y > 1.05) tmp.setHex(s.cliff);
      else if (t === 'river') tmp.setHex(s.sand);
      else if (t === 'ocean') tmp.setHex(0x88bfc9);
      else {
        // 平滑柔和的草地色塊漸層（取代生硬的三角棋盤雜點）
        const wave = Math.sin(vx * 0.28) * Math.cos(vz * 0.28) * 0.5 + 0.5;
        tmp.copy(colA).lerp(colB, wave);
      }

      colorAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    colorAttr.needsUpdate = true;
  }

  // 僅在「建造模式」才顯示的輕柔格子，方便對齊放置建築（含河道格，方便蓋橋）
  function buildPlacementGridOverlay(islandData) {
    const cellGeo = new THREE.PlaneGeometry(0.88, 0.88);
    cellGeo.rotateX(-Math.PI / 2);

    for (const tile of islandData.tiles) {
      if (tile.terrain === 'cliff') continue;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      });
      const m = new THREE.Mesh(cellGeo, mat);
      const yPos = tile.terrain === 'river' ? 0.14 : tile.height + 0.04;
      m.position.set(tile.wx, yPos, tile.wz);
      m.userData = { tile };
      buildGridGroup.add(m);
    }
  }

  function refreshBuildGridColors(buildingType) {
    if (!buildGridGroup.visible) return;
    for (const m of buildGridGroup.children) {
      const tile = m.userData.tile;
      const ok = window.FoxSim.canPlaceBuilding(buildingType, tile);
      m.material.color.setHex(ok ? 0x8ef58a : 0xff7b73);
      m.material.opacity = ok ? 0.28 : 0.12;
    }
  }

  function findPlantConfig(subtype) {
    for (const list of Object.values(window.GAME_CONFIG.SEASONAL_PLANTS)) {
      const found = list.find((p) => p.id === subtype);
      if (found) return found;
    }
    return window.GAME_CONFIG.SEASONAL_PLANTS.spring[0];
  }

  function addResourceMesh(res) {
    const season = window.GAME_CONFIG.SEASONS[currentSeasonIdx];
    const grp = new THREE.Group();
    grp.position.set(res.wx, res.height, res.wz);
    grp.scale.setScalar(res.scale || 1);
    if (res.rot) grp.rotation.y = res.rot;

    if (res.type === 'tree') {
      // 瑪琅鎮蓬鬆棉花糖繪本樹（平滑焦糖樹幹＋圓潤多球雲朵樹冠，完全告別尖角低模樹！）
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0xa4744c, roughness: 0.9 });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.145, 0.62, 12), trunkMat);
      trunk.position.y = 0.31;
      trunk.castShadow = true;
      grp.add(trunk);

      const cIdx = res.id % season.foliage.length;
      const leafMat = new THREE.MeshStandardMaterial({
        color: season.foliage[cIdx],
        roughness: 0.86
      });

      if (res.subtype === 'pine') {
        // 圓潤疊層棉花糖松樹（三層柔圓軟墊球體）
        const tiers = [
          { y: 0.72, rx: 0.44, ry: 0.28 },
          { y: 1.02, rx: 0.34, ry: 0.25 },
          { y: 1.28, rx: 0.22, ry: 0.22 }
        ];
        for (const t of tiers) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), leafMat);
          puff.scale.set(t.rx, t.ry, t.rx);
          puff.position.y = t.y;
          puff.castShadow = true;
          grp.add(puff);
          foliageMeshes.push({ mesh: puff, colorIndex: cIdx });
        }
      } else {
        // 雲朵棉花糖闊葉樹（4 顆柔圓球體自然堆疊）
        const puffs = [
          [0, 0.94, 0, 0.42, 0.36, 0.42],
          [0.24, 0.82, 0.14, 0.27, 0.24, 0.27],
          [-0.22, 0.84, 0.12, 0.26, 0.23, 0.26],
          [0.02, 0.84, -0.22, 0.28, 0.24, 0.28]
        ];
        for (const [px, py, pz, sx, sy, sz] of puffs) {
          const s = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), leafMat);
          s.scale.set(sx, sy, sz);
          s.position.set(px, py, pz);
          s.castShadow = true;
          grp.add(s);
          foliageMeshes.push({ mesh: s, colorIndex: cIdx });
        }
      }
    } else if (res.type === 'ore') {
      // 柔和圓潤鵝卵石礦堆
      const rockMat = new THREE.MeshStandardMaterial({ color: 0xb6b4ac, roughness: 0.9 });
      const r1 = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), rockMat);
      r1.position.set(0, 0.21, 0);
      r1.scale.set(1.15, 0.72, 0.98);
      r1.castShadow = true;
      const r2 = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), rockMat);
      r2.position.set(0.24, 0.13, 0.14);
      r2.scale.set(1.1, 0.68, 0.95);
      r2.castShadow = true;
      grp.add(r1, r2);

      if (res.subtype === 'iron' || res.subtype === 'copper') {
        const veinColor = res.subtype === 'iron' ? 0xb8cde0 : 0xeb9256;
        const veinMat = new THREE.MeshStandardMaterial({
          color: veinColor,
          roughness: 0.42,
          metalness: 0.35
        });
        for (let i = 0; i < 3; i++) {
          const nugget = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), veinMat);
          nugget.scale.set(1.0, 1.25, 0.9);
          nugget.position.set((i - 1) * 0.15, 0.31 + (i % 2) * 0.07, i === 1 ? 0.14 : -0.08);
          nugget.castShadow = true;
          grp.add(nugget);
        }
      }
    } else if (res.type === 'clay') {
      const clayMat = new THREE.MeshStandardMaterial({ color: 0xde9168, roughness: 0.88 });
      for (let i = 0; i < 3; i++) {
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.24 - i * 0.03, 14, 10), clayMat);
        mound.scale.set(1.22, 0.58, 1.12);
        mound.position.set((i - 1) * 0.18, 0.11, (i % 2) * 0.14);
        mound.castShadow = true;
        grp.add(mound);
      }
    } else if (res.type === 'fruit_tree') {
      // 瑪琅鎮棉花糖野生果樹（圓滾蓬鬆樹冠＋亮圓粉彩果實）
      const plant = findPlantConfig(res.subtype);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0xa4744c, roughness: 0.9 });
      const leafMat = new THREE.MeshStandardMaterial({ color: plant.leafColor, roughness: 0.85 });
      const fruitMat = new THREE.MeshStandardMaterial({ color: plant.berryColor, roughness: 0.35 });

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.14, 0.58, 12), trunkMat);
      trunk.position.y = 0.29;
      trunk.castShadow = true;
      grp.add(trunk);

      for (const [px, py, pz, r] of [[0, 0.9, 0, 0.41], [0.22, 0.8, 0.14, 0.26], [-0.22, 0.82, 0.1, 0.25]]) {
        const crown = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), leafMat);
        crown.position.set(px, py, pz);
        crown.castShadow = true;
        grp.add(crown);
      }

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const fr = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), fruitMat);
        fr.position.set(Math.cos(ang) * 0.34, 0.78 + (i % 2) * 0.16, Math.sin(ang) * 0.34);
        fr.castShadow = true;
        grp.add(fr);
      }
    } else if (res.type === 'berry') {
      // 四季瑪琅鎮柔圓漿果灌木／童話圓帽香菇／甜瓜藤
      const plant = findPlantConfig(res.subtype);
      const leafMat = new THREE.MeshStandardMaterial({ color: plant.leafColor, roughness: 0.88 });
      const berryMat = new THREE.MeshStandardMaterial({ color: plant.berryColor, roughness: 0.38 });
      const accentMat = new THREE.MeshStandardMaterial({ color: plant.accentColor, roughness: 0.55 });

      if (plant.shape === 'mushroom') {
        const stemMat = new THREE.MeshStandardMaterial({ color: plant.accentColor, roughness: 0.85 });
        for (let i = 0; i < 3; i++) {
          const sc = i === 0 ? 1.0 : 0.68;
          const ox = (i - 1) * 0.2;
          const oz = i === 1 ? 0.15 : -0.1;
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * sc, 0.075 * sc, 0.22 * sc, 10), stemMat);
          stem.position.set(ox, 0.11 * sc, oz);
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18 * sc, 14, 10), berryMat);
          cap.scale.set(1.15, 0.68, 1.15);
          cap.position.set(ox, 0.23 * sc, oz);
          cap.castShadow = true;
          grp.add(stem, cap);
        }
      } else if (plant.shape === 'melon') {
        const vine = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), leafMat);
        vine.scale.set(1.4, 0.32, 1.3);
        vine.position.y = 0.08;
        grp.add(vine);
        for (let i = 0; i < 2; i++) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), berryMat);
          m.scale.set(1.2, 0.95, 0.95);
          m.position.set(i === 0 ? -0.14 : 0.18, 0.15, i === 0 ? 0.1 : -0.12);
          m.castShadow = true;
          grp.add(m);
        }
      } else if (plant.shape === 'tall') {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.34, 10), new THREE.MeshStandardMaterial({ color: 0xa4744c, roughness: 0.9 }));
        stem.position.y = 0.17;
        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.31, 14, 12), leafMat);
        crown.position.y = 0.46;
        crown.castShadow = true;
        grp.add(stem, crown);
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const fr = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), berryMat);
          fr.position.set(Math.cos(ang) * 0.24, 0.46 + (i % 2) * 0.1, Math.sin(ang) * 0.24);
          grp.add(fr);
        }
      } else {
        for (const [bx, by, bz, br] of [[0, 0.18, 0, 0.28], [0.16, 0.14, 0.1, 0.19], [-0.15, 0.15, -0.08, 0.2]]) {
          const bush = new THREE.Mesh(new THREE.SphereGeometry(br, 12, 10), leafMat);
          bush.scale.set(1.1, 0.82, 1.1);
          bush.position.set(bx, by, bz);
          bush.castShadow = true;
          grp.add(bush);
        }
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), berryMat);
          b.position.set(Math.cos(ang) * 0.23, 0.24 + (i % 2) * 0.07, Math.sin(ang) * 0.23);
          grp.add(b);
        }
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), accentMat);
        flower.scale.set(1.2, 0.6, 1.2);
        flower.position.set(0, 0.42, 0);
        grp.add(flower);
      }
    } else if (res.type === 'sapling') {
      const mound = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 12, 8),
        new THREE.MeshStandardMaterial({ color: 0x9b7454, roughness: 0.92 })
      );
      mound.scale.set(1.1, 0.32, 1.1);
      mound.position.y = 0.03;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.048, 0.26, 10),
        new THREE.MeshStandardMaterial({ color: 0xa4744c, roughness: 0.9 })
      );
      trunk.position.y = 0.16;
      trunk.castShadow = true;
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x8cd97c, roughness: 0.85 });
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), leafMat);
      crown.position.y = 0.36;
      crown.castShadow = true;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa9e88c, roughness: 0.82 }));
      tip.position.set(0.06, 0.46, 0.04);
      grp.add(mound, trunk, crown, tip);
    }

    grp.userData = { kind: 'resource', resourceId: res.id };
    resourceGroup.add(grp);
    resourceMeshes.set(res.id, grp);
  }

  function removeResourceMesh(resId) {
    const m = resourceMeshes.get(resId);
    if (m) {
      resourceGroup.remove(m);
      resourceMeshes.delete(resId);
    }
  }

  function setResourceScale(resId, scale) {
    const m = resourceMeshes.get(resId);
    if (m) {
      m.scale.setScalar(scale);
    }
  }

  // 施工中／拆除中鷹架模型（依佔地寬高自動縮放）
  function createConstructionVisual(status, progress, extra) {
    const grp = new THREE.Group();
    const def = extra && extra.type ? window.GAME_CONFIG.BUILDINGS[extra.type] : null;
    const bw = (def && def.scalableArea) ? (extra.areaSize || 1) : ((def && def.footprintW) || 1);
    const bh = (def && def.scalableArea) ? (extra.areaSize || 1) : ((def && def.footprintH) || 1);
    const spanX = bw * 0.9 - 0.04;
    const spanZ = bh * 0.9 - 0.04;

    const scaffoldMat = new THREE.MeshStandardMaterial({
      color: status === 'demolishing' ? 0xc9624b : 0xb38452,
      roughness: 0.9,
      flatShading: true
    });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x8f7758, roughness: 0.95 });

    const pad = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.08, spanZ), baseMat);
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    grp.add(pad);

    // 四根木頭施工鷹架柱
    const h = 0.35 + (status === 'demolishing' ? 1 - progress : progress) * 0.55;
    const postGeo = new THREE.BoxGeometry(0.07, h, 0.07);
    const pxOff = spanX * 0.42;
    const pzOff = spanZ * 0.42;
    for (const [px, pz] of [[-pxOff, -pzOff], [pxOff, -pzOff], [-pxOff, pzOff], [pxOff, pzOff]]) {
      const p = new THREE.Mesh(postGeo, scaffoldMat);
      p.position.set(px, h / 2, pz);
      p.castShadow = true;
      grp.add(p);
    }

    // 中央隨進度長高（或縮小）的半成品結構
    const coreH = Math.max(0.12, (status === 'demolishing' ? 1 - progress : progress) * 0.65);
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(spanX * 0.65, coreH, spanZ * 0.65),
      new THREE.MeshStandardMaterial({
        color: status === 'demolishing' ? 0xd99b8c : 0xe3cba6,
        roughness: 0.85,
        flatShading: true
      })
    );
    core.position.y = coreH / 2 + 0.05;
    core.castShadow = true;
    grp.add(core);

    return grp;
  }

  // 房前屋頂狐狸頭標誌（簡約手繪低多邊形幾何風，統一掛於帶屋頂建築的前山牆）
  function createRoofFoxHeadEmblem(scale) {
    const s = scale || 1.0;
    const emblem = new THREE.Group();
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe68449, roughness: 0.88, flatShading: true });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff5e4, roughness: 0.9, flatShading: true });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x453025, roughness: 0.78, flatShading: true });

    const plaque = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.04), new THREE.MeshStandardMaterial({ color: 0x7b5334, roughness: 0.92, flatShading: true })));
    plaque.position.set(0, 0, -0.02);
    emblem.add(plaque);

    const head = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), orangeMat));
    head.position.set(0, 0.01, 0.02);
    emblem.add(head);

    const cheeks = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.06, 0.075), creamMat);
    cheeks.position.set(0, -0.035, 0.032);
    emblem.add(cheeks);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.09, 4), creamMat);
    snout.rotation.x = Math.PI / 2;
    snout.rotation.y = Math.PI / 4;
    snout.position.set(0, -0.03, 0.085);
    emblem.add(snout);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.022), darkMat);
    nose.position.set(0, -0.028, 0.125);
    emblem.add(nose);

    const earGeo = new THREE.ConeGeometry(0.042, 0.1, 4);
    for (const sx of [-1, 1]) {
      const ear = addInkOutline(new THREE.Mesh(earGeo, orangeMat));
      ear.position.set(sx * 0.062, 0.105, 0.02);
      ear.rotation.z = -sx * 0.18;
      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.045, 4), darkMat);
      earTip.position.set(0, 0.035, 0);
      ear.add(earTip);
      emblem.add(ear);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.015), darkMat);
      eye.position.set(sx * 0.046, 0.018, 0.064);
      emblem.add(eye);
    }

    emblem.scale.setScalar(s);
    return emblem;
  }

  function createBuildingVisual(type, level, extra) {
    const grp = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6c42, roughness: 0.85, flatShading: true });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4e8d1, roughness: 0.85, flatShading: true });
    const roofOrange = new THREE.MeshStandardMaterial({ color: 0xc95a34, roughness: 0.78, flatShading: true });
    const roofMat = roofOrange;
    const roofBlue = new THREE.MeshStandardMaterial({ color: 0x4f7f9e, roughness: 0.78, flatShading: true });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8e8b84, roughness: 0.9, flatShading: true });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.9, flatShading: true });

    if (type === 'house') {
      const floors = level;
      const bodyH = 0.55 + (floors - 1) * 0.38;
      const bodyW = 0.74 + (floors - 1) * 0.08;
      const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyW), creamMat);
      body.position.y = bodyH / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      grp.add(body);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(bodyW * 0.82, 0.52, 4), roofOrange);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = bodyH + 0.25;
      roof.castShadow = true;
      grp.add(roof);

      const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.05), darkWood);
      door.position.set(0, 0.14, bodyW / 2 + 0.01);
      grp.add(door);

      const winMat = new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0xffb74d, emissiveIntensity: 0.45 });
      for (let f = 0; f < floors; f++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.05), winMat);
        win.position.set(0.2, 0.32 + f * 0.34, bodyW / 2 + 0.01);
        grp.add(win);
      }

      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), stoneMat);
      chim.position.set(-0.22, bodyH + 0.24, -0.15);
      chim.castShadow = true;
      grp.add(chim);

      const foxEmblem = createRoofFoxHeadEmblem(0.88);
      foxEmblem.position.set(0, bodyH + 0.12, bodyW * 0.44);
      grp.add(foxEmblem);
    } else if (type === 'warehouse') {
      const scale = 1 + (level - 1) * 0.16;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.86 * scale, 0.52 * scale, 0.76 * scale), woodMat);
      base.position.y = 0.26 * scale;
      base.castShadow = true;
      base.receiveShadow = true;
      grp.add(base);

      // 雙坡人字屋頂＋房前屋頂山牆狐狸頭標誌
      const whRoofW = 0.96 * scale;
      const whRoofD = 0.84 * scale;
      const whRoofH = 0.34 * scale;
      const tri = new THREE.Shape();
      tri.moveTo(-whRoofW / 2, 0);
      tri.lineTo(whRoofW / 2, 0);
      tri.lineTo(0, whRoofH);
      tri.closePath();
      const whRoofGeo = new THREE.ExtrudeGeometry(tri, { depth: whRoofD, bevelEnabled: false });
      whRoofGeo.translate(0, 0, -whRoofD / 2);
      const roof = new THREE.Mesh(whRoofGeo, roofOrange);
      roof.position.y = 0.51 * scale;
      roof.castShadow = true;
      grp.add(roof);

      const foxEmblem = createRoofFoxHeadEmblem(0.88 * scale);
      foxEmblem.position.set(0, 0.65 * scale, whRoofD / 2 + 0.01);
      grp.add(foxEmblem);

      const crateMat = new THREE.MeshStandardMaterial({ color: 0xc9975b, roughness: 0.8 });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), crateMat);
      c1.position.set(0.32, 0.1, 0.38);
      c1.castShadow = true;
      grp.add(c1);
    } else if (type === 'lumber') {
      const shed = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.55), woodMat);
      shed.position.set(-0.1, 0.22, -0.1);
      shed.castShadow = true;
      grp.add(shed);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.32, 4), roofOrange);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-0.1, 0.6, -0.1);
      grp.add(roof);
      const lumberFox = createRoofFoxHeadEmblem(0.68);
      lumberFox.position.set(-0.1, 0.56, 0.14);
      grp.add(lumberFox);
      for (let i = 0; i < 3; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.46, 6), darkWood);
        log.rotation.z = Math.PI / 2;
        log.position.set(0.22, 0.07 + (i === 2 ? 0.1 : 0), 0.22 + (i % 2) * 0.14);
        grp.add(log);
      }
    } else if (type === 'forester') {
      const greenRoof = new THREE.MeshStandardMaterial({ color: 0x3e8c47, roughness: 0.72, flatShading: true });
      const shed = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.5), woodMat);
      shed.position.set(-0.14, 0.22, -0.14);
      shed.castShadow = true;
      grp.add(shed);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.32, 4), greenRoof);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-0.14, 0.59, -0.14);
      roof.castShadow = true;
      grp.add(roof);
      const forFox = createRoofFoxHeadEmblem(0.68);
      forFox.position.set(-0.14, 0.55, 0.08);
      grp.add(forFox);
      // 育苗槽＋小樹苗
      const planter = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.1, 0.26),
        new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.92 })
      );
      planter.position.set(0.22, 0.05, -0.18);
      grp.add(planter);
      const sproutMat = new THREE.MeshStandardMaterial({ color: 0x74c655, roughness: 0.75, flatShading: true });
      for (let i = 0; i < 3; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 5), sproutMat);
        sp.position.set(0.12 + i * 0.1, 0.18, -0.18);
        grp.add(sp);
      }
      // 堆疊圓木
      for (let i = 0; i < 3; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 6), darkWood);
        log.rotation.z = Math.PI / 2;
        log.position.set(0.18, 0.065 + (i === 2 ? 0.095 : 0), 0.22 + (i % 2) * 0.13);
        grp.add(log);
      }
    } else if (type === 'mine') {
      const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), stoneMat);
      mound.scale.set(1.1, 0.85, 1.0);
      mound.position.set(0, 0.32, -0.08);
      mound.castShadow = true;
      grp.add(mound);

      const hole = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.18), new THREE.MeshStandardMaterial({ color: 0x241d19, roughness: 1 }));
      hole.position.set(0, 0.19, 0.28);
      grp.add(hole);

      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), darkWood);
      postL.position.set(-0.2, 0.22, 0.36);
      const postR = postL.clone();
      postR.position.x = 0.2;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.09), darkWood);
      beam.position.set(0, 0.44, 0.36);
      grp.add(postL, postR, beam);
    } else if (type === 'claypit') {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.12, 7), new THREE.MeshStandardMaterial({ color: 0xb86d42, roughness: 0.9, flatShading: true }));
      pad.position.y = 0.06;
      grp.add(pad);
      const tent = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.42, 4), creamMat);
      tent.position.set(-0.18, 0.28, -0.15);
      tent.castShadow = true;
      grp.add(tent);
    } else if (type === 'forager') {
      const hut = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.42, 6), woodMat);
      hut.position.y = 0.21;
      hut.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.36, 6), new THREE.MeshStandardMaterial({ color: 0x6ba655, flatShading: true }));
      roof.position.y = 0.56;
      roof.castShadow = true;
      const foragerFox = createRoofFoxHeadEmblem(0.68);
      foragerFox.position.set(0, 0.52, 0.28);
      grp.add(hut, roof, foragerFox);
    } else if (type === 'farm') {
      const stage = (extra && extra.farmStage) || 'growing';
      const plot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.95 }));
      plot.position.y = 0.04;
      plot.receiveShadow = true;
      grp.add(plot);

      if (stage !== 'get_seed') {
        const isSmall = stage === 'planting' || stage === 'waiting_season';
        const isRipe = stage === 'harvesting';
        const cropColor = isSmall ? 0x7cb855 : isRipe ? 0xf27d16 : 0x5ca844;
        const cropMat = new THREE.MeshStandardMaterial({ color: cropColor, roughness: 0.8, flatShading: true });
        const h = isSmall ? 0.1 : isRipe ? 0.3 : 0.22;
        for (let ix = -1; ix <= 1; ix++) {
          for (let iz = -1; iz <= 1; iz++) {
            const stalk = new THREE.Mesh(new THREE.ConeGeometry(isSmall ? 0.05 : 0.085, h, 5), cropMat);
            stalk.position.set(ix * 0.24, 0.08 + h * 0.5, iz * 0.24);
            grp.add(stalk);
          }
        }
      }
    } else if (type === 'orchard') {
      const areaSize = (extra && extra.areaSize) || 1;
      const span = areaSize * 0.94;
      const soil = new THREE.Mesh(
        new THREE.BoxGeometry(span, 0.08, span),
        new THREE.MeshStandardMaterial({ color: 0x7a6544, roughness: 0.95 })
      );
      soil.position.y = 0.04;
      soil.receiveShadow = true;
      grp.add(soil);

      // 圍籬邊框（依圈選範圍縮放）
      const half = span / 2 - 0.04;
      const railGeoX = new THREE.BoxGeometry(span, 0.05, 0.05);
      const railGeoZ = new THREE.BoxGeometry(0.05, 0.05, span);
      for (const s of [-1, 1]) {
        const rx = new THREE.Mesh(railGeoX, darkWood);
        rx.position.set(0, 0.16, s * half);
        const rz = new THREE.Mesh(railGeoZ, darkWood);
        rz.position.set(s * half, 0.16, 0);
        grp.add(rx, rz);
      }

      const cropId = (extra && extra.orchardCrop) || 'auto';
      const cropCfg = window.GAME_CONFIG.ORCHARD_CROPS.find((c) => c.id === cropId);
      const seasonColors = [0xff8fab, 0xff9f68, 0x52b788, 0xf4a261];
      const fruitCol = cropId === 'auto' ? seasonColors[currentSeasonIdx % 4] : (cropCfg ? cropCfg.color : 0xff8fab);
      const isTea = cropId === 'tea_bush' || (cropId === 'auto' && currentSeasonIdx === 2);
      const leafMat = new THREE.MeshStandardMaterial({ color: isTea ? 0x43a047 : 0x5da84a, roughness: 0.82, flatShading: true });
      const fruitMat = new THREE.MeshStandardMaterial({ color: fruitCol, roughness: 0.65, flatShading: true });

      const count = areaSize === 1 ? 2 : areaSize === 2 ? 3 : 4;
      const step = (span - 0.34) / Math.max(1, count - 1);
      const start = -(span - 0.34) / 2;
      for (let ix = 0; ix < count; ix++) {
        for (let iz = 0; iz < count; iz++) {
          const px = count === 1 ? 0 : start + ix * step;
          const pz = count === 1 ? 0 : start + iz * step;
          if (isTea) {
            const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), leafMat);
            bush.scale.set(1.1, 0.72, 1.1);
            bush.position.set(px, 0.16, pz);
            bush.castShadow = true;
            grp.add(bush);
          } else {
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.24, 5), darkWood);
            trunk.position.set(px, 0.18, pz);
            const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), leafMat);
            crown.position.set(px, 0.38, pz);
            crown.castShadow = true;
            const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.055, 5, 5), fruitMat);
            fruit.position.set(px + 0.08, 0.36, pz + 0.08);
            grp.add(trunk, crown, fruit);
          }
        }
      }
    } else if (type === 'windmill') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.38, 7), stoneMat);
      base.position.y = 0.19;
      base.castShadow = true;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.62, 7), creamMat);
      tower.position.y = 0.68;
      tower.castShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.28, 7), roofMat);
      cap.position.y = 1.12;
      cap.castShadow = true;
      grp.add(base, tower, cap);

      const hub = new THREE.Group();
      hub.position.set(0, 0.88, 0.26);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 6), darkWood);
      axle.rotation.x = Math.PI / 2;
      hub.add(axle);
      const sailMat = new THREE.MeshStandardMaterial({ color: 0xfbf3e0, roughness: 0.75 });
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        const spar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.56, 0.03), darkWood);
        spar.position.y = 0.28;
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.02), sailMat);
        cloth.position.set(0.09, 0.34, 0.01);
        arm.add(spar, cloth);
        hub.add(arm);
      }
      grp.add(hub);
      if (!extra || !extra.isGhost) {
        hub.userData.buildingId = extra && extra.id;
        windmillBlades.push(hub);
      }
    } else if (type === 'kitchen') {
      // 室外開放式狐狸廚房：石磚地坪＋木頭圍欄（前方中央留一個出口）＋爐灶大鍋＋木頭廚櫃＋備料切菜桌
      const floorMat = new THREE.MeshStandardMaterial({ color: 0xd9c7a8, roughness: 0.92, flatShading: true });
      const tileAccentMat = new THREE.MeshStandardMaterial({ color: 0xc2ab87, roughness: 0.9, flatShading: true });
      const ironMat = new THREE.MeshStandardMaterial({ color: 0x363230, roughness: 0.45, metalness: 0.35, flatShading: true });
      const soupMat = new THREE.MeshStandardMaterial({ color: 0xf4a236, roughness: 0.35, emissive: 0x8a4208, emissiveIntensity: 0.25 });
      const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.4, flatShading: true });
      const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x8f5d38, roughness: 0.82, flatShading: true });

      const floor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.92), floorMat);
      floor.position.y = 0.03;
      floor.receiveShadow = true;
      grp.add(floor);

      // 石板格紋點綴
      for (const [tx, tz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.2], [0.22, 0.2]]) {
        const stTile = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.015, 0.26), tileAccentMat);
        stTile.position.set(tx, 0.065, tz);
        grp.add(stTile);
      }

      // 圍欄柱子與橫桿（後、左、右完整圍住；前方左右各留短欄，中央留出口）
      const postGeo = new THREE.BoxGeometry(0.055, 0.28, 0.055);
      const posts = [
        [-0.43, -0.43], [0, -0.43], [0.43, -0.43],
        [-0.43, 0], [0.43, 0],
        [-0.43, 0.43], [-0.17, 0.43], [0.17, 0.43], [0.43, 0.43]
      ];
      for (const [px, pz] of posts) {
        const p = new THREE.Mesh(postGeo, darkWood);
        p.position.set(px, 0.17, pz);
        p.castShadow = true;
        grp.add(p);
      }
      // 橫向圍欄（兩層木條）
      for (const ry of [0.13, 0.24]) {
        const backRail = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.035, 0.03), woodMat);
        backRail.position.set(0, ry, -0.43);
        const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.86), woodMat);
        leftRail.position.set(-0.43, ry, 0);
        const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.86), woodMat);
        rightRail.position.set(0.43, ry, 0);
        // 前方左段與右段欄杆（中間 -0.17 ~ +0.17 為出口！）
        const frontL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.03), woodMat);
        frontL.position.set(-0.3, ry, 0.43);
        const frontR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.03), woodMat);
        frontR.position.set(0.3, ry, 0.43);
        grp.add(backRail, leftRail, rightRail, frontL, frontR);
      }

      // 入口門柱頂飾與門檻石
      const stepStone = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.14), stoneMat);
      stepStone.position.set(0, 0.045, 0.44);
      grp.add(stepStone);

      // 左後方：石造爐灶＋柴火＋鐵製大煮鍋＋湯料＋木勺
      const stove = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.16, 7), stoneMat);
      stove.position.set(-0.22, 0.14, -0.18);
      stove.castShadow = true;
      const fire = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.14, 5),
        new THREE.MeshStandardMaterial({ color: 0xff8f2b, emissive: 0xff5a1f, emissiveIntensity: 0.9 })
      );
      fire.position.set(-0.22, 0.17, -0.18);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.13, 8), ironMat);
      pot.position.set(-0.22, 0.27, -0.18);
      pot.castShadow = true;
      const soup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 8), soupMat);
      soup.position.set(-0.22, 0.335, -0.18);
      const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 4), woodMat);
      ladle.position.set(-0.18, 0.38, -0.15);
      ladle.rotation.z = -0.45;
      grp.add(stove, fire, pot, soup, ladle);

      // 右後方：木頭廚房櫃子（上下櫃體＋頂部層架＋碗盤＋調味罐）
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.18), cabinetMat);
      cabinet.position.set(0.2, 0.25, -0.26);
      cabinet.castShadow = true;
      const cabTop = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.21), darkWood);
      cabTop.position.set(0.2, 0.45, -0.26);
      const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.04, 6), ceramicMat);
      bowl1.position.set(0.13, 0.49, -0.26);
      const jar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.07, 6), roofOrange);
      jar1.position.set(0.24, 0.505, -0.25);
      const jar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0x52b788 }));
      jar2.position.set(0.31, 0.5, -0.27);
      grp.add(cabinet, cabTop, bowl1, jar1, jar2);

      // 右側：備料長桌＋砧板＋麵包與小平底鍋
      const counter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.34), woodMat);
      counter.position.set(0.26, 0.17, 0.12);
      counter.castShadow = true;
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.15), creamMat);
      board.position.set(0.26, 0.29, 0.08);
      const bread = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), new THREE.MeshStandardMaterial({ color: 0xd98a36, roughness: 0.7 }));
      bread.scale.set(1.1, 0.7, 1.3);
      bread.position.set(0.26, 0.315, 0.22);
      const smallPan = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.025, 7), ironMat);
      smallPan.position.set(0.26, 0.305, 0.07);
      grp.add(counter, board, bread, smallPan);
    } else if (type === 'swing') {
      // 可愛木頭盪鞦韆
      const postGeo = new THREE.BoxGeometry(0.06, 0.68, 0.06);
      for (const sx of [-0.3, 0.3]) {
        const p1 = new THREE.Mesh(postGeo, darkWood);
        p1.position.set(sx, 0.32, -0.1);
        p1.rotation.x = 0.22;
        p1.castShadow = true;
        const p2 = new THREE.Mesh(postGeo, darkWood);
        p2.position.set(sx, 0.32, 0.1);
        p2.rotation.x = -0.22;
        p2.castShadow = true;
        grp.add(p1, p2);
      }
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 0.07), darkWood);
      topBar.position.y = 0.64;
      topBar.castShadow = true;
      grp.add(topBar);

      const pivot = new THREE.Group();
      pivot.position.set(0, 0.62, 0);
      const ropeGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.42, 4);
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0xd9c39e });
      const rL = new THREE.Mesh(ropeGeo, ropeMat);
      rL.position.set(-0.14, -0.21, 0);
      const rR = new THREE.Mesh(ropeGeo, ropeMat);
      rR.position.set(0.14, -0.21, 0);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.14), woodMat);
      seat.position.set(0, -0.42, 0);
      seat.castShadow = true;
      pivot.add(rL, rR, seat);
      grp.add(pivot);
      if (!extra || !extra.isGhost) {
        pivot.userData.buildingId = extra && extra.id;
        swingSeats.push(pivot);
      }
    } else if (type === 'garden') {
      // 觀賞花亭小院子（佔地 3×2：圍牆小院、涼亭、石燈、花圃與小石徑）
      const yardW = 2.86;
      const yardD = 1.86;
      const lawnMat = new THREE.MeshStandardMaterial({ color: 0x7bc264, roughness: 0.9, flatShading: true });
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.88, flatShading: true });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x7d8a8e, roughness: 0.82, flatShading: true });
      const pondMat = new THREE.MeshStandardMaterial({ color: 0x5bc0be, roughness: 0.25, metalness: 0.1, flatShading: true });
      const pavRoofMat = new THREE.MeshStandardMaterial({ color: 0xb85038, roughness: 0.78, flatShading: true });

      // 院子石板底座與內院草皮
      const base = new THREE.Mesh(new THREE.BoxGeometry(yardW, 0.08, yardD), stoneMat);
      base.position.y = 0.04;
      base.receiveShadow = true;
      grp.add(base);

      const lawn = new THREE.Mesh(new THREE.BoxGeometry(yardW - 0.18, 0.04, yardD - 0.18), lawnMat);
      lawn.position.y = 0.08;
      lawn.receiveShadow = true;
      grp.add(lawn);

      // 院子四周低矮圍牆（前方 +Z 中央留出院門入口）
      const wallH = 0.34;
      const wallT = 0.1;
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(yardW, wallH, wallT), wallMat);
      backWall.position.set(0, 0.08 + wallH / 2, -yardD / 2 + wallT / 2);
      backWall.castShadow = true;
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, yardD), wallMat);
      leftWall.position.set(-yardW / 2 + wallT / 2, 0.08 + wallH / 2, 0);
      leftWall.castShadow = true;
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, yardD), wallMat);
      rightWall.position.set(yardW / 2 - wallT / 2, 0.08 + wallH / 2, 0);
      rightWall.castShadow = true;
      const frontSegW = (yardW - 0.68) / 2;
      const frontL = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, wallH, wallT), wallMat);
      frontL.position.set(-(yardW / 2 - frontSegW / 2), 0.08 + wallH / 2, yardD / 2 - wallT / 2);
      frontL.castShadow = true;
      const frontR = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, wallH, wallT), wallMat);
      frontR.position.set(yardW / 2 - frontSegW / 2, 0.08 + wallH / 2, yardD / 2 - wallT / 2);
      frontR.castShadow = true;
      grp.add(backWall, leftWall, rightWall, frontL, frontR);

      // 入口兩側門柱與頂蓋
      for (const gx of [-0.34, 0.34]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.14), stoneMat);
        post.position.set(gx, 0.32, yardD / 2 - 0.06);
        post.castShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.18), capMat);
        cap.position.set(gx, 0.58, yardD / 2 - 0.06);
        grp.add(post, cap);
      }

      // 院內小石徑（由大門延伸至涼亭與水池）
      for (const [sx, sz] of [[0, 0.62], [0, 0.24], [-0.32, 0.02], [0.36, 0.08]]) {
        const step = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.03, 6), stoneMat);
        step.position.set(sx, 0.11, sz);
        grp.add(step);
      }

      // 左側雅致觀賞涼亭（四柱＋木座＋翹角亭頂）
      const px = -0.68;
      const pz = -0.14;
      const pavFloor = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.1, 0.96), woodMat);
      pavFloor.position.set(px, 0.14, pz);
      pavFloor.castShadow = true;
      grp.add(pavFloor);
      for (const [ox, oz] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.62, 6), darkWood);
        col.position.set(px + ox, 0.48, pz + oz);
        col.castShadow = true;
        grp.add(col);
      }
      const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.42, 4), pavRoofMat);
      pavRoof.rotation.y = Math.PI / 4;
      pavRoof.position.set(px, 0.96, pz);
      pavRoof.castShadow = true;
      grp.add(pavRoof);
      const pavFox = createRoofFoxHeadEmblem(0.84);
      pavFox.position.set(px, 0.9, pz + 0.38);
      grp.add(pavFox);

      // 右側小水池＋發光石燈籠
      const pond = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.05, 10), pondMat);
      pond.position.set(0.68, 0.11, -0.18);
      const pondRim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.05, 5, 10), stoneMat);
      pondRim.rotation.x = Math.PI / 2;
      pondRim.position.set(0.68, 0.13, -0.18);
      grp.add(pond, pondRim);

      const lx = 0.22;
      const lz = -0.52;
      const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.3, 6), stoneMat);
      lanternBase.position.set(lx, 0.24, lz);
      const lanternGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.13, 0.13),
        new THREE.MeshStandardMaterial({ color: 0xfff0b3, emissive: 0xffc857, emissiveIntensity: 0.75 })
      );
      lanternGlow.position.set(lx, 0.44, lz);
      const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.13, 6), stoneMat);
      lanternCap.position.set(lx, 0.56, lz);
      grp.add(lanternBase, lanternGlow, lanternCap);

      // 四季花叢點綴院角
      const flowerColors = [0xff8fab, 0xffd166, 0xa8dadc, 0xf28482, 0xc77dff, 0xffb703];
      const flowerSpots = [
        [-1.12, 0.56], [-0.72, 0.58], [0.76, 0.54], [1.1, 0.48],
        [1.12, -0.52], [-1.14, -0.56], [0.58, -0.62], [-0.1, -0.62]
      ];
      flowerSpots.forEach(([fx, fz], idx) => {
        const bush = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.14, 0),
          new THREE.MeshStandardMaterial({ color: 0x52a447, flatShading: true })
        );
        bush.position.set(fx, 0.16, fz);
        const fl = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.08, 0),
          new THREE.MeshStandardMaterial({ color: flowerColors[idx % flowerColors.length], flatShading: true })
        );
        fl.position.set(fx, 0.27, fz);
        grp.add(bush, fl);
      });
    } else if (type === 'fishing') {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.1, 0.82), woodMat);
      deck.position.y = 0.08;
      deck.castShadow = true;
      grp.add(deck);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.46), creamMat);
      cabin.position.set(-0.12, 0.32, -0.12);
      cabin.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.3, 4), roofBlue);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-0.12, 0.65, -0.12);
      const fishFox = createRoofFoxHeadEmblem(0.68);
      fishFox.position.set(-0.12, 0.6, 0.08);
      grp.add(cabin, roof, fishFox);
    } else if (type === 'campfire') {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
        st.position.set(Math.cos(ang) * 0.28, 0.08, Math.sin(ang) * 0.28);
        grp.add(st);
      }
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.38, 5),
        new THREE.MeshStandardMaterial({ color: 0xff8f2b, emissive: 0xff5a1f, emissiveIntensity: 0.9, flatShading: true })
      );
      flame.position.y = 0.22;
      grp.add(flame);

      const pt = new THREE.PointLight(0xff9b42, 1.1, 6);
      pt.position.y = 0.6;
      grp.add(pt);
      if (!extra || !extra.isGhost) {
        campfireLights.push({ buildingId: extra && extra.id, light: pt, flame });
      }
    } else if (type === 'house_clay') {
      // 黏土磚房（佔地 2×1，寬敞雙開間暖磚紅瓦＋端正三角形雙坡屋頂）
      const brickMat = new THREE.MeshStandardMaterial({ color: 0xd98a5f, roughness: 0.85, flatShading: true });
      const tileRoof = new THREE.MeshStandardMaterial({ color: 0xb84a32, roughness: 0.78, flatShading: true });
      const winMat = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffb347, emissiveIntensity: 0.45, roughness: 0.4 });
      const h = 0.62;
      const wX = 1.66;
      const wZ = 0.82;
      const base = new THREE.Mesh(new THREE.BoxGeometry(wX + 0.08, 0.1, wZ + 0.08), stoneMat);
      base.position.y = 0.05;
      base.receiveShadow = true;
      const body = new THREE.Mesh(new THREE.BoxGeometry(wX, h, wZ), brickMat);
      body.position.y = 0.1 + h / 2;
      body.castShadow = true;
      body.receiveShadow = true;

      // 端正對稱的三角形雙坡屋頂（ExtrudeGeometry 沿 X 軸完全置中對齊）
      const overhangZ = 0.12;
      const overhangX = 0.14;
      const roofHalfZ = wZ / 2 + overhangZ;
      const roofH = 0.48;
      const roofLen = wX + overhangX * 2;
      const triShape = new THREE.Shape();
      triShape.moveTo(-roofHalfZ, 0);
      triShape.lineTo(roofHalfZ, 0);
      triShape.lineTo(0, roofH);
      triShape.closePath();
      const roofGeo = new THREE.ExtrudeGeometry(triShape, { depth: roofLen, bevelEnabled: false });
      roofGeo.rotateY(Math.PI / 2);
      roofGeo.translate(-roofLen / 2, 0, 0);
      const roof = new THREE.Mesh(roofGeo, tileRoof);
      roof.position.y = 0.1 + h - 0.01;
      roof.castShadow = true;
      roof.receiveShadow = true;

      const door = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.06), woodMat);
      door.position.set(0, 0.27, wZ / 2 + 0.01);
      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.05), winMat);
      winL.position.set(-0.48, 0.44, wZ / 2 + 0.01);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.05), winMat);
      winR.position.set(0.48, 0.44, wZ / 2 + 0.01);
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.18), stoneMat);
      chim.position.set(0.52, 0.1 + h + 0.34, -0.14);
      const clayFox = createRoofFoxHeadEmblem(1.0);
      clayFox.position.set(0, 0.1 + h + 0.18, wZ / 2 + 0.05);
      grp.add(base, body, roof, door, winL, winR, chim, clayFox);
    } else if (type === 'house_stone') {
      // 石鐵大宅（佔地 2×2，氣派石牆莊園＋主廳與角塔）
      const ironRoof = new THREE.MeshStandardMaterial({ color: 0x456078, roughness: 0.55, metalness: 0.25, flatShading: true });
      const stoneWall = new THREE.MeshStandardMaterial({ color: 0xded9cf, roughness: 0.82, flatShading: true });
      const winMat = new THREE.MeshStandardMaterial({ color: 0xffe6a3, emissive: 0xffb347, emissiveIntensity: 0.5, roughness: 0.35 });
      const span = 1.76;
      const base = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, span), stoneMat);
      base.position.y = 0.08;
      base.receiveShadow = true;
      // 主宅大廳
      const mainH = 0.92;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.48, mainH, 1.18), stoneWall);
      body.position.set(0, 0.16 + mainH / 2, -0.1);
      body.castShadow = true;
      body.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.62, 4), ironRoof);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.08, 1, 0.92);
      roof.position.set(0, 0.16 + mainH + 0.3, -0.1);
      roof.castShadow = true;
      // 前庭門廊
      const porch = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.38), stoneWall);
      porch.position.set(0, 0.16 + 0.26, 0.62);
      porch.castShadow = true;
      const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.44), ironRoof);
      porchRoof.position.set(0, 0.16 + 0.55, 0.62);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.06), darkWood);
      door.position.set(0, 0.16 + 0.19, 0.82);
      // 側翼角樓
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.24, 0.52), stoneWall);
      tower.position.set(-0.56, 0.16 + 0.62, -0.52);
      tower.castShadow = true;
      const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.48, 4), ironRoof);
      towerRoof.rotation.y = Math.PI / 4;
      towerRoof.position.set(-0.56, 0.16 + 1.24 + 0.24, -0.52);
      towerRoof.castShadow = true;
      // 暖光窗戶
      for (const [wx, wy, wz] of [[-0.46, 0.62, 0.5], [0.46, 0.62, 0.5], [-0.56, 1.1, -0.25], [0.46, 0.92, 0.5]]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.05), winMat);
        win.position.set(wx, wy, wz);
        grp.add(win);
      }
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 0.2), stoneMat);
      chim.position.set(0.48, 0.16 + mainH + 0.36, -0.42);
      const stoneFox = createRoofFoxHeadEmblem(1.05);
      stoneFox.position.set(0, 0.16 + 0.72, 0.66);
      grp.add(base, body, roof, porch, porchRoof, door, tower, towerRoof, chim, stoneFox);
    } else if (type === 'bridge') {
      // 過河木橋（平鋪橋板＋兩側護欄＋水下橋墩；通行軸為 ±X，欄杆在 ±Z，按 R 可旋轉 90°）
      const deckMat = new THREE.MeshStandardMaterial({ color: 0xb67d47, roughness: 0.85, flatShading: true });
      const plankMat = new THREE.MeshStandardMaterial({ color: 0x9e6838, roughness: 0.88, flatShading: true });
      const railMat = new THREE.MeshStandardMaterial({ color: 0x7c4f28, roughness: 0.9, flatShading: true });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 0.96), deckMat);
      deck.position.y = 0.28;
      deck.castShadow = true;
      deck.receiveShadow = true;
      grp.add(deck);
      // 垂直於通行方向的木板橫紋（清楚顯示橋面道路方向）
      for (const px of [-0.36, -0.12, 0.12, 0.36]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.82), plankMat);
        slat.position.set(px, 0.35, 0);
        grp.add(slat);
      }
      for (const [px, pz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.65, 5), railMat);
        post.position.set(px, 0.24, pz);
        post.castShadow = true;
        grp.add(post);
      }
      const rail1 = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.06, 0.06), railMat);
      rail1.position.set(0, 0.52, -0.42);
      const rail2 = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.06, 0.06), railMat);
      rail2.position.set(0, 0.52, 0.42);
      grp.add(rail1, rail2);

      // 放置預覽時顯示雙向通行箭頭，提醒玩家橋面開口方向（欄杆不可穿過）
      if (extra && extra.isGhost) {
        const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
        for (const dir of [-1, 1]) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), arrowMat);
          cone.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
          cone.position.set(dir * 0.44, 0.52, 0);
          grp.add(cone);
        }
      }
    } else if (type === 'clinic') {
      // 狐狸診所（白牆＋紅十字標誌）
      const whiteWall = new THREE.MeshStandardMaterial({ color: 0xfdfdfd, roughness: 0.78, flatShading: true });
      const redCross = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.45, flatShading: true });
      const tealRoof = new THREE.MeshStandardMaterial({ color: 0x4ca6a8, roughness: 0.75, flatShading: true });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.72), whiteWall);
      body.position.y = 0.3;
      body.castShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.8), tealRoof);
      roof.position.y = 0.62;
      roof.castShadow = true;
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), redCross);
      crossH.position.set(0, 0.74, 0.28);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), redCross);
      crossV.position.set(0, 0.74, 0.28);
      const clinicFox = createRoofFoxHeadEmblem(0.68);
      clinicFox.position.set(0, 0.64, 0.42);
      grp.add(body, roof, crossH, crossV, clinicFox);
    } else if (type === 'hospital') {
      // 孤島醫院（佔地 2×1：雙開間雙層大型醫療中心＋門廊＋對稱暖光窗＋屋頂紅十字看板）
      const whiteWall = new THREE.MeshStandardMaterial({ color: 0xfafcff, roughness: 0.72, flatShading: true });
      const redCross = new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0x801018, emissiveIntensity: 0.25, flatShading: true });
      const blueTrim = new THREE.MeshStandardMaterial({ color: 0x2f7ea3, roughness: 0.65, flatShading: true });
      const winMat = new THREE.MeshStandardMaterial({ color: 0xdff5ff, emissive: 0x7bc9e8, emissiveIntensity: 0.35, roughness: 0.3 });

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.08, 0.9), stoneMat);
      plinth.position.y = 0.04;
      plinth.receiveShadow = true;

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.82, 0.78), whiteWall);
      base.position.y = 0.49;
      base.castShadow = true;
      base.receiveShadow = true;

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.12, 0.84), blueTrim);
      trim.position.y = 0.94;
      trim.castShadow = true;

      // 中央入口雨遮與雙開玻璃門
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.24), blueTrim);
      canopy.position.set(0, 0.42, 0.46);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.05), winMat);
      door.position.set(0, 0.25, 0.39);
      grp.add(plinth, base, trim, canopy, door);

      // 左右病房兩層對稱窗戶
      for (const wx of [-0.62, -0.34, 0.34, 0.62]) {
        for (const wy of [0.32, 0.66]) {
          const wFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.04), winMat);
          wFront.position.set(wx, wy, 0.39);
          const wBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.04), winMat);
          wBack.position.set(wx, wy, -0.39);
          grp.add(wFront, wBack);
        }
      }

      // 屋頂大型紅十字看板
      const signPad = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.1), whiteWall);
      signPad.position.set(0, 1.22, 0);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.14), redCross);
      crossH.position.set(0, 1.22, 0);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.14), redCross);
      crossV.position.set(0, 1.22, 0);
      const hospFox = createRoofFoxHeadEmblem(0.84);
      hospFox.position.set(0, 0.96, 0.44);
      grp.add(signPad, crossH, crossV, hospFox);
    }

    // 雙人模式隊伍小旗標（P1 橘紅 / P2 天藍）
    if (extra && extra.owner && !extra.isGhost && extra.showTeamFlag) {
      const flagColor = extra.owner === 2 ? 0x2e90fa : 0xf06529;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 0.55, 4),
        new THREE.MeshStandardMaterial({ color: 0x5c4033 })
      );
      pole.position.set(0.38, 0.85, 0.38);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.14, 0.04),
        new THREE.MeshStandardMaterial({ color: flagColor, emissive: flagColor, emissiveIntensity: 0.25 })
      );
      flag.position.set(0.48, 1.04, 0.38);
      grp.add(pole, flag);
    }

    return grp;
  }

  function cleanupBuildingAnimations(id) {
    for (let i = campfireLights.length - 1; i >= 0; i--) {
      if (campfireLights[i].buildingId === id) campfireLights.splice(i, 1);
    }
    for (let i = windmillBlades.length - 1; i >= 0; i--) {
      if (windmillBlades[i].userData && windmillBlades[i].userData.buildingId === id) windmillBlades.splice(i, 1);
    }
    for (let i = swingSeats.length - 1; i >= 0; i--) {
      if (swingSeats[i].userData && swingSeats[i].userData.buildingId === id) swingSeats.splice(i, 1);
    }
  }

  function tagBuildingMeshUserData(root, buildingId) {
    root.traverse((child) => {
      if (child.isMesh) {
        child.userData = { kind: 'building', buildingId };
      }
    });
    root.userData = { kind: 'building', buildingId };
  }

  function addOrUpdateBuildingMesh(b) {
    cleanupBuildingAnimations(b.id);
    const existing = buildingMeshes.get(b.id);
    if (existing) buildingGroup.remove(existing);

    const isUnderConstruction = b.status === 'building' || b.status === 'demolishing';
    const glbUrl = !isUnderConstruction ? getBuildingGlbUrl(b.type) : null;
    const cachedGlb = glbUrl ? getCachedGlbScene(glbUrl) : null;

    const mesh = isUnderConstruction
      ? createConstructionVisual(b.status, b.progress || 0, b)
      : cachedGlb
        ? buildNormalizedBuildingGlb(cachedGlb, b.type, b.level || 1, b)
        : createBuildingVisual(b.type, b.level || 1, b);

    const yBase = b.type === 'bridge' ? 0.02 : b.height;
    mesh.position.set(b.wx, yBase, b.wz);
    mesh.rotation.y = (((b.rotation || 0) % 4 + 4) % 4) * (Math.PI / 2);
    tagBuildingMeshUserData(mesh, b.id);
    buildingGroup.add(mesh);
    buildingMeshes.set(b.id, mesh);

    // 若尚未載好 .glb 且非已知缺檔，背景非同步載入完成後無縫替換
    if (!isUnderConstruction && !cachedGlb && glbUrl && !isGlbMissing(glbUrl)) {
      const buildingSnapshot = {
        id: b.id,
        type: b.type,
        level: b.level || 1,
        areaSize: b.areaSize
      };
      requestGlbModel(glbUrl, (loadedScene) => {
        if (!loadedScene) return;
        const current = buildingMeshes.get(buildingSnapshot.id);
        if (current !== mesh) return; // 已被拆除、更新或進入施工狀態
        const glbMesh = buildNormalizedBuildingGlb(
          loadedScene,
          buildingSnapshot.type,
          buildingSnapshot.level,
          buildingSnapshot
        );
        glbMesh.position.copy(current.position);
        glbMesh.rotation.copy(current.rotation);
        tagBuildingMeshUserData(glbMesh, buildingSnapshot.id);
        cleanupBuildingAnimations(buildingSnapshot.id);
        buildingGroup.remove(current);
        buildingGroup.add(glbMesh);
        buildingMeshes.set(buildingSnapshot.id, glbMesh);
      });
    }
  }

  function removeBuildingMesh(id) {
    cleanupBuildingAnimations(id);
    const m = buildingMeshes.get(id);
    if (m) {
      buildingGroup.remove(m);
      buildingMeshes.delete(id);
    }
  }

  // 初始物資放置區 3D 模型（木棧板＋貨箱＋木柴＋石堆＋糧桶，隨剩餘比例縮減，用完移除）
  function createInitialSupplyVisual(zone) {
    const grp = new THREE.Group();
    const palletMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.9, flatShading: true });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x634329, roughness: 0.9, flatShading: true });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd19c5a, roughness: 0.82, flatShading: true });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8f8c84, roughness: 0.9, flatShading: true });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0xe76f51, roughness: 0.85, flatShading: true });

    // 木棧板與四角定位木樁
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.9), palletMat);
    pallet.position.y = 0.03;
    pallet.receiveShadow = true;
    grp.add(pallet);

    for (const [px, pz] of [[-0.41, -0.41], [0.41, -0.41], [-0.41, 0.41], [0.41, 0.41]]) {
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.05), darkWood);
      stake.position.set(px, 0.09, pz);
      grp.add(stake);
    }

    const res = zone.resources || {};
    const total = (res.food || 0) + (res.flour || 0) + (res.wood || 0) + (res.stone || 0) + (res.iron || 0) + (res.copper || 0) + (res.clay || 0);
    const ratio = Math.max(0.15, Math.min(1, total / (zone.capacity || 160)));

    // 食物木桶＋布蓋
    if ((res.food || 0) + (res.flour || 0) > 0) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.24 * Math.max(0.5, ratio), 7), crateMat);
      barrel.position.set(-0.22, 0.06 + 0.12 * Math.max(0.5, ratio), 0.18);
      barrel.castShadow = true;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 7), clothMat);
      lid.position.set(-0.22, 0.06 + 0.24 * Math.max(0.5, ratio), 0.18);
      grp.add(barrel, lid);
    }

    // 木材堆疊
    if ((res.wood || 0) > 0) {
      const logGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6);
      const count = res.wood > 20 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const lg = new THREE.Mesh(logGeo, darkWood);
        lg.rotation.z = Math.PI / 2;
        lg.position.set(0.16, 0.11 + (i === 2 ? 0.08 : 0), -0.18 + (i === 1 ? 0.1 : i === 2 ? 0.05 : 0));
        lg.castShadow = true;
        grp.add(lg);
      }
    }

    // 石材／礦石／黏土貨箱
    if ((res.stone || 0) + (res.iron || 0) + (res.copper || 0) + (res.clay || 0) > 0) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.26), crateMat);
      crate.position.set(-0.18, 0.17, -0.18);
      crate.castShadow = true;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.1, 0), stoneMat);
      rock.position.set(0.2, 0.14, 0.2);
      rock.castShadow = true;
      grp.add(crate, rock);
    }

    return grp;
  }

  function syncInitialSupplies(supplies) {
    if (!supplyGroup) return;
    const list = Array.isArray(supplies) ? supplies : [];
    const aliveIds = new Set();
    for (const z of list) {
      if (!z || z.exhausted) continue;
      aliveIds.add(z.id);
      const old = supplyMeshes.get(z.id);
      if (old) supplyGroup.remove(old);
      const mesh = createInitialSupplyVisual(z);
      mesh.position.set(z.wx, z.height, z.wz);
      mesh.traverse((child) => {
        if (child.isMesh) child.userData = { kind: 'supply', supplyId: z.id };
      });
      mesh.userData = { kind: 'supply', supplyId: z.id };
      supplyGroup.add(mesh);
      supplyMeshes.set(z.id, mesh);
    }
    for (const [id, mesh] of supplyMeshes.entries()) {
      if (!aliveIds.has(id)) {
        supplyGroup.remove(mesh);
        supplyMeshes.delete(id);
      }
    }
  }

  function createProceduralFoxVisual(fox) {
    const grp = new THREE.Group();
    const isElder = fox.stage === 'elder';
    const isP2 = getFoxTeamKey(fox) === 'p2';
    const baseFurColor = isP2 ? (isElder ? 0xa9c4d9 : 0x76a8dc) : (isElder ? 0xd8a882 : 0xee8e52);
    const sockColor = isP2 ? 0x384d66 : 0x4e3629;
    const furMat = new THREE.MeshStandardMaterial({ color: baseFurColor, roughness: 0.88, flatShading: true });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.9, flatShading: true });
    const darkMat = new THREE.MeshStandardMaterial({ color: sockColor, roughness: 0.78, flatShading: true });
    const blushMat = new THREE.MeshStandardMaterial({ color: 0xf4a5ae, roughness: 0.9, flatShading: true });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8f5d38, roughness: 0.88, flatShading: true });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.85, flatShading: true });
    const zzzMat = new THREE.MeshStandardMaterial({ color: 0xf7fbff, emissive: 0x9ec5fe, emissiveIntensity: 0.55, roughness: 0.6 });

    // 高瘦手繪線條多關節骨架（站立總高 ~0.78，支援 7 大動作平滑切換）
    const rigRoot = new THREE.Group();
    rigRoot.name = 'rigRoot';
    grp.add(rigRoot);

    // 髖部樞軸（站立時 y=0.28，行走四肢俯下時繞此處前傾）
    const torso = new THREE.Group();
    torso.name = 'torso';
    torso.position.set(0, 0.28, 0);
    rigRoot.add(torso);

    // 修長純動物狐狸身軀＋蓬鬆奶油白胸腹毛（非人形寬肩）
    const body = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.25, 0.145), furMat));
    body.position.set(0, 0.13, 0);
    body.castShadow = true;
    torso.add(body);

    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.21, 0.05), creamMat);
    belly.position.set(0, 0.13, 0.062);
    torso.add(belly);

    const chestFluff = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.11, 5), creamMat);
    chestFluff.rotation.x = Math.PI;
    chestFluff.position.set(0, 0.21, 0.068);
    torso.add(chestFluff);

    // 頭部樞軸（位於脖頸上方 y=0.26）
    const headPivot = new THREE.Group();
    headPivot.name = 'headPivot';
    headPivot.position.set(0, 0.26, 0.02);
    torso.add(headPivot);

    const head = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.165, 0.19), furMat));
    head.position.set(0, 0.09, 0);
    head.castShadow = true;
    headPivot.add(head);

    const cheekBar = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.068, 0.145), creamMat);
    cheekBar.position.set(0, 0.048, 0.028);
    headPivot.add(cheekBar);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.064, 0.145, 4), creamMat);
    snout.rotation.x = Math.PI / 2;
    snout.rotation.y = Math.PI / 4;
    snout.position.set(0, 0.054, 0.145);
    headPivot.add(snout);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.024), darkMat);
    nose.position.set(0, 0.06, 0.212);
    headPivot.add(nose);

    const earGeo = new THREE.ConeGeometry(0.052, 0.145, 4);
    const earTipGeo = new THREE.ConeGeometry(0.028, 0.055, 4);
    for (const sx of [-1, 1]) {
      const ear = addInkOutline(new THREE.Mesh(earGeo, furMat));
      ear.position.set(sx * 0.072, 0.225, -0.01);
      ear.rotation.z = -sx * 0.14;
      ear.castShadow = true;
      const earTip = new THREE.Mesh(earTipGeo, darkMat);
      earTip.position.set(0, 0.048, 0);
      ear.add(earTip);
      headPivot.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 5), darkMat);
      eye.position.set(sx * 0.052, 0.105, 0.092);
      headPivot.add(eye);

      const blush = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.012), blushMat);
      blush.position.set(sx * 0.076, 0.072, 0.092);
      headPivot.add(blush);
    }

    // 蓬鬆長尾巴樞軸
    const tailPivot = new THREE.Group();
    tailPivot.name = 'tail';
    tailPivot.position.set(0, 0.04, -0.075);
    const tailBase = addInkOutline(new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 5), furMat));
    tailBase.rotation.x = -Math.PI * 0.68;
    tailBase.position.set(0, 0.03, -0.11);
    tailBase.castShadow = true;
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.12, 5), creamMat);
    tailTip.rotation.x = -Math.PI * 0.68;
    tailTip.position.set(0, 0.068, -0.235);
    tailPivot.add(tailBase, tailTip);
    torso.add(tailPivot);

    // 純動物細小前爪與後腿（帶經典深棕小腳襪，非長人類手臂）
    function makeLimb(isArm) {
      const pivot = new THREE.Group();
      const upperLen = isArm ? 0.1 : 0.14;
      const lowerLen = isArm ? 0.085 : 0.11;
      const thickness = isArm ? 0.042 : 0.05;
      const upper = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(thickness, upperLen, thickness), furMat));
      upper.position.y = -upperLen / 2;
      upper.castShadow = true;
      const lower = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(thickness * 0.96, lowerLen, thickness * 0.96), darkMat));
      lower.position.y = -upperLen - lowerLen / 2 + 0.005;
      lower.castShadow = true;
      pivot.add(upper, lower);
      return pivot;
    }

    const armL = makeLimb(true);
    armL.name = 'armL';
    armL.position.set(-0.072, 0.21, 0.045);
    const armR = makeLimb(true);
    armR.name = 'armR';
    armR.position.set(0.072, 0.21, 0.045);
    torso.add(armL, armR);

    // 砍樹小斧頭（附在右手末端，chop 動作時顯示）
    const axeProp = new THREE.Group();
    axeProp.name = 'axeProp';
    axeProp.position.set(0, -0.22, 0.04);
    const axeHandle = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.24, 0.024), woodMat);
    axeHandle.position.set(0, 0.06, 0.06);
    axeHandle.rotation.x = Math.PI * 0.36;
    const axeHead = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.085, 0.11), stoneMat));
    axeHead.position.set(0, 0.13, 0.16);
    axeProp.add(axeHandle, axeHead);
    axeProp.visible = false;
    armR.add(axeProp);

    // 煮飯木湯勺（附在右手末端，cook 動作時顯示）
    const ladleProp = new THREE.Group();
    ladleProp.name = 'ladleProp';
    ladleProp.position.set(0, -0.22, 0.04);
    const ladleStick = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.28, 0.022), woodMat);
    ladleStick.position.set(0, 0.02, 0.09);
    ladleStick.rotation.x = Math.PI * 0.42;
    const ladleCup = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), woodMat);
    ladleCup.scale.set(1, 0.6, 1.2);
    ladleCup.position.set(0, 0.06, 0.22);
    ladleProp.add(ladleStick, ladleCup);
    ladleProp.visible = false;
    armR.add(ladleProp);

    // 細長雙腿（掛在 rigRoot 髖部 y=0.28，向下觸地 y=0）
    const legL = makeLimb(false);
    legL.name = 'legL';
    legL.position.set(-0.052, 0.28, 0);
    const legR = makeLimb(false);
    legR.name = 'legR';
    legR.position.set(0.052, 0.28, 0);
    rigRoot.add(legL, legR);

    // 睡覺浮動 Zzz 提示粒子
    const zzzGroup = new THREE.Group();
    zzzGroup.name = 'zzzGroup';
    for (let i = 0; i < 3; i++) {
      const zDot = new THREE.Mesh(new THREE.BoxGeometry(0.04 + i * 0.015, 0.04 + i * 0.015, 0.02), zzzMat);
      zDot.position.set(0.06 + i * 0.055, 0.32 + i * 0.1, 0.02);
      zzzGroup.add(zDot);
    }
    zzzGroup.visible = false;
    grp.add(zzzGroup);

    return {
      group: grp,
      furMat,
      parts: { rigRoot, torso, headPivot, tailPivot, armL, armR, legL, legR, axeProp, ladleProp, zzzGroup }
    };
  }

  function playFoxGlbAction(animCtrl, actionName) {
    if (!animCtrl || !animCtrl.actions) return;
    const wanted = (actionName || 'idle_stand').toLowerCase();
    const fallbackOrder = [
      wanted,
      wanted === 'sleep' ? 'lie_down' : null,
      wanted === 'cook' ? 'chop' : null,
      wanted === 'carry' ? 'walk_quadruped' : null,
      'idle_stand',
      'idle'
    ].filter(Boolean);

    let targetKey = null;
    for (const key of fallbackOrder) {
      if (animCtrl.actions[key]) {
        targetKey = key;
        break;
      }
    }
    if (!targetKey) {
      const keys = Object.keys(animCtrl.actions);
      if (keys.length) targetKey = keys[0];
    }
    if (!targetKey || animCtrl.currentName === targetKey) return;

    const nextAct = animCtrl.actions[targetKey];
    const prevAct = animCtrl.currentName ? animCtrl.actions[animCtrl.currentName] : null;
    nextAct.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prevAct && prevAct !== nextAct) {
      prevAct.crossFadeTo(nextAct, 0.22, false);
    }
    animCtrl.currentName = targetKey;
  }

  function createGlbActionProps() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8f5d38, roughness: 0.88, flatShading: true });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.85, flatShading: true });
    const zzzMat = new THREE.MeshStandardMaterial({ color: 0xf7fbff, emissive: 0x9ec5fe, emissiveIntensity: 0.55, roughness: 0.6 });

    const holder = new THREE.Group();
    holder.name = 'glbProps';

    const axeProp = new THREE.Group();
    axeProp.position.set(0.14, 0.36, 0.14);
    const axeHandle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.28, 0.026), woodMat);
    axeHandle.position.set(0, 0.1, 0.06);
    axeHandle.rotation.x = Math.PI * 0.25;
    const axeHead = addInkOutline(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.12), stoneMat));
    axeHead.position.set(0, 0.2, 0.14);
    axeProp.add(axeHandle, axeHead);
    axeProp.visible = false;
    holder.add(axeProp);

    const ladleProp = new THREE.Group();
    ladleProp.position.set(0.12, 0.34, 0.16);
    const ladleStick = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.3, 0.024), woodMat);
    ladleStick.position.set(0, 0.06, 0.1);
    ladleStick.rotation.x = Math.PI * 0.38;
    const ladleCup = new THREE.Mesh(new THREE.SphereGeometry(0.046, 6, 5), woodMat);
    ladleCup.scale.set(1, 0.6, 1.2);
    ladleCup.position.set(0, 0.1, 0.24);
    ladleProp.add(ladleStick, ladleCup);
    ladleProp.visible = false;
    holder.add(ladleProp);

    const zzzGroup = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const zDot = new THREE.Mesh(new THREE.BoxGeometry(0.042 + i * 0.015, 0.042 + i * 0.015, 0.02), zzzMat);
      zDot.position.set(0.08 + i * 0.055, 0.38 + i * 0.1, 0.02);
      zzzGroup.add(zDot);
    }
    zzzGroup.visible = false;
    holder.add(zzzGroup);

    return { holder, axeProp, ladleProp, zzzGroup };
  }

  function applyFoxGlbToGroup(grp, fox) {
    const visualRoot = grp.getObjectByName('foxVisualRoot');
    if (!visualRoot) return;
    const candidates = getFoxModelCandidates(fox);
    const walkCandidates = getFoxWalkModelCandidates(fox);
    const expectedStage = fox.stage;
    const expectedTeam = getFoxTeamKey(fox);

    const mountStandGlb = (templateScene, loadedUrl) => {
      if (!templateScene) return;
      if (foxMeshes.get(fox.id) !== grp) return;
      if (grp.userData.stage !== expectedStage || getFoxTeamKey(grp.userData) !== expectedTeam) return;
      if (grp.userData.glbUrl === loadedUrl) return;

      while (visualRoot.children.length) visualRoot.remove(visualRoot.children[0]);
      const anims = getCachedGlbAnimations(loadedUrl);
      const standGlb = buildNormalizedFoxGlb(templateScene, anims, FOX_GLB_TARGET_HEIGHT);
      standGlb.traverse((c) => {
        if (c.isMesh) c.userData = { kind: 'fox', foxId: fox.id };
      });
      visualRoot.add(standGlb);

      const props = createGlbActionProps();
      visualRoot.add(props.holder);

      grp.userData.glbUrl = loadedUrl;
      grp.userData.standGlb = standGlb;
      grp.userData.walkGlb = null;
      grp.userData.glbProps = props;
      grp.userData.procParts = null;
      grp.userData.animCtrl = standGlb.userData.animCtrl || null;
      grp.userData.badgeBaseY = FOX_GLB_TARGET_HEIGHT + 0.16;

      const carryBox = grp.getObjectByName('carryBox');
      if (carryBox) carryBox.position.set(0, FOX_GLB_TARGET_HEIGHT * 0.56, 0.22);
      const sickBadge = grp.getObjectByName('sickBadge');
      if (sickBadge) sickBadge.position.y = grp.userData.badgeBaseY;

      // 同步載入四足行走款純動物狐狸（walk_quadruped / lie_down / sleep 自動無縫切換）
      requestFirstAvailableGlb(walkCandidates, (walkScene, walkUrl) => {
        if (!walkScene || foxMeshes.get(fox.id) !== grp || grp.userData.glbUrl !== loadedUrl) return;
        const walkAnims = getCachedGlbAnimations(walkUrl);
        const walkGlb = buildNormalizedFoxGlb(walkScene, walkAnims, FOX_WALK_GLB_TARGET_HEIGHT);
        walkGlb.traverse((c) => {
          if (c.isMesh) c.userData = { kind: 'fox', foxId: fox.id };
        });
        walkGlb.visible = false;
        visualRoot.add(walkGlb);
        grp.userData.walkGlb = walkGlb;
      });
    };

    requestFirstAvailableGlb(candidates, mountStandGlb);
  }

  function createFoxMesh(fox) {
    const grp = new THREE.Group();
    const visualRoot = new THREE.Group();
    visualRoot.name = 'foxVisualRoot';
    grp.add(visualRoot);

    const proc = createProceduralFoxVisual(fox);
    visualRoot.add(proc.group);

    const carryBox = addInkOutline(new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.15, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xd9a15b, roughness: 0.82, flatShading: true })
    ));
    carryBox.position.set(0, 0.5, 0.18);
    carryBox.visible = false;
    carryBox.name = 'carryBox';
    grp.add(carryBox);

    // 生病提示紅點
    const sickBadge = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0xc1121f, emissiveIntensity: 0.7 })
    );
    sickBadge.position.set(0, 0.92, 0);
    sickBadge.visible = false;
    sickBadge.name = 'sickBadge';
    grp.add(sickBadge);

    grp.traverse((c) => {
      if (c.isMesh) c.userData = { kind: 'fox', foxId: fox.id };
    });
    grp.userData = {
      kind: 'fox',
      foxId: fox.id,
      stage: fox.stage,
      owner: fox.owner || 1,
      team: fox.team,
      furMat: proc.furMat,
      procParts: proc.parts,
      animCtrl: null,
      glbUrl: null,
      badgeBaseY: 0.92
    };

    const stageCfg = window.GAME_CONFIG.LIFE_STAGES[fox.stage];
    grp.scale.setScalar(stageCfg.scale);
    grp.position.set(fox.x, fox.y || 0.55, fox.z);
    foxGroup.add(grp);
    foxMeshes.set(fox.id, grp);

    // 若對應狐狸 .glb 已快取會立刻替換；尚未載好則背景載入後無縫替換
    applyFoxGlbToGroup(grp, fox);
  }

  function animateProceduralFox(parts, action, foxId, isMoving) {
    const t = clockTime;
    const phase = t * 10 + foxId * 1.7;
    const smooth = 0.24;
    const lerp = (cur, dst) => cur + (dst - cur) * smooth;

    let rootY = 0;
    let rootRotZ = 0;
    let torsoRotX = 0;
    let torsoRotY = 0;
    let headRotX = 0;
    let headRotY = 0;
    let armLX = 0;
    let armRX = 0;
    let armLZ = 0.18;
    let armRZ = -0.18;
    let legLX = 0;
    let legRX = 0;
    let tailX = 0;
    let tailY = Math.sin(t * 5.2 + foxId) * 0.24;

    parts.axeProp.visible = action === 'chop';
    parts.ladleProp.visible = action === 'cook';
    parts.zzzGroup.visible = action === 'sleep';

    if (action === 'walk_quadruped') {
      // 四肢奔走：身體水平俯下、頭抬平看前方、前後四肢對角交錯擺動
      const stride = Math.sin(phase * 1.25);
      rootY = -0.1 + Math.abs(Math.sin(phase * 1.25)) * 0.045;
      torsoRotX = 1.32;
      headRotX = -1.12;
      armLX = -1.28 + stride * 0.62;
      armRX = -1.28 - stride * 0.62;
      armLZ = 0.04;
      armRZ = -0.04;
      legLX = -stride * 0.68;
      legRX = stride * 0.68;
      tailX = -0.55;
      tailY = Math.sin(phase * 1.1) * 0.35;
    } else if (action === 'lie_down') {
      // 趴下歇息：四肢收攏貼地、頭微抬張望
      rootY = -0.22;
      torsoRotX = 1.42;
      headRotX = -1.18;
      headRotY = Math.sin(t * 1.3 + foxId) * 0.25;
      armLX = -2.4;
      armRX = -2.4;
      armLZ = 0.1;
      armRZ = -0.1;
      legLX = -1.25;
      legRX = -1.25;
      tailX = -0.7;
      tailY = Math.sin(t * 2.4 + foxId) * 0.22;
    } else if (action === 'sleep') {
      // 睡覺：低頭趴臥蜷縮＋慢呼吸＋浮動 Zzz
      const breath = Math.sin(t * 2.2 + foxId) * 0.015;
      rootY = -0.23 + breath;
      rootRotZ = 0.14;
      torsoRotX = 1.48;
      headRotX = -0.78;
      headRotY = 0.35;
      armLX = -2.35;
      armRX = -2.35;
      armLZ = 0.18;
      armRZ = -0.18;
      legLX = -1.35;
      legRX = -1.35;
      tailX = -0.6;
      tailY = 0.55;
      parts.zzzGroup.children.forEach((z, idx) => {
        const cycle = (t * 0.75 + idx * 0.33 + foxId * 0.2) % 1;
        z.position.y = 0.24 + cycle * 0.34;
        z.position.x = 0.06 + Math.sin(cycle * Math.PI * 2) * 0.04 + idx * 0.03;
        const sc = 0.65 + cycle * 0.55;
        z.scale.setScalar(sc);
      });
    } else if (action === 'chop') {
      // 砍樹／施工：站立高舉手斧反覆揮砍
      const swing = Math.sin(t * 9.5 + foxId);
      rootY = Math.max(0, swing) * 0.025;
      torsoRotX = 0.12 + Math.max(0, -swing) * 0.22;
      torsoRotY = swing * 0.14;
      armRX = -2.05 + (swing + 1) * 0.78;
      armLX = -1.25 + (swing + 1) * 0.45;
      armLZ = 0.12;
      armRZ = -0.12;
      legLX = -0.12;
      legRX = 0.12;
      tailY = Math.sin(t * 9.5 + foxId) * 0.32;
    } else if (action === 'cook') {
      // 煮飯：站立持木勺畫圓攪拌大鍋
      const stir = t * 6.2 + foxId;
      torsoRotX = 0.1;
      headRotX = 0.14 + Math.sin(stir * 0.5) * 0.08;
      armRX = -1.15 + Math.sin(stir) * 0.22;
      armRZ = -0.15 + Math.cos(stir) * 0.24;
      armLX = -0.88 + Math.cos(stir) * 0.12;
      armLZ = 0.18;
      tailY = Math.sin(stir * 0.8) * 0.3;
    } else if (action === 'carry') {
      // 搬運：雙腳直立小跑步、雙手前舉托箱
      const step = isMoving ? Math.sin(phase * 1.15) : 0;
      rootY = isMoving ? Math.abs(step) * 0.05 : 0;
      torsoRotX = 0.08;
      armLX = -1.25;
      armRX = -1.25;
      armLZ = 0.06;
      armRZ = -0.06;
      legLX = step * 0.52;
      legRX = -step * 0.52;
      tailX = 0.15;
    } else {
      // idle_stand：不動時直立雙腳站立、微呼吸與輕輕張望
      rootY = Math.sin(t * 2.6 + foxId) * 0.01;
      headRotY = Math.sin(t * 1.1 + foxId * 2.1) * 0.22;
      armLX = Math.sin(t * 2.6 + foxId) * 0.05;
      armRX = -Math.sin(t * 2.6 + foxId) * 0.05;
    }

    parts.rigRoot.position.y = lerp(parts.rigRoot.position.y, rootY);
    parts.rigRoot.rotation.z = lerp(parts.rigRoot.rotation.z, rootRotZ);
    parts.torso.rotation.x = lerp(parts.torso.rotation.x, torsoRotX);
    parts.torso.rotation.y = lerp(parts.torso.rotation.y, torsoRotY);
    parts.headPivot.rotation.x = lerp(parts.headPivot.rotation.x, headRotX);
    parts.headPivot.rotation.y = lerp(parts.headPivot.rotation.y, headRotY);
    parts.armL.rotation.x = lerp(parts.armL.rotation.x, armLX);
    parts.armR.rotation.x = lerp(parts.armR.rotation.x, armRX);
    parts.armL.rotation.z = lerp(parts.armL.rotation.z, armLZ);
    parts.armR.rotation.z = lerp(parts.armR.rotation.z, armRZ);
    parts.legL.rotation.x = lerp(parts.legL.rotation.x, legLX);
    parts.legR.rotation.x = lerp(parts.legR.rotation.x, legRX);
    parts.tailPivot.rotation.x = lerp(parts.tailPivot.rotation.x, tailX);
    parts.tailPivot.rotation.y = lerp(parts.tailPivot.rotation.y, tailY);
  }

  function syncFoxes(foxes) {
    const aliveIds = new Set(foxes.map((f) => f.id));
    for (const [id, mesh] of foxMeshes.entries()) {
      if (!aliveIds.has(id)) {
        foxGroup.remove(mesh);
        foxMeshes.delete(id);
      }
    }

    for (const fox of foxes) {
      let mesh = foxMeshes.get(fox.id);
      if (!mesh) {
        createFoxMesh(fox);
        mesh = foxMeshes.get(fox.id);
      }

      if (mesh.userData.stage !== fox.stage) {
        mesh.userData.stage = fox.stage;
        const sc = window.GAME_CONFIG.LIFE_STAGES[fox.stage].scale;
        mesh.scale.setScalar(sc);
        const isP2 = getFoxTeamKey(fox) === 'p2';
        if (mesh.userData.furMat) {
          mesh.userData.furMat.color.setHex(
            isP2 ? (fox.stage === 'elder' ? 0xa9c4d9 : 0x76a8dc) : (fox.stage === 'elder' ? 0xd8a882 : 0xee8e52)
          );
        }
        applyFoxGlbToGroup(mesh, fox);
      }

      const action = fox.action || (
        fox.sleepingOutside ? 'sleep'
          : fox.carrying > 0 ? 'carry'
            : fox.isMoving ? 'walk_quadruped'
              : 'idle_stand'
      );

      mesh.position.set(fox.x, fox.y || 0.55, fox.z);
      mesh.rotation.y = fox.facing || 0;

      if (mesh.userData.animCtrl) {
        // 已載入帶骨架動畫之 .glb：交給 AnimationMixer 切換 7 大動作
        mesh.rotation.x = 0;
        mesh.rotation.z = 0;
        playFoxGlbAction(mesh.userData.animCtrl, action);
      } else if (mesh.userData.procParts) {
        // 純動物多關節程式狐狸：完整播放 7 大動作
        mesh.rotation.x = 0;
        mesh.rotation.z = 0;
        animateProceduralFox(mesh.userData.procParts, action, fox.id, !!fox.isMoving);
      } else if (mesh.userData.standGlb) {
        // 雙姿態純動物 3D .glb 狐狸：待命／工作用後腳站立款，行走／趴下／睡覺自動切換四足真狐狸！
        const standGlb = mesh.userData.standGlb;
        const walkGlb = mesh.userData.walkGlb;
        const props = mesh.userData.glbProps;
        const t = clockTime;
        const phase = t * 12 + fox.id * 1.7;
        const useWalk = (action === 'walk_quadruped' || action === 'lie_down' || action === 'sleep') && !!walkGlb;
        standGlb.visible = !useWalk;
        if (walkGlb) walkGlb.visible = useWalk;

        const activeModel = useWalk ? walkGlb : standGlb;
        activeModel.position.set(0, 0, 0);
        activeModel.rotation.set(0, 0, 0);
        activeModel.scale.set(1, 1, 1);
        mesh.rotation.x = 0;
        mesh.rotation.z = 0;

        if (props) {
          props.axeProp.visible = action === 'chop';
          props.ladleProp.visible = action === 'cook';
          props.zzzGroup.visible = action === 'sleep';
        }

        if (action === 'walk_quadruped') {
          activeModel.position.y = Math.abs(Math.sin(phase)) * 0.07;
          activeModel.rotation.x = Math.sin(phase) * 0.11;
          activeModel.rotation.z = Math.cos(phase * 0.5) * 0.05;
        } else if (action === 'lie_down') {
          activeModel.position.y = -0.09;
          activeModel.scale.set(1.04, 0.78 + Math.sin(t * 2.4 + fox.id) * 0.02, 1.04);
        } else if (action === 'sleep') {
          activeModel.position.y = -0.11;
          activeModel.rotation.z = 0.36;
          activeModel.scale.set(1.05, 0.76 + Math.sin(t * 2.1 + fox.id) * 0.03, 1.05);
          if (props) {
            props.zzzGroup.children.forEach((z, idx) => {
              const cycle = (t * 0.75 + idx * 0.33 + fox.id * 0.2) % 1;
              z.position.y = 0.28 + cycle * 0.34;
              z.position.x = 0.08 + Math.sin(cycle * Math.PI * 2) * 0.04 + idx * 0.03;
              z.scale.setScalar(0.65 + cycle * 0.55);
            });
          }
        } else if (action === 'chop') {
          const swing = Math.sin(t * 9.5 + fox.id);
          activeModel.rotation.x = 0.08 + Math.max(0, -swing) * 0.16;
          activeModel.position.y = Math.max(0, swing) * 0.025;
          if (props) {
            props.axeProp.rotation.x = -0.85 + (swing + 1) * 0.95;
          }
        } else if (action === 'cook') {
          const stir = t * 6.2 + fox.id;
          activeModel.rotation.x = 0.08;
          activeModel.rotation.z = Math.sin(stir * 0.5) * 0.05;
          if (props) {
            props.ladleProp.position.x = 0.12 + Math.cos(stir) * 0.05;
            props.ladleProp.position.z = 0.16 + Math.sin(stir) * 0.05;
            props.ladleProp.rotation.z = Math.cos(stir) * 0.28;
          }
        } else if (action === 'carry') {
          const step = fox.isMoving ? Math.sin(phase) : 0;
          activeModel.position.y = fox.isMoving ? Math.abs(step) * 0.055 : 0;
          activeModel.rotation.z = step * 0.06;
        } else {
          // idle_stand：後腳直立純動物小狐狸輕微呼吸與悠閒微晃
          activeModel.scale.set(1, 1 + Math.sin(t * 2.6 + fox.id) * 0.022, 1);
          activeModel.rotation.y = Math.sin(t * 1.1 + fox.id * 2.1) * 0.12;
        }
      } else {
        // 靜態未綁骨 .glb 降級微動回饋
        const isQuad = action === 'walk_quadruped';
        const isRest = action === 'lie_down' || action === 'sleep';
        const bounce = fox.isMoving ? Math.abs(Math.sin(clockTime * 11 + fox.id)) * 0.1 : 0;
        const drop = isRest ? -0.14 : isQuad ? -0.05 : 0;
        mesh.position.y = (fox.y || 0.55) + bounce + drop;
        mesh.rotation.x = isQuad ? 0.55 : action === 'chop' ? Math.sin(clockTime * 9 + fox.id) * 0.25 : 0;
        mesh.rotation.z = isRest ? 0.85 : action === 'cook' ? Math.sin(clockTime * 6 + fox.id) * 0.12 : 0;
      }

      const carry = mesh.getObjectByName('carryBox');
      if (carry) carry.visible = fox.carrying > 0;

      const sickBadge = mesh.getObjectByName('sickBadge');
      if (sickBadge) {
        sickBadge.visible = !!fox.isSick;
        const badgeBaseY = mesh.userData.badgeBaseY || 0.92;
        if (fox.isSick) sickBadge.position.y = badgeBaseY + Math.sin(clockTime * 6 + fox.id) * 0.06;
      }
    }
  }

  function applySeason(seasonIdx) {
    currentSeasonIdx = seasonIdx;
    const s = window.GAME_CONFIG.SEASONS[seasonIdx];

    scene.background.setHex(s.sky);
    scene.fog.color.setHex(s.fog);
    dirLight.color.setHex(s.sunColor);
    dirLight.intensity = s.sunIntensity;
    hemiLight.color.setHex(s.hemiSky);
    hemiLight.groundColor.setHex(s.hemiGround);
    oceanMesh.material.color.setHex(s.water);

    paintTerrainForSeason(seasonIdx);

    for (const item of foliageMeshes) {
      item.mesh.material.color.setHex(s.foliage[item.colorIndex % s.foliage.length]);
    }

    if (particleSystem) {
      const pColors = [0xffc8dd, 0xfff3b0, 0xe87a38, 0xffffff];
      const pSizes = [0.22, 0.12, 0.24, 0.28];
      particleSystem.material.color.setHex(pColors[seasonIdx]);
      particleSystem.material.size = pSizes[seasonIdx];
      particleSystem.material.opacity = seasonIdx === 1 ? 0.35 : 0.85;
    }

    applyTimeOfDay(currentDayProgress);
  }

  // 依據一天進度 (0..1) 動態切換黎明、白天、黃昏、夜晚的天空、太陽/月亮、星空與光影
  const _tmpColA = new THREE.Color();
  const _tmpColB = new THREE.Color();
  const _nightSky = new THREE.Color(0x0f1a36);
  const _nightFog = new THREE.Color(0x162447);
  const _duskSky = new THREE.Color(0xf28b5b);
  const _duskFog = new THREE.Color(0xe89872);
  const _dawnSky = new THREE.Color(0xf7b999);
  const _dawnFog = new THREE.Color(0xf5c8a8);
  const _moonLightCol = new THREE.Color(0x9bbcff);
  const _duskSunCol = new THREE.Color(0xff9b54);
  const _nightHemiSky = new THREE.Color(0x2d4375);
  const _nightHemiGround = new THREE.Color(0x1a2638);
  const _nightOcean = new THREE.Color(0x183a54);

  function applyTimeOfDay(dayProgress) {
    if (!scene || !dirLight || !hemiLight) return;
    const p = ((dayProgress % 1) + 1) % 1;
    currentDayProgress = p;
    const s = window.GAME_CONFIG.SEASONS[currentSeasonIdx] || window.GAME_CONFIG.SEASONS[0];

    // 太陽高度角：p=0.04 日出、p=0.35 正午最高、p=0.66 日落、p=0.84 午夜最深
    const sunAngle = (p - 0.04) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);

    // 計算白晝權重 dayF、黃昏/黎明權重 twilightF、黑夜權重 nightF
    const dayF = Math.max(0, Math.min(1, (sunY + 0.12) / 0.52));
    const nightF = Math.max(0, Math.min(1, (-sunY - 0.05) / 0.42));
    const twilightF = Math.max(0, 1 - Math.abs(sunY - 0.04) / 0.34);
    const isDawn = sunX > 0;
    currentNightFactor = nightF;

    // 1. 天空與霧氣色彩漸變
    _tmpColA.setHex(s.sky);
    _tmpColB.copy(isDawn ? _dawnSky : _duskSky);
    _tmpColA.lerp(_tmpColB, twilightF * 0.72);
    _tmpColA.lerp(_nightSky, nightF * 0.94);
    scene.background.copy(_tmpColA);

    _tmpColA.setHex(s.fog);
    _tmpColB.copy(isDawn ? _dawnFog : _duskFog);
    _tmpColA.lerp(_tmpColB, twilightF * 0.68);
    _tmpColA.lerp(_nightFog, nightF * 0.92);
    scene.fog.color.copy(_tmpColA);

    // 2. 海水隨天色變深
    if (oceanMesh && oceanMesh.material) {
      _tmpColA.setHex(s.water);
      _tmpColA.lerp(_nightOcean, nightF * 0.72);
      oceanMesh.material.color.copy(_tmpColA);
    }

    // 3. 太陽與月亮軌道位置
    const orbitR = 54;
    if (sunMesh) {
      sunMesh.position.set(sunX * orbitR, sunY * orbitR * 0.85, -24);
      sunMesh.visible = sunY > -0.18;
      sunMesh.material.color.setHex(twilightF > 0.45 ? 0xffb35c : 0xfff0a8);
    }
    if (moonMesh) {
      moonMesh.position.set(-sunX * orbitR, -sunY * orbitR * 0.85, -24);
      moonMesh.visible = sunY < 0.16;
    }

    // 4. 星空透明度（入夜漸現）
    if (starField && starField.material) {
      starField.material.opacity = Math.max(0, (nightF - 0.15) / 0.85) * 0.9;
    }

    // 5. 方向光（白天由太陽照射，夜晚改由月亮冷光照射）
    if (sunY >= 0) {
      dirLight.position.set(sunX * 26, Math.max(6, sunY * 32), 14);
      _tmpColA.setHex(s.sunColor).lerp(_duskSunCol, twilightF * 0.7);
      dirLight.color.copy(_tmpColA);
      dirLight.intensity = s.sunIntensity * (0.42 + 0.58 * dayF);
    } else {
      dirLight.position.set(-sunX * 24, Math.max(7, -sunY * 26), 14);
      dirLight.color.copy(_moonLightCol);
      dirLight.intensity = 0.28 + 0.18 * nightF;
    }

    // 6. 半球光與環境光
    _tmpColA.setHex(s.hemiSky).lerp(_nightHemiSky, nightF * 0.85);
    hemiLight.color.copy(_tmpColA);
    _tmpColA.setHex(s.hemiGround).lerp(_nightHemiGround, nightF * 0.82);
    hemiLight.groundColor.copy(_tmpColA);
    hemiLight.intensity = 0.78 - nightF * 0.42;

    if (ambientLight) {
      ambientLight.intensity = 0.26 - nightF * 0.1;
    }
  }

  function showRangeIndicator(wx, wz, y, radius, colorHex) {
    hideRangeIndicator();
    if (!radius || radius <= 0) return;
    const grp = new THREE.Group();
    const fillGeo = new THREE.CircleGeometry(radius, 48);
    const fillMat = new THREE.MeshBasicMaterial({
      color: colorHex || 0x4ea8de,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.rotation.x = -Math.PI / 2;

    const ringGeo = new THREE.RingGeometry(radius - 0.14, radius, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex || 0x2b82c9,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;

    grp.add(fill, ring);
    grp.position.set(wx, (y || 0.6) + 0.12, wz);
    rangeIndicator = grp;
    scene.add(rangeIndicator);
  }

  function hideRangeIndicator() {
    if (rangeIndicator) {
      scene.remove(rangeIndicator);
      rangeIndicator = null;
    }
  }

  function clearBatchPreview() {
    if (!batchPreviewGroup) return;
    while (batchPreviewGroup.children.length) {
      batchPreviewGroup.remove(batchPreviewGroup.children[0]);
    }
  }

  function updateBatchPreview(items) {
    clearBatchPreview();
    if (!items || !items.length) return;
    const matOk = new THREE.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.52, side: THREE.DoubleSide });
    const matNoFund = new THREE.MeshBasicMaterial({ color: 0xffb338, transparent: true, opacity: 0.48, side: THREE.DoubleSide });
    const matBad = new THREE.MeshBasicMaterial({ color: 0xf0544f, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
    const boxEdgeMatOk = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55 });

    for (const it of items) {
      const tile = it.tile;
      if (!tile) continue;
      const sz = it.areaSize || 1;
      const bw = it.w || sz;
      const bh = it.h || sz;
      const rot = it.rotation || 0;
      let cx = tile.wx;
      let cz = tile.wz;
      let ch = tile.height;
      if ((bw > 1 || bh > 1) && window.FoxSim) {
        const fp = window.FoxSim.getFootprintTiles(tile, sz, rot, ghostBuildingType);
        if (fp && fp.length) {
          cx = fp.reduce((s, t) => s + t.wx, 0) / fp.length;
          cz = fp.reduce((s, t) => s + t.wz, 0) / fp.length;
          ch = fp.reduce((s, t) => s + t.height, 0) / fp.length;
        }
      }
      const wX = bw * 0.94;
      const wZ = bh * 0.94;
      const h = it.state === 'ok' ? 0.28 : 0.14;
      const geo = new THREE.BoxGeometry(wX, h, wZ);
      const mat = it.state === 'ok' ? matOk : it.state === 'nofund' ? matNoFund : matBad;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, ch + h / 2 + 0.04, cz);
      batchPreviewGroup.add(mesh);

      if (it.state === 'ok') {
        const wire = new THREE.Mesh(geo, boxEdgeMatOk);
        wire.position.copy(mesh.position);
        batchPreviewGroup.add(wire);
      }
    }
  }

  function setBatchDrawMode(enabled) {
    batchDrawLocked = !!enabled;
  }

  function cancelDragBuild(silent) {
    if (dragBuild.timer) {
      clearTimeout(dragBuild.timer);
      dragBuild.timer = null;
    }
    const wasActive = dragBuild.active;
    dragBuild.active = false;
    dragBuild.startTile = null;
    dragBuild.endTile = null;
    clearBatchPreview();
    if (wasActive && !silent && onDragBuildCancelCb) {
      onDragBuildCancelCb();
    }
  }

  function setPlacementGhost(buildingType, areaSize, rotation) {
    if (ghostMesh) {
      scene.remove(ghostMesh);
      ghostMesh = null;
    }
    lastGhostTint = null;
    cancelDragBuild(true);
    ghostBuildingType = buildingType || null;
    ghostAreaSize = areaSize || 1;
    ghostRotation = ((rotation || 0) % 4 + 4) % 4;
    hideRangeIndicator();
    buildGridGroup.visible = !!buildingType;
    if (!buildingType) return;

    refreshBuildGridColors(buildingType);
    const ghostRoot = new THREE.Group();
    const ghostBody = new THREE.Group();
    ghostBody.name = 'ghostBody';
    ghostRoot.add(ghostBody);

    const glbUrl = getBuildingGlbUrl(buildingType);
    const cachedGlb = getCachedGlbScene(glbUrl);
    const initialVisual = cachedGlb
      ? buildNormalizedBuildingGlb(cachedGlb, buildingType, 1, { areaSize: ghostAreaSize, isGhost: true })
      : createBuildingVisual(buildingType, 1, { areaSize: ghostAreaSize, isGhost: true });
    applyGhostMaterial(initialVisual, 0.68);
    ghostBody.add(initialVisual);

    // 正面方向指示箭頭（讓玩家旋轉時一眼看清設施朝向）
    const def = window.GAME_CONFIG.BUILDINGS[buildingType];
    const baseD = (def && def.scalableArea) ? ghostAreaSize : ((def && def.footprintH) || 1);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92 });
    const arrowCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), arrowMat);
    arrowCone.rotation.x = Math.PI / 2;
    arrowCone.position.set(0, 0.16, baseD * 0.5 + 0.24);
    arrowCone.userData.isGhostArrow = true;
    ghostRoot.add(arrowCone);

    ghostMesh = ghostRoot;
    ghostMesh.rotation.y = ghostRotation * (Math.PI / 2);
    ghostMesh.visible = false;
    scene.add(ghostMesh);

    if (!cachedGlb && !isGlbMissing(glbUrl)) {
      const targetType = buildingType;
      const targetArea = ghostAreaSize;
      requestGlbModel(glbUrl, (loadedScene) => {
        if (!loadedScene || ghostMesh !== ghostRoot || ghostBuildingType !== targetType) return;
        while (ghostBody.children.length) ghostBody.remove(ghostBody.children[0]);
        const glbVisual = buildNormalizedBuildingGlb(loadedScene, targetType, 1, { areaSize: targetArea, isGhost: true });
        applyGhostMaterial(glbVisual, 0.68);
        if (lastGhostTint !== null) applyGhostTint(glbVisual, lastGhostTint);
        ghostBody.add(glbVisual);
      });
    }
  }

  function updatePlacementGhost(tile, isValid, rotation) {
    if (!ghostMesh) return;
    if (typeof rotation === 'number') {
      ghostRotation = ((rotation % 4) + 4) % 4;
    }
    if (!tile) {
      ghostMesh.visible = false;
      hideRangeIndicator();
      return;
    }
    ghostMesh.visible = true;
    const def = ghostBuildingType ? window.GAME_CONFIG.BUILDINGS[ghostBuildingType] : null;
    let gx = tile.wx;
    let gz = tile.wz;
    let gh = tile.height;
    if (def && window.FoxSim) {
      const dims = window.FoxSim.getFootprintDims(ghostBuildingType, ghostAreaSize, ghostRotation);
      if (dims.w > 1 || dims.h > 1) {
        const fp = window.FoxSim.getFootprintTiles(tile, ghostAreaSize, ghostRotation, ghostBuildingType);
        if (fp && fp.length) {
          gx = fp.reduce((s, t) => s + t.wx, 0) / fp.length;
          gz = fp.reduce((s, t) => s + t.wz, 0) / fp.length;
          gh = fp.reduce((s, t) => s + t.height, 0) / fp.length;
        }
      }
    }
    ghostMesh.position.set(gx, gh + 0.02, gz);
    ghostMesh.rotation.y = ghostRotation * (Math.PI / 2);
    const tint = isValid ? 0x62d96b : 0xf0544f;
    lastGhostTint = tint;
    applyGhostTint(ghostMesh, tint);

    if (def && def.gatherRadius) {
      showRangeIndicator(gx, gz, gh, def.gatherRadius, isValid ? (def.gatherColor || 0x3b9eff) : 0xf0544f);
    } else {
      hideRangeIndicator();
    }
  }

  function updateCameraTransform(slot) {
    const s = slot === 1 ? 1 : 0;
    const cs = s === 1 ? camState2 : camState;
    const cam = s === 1 ? camera2 : camera;
    if (!cam) return;
    const x = cs.target.x + cs.distance * Math.sin(cs.pitch) * Math.sin(cs.yaw);
    const y = cs.target.y + cs.distance * Math.cos(cs.pitch);
    const z = cs.target.z + cs.distance * Math.sin(cs.pitch) * Math.cos(cs.yaw);
    cam.position.set(x, Math.max(2.5, y), z);
    cam.lookAt(cs.target);
  }

  function setFollowFox(foxId, slot) {
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    const next = foxId == null ? null : foxId;
    if (followFoxIds[s] === next) return;
    followFoxIds[s] = next;
    if (onFollowChangeCb) onFollowChangeCb(s, next);
  }

  function getFollowFox(slot) {
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    return followFoxIds[s];
  }

  function clearFollowFox(slot) {
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    if (followFoxIds[s] !== null) {
      followFoxIds[s] = null;
      if (onFollowChangeCb) onFollowChangeCb(s, null);
    }
  }

  function setSplitScreen(enabled) {
    splitScreenEnabled = !!enabled;
    if (!splitScreenEnabled) {
      clearFollowFox(1);
    }
    onResize();
    updateCameraTransform(0);
    updateCameraTransform(1);
  }

  function rotateCamera(deltaYaw, slot) {
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    const cs = getCamState(s);
    cs.yaw += deltaYaw;
    updateCameraTransform(s);
  }

  function zoomCamera(deltaDist, slot) {
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    const cs = getCamState(s);
    cs.distance = Math.max(8, Math.min(76, cs.distance + deltaDist));
    updateCameraTransform(s);
  }

  // 支援前後左右平移視角（搭配 WASD / 方向鍵 / 畫面方向按鈕）
  function panCamera(forwardAmt, rightAmt, slot) {
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    clearFollowFox(s);
    const cs = getCamState(s);
    const right = new THREE.Vector3(Math.cos(cs.yaw), 0, -Math.sin(cs.yaw));
    const forward = new THREE.Vector3(-Math.sin(cs.yaw), 0, -Math.cos(cs.yaw));
    cs.target.addScaledVector(forward, forwardAmt);
    cs.target.addScaledVector(right, rightAmt);
    clampTarget(cs);
    updateCameraTransform(s);
  }

  function resetCamera(slot) {
    const applyReset = (s) => {
      clearFollowFox(s);
      const cs = s === 1 ? camState2 : camState;
      cs.yaw = Math.PI * 0.25;
      cs.pitch = 0.72;
      cs.distance = currentIsland
        ? currentIsland.sizeKey === 'large'
          ? (splitScreenEnabled ? 28 : 42)
          : currentIsland.sizeKey === 'small'
          ? 30
          : 36
        : 34;
      if (splitScreenEnabled && currentIsland) {
        const anchor = s === 1 ? (currentIsland.p2HubTile || currentIsland.hubTile) : currentIsland.hubTile;
        cs.target.set(anchor ? anchor.wx : 0, 0.5, anchor ? anchor.wz : 0);
      } else {
        cs.target.set(0, 0.5, 0);
      }
      updateCameraTransform(s);
    };
    if (typeof slot === 'number') {
      applyReset(slot === 1 ? 1 : 0);
    } else {
      applyReset(0);
      applyReset(1);
    }
  }

  function focusOn(x, z, slot) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    clearFollowFox(s);
    const cs = getCamState(s);
    cs.target.set(x, 0.5, z);
    clampTarget(cs);
    updateCameraTransform(s);
  }

  function getCameraTargetTile(slot) {
    if (!currentIsland) return null;
    const s = slot === 1 && splitScreenEnabled ? 1 : 0;
    const cs = getCamState(s);
    const gx = Math.floor(cs.target.x + currentIsland.gridSize / 2);
    const gz = Math.floor(cs.target.z + currentIsland.gridSize / 2);
    return currentIsland.tileMap.get(`${gx},${gz}`) || null;
  }

  function setPowerSaver(enabled) {
    if (!renderer) return;
    renderer.setPixelRatio(enabled ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !enabled;
    if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
  }

  function setRayFromClient(clientX, clientY) {
    const slot = getSlotAtX(clientX);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (splitScreenEnabled) {
      const halfW = w * 0.5;
      const localX = slot === 1 ? clientX - halfW : clientX;
      mouseNdc.x = (localX / halfW) * 2 - 1;
    } else {
      mouseNdc.x = (clientX / w) * 2 - 1;
    }
    mouseNdc.y = -(clientY / h) * 2 + 1;
    raycaster.setFromCamera(mouseNdc, getCamera(slot));
    return slot;
  }

  function pickTerrainTile(clientX, clientY) {
    if (!terrainMesh || !currentIsland) return null;
    setRayFromClient(clientX, clientY);
    const hits = raycaster.intersectObject(terrainMesh, false);
    if (!hits.length) return null;
    const pt = hits[0].point;
    const gx = Math.floor(pt.x + currentIsland.gridSize / 2);
    const gz = Math.floor(pt.z + currentIsland.gridSize / 2);
    return currentIsland.tileMap.get(`${gx},${gz}`) || null;
  }

  function bindInputEvents(dom) {
    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    const activePointers = new Map();
    const pinchState = { active: false, prevDist: 0, prevMidX: 0, prevMidY: 0 };
    let suppressNextClick = false;

    function getTwoPointerMetrics() {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return null;
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      return {
        dist: Math.hypot(dx, dy),
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5
      };
    }

    dom.addEventListener('pointerdown', (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

      // 雙指觸控：縮放＋平移（同時取消單指旋轉與長按框選）
      if (activePointers.size >= 2) {
        if (dragBuild.timer) {
          clearTimeout(dragBuild.timer);
          dragBuild.timer = null;
        }
        if (dragBuild.active) cancelDragBuild(false);
        camState.isDragging = false;
        camState.isPanning = false;
        suppressNextClick = true;
        const m = getTwoPointerMetrics();
        if (m) {
          pinchState.active = true;
          pinchState.prevDist = m.dist;
          pinchState.prevMidX = m.midX;
          pinchState.prevMidY = m.midY;
        }
        return;
      }

      suppressNextClick = false;
      activeCamSlot = getSlotAtX(e.clientX);
      const cs = getCamState(activeCamSlot);
      cs.lastX = e.clientX;
      cs.lastY = e.clientY;
      cs.movedDist = 0;

      if (e.button === 2 && dragBuild.active) {
        cancelDragBuild(false);
        return;
      }

      if (e.button === 2 || e.shiftKey) {
        cs.isPanning = true;
        return;
      }

      if (e.button === 0 || e.pointerType === 'touch') {
        // 建造模式下支援「長按 220ms 拖曳畫大格」或「開啟畫大格開關／按住 Alt/Ctrl 直接拖曳」
        if (ghostBuildingType) {
          const startTile = pickTerrainTile(e.clientX, e.clientY);
          if (startTile) {
            dragBuild.startTile = startTile;
            dragBuild.endTile = startTile;
            dragBuild.downX = e.clientX;
            dragBuild.downY = e.clientY;
            dragBuild.slot = activeCamSlot;

            if (batchDrawLocked || e.altKey || e.ctrlKey || e.metaKey) {
              dragBuild.active = true;
              if (ghostMesh) ghostMesh.visible = false;
              hideRangeIndicator();
              if (onDragBuildChangeCb) onDragBuildChangeCb(startTile, startTile, activeCamSlot);
              return;
            }

            if (dragBuild.timer) clearTimeout(dragBuild.timer);
            const slotSnap = activeCamSlot;
            dragBuild.timer = setTimeout(() => {
              dragBuild.timer = null;
              const csCheck = getCamState(slotSnap);
              if (csCheck.isDragging && csCheck.movedDist < 10 && ghostBuildingType && dragBuild.startTile && !pinchState.active) {
                csCheck.isDragging = false;
                dragBuild.active = true;
                if (ghostMesh) ghostMesh.visible = false;
                hideRangeIndicator();
                if (onDragBuildChangeCb) onDragBuildChangeCb(dragBuild.startTile, dragBuild.endTile || dragBuild.startTile, slotSnap);
              }
            }, 220);
          }
        }
        cs.isDragging = true;
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      }

      if (pinchState.active && activePointers.size >= 2) {
        const m = getTwoPointerMetrics();
        if (m) {
          const pSlot = getSlotAtX(m.midX);
          const cs = getCamState(pSlot);
          const deltaDist = pinchState.prevDist - m.dist;
          const midDx = m.midX - pinchState.prevMidX;
          const midDy = m.midY - pinchState.prevMidY;
          pinchState.prevDist = m.dist;
          pinchState.prevMidX = m.midX;
          pinchState.prevMidY = m.midY;

          if (Math.abs(deltaDist) > 0.4) {
            zoomCamera(deltaDist * 0.065, pSlot);
          }
          clearFollowFox(pSlot);
          const speed = cs.distance * 0.0016;
          const right = new THREE.Vector3(Math.cos(cs.yaw), 0, -Math.sin(cs.yaw));
          const forward = new THREE.Vector3(-Math.sin(cs.yaw), 0, -Math.cos(cs.yaw));
          cs.target.addScaledVector(right, -midDx * speed);
          cs.target.addScaledVector(forward, midDy * speed);
          clampTarget(cs);
          updateCameraTransform(pSlot);
        }
        return;
      }

      const cs = getCamState(activeCamSlot);
      const dx = e.clientX - cs.lastX;
      const dy = e.clientY - cs.lastY;
      cs.lastX = e.clientX;
      cs.lastY = e.clientY;

      if (dragBuild.active) {
        const curTile = pickTerrainTile(e.clientX, e.clientY);
        if (curTile && (!dragBuild.endTile || curTile.gx !== dragBuild.endTile.gx || curTile.gz !== dragBuild.endTile.gz)) {
          dragBuild.endTile = curTile;
          if (onDragBuildChangeCb) onDragBuildChangeCb(dragBuild.startTile, dragBuild.endTile, dragBuild.slot || 0);
        }
        return;
      }

      if (cs.isDragging) {
        cs.movedDist += Math.hypot(dx, dy);
        if (dragBuild.timer && cs.movedDist >= 10) {
          clearTimeout(dragBuild.timer);
          dragBuild.timer = null;
          dragBuild.startTile = null;
        }
        cs.yaw -= dx * 0.007;
        cs.pitch = Math.max(0.32, Math.min(1.22, cs.pitch - dy * 0.006));
        updateCameraTransform(activeCamSlot);
      } else if (cs.isPanning) {
        cs.movedDist += Math.hypot(dx, dy);
        clearFollowFox(activeCamSlot);
        const speed = cs.distance * 0.0014;
        const right = new THREE.Vector3(Math.cos(cs.yaw), 0, -Math.sin(cs.yaw));
        const forward = new THREE.Vector3(-Math.sin(cs.yaw), 0, -Math.cos(cs.yaw));
        cs.target.addScaledVector(right, -dx * speed);
        cs.target.addScaledVector(forward, dy * speed);
        clampTarget(cs);
        updateCameraTransform(activeCamSlot);
      } else if (onTileHoverCb && e.pointerType !== 'touch') {
        const hSlot = getSlotAtX(e.clientX);
        onTileHoverCb(pickTerrainTile(e.clientX, e.clientY), hSlot);
      }
    });

    function handlePointerEnd(e, isCancel) {
      activePointers.delete(e.pointerId);
      const cs = getCamState(activeCamSlot);

      if (pinchState.active) {
        if (activePointers.size < 2) {
          pinchState.active = false;
          const remaining = Array.from(activePointers.values())[0];
          if (remaining) {
            cs.lastX = remaining.x;
            cs.lastY = remaining.y;
          }
        }
        if (activePointers.size === 0) {
          camState.isDragging = false;
          camState.isPanning = false;
          camState2.isDragging = false;
          camState2.isPanning = false;
        }
        return;
      }

      if (dragBuild.timer) {
        clearTimeout(dragBuild.timer);
        dragBuild.timer = null;
      }
      if (dragBuild.active && (e.button === 0 || e.pointerType === 'touch')) {
        const sTile = dragBuild.startTile;
        const eTile = dragBuild.endTile || sTile;
        const dSlot = dragBuild.slot || 0;
        dragBuild.active = false;
        dragBuild.startTile = null;
        dragBuild.endTile = null;
        clearBatchPreview();
        if (!isCancel && sTile && eTile && onDragBuildCommitCb) {
          onDragBuildCommitCb(sTile, eTile, dSlot);
        }
        return;
      }

      const clickThreshold = e.pointerType === 'touch' ? 12 : 6;
      const wasClick = !isCancel && !suppressNextClick && cs.movedDist < clickThreshold && (e.button === 0 || e.pointerType === 'touch') && cs.isDragging;
      camState.isDragging = false;
      camState.isPanning = false;
      camState2.isDragging = false;
      camState2.isPanning = false;
      if (!wasClick) return;

      const clickSlot = getSlotAtX(e.clientX);
      const entHit = pickAt(e.clientX, e.clientY, [foxGroup, buildingGroup], true);
      if (entHit && onEntityClickCb) {
        const ud = entHit.object.userData;
        if (ud && (ud.kind === 'fox' || ud.kind === 'building')) {
          if (onEntityClickCb(ud, clickSlot)) return;
        }
      }

      const tile = pickTerrainTile(e.clientX, e.clientY);
      if (tile && onTileClickCb) onTileClickCb(tile, e.pointerType, clickSlot);
    }

    window.addEventListener('pointerup', (e) => handlePointerEnd(e, false));
    window.addEventListener('pointercancel', (e) => handlePointerEnd(e, true));

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        wheelSlot = getSlotAtX(e.clientX);
        zoomCamera(e.deltaY * 0.014, wheelSlot);
      },
      { passive: false }
    );
  }

  function pickAt(clientX, clientY, targets, recursive) {
    setRayFromClient(clientX, clientY);
    const hits = raycaster.intersectObjects(targets, !!recursive);
    return hits.length > 0 ? hits[0] : null;
  }

  function onResize() {
    if (!camera || !renderer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (splitScreenEnabled && camera2) {
      const halfW = Math.max(1, Math.floor(w * 0.5));
      camera.aspect = halfW / h;
      camera.updateProjectionMatrix();
      camera2.aspect = Math.max(1, w - halfW) / h;
      camera2.updateProjectionMatrix();
    } else {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    renderer.setSize(w, h);
  }

  function render(dt) {
    clockTime += dt;

    if (oceanMesh) {
      oceanMesh.position.y = 0.06 + Math.sin(clockTime * 1.4) * 0.035;
    }

    if (cloudGroup) {
      for (const c of cloudGroup.children) {
        const u = c.userData;
        if (!u) continue;
        const ang = u.baseAngle + clockTime * u.speed;
        c.position.x = Math.cos(ang) * u.radius;
        c.position.z = Math.sin(ang) * u.radius;
        c.position.y = u.baseY + Math.sin(clockTime * 0.6 + u.phase) * 0.45;
      }
    }

    for (const cf of campfireLights) {
      const nightBoost = 1 + currentNightFactor * 0.9;
      cf.light.intensity = (1.0 + Math.sin(clockTime * 12) * 0.22) * nightBoost;
      cf.flame.scale.y = 0.9 + Math.sin(clockTime * 14) * 0.16;
    }

    if (starField && currentNightFactor > 0.15) {
      starField.rotation.y += dt * 0.008;
    }

    for (const blade of windmillBlades) {
      blade.rotation.z -= dt * 1.45;
    }

    for (let i = 0; i < swingSeats.length; i++) {
      swingSeats[i].rotation.x = Math.sin(clockTime * 2.2 + i) * 0.34;
    }

    // 推進已綁骨狐狸 .glb 的 AnimationMixer
    for (const mesh of foxMeshes.values()) {
      if (mesh.userData && mesh.userData.animCtrl && mesh.userData.animCtrl.mixer) {
        mesh.userData.animCtrl.mixer.update(dt);
      }
    }

    if (particleSystem) {
      const pos = particleSystem.geometry.attributes.position.array;
      const fallSpeed = currentSeasonIdx === 3 ? 1.5 : 0.7;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= dt * fallSpeed;
        pos[i] += Math.sin(clockTime + i) * dt * 0.35;
        if (pos[i + 1] < 0.2) {
          const pSpan = currentIsland ? currentIsland.gridSize + 8 : 48;
          pos[i + 1] = 15 + Math.random() * 3;
          pos[i] = (Math.random() - 0.5) * pSpan;
          pos[i + 2] = (Math.random() - 0.5) * pSpan;
        }
      }
      particleSystem.geometry.attributes.position.needsUpdate = true;
    }

    // 鏡頭跟隨指定狐狸（平滑插值追蹤牠跑到哪裡）
    const slotCount = splitScreenEnabled ? 2 : 1;
    const followLerp = 1 - Math.exp(-8.5 * Math.max(dt, 0.001));
    for (let s = 0; s < slotCount; s++) {
      const fid = followFoxIds[s];
      if (fid == null) continue;
      const mesh = foxMeshes.get(fid);
      if (!mesh) {
        clearFollowFox(s);
        continue;
      }
      const cs = getCamState(s);
      cs.target.x += (mesh.position.x - cs.target.x) * followLerp;
      cs.target.z += (mesh.position.z - cs.target.z) * followLerp;
      updateCameraTransform(s);
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    if (splitScreenEnabled && camera2) {
      const halfW = Math.floor(w * 0.5);
      renderer.setScissorTest(true);
      // 左半畫面：P1 視角
      renderer.setViewport(0, 0, halfW, h);
      renderer.setScissor(0, 0, halfW, h);
      renderer.render(scene, camera);
      // 右半畫面：P2 視角
      renderer.setViewport(halfW, 0, w - halfW, h);
      renderer.setScissor(halfW, 0, w - halfW, h);
      renderer.render(scene, camera2);
      renderer.setScissorTest(false);
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, camera);
    }
  }

  return {
    init,
    buildIsland,
    addResourceMesh,
    removeResourceMesh,
    setResourceScale,
    addOrUpdateBuildingMesh,
    removeBuildingMesh,
    syncInitialSupplies,
    syncFoxes,
    applySeason,
    applyTimeOfDay,
    setPlacementGhost,
    updatePlacementGhost,
    updateBatchPreview,
    clearBatchPreview,
    setBatchDrawMode,
    cancelDragBuild,
    refreshBuildGridColors,
    showRangeIndicator,
    hideRangeIndicator,
    rotateCamera,
    zoomCamera,
    panCamera,
    resetCamera,
    focusOn,
    setFollowFox,
    getFollowFox,
    clearFollowFox,
    setSplitScreen,
    getCameraTargetTile,
    setPowerSaver,
    preloadModel: requestGlbModel,
    render
  };
})();
