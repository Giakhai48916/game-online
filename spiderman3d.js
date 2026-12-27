// =========================================================================
// SPIDER-MAN 3D (NO WAY HOME FINAL SWING SUIT — LOSSLESS BR3D LOADER + RIG)
// Exposes window.BRSpiderman3D — Zero external CDN dependencies (THREE r128)
// =========================================================================
(function () {
  'use strict';

  const ASSET_BASE = 'assets/spiderman3d/';
  const BR3D_FILENAME = 'spiderman.br3d';
  const OFFLINE_BUNDLES = [
    ASSET_BASE + 'spiderman3d_bundle_mesh.js',
    ASSET_BASE + 'spiderman3d_bundle_tex1.js',
    ASSET_BASE + 'spiderman3d_bundle_tex2.js'
  ];
  const TARGET_HEIGHT_M = 1.76; // Athletic Spider-Man height alongside Hu Tao (1.72m) & Nahida (1.56m)

  // Flush face lens overlays skipped from the 1:1 live-skinned X-Ray silhouette
  // so there is zero patchy overdraw inside the head.
  const XRAY_SKIP_MATERIALS = new Set([
    '24_eyelineup_0_0_0',
    '24_eyelinelow_0_0_0',
    '24_eye_0_0_0'
  ]);

  // Singleton asset cache (parsed & built once, shared across all instances)
  let _assetPromise = null;
  let _cachedAsset = null;
  let _loadError = null;
  let _loadMode = null;
  let _studioEnvMap = null;
  const _scriptPromises = Object.create(null);

  // =========================================================================
  // 1. PROCEDURAL SUBTLE STUDIO ENVMAP (0 POINT LIGHTS, 0 EXTERNAL FILES)
  // Gives Spider-Man's glossy metallic blue panels crisp No Way Home sheen!
  // =========================================================================
  function getStudioEnvMap() {
    if (_studioEnvMap) return _studioEnvMap;
    try {
      const w = 128, h = 64;
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d');
      // Soft neutral-cool overhead studio gradient matching Backrooms / lobby mood
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.00, '#eef7ff'); // bright cool ceiling
      grad.addColorStop(0.28, '#9ec0d8'); // upper sheen
      grad.addColorStop(0.50, '#5a6e80'); // horizon
      grad.addColorStop(0.75, '#343c44'); // lower floor bounce
      grad.addColorStop(1.00, '#22262c'); // deep floor
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Soft key specular strips (gives clean rim/torso highlights on metallic blue)
      const addStrip = (x, y, rx, ry, col, a) => {
        ctx.save();
        ctx.globalAlpha = a;
        const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.translate(x, y);
        ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      addStrip(32, 16, 22, 10, '#ffffff', 0.85);
      addStrip(96, 18, 20, 9, '#d8f1ff', 0.72);
      addStrip(64, 30, 30, 6, '#e8f6ff', 0.45);
      addStrip(16, 36, 16, 8, '#ffe9d2', 0.35);
      addStrip(112, 34, 16, 8, '#bfe8ff', 0.42);

      const tex = new THREE.CanvasTexture(cv);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
      tex.needsUpdate = true;
      _studioEnvMap = tex;
      return tex;
    } catch (_) {
      return null;
    }
  }

  // =========================================================================
  // 2. LOSSLESS BR3D BINARY PARSER (ZERO EXTERNAL LIBS, ~10MS PARSE)
  // =========================================================================
  function parseBR3D(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== 'BR3D') {
      throw new Error('Invalid BR3D signature: ' + magic);
    }
    const version = view.getUint32(4, true);
    if (version !== 1) {
      throw new Error('Unsupported BR3D version: ' + version);
    }
    const metaLen = view.getUint32(8, true);
    const metaBytes = bytes.subarray(16, 16 + metaLen);
    let metaStr = '';
    if (typeof TextDecoder !== 'undefined') {
      metaStr = new TextDecoder('utf-8').decode(metaBytes);
    } else {
      for (let i = 0; i < metaBytes.length; i++) metaStr += String.fromCharCode(metaBytes[i]);
    }
    // Strip null alignment padding bytes
    const nulIdx = metaStr.indexOf('\0');
    if (nulIdx >= 0) metaStr = metaStr.slice(0, nulIdx);
    const meta = JSON.parse(metaStr);

    const dataStart = 16 + metaLen;
    const meshes = meta.meshes.map((m) => {
      const vc = m.vertCount;
      const ic = m.triCount * 3;
      const positions   = new Float32Array(arrayBuffer, dataStart + m.posOff, vc * 3);
      const normals     = new Float32Array(arrayBuffer, dataStart + m.norOff, vc * 3);
      const uvs         = new Float32Array(arrayBuffer, dataStart + m.uvOff,  vc * 2);
      const skinIndices = new Uint16Array (arrayBuffer, dataStart + m.siOff,  vc * 4);
      const skinWeights = new Float32Array(arrayBuffer, dataStart + m.swOff,  vc * 4);
      const indices     = new Uint32Array (arrayBuffer, dataStart + m.idxOff, ic);
      return {
        name: m.name,
        model: m.model,
        material: m.material,
        diffuse: m.diffuse,
        baseColor: m.baseColor,
        normalMap: m.normalMap,
        roughnessMap: m.roughnessMap,
        vertCount: vc,
        triCount: m.triCount,
        positions, normals, uvs, skinIndices, skinWeights, indices
      };
    });

    return {
      minY: meta.minY,
      maxY: meta.maxY,
      totalVerts: meta.totalVerts,
      totalTris: meta.totalTris,
      bones: meta.bones,
      meshes
    };
  }

  // =========================================================================
  // 3. TEXTURE LOADER & NO WAY HOME FINAL SWING PBR MATERIALS
  // =========================================================================
  function loadTexture(loader, url, isColor) {
    return new Promise((resolve) => {
      loader.load(
        url,
        (tex) => {
          tex.flipY = true; // Standard OpenGL/FBX bottom-left UV origin
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = 4;
          if (isColor && THREE.sRGBEncoding !== undefined) {
            // Leave LinearEncoding for r128 compatibility with non-sRGB renderer output
          }
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        () => {
          console.warn('[BRSpiderman3D] Failed to load texture:', typeof url === 'string' && url.startsWith('data:') ? 'data-uri-texture' : url);
          resolve(null);
        }
      );
    });
  }

  function createMaterialForMesh(meshDef, texMap, envMap) {
    const matName = meshDef.material || '';
    const mapTex = meshDef.baseColor ? texMap[ASSET_BASE + meshDef.baseColor] : null;
    const normTex = meshDef.normalMap ? texMap[ASSET_BASE + meshDef.normalMap] : null;
    const roughTex = meshDef.roughnessMap ? texMap[ASSET_BASE + meshDef.roughnessMap] : null;
    const d = meshDef.diffuse || [0.8, 0.8, 0.8];

    // Iconic bright white Spider-Man lenses (crisp even in dim Backrooms corridors)
    if (matName === '24_eye_0_0_0') {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xffffff),
        emissive: new THREE.Color(0xf2f7ff),
        emissiveIntensity: 0.56,
        roughness: 0.22,
        metalness: 0.04,
        skinning: true,
        side: THREE.FrontSide
      });
      m.name = matName;
      return m;
    }

    // Sharp black lens rim frames (upper & lower)
    if (matName === '24_eyelineup_0_0_0' || matName === '24_eyelinelow_0_0_0') {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x0c0e12),
        roughness: 0.34,
        metalness: 0.22,
        envMap: envMap || null,
        envMapIntensity: 0.75,
        skinning: true,
        side: THREE.FrontSide
      });
      m.name = matName;
      return m;
    }

    // Glossy metallic cyan-blue panels (torso sides + back spider logo + legs)
    // roughness_fixed.png has G=111 (0.435) on blue & G=209 (0.820) on red back spider!
    // roughness_legs.png  has G=111 (0.435) uniformly on blue legs!
    if (matName === 'Material.003' || matName === 'Material.002') {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(1.0, 1.0, 1.0),
        map: mapTex || null,
        roughnessMap: roughTex || null,
        roughness: roughTex ? 0.86 : 0.38,
        metalness: 0.60,
        envMap: envMap || null,
        envMapIntensity: 1.45,
        emissive: new THREE.Color(0x7fd8ff),
        emissiveMap: mapTex || null,
        emissiveIntensity: mapTex ? 0.14 : 0.0,
        skinning: true,
        side: THREE.FrontSide
      });
      m.name = matName;
      return m;
    }

    // Matte textured red suit with crisp black webbing & normal-map relief (body + mask)
    if (matName === 'Material.009' || matName === 'Material.010') {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(1.0, 1.0, 1.0),
        map: mapTex || null,
        normalMap: normTex || null,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.74,
        metalness: 0.05,
        envMap: envMap || null,
        envMapIntensity: 0.55,
        emissive: new THREE.Color(0xffccc8),
        emissiveMap: mapTex || null,
        emissiveIntensity: mapTex ? 0.18 : 0.0,
        skinning: true,
        side: THREE.FrontSide
      });
      m.name = matName;
      return m;
    }

    // Material.008 — Raised black trim, spider accents, soles, webbing strips
    if (matName === 'Material.008') {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x111419),
        roughness: 0.36,
        metalness: 0.36,
        envMap: envMap || null,
        envMapIntensity: 1.05,
        skinning: true,
        side: THREE.FrontSide
      });
      m.name = matName;
      return m;
    }

    // Fallback for any unexpected material
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(d[0], d[1], d[2]),
      map: mapTex || null,
      normalMap: normTex || null,
      roughnessMap: roughTex || null,
      roughness: 0.70,
      metalness: 0.10,
      skinning: true,
      side: THREE.FrontSide
    });
    m.name = matName;
    return m;
  }

  // =========================================================================
  // 4. SKELETON & MIXAMO HUMANOID RIG LOOKUP
  // =========================================================================
  function buildSkeletonData(br3dBones) {
    const restLocalPos = new Array(br3dBones.length);
    const boneInverses = new Array(br3dBones.length);
    for (let i = 0; i < br3dBones.length; i++) {
      const b = br3dBones[i];
      const pi = b.parent;
      if (pi >= 0 && pi < br3dBones.length) {
        const p = br3dBones[pi].pos;
        restLocalPos[i] = [b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]];
      } else {
        restLocalPos[i] = [b.pos[0], b.pos[1], b.pos[2]];
      }
      // Every bone has canonical identity rest orientation (I): exact inverse bind = translate(-worldPos)
      const inv = new THREE.Matrix4();
      inv.makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2]);
      boneInverses[i] = inv;
    }
    return { bones: br3dBones, restLocalPos, boneInverses };
  }

  function buildBoneLookup(br3dBones) {
    const bySubstr = (sub) => {
      for (let i = 0; i < br3dBones.length; i++) {
        if (br3dBones[i].name.indexOf(sub) >= 0) return i;
      }
      return -1;
    };
    const byExact = (name) => {
      for (let i = 0; i < br3dBones.length; i++) {
        if (br3dBones[i].name === name) return i;
      }
      return -1;
    };

    const fingers = [];
    const sides = ['Left', 'Right'];
    const names = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'];
    for (let si = 0; si < sides.length; si++) {
      const side = sides[si];
      const sideSign = side === 'Left' ? 1 : -1;
      for (let ni = 0; ni < names.length; ni++) {
        const fname = names[ni];
        const segs = [];
        for (let k = 1; k <= 3; k++) {
          const idx = bySubstr(side + 'Hand' + fname + k);
          if (idx >= 0) segs.push(idx);
        }
        if (segs.length) {
          fingers.push({ side, sideSign, kind: fname, bones: segs });
        }
      }
    }

    // Compute exact bind-pose shoulder->elbow elevation angle so arms lower cleanly to athletic stance
    const lArmIdx = bySubstr('LeftArm_');
    const lForeIdx = bySubstr('LeftForeArm_');
    let bindArmDropAngle = 0.56;
    if (lArmIdx >= 0 && lForeIdx >= 0) {
      const pA = br3dBones[lArmIdx].pos;
      const pF = br3dBones[lForeIdx].pos;
      const dx = Math.abs(pF[0] - pA[0]);
      const dy = pA[1] - pF[1]; // positive when forearm is below shoulder
      const angleFromVertical = Math.atan2(dx, Math.max(0.001, dy));
      // Target ~18° (0.31 rad) relaxed clearance from torso sides
      bindArmDropAngle = Math.max(0.18, Math.min(1.05, angleFromVertical - 0.30));
    }

    return {
      hips: bySubstr('Hips_'),
      spine: byExact('mixamorig:Spine_84') >= 0 ? byExact('mixamorig:Spine_84') : bySubstr('Spine_'),
      spine1: bySubstr('Spine1_'),
      spine2: bySubstr('Spine2_'),
      neck: bySubstr('Neck_'),
      head: bySubstr('Head_'),
      shoulderL: bySubstr('LeftShoulder_'),
      armL: lArmIdx,
      elbowL: lForeIdx,
      handL: bySubstr('LeftHand_'),
      shoulderR: bySubstr('RightShoulder_'),
      armR: bySubstr('RightArm_'),
      elbowR: bySubstr('RightForeArm_'),
      handR: bySubstr('RightHand_'),
      upLegL: bySubstr('LeftUpLeg_'),
      legL: bySubstr('LeftLeg_'),
      footL: bySubstr('LeftFoot_'),
      toeL: bySubstr('LeftToeBase_'),
      upLegR: bySubstr('RightUpLeg_'),
      legR: bySubstr('RightLeg_'),
      footR: bySubstr('RightFoot_'),
      toeR: bySubstr('RightToeBase_'),
      fingers,
      bindArmDropAngle
    };
  }

  function createAssetFromBR3D(br3d, texMap) {
    const envMap = getStudioEnvMap();
    const subMeshes = [];
    const usedTexUrls = new Set();

    for (let i = 0; i < br3d.meshes.length; i++) {
      const m = br3d.meshes[i];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(m.uvs, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(m.skinIndices, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(m.skinWeights, 4));
      geo.setIndex(new THREE.BufferAttribute(m.indices, 1));

      if (m.baseColor && texMap[ASSET_BASE + m.baseColor]) usedTexUrls.add(ASSET_BASE + m.baseColor);
      if (m.normalMap && texMap[ASSET_BASE + m.normalMap]) usedTexUrls.add(ASSET_BASE + m.normalMap);
      if (m.roughnessMap && texMap[ASSET_BASE + m.roughnessMap]) usedTexUrls.add(ASSET_BASE + m.roughnessMap);

      const mat = createMaterialForMesh(m, texMap, envMap);
      const isEyeDetail = XRAY_SKIP_MATERIALS.has(m.material);

      subMeshes.push({
        index: i,
        name: m.name,
        materialName: m.material,
        geometry: geo,
        material: mat,
        castShadow: !isEyeDetail,
        receiveShadow: !isEyeDetail
      });
    }

    const rawSpan = (br3d.maxY - br3d.minY) || 1;
    const scale = TARGET_HEIGHT_M / rawSpan;
    const groundOffsetY = -br3d.minY * scale;

    const skelData = buildSkeletonData(br3d.bones);
    const rig = buildBoneLookup(br3d.bones);

    return {
      subMeshes,
      skelData,
      rig,
      scale,
      groundOffsetY,
      rawMinY: br3d.minY,
      rawMaxY: br3d.maxY,
      heightM: TARGET_HEIGHT_M,
      vertexCount: br3d.totalVerts,
      triangleCount: br3d.totalTris,
      materialCount: subMeshes.length,
      textureCount: usedTexUrls.size,
      boneCount: br3d.bones.length
    };
  }

  function collectActiveTextureSpecs(br3d) {
    const seen = Object.create(null);
    const list = [];
    const add = (rel, isColor) => {
      if (!rel) return;
      const url = ASSET_BASE + rel;
      if (seen[url]) return;
      seen[url] = true;
      list.push({ url, isColor });
    };
    for (let i = 0; i < br3d.meshes.length; i++) {
      const m = br3d.meshes[i];
      add(m.baseColor, true);
      add(m.normalMap, false);
      add(m.roughnessMap, false);
    }
    return list;
  }

  // =========================================================================
  // 5. DUAL-MODE ASSET LOADER (file:// OFFLINE BUNDLES + http(s):// FETCH)
  // =========================================================================
  function injectScript(src) {
    if (_scriptPromises[src]) return _scriptPromises[src];
    _scriptPromises[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve(src);
      s.onerror = () => {
        delete _scriptPromises[src];
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('Failed to load offline bundle: ' + src));
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return _scriptPromises[src];
  }

  function base64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function releaseOfflineGlobals() {
    try {
      const off = window.__SPIDERMAN3D_OFFLINE__;
      if (off) {
        off.meshB64 = null;
        off.textures = null;
      }
      delete window.__SPIDERMAN3D_OFFLINE__;
    } catch (_) {
      window.__SPIDERMAN3D_OFFLINE__ = null;
    }
  }

  function loadFromOfflineBundles(isFallback) {
    return Promise.all(OFFLINE_BUNDLES.map(injectScript))
      .then(() => {
        const off = window.__SPIDERMAN3D_OFFLINE__;
        if (!off || !off.meshB64 || !off.textures) {
          throw new Error('Offline Spider-Man 3D bundles did not initialize __SPIDERMAN3D_OFFLINE__');
        }
        const buf = base64ToArrayBuffer(off.meshB64);
        off.meshB64 = null;
        const br3d = parseBR3D(buf);
        const texSpecs = collectActiveTextureSpecs(br3d);

        const texLookupLower = Object.create(null);
        const keys = Object.keys(off.textures);
        for (let i = 0; i < keys.length; i++) {
          texLookupLower[keys[i].toLowerCase()] = off.textures[keys[i]];
        }

        const loader = new THREE.TextureLoader();
        return Promise.all(texSpecs.map((sp) => {
          const dataUri = off.textures[sp.url] || texLookupLower[sp.url.toLowerCase()] || null;
          if (!dataUri) {
            console.warn('[BRSpiderman3D] Missing texture in offline bundle:', sp.url);
            return Promise.resolve([sp.url, null]);
          }
          return loadTexture(loader, dataUri, sp.isColor).then(tex => [sp.url, tex]);
        })).then((pairs) => {
          const texMap = Object.create(null);
          for (let i = 0; i < pairs.length; i++) texMap[pairs[i][0]] = pairs[i][1];
          _cachedAsset = createAssetFromBR3D(br3d, texMap);
          _loadMode = isFallback ? 'http-fallback-bundle' : 'file-bundle';
          releaseOfflineGlobals();
          return _cachedAsset;
        });
      });
  }

  function loadFromHttp() {
    return fetch(ASSET_BASE + encodeURIComponent(BR3D_FILENAME))
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status + ' loading ' + BR3D_FILENAME);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const br3d = parseBR3D(buf);
        const texSpecs = collectActiveTextureSpecs(br3d);
        const loader = new THREE.TextureLoader();
        return Promise.all(texSpecs.map(sp => loadTexture(loader, sp.url, sp.isColor).then(tex => [sp.url, tex])))
          .then((pairs) => {
            const texMap = Object.create(null);
            for (let i = 0; i < pairs.length; i++) texMap[pairs[i][0]] = pairs[i][1];
            _cachedAsset = createAssetFromBR3D(br3d, texMap);
            _loadMode = 'http-fetch';
            return _cachedAsset;
          });
      });
  }

  function notifyLoadError(err) {
    const msg = err && err.message ? err.message : String(err);
    console.error('[BRSpiderman3D] Asset load error:', err);
    if (typeof showToast === 'function') {
      try {
        showToast('Kh\u00f4ng th\u1ec3 t\u1ea3i m\u00f4 h\u00ecnh Spider-Man 3D: ' + msg, 'warn');
      } catch (_) {}
    }
  }

  function loadAsset() {
    if (_cachedAsset) return Promise.resolve(_cachedAsset);
    if (_assetPromise) return _assetPromise;

    const isFileProto = (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:');
    const startPromise = isFileProto
      ? loadFromOfflineBundles(false)
      : loadFromHttp().catch((httpErr) => {
          console.warn('[BRSpiderman3D] HTTP fetch failed, falling back to offline bundles:', httpErr && httpErr.message ? httpErr.message : httpErr);
          return loadFromOfflineBundles(true);
        });

    _assetPromise = startPromise.catch((err) => {
      _loadError = err;
      _assetPromise = null;
      notifyLoadError(err);
      throw err;
    });

    return _assetPromise;
  }

  // =========================================================================
  // 6. COMPATIBLE HELPER OBJECTS (FLASHLIGHT, XRAY, AURA, STUN, LOADING RING)
  // =========================================================================
  function createFallbackFlashlight(scale) {
    if (typeof createFlashlightMesh === 'function') {
      return createFlashlightMesh(scale);
    }
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.35, metalness: 0.65 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.4 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xfffef0 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * scale, 0.06 * scale, 0.46 * scale, 12), bodyMat);
    handle.rotation.x = Math.PI / 2; g.add(handle);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.075 * scale, 0.16 * scale, 14), headMat);
    head.rotation.x = Math.PI / 2; head.position.z = -0.28 * scale; g.add(head);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095 * scale, 14), lensMat);
    lens.position.z = -0.365 * scale; lens.rotation.y = Math.PI; g.add(lens);
    return g;
  }

  function createFallbackStunGroup() {
    if (typeof createStunEffectGroup === 'function') {
      return createStunEffectGroup();
    }
    const grp = new THREE.Group();
    const rMat1 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const rMat2 = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.025, 8, 28), rMat1);
    ring1.rotation.x = Math.PI / 2 + 0.25; ring1.position.y = 0.92;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.022, 8, 28), rMat2);
    ring2.rotation.x = Math.PI / 2 - 0.28; ring2.position.y = 1.22;
    const ring3 = new THREE.Mesh(new THREE.RingGeometry(0.40, 0.58, 24), rMat1);
    ring3.rotation.x = -Math.PI / 2; ring3.position.y = 0.06;
    grp.add(ring1, ring2, ring3);
    grp.visible = false;
    grp.userData = { ring1, ring2, rMat1, rMat2, lastSource: 'sans' };
    return grp;
  }

  function createLoadingRing() {
    // Sleek iconic Spider-Man crimson & metallic blue loading floor ring
    const g = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48, transparent: true, opacity: 0.82,
      side: THREE.DoubleSide, depthWrite: false
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7, transparent: true, opacity: 0.78,
      side: THREE.DoubleSide, depthWrite: false
    });
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.34, 32, 1, 0, Math.PI * 1.45), outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.025;
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.22, 32, 1, Math.PI * 0.4, Math.PI * 1.25), innerMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.028;
    g.add(outer, inner);
    g.userData = { outer, inner, outerMat, innerMat };
    return g;
  }

  let _fallbackXraySkinnedMat = null;
  function getInitialXraySkinnedMat() {
    if (typeof xraySkinnedSilhouetteMat !== 'undefined' && xraySkinnedSilhouetteMat) {
      return xraySkinnedSilhouetteMat;
    }
    if (!_fallbackXraySkinnedMat) {
      _fallbackXraySkinnedMat = new THREE.MeshBasicMaterial({
        color: 0xff263b, transparent: true, opacity: 0.34,
        depthTest: false, depthWrite: false, skinning: true, side: THREE.FrontSide
      });
    }
    return _fallbackXraySkinnedMat;
  }

  // =========================================================================
  // 7. INSTANCE CREATION (SEAMLESS LOADING RING -> FULL BR3D SKELETAL SWAP)
  // =========================================================================
  function mountAssetIntoInstance(root, asset) {
    const ud = root.userData;
    if (ud._disposed || ud.loaded) return;

    if (ud._placeholder) {
      ud.bodyGroup.remove(ud._placeholder);
      ud._placeholder.traverse((c) => {
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        if (c.material) {
          if (Array.isArray(c.material)) c.material.forEach(m => { if (m && typeof m.dispose === 'function') m.dispose(); });
          else if (typeof c.material.dispose === 'function') c.material.dispose();
        }
      });
      ud._placeholder = null;
    }

    const sd = asset.skelData;
    const bones = new Array(sd.bones.length);
    const rootBones = [];
    for (let i = 0; i < sd.bones.length; i++) {
      const b = new THREE.Bone();
      b.name = sd.bones[i].name;
      b.rotation.order = 'XYZ';
      const lp = sd.restLocalPos[i];
      b.position.set(lp[0], lp[1], lp[2]);
      bones[i] = b;
    }
    for (let i = 0; i < sd.bones.length; i++) {
      const pi = sd.bones[i].parent;
      if (pi >= 0 && pi < bones.length) bones[pi].add(bones[i]);
      else rootBones.push(bones[i]);
    }

    const modelGroup = new THREE.Group();
    modelGroup.scale.setScalar(asset.scale);
    modelGroup.position.set(0, asset.groundOffsetY, 0);
    for (let i = 0; i < rootBones.length; i++) modelGroup.add(rootBones[i]);
    modelGroup.updateMatrixWorld(true);

    const skeleton = new THREE.Skeleton(bones, sd.boneInverses.map(m => m.clone()));
    const identityBindMatrix = new THREE.Matrix4();
    const skinnedMeshes = [];

    for (let i = 0; i < asset.subMeshes.length; i++) {
      const sm = asset.subMeshes[i];
      const mesh = new THREE.SkinnedMesh(sm.geometry, sm.material);
      mesh.name = sm.name;
      mesh.frustumCulled = false;
      mesh.castShadow = sm.castShadow;
      mesh.receiveShadow = sm.receiveShadow;
      modelGroup.add(mesh);
      // Explicit identity bindMatrix so Three.js r128 does NOT overwrite sd.boneInverses!
      mesh.bind(skeleton, identityBindMatrix);
      skinnedMeshes.push(mesh);
    }

    ud.bodyGroup.add(modelGroup);
    modelGroup.updateMatrixWorld(true);

    // Exact 1:1 live-skinned X-Ray silhouette sharing geometry + live skeleton
    if (ud.xrayGroup) {
      const xrMat = getInitialXraySkinnedMat();
      const xrayModelGroup = new THREE.Group();
      xrayModelGroup.scale.setScalar(asset.scale);
      xrayModelGroup.position.set(0, asset.groundOffsetY, 0);
      for (let i = 0; i < asset.subMeshes.length; i++) {
        const sm = asset.subMeshes[i];
        if (XRAY_SKIP_MATERIALS.has(sm.materialName)) continue;
        const xrMesh = new THREE.SkinnedMesh(sm.geometry, xrMat);
        xrMesh.frustumCulled = false;
        xrMesh.castShadow = false;
        xrMesh.receiveShadow = false;
        xrMesh.renderOrder = 998;
        xrMesh.userData.__xray = true;
        xrMesh.userData.__sharedAssetGeo = true;
        xrayModelGroup.add(xrMesh);
        xrMesh.bind(skeleton, identityBindMatrix);
      }
      ud.xrayGroup.add(xrayModelGroup);
      ud.xrayGroup.userData.curMat = null;
      ud.xrayGroup.userData.curMatMode = null;
    }

    ud._asset = asset;
    ud._modelGroup = modelGroup;
    ud._bones = bones;
    ud._skeleton = skeleton;
    ud._skinnedMeshes = skinnedMeshes;
    ud._tmpVec = new THREE.Vector3();
    ud.loaded = true;

    applyPose(root, 0.016, 0, { moving: false, speed: 0, yaw: 0, yawVel: 0, isPreview: !!ud.isPreview, lowGraphics: false });
  }

  function createInstance(options) {
    const opts = options || {};
    const isSeeker = !!opts.isSeeker;
    const includeXray = !!opts.includeXray;
    const isPreview = !!opts.isPreview;

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const placeholder = createLoadingRing();
    bodyGroup.add(placeholder);

    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();

    let seekerAuraRing = null;
    if (isSeeker) {
      seekerAuraRing = new THREE.Mesh(
        new THREE.RingGeometry(0.52, 0.90, 28),
        new THREE.MeshBasicMaterial({
          color: 0xff2222, transparent: true, opacity: 0.72,
          side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
        })
      );
      seekerAuraRing.rotation.x = -Math.PI / 2;
      seekerAuraRing.position.y = 0.05;
      root.add(seekerAuraRing);
    }

    let handItem = null;
    if (!isSeeker) {
      handItem = createFallbackFlashlight(0.68);
      handItem.position.set(0.30, 0.88, -0.22);
      handItem.visible = false;
      bodyGroup.add(handItem);
    }

    let xrayGroup = null;
    if (includeXray) {
      xrayGroup = new THREE.Group();
      xrayGroup.visible = false;
      bodyGroup.add(xrayGroup);
    }

    const stunEffectGroup = createFallbackStunGroup();
    root.add(stunEffectGroup);

    root.userData = {
      isSpiderman3D: true,
      isModelSkin3D: true,
      isSeeker,
      isPreview,
      loaded: false,
      _disposed: false,
      _placeholder: placeholder,
      _asset: null,
      _modelGroup: null,
      _bones: null,
      _skeleton: null,
      _skinnedMeshes: null,
      _tmpVec: null,
      // Animation & telemetry
      _runBlend: 0,
      _phase: Math.random() * Math.PI * 2,
      _lastLegSwing: 0,
      _smoothSpeed: 0,
      _smoothYawVel: 0,
      _shadowState: true,
      // Standard Backrooms character interface
      bodyGroup,
      leftLeg,
      rightLeg,
      xrayGroup,
      handItem,
      spinWheel: null,
      seekerAuraRing,
      stunEffectGroup,
      readyPromise: null
    };

    if (_cachedAsset) {
      mountAssetIntoInstance(root, _cachedAsset);
      root.userData.readyPromise = Promise.resolve(root);
    } else {
      root.userData.readyPromise = loadAsset().then(
        (asset) => {
          mountAssetIntoInstance(root, asset);
          return root;
        },
        () => root
      );
    }

    return root;
  }

  // =========================================================================
  // 8. ATHLETIC SPIDER-MAN PROCEDURAL ANIMATION
  // Canonical world-aligned bone axes (rest orientation = I, facing -Z):
  //   Left side = -X, Right side = +X, Up = +Y, Forward = -Z
  //   +rotation.x swings hanging limb (-Y) FORWARD (-Z)
  //   -rotation.x bends knee (-Y) BACKWARD (+Z) & leans spine (+Y) FORWARD (-Z)
  //   +rotation.z swings LeftArm (-X) DOWN (-Y); -rotation.z swings RightArm (+X) DOWN (-Y)
  // =========================================================================
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function applyPose(root, rawDt, t, state) {
    const ud = root.userData;
    if (!ud || !ud.loaded || ud._disposed) return;

    const dt = clamp(rawDt || 0.016, 0.001, 0.05);
    const bones = ud._bones;
    const asset = ud._asset;
    const rig = asset.rig;
    const st = state || {};

    const moving = !!st.moving;
    const rawSpeed = Math.max(0, Number(st.speed) || 0);
    const rawYawVel = clamp(Number(st.yawVel) || 0, -10, 10);
    const isPreview = st.isPreview !== undefined ? !!st.isPreview : !!ud.isPreview;
    const lowGfx = !!st.lowGraphics;

    const wantShadow = !lowGfx;
    if (ud._shadowState !== wantShadow && ud._skinnedMeshes) {
      ud._shadowState = wantShadow;
      for (let i = 0; i < ud._skinnedMeshes.length; i++) {
        const sm = asset.subMeshes[i];
        ud._skinnedMeshes[i].castShadow = wantShadow && sm.castShadow;
      }
    }

    const speedNorm = moving ? clamp(rawSpeed > 0.01 ? rawSpeed / 4.2 : 1.0, 0.30, 1.45) : 0;
    const blendTarget = moving ? 1 : 0;
    ud._runBlend += (blendTarget - ud._runBlend) * Math.min(1, dt * 11);
    const rB = ud._runBlend;
    const iB = 1 - rB;

    const smoothSpeed = ud._smoothSpeed + (rawSpeed - ud._smoothSpeed) * Math.min(1, dt * 10);
    ud._smoothSpeed = smoothSpeed;
    const smoothYawVel = ud._smoothYawVel + (rawYawVel - ud._smoothYawVel) * Math.min(1, dt * 10);
    ud._smoothYawVel = smoothYawVel;

    // Athletic superhero sprint cadence
    const freq = 1.55 + (6.4 * clamp(speedNorm, 0.55, 1.38) - 1.55) * rB;
    ud._phase += dt * freq * Math.PI * 2 * (rB > 0.05 ? 1 : 0.32);
    const ph = ud._phase;
    const s = Math.sin(ph);
    const s2 = Math.sin(ph * 2);

    const breath = Math.sin(t * 2.0);
    const sway = Math.sin(t * 0.85);

    // ---- Hips: Athletic bob + subtle heroic weight shift ----
    const hipsB = bones[rig.hips];
    if (hipsB) {
      const rest = asset.skelData.restLocalPos[rig.hips];
      const runBob = Math.abs(s) * 0.045 * rB * clamp(speedNorm, 0.5, 1.2) - 0.015 * rB;
      const idleBob = breath * 0.004 * iB - 0.006 * iB;
      const idleShiftX = sway * 0.009 * iB;
      hipsB.position.set(rest[0] + idleShiftX, rest[1] + runBob + idleBob, rest[2]);
      hipsB.rotation.set(
        -0.05 * rB,
        s * 0.14 * rB + sway * 0.03 * iB,
        sway * 0.018 * iB - s * 0.045 * rB
      );
    }

    // ---- Spine chain: Forward athletic lean during sprint + counter-twist ----
    const sp = bones[rig.spine];
    if (sp) {
      sp.rotation.set(
        -0.11 * rB - 0.010 * breath * iB,
        -s * 0.09 * rB - sway * 0.018 * iB,
        s * 0.020 * rB
      );
    }
    const sp1 = bones[rig.spine1];
    if (sp1) {
      sp1.rotation.set(
        -0.09 * rB - 0.012 * breath * iB,
        -s * 0.08 * rB - sway * 0.014 * iB,
        s * 0.014 * rB
      );
    }
    const sp2 = bones[rig.spine2];
    if (sp2) {
      sp2.rotation.set(
        -0.07 * rB - 0.014 * breath * iB,
        -s * 0.06 * rB + sway * 0.012 * iB,
        0
      );
    }

    // ---- Neck & Head: Counter-pitch forward so Spider-Man looks ahead while sprinting ----
    const neckB = bones[rig.neck];
    if (neckB) {
      neckB.rotation.set(
        0.12 * rB + 0.010 * breath * iB,
        clamp(-smoothYawVel * 0.045, -0.15, 0.15),
        0
      );
    }
    const headB = bones[rig.head];
    if (headB) {
      headB.rotation.set(
        0.16 * rB + 0.018 * Math.sin(t * 1.2) * iB - 0.024 * s2 * rB,
        Math.sin(t * 0.55) * 0.09 * iB + clamp(-smoothYawVel * 0.06, -0.22, 0.22),
        Math.sin(t * 0.72) * 0.028 * iB + s * 0.022 * rB
      );
    }

    // ---- Shoulders & Arms: Lowered from A-pose to athletic ready stance ----
    const holdItem = !!(ud.handItem && ud.handItem.visible);
    const armDown = rig.bindArmDropAngle; // dynamically computed from exact rest joint positions!
    const shL = bones[rig.shoulderL];
    const shR = bones[rig.shoulderR];
    if (shL) shL.rotation.set(0, 0, 0.05 + breath * 0.016 * iB);
    if (shR) shR.rotation.set(0, 0, -0.05 - breath * 0.016 * iB);

    const armL = bones[rig.armL];
    const elbowL = bones[rig.elbowL];
    const handL = bones[rig.handL];
    if (armL) {
      const idleSwingL = Math.sin(t * 1.0) * 0.028 * iB + 0.05 * iB;
      const runSwingL = -s * 0.74 * rB * clamp(speedNorm, 0.65, 1.25);
      armL.rotation.set(
        idleSwingL + runSwingL,
        -0.06 * rB,
        armDown + 0.022 * breath * iB + 0.08 * rB
      );
    }
    if (elbowL) {
      // +rotation.x bends forearm FORWARD (-Z) anatomically!
      const idleBendL = 0.24 + 0.03 * Math.sin(t * 1.0);
      const runBendL = 0.88 * rB + Math.max(0, -s) * 0.34 * rB;
      elbowL.rotation.set(idleBendL * iB + runBendL, 0, 0.04 * iB);
    }
    if (handL) {
      handL.rotation.set(0.05 * iB + 0.08 * rB, 0, 0.06 * iB);
    }

    const armR = bones[rig.armR];
    const elbowR = bones[rig.elbowR];
    const handR = bones[rig.handR];
    if (armR) {
      const idleSwingR = -Math.sin(t * 1.0) * 0.028 * iB + 0.05 * iB;
      const runSwingR = holdItem ? 0.32 : (s * 0.74 * rB * clamp(speedNorm, 0.65, 1.25));
      const holdX = holdItem ? 0.34 * iB : 0;
      armR.rotation.set(
        idleSwingR + runSwingR + holdX,
        0.06 * rB,
        -armDown - 0.022 * breath * iB - 0.08 * rB
      );
    }
    if (elbowR) {
      const idleBendR = holdItem ? 0.88 : (0.24 + 0.03 * Math.sin(t * 1.0));
      const runBendR = holdItem ? 0.92 : (0.88 * rB + Math.max(0, s) * 0.34 * rB);
      elbowR.rotation.set(idleBendR * iB + runBendR, 0, -0.04 * iB);
    }
    if (handR) {
      handR.rotation.set(0.05 * iB + 0.08 * rB, holdItem ? 0.10 : 0, -0.06 * iB);
    }

    // ---- Fingers: Subtle athletic curl (tighter during sprint or holding flashlight) ----
    const fingerCurl = 0.24 * iB + 0.52 * rB;
    for (let fi = 0; fi < rig.fingers.length; fi++) {
      const f = rig.fingers[fi];
      const curl = f.kind === 'Thumb'
        ? (0.14 * iB + 0.28 * rB)
        : (holdItem && f.side === 'Right' ? 0.62 : fingerCurl);
      for (let si = 0; si < f.bones.length; si++) {
        const fb = bones[f.bones[si]];
        if (!fb) continue;
        // Curl inward toward palm (-Y/center) gently via Z rotation
        const segCurl = curl * (si === 0 ? 0.55 : (si === 1 ? 0.85 : 0.65));
        if (f.kind === 'Thumb') {
          fb.rotation.set(segCurl * 0.45, 0, f.sideSign * segCurl * 0.35);
        } else {
          fb.rotation.set(0, 0, f.sideSign * segCurl);
        }
      }
    }

    // ---- Legs: Athletic stance + dynamic sprint stride with backward knee bend ----
    const legAmp = 0.74 * rB * clamp(speedNorm, 0.65, 1.25);
    const legLX = s * legAmp + 0.03 * iB;
    const legRX = -s * legAmp - 0.01 * iB;
    // -rotation.x bends lower leg BACKWARD (+Z) anatomically!
    const kneeLX = -Math.max(0.06, -s * 0.96 + 0.38) * rB - 0.06 * iB;
    const kneeRX = -Math.max(0.06,  s * 0.96 + 0.38) * rB - 0.04 * iB;
    const footLX = (s * 0.28 - 0.14) * rB + 0.03 * iB;
    const footRX = (-s * 0.28 - 0.14) * rB + 0.03 * iB;

    const upL = bones[rig.upLegL];
    const knL = bones[rig.legL];
    const ftL = bones[rig.footL];
    const tL = bones[rig.toeL];
    if (upL) upL.rotation.set(legLX, -0.04 * iB, -0.035 * iB);
    if (knL) knL.rotation.set(kneeLX, 0, 0);
    if (ftL) ftL.rotation.set(footLX, 0, 0);
    if (tL) tL.rotation.set(Math.max(0, -s * 0.35) * rB, 0, 0);

    const upR = bones[rig.upLegR];
    const knR = bones[rig.legR];
    const ftR = bones[rig.footR];
    const tR = bones[rig.toeR];
    if (upR) upR.rotation.set(legRX, 0.04 * iB, 0.035 * iB);
    if (knR) knR.rotation.set(kneeRX, 0, 0);
    if (ftR) ftR.rotation.set(footRX, 0, 0);
    if (tR) tR.rotation.set(Math.max(0, s * 0.35) * rB, 0, 0);

    ud._lastLegSwing = Math.max(Math.abs(legLX), Math.abs(legRX));

    // ---- Keep flashlight attached cleanly to right hand in bodyGroup space ----
    if (ud.handItem && ud.handItem.visible && handR && ud._tmpVec) {
      ud._modelGroup.updateMatrixWorld(true);
      handR.getWorldPosition(ud._tmpVec);
      ud.bodyGroup.worldToLocal(ud._tmpVec);
      ud.handItem.position.set(ud._tmpVec.x, ud._tmpVec.y, ud._tmpVec.z - 0.11);
      ud.handItem.rotation.set(0, 0, 0);
    }

    if (ud.seekerAuraRing) {
      const pulse = 1 + Math.sin(t * 5.0) * 0.06;
      ud.seekerAuraRing.scale.set(pulse, pulse, 1);
    }

    if (isPreview) {
      ud.bodyGroup.position.y = 0;
      ud.bodyGroup.rotation.z = 0;
    }
  }

  function updateInstance(root, dt, t, state) {
    if (!root || !root.userData || !root.userData.isSpiderman3D) return;
    if (!root.userData.loaded) {
      const ph = root.userData._placeholder;
      if (ph && ph.userData && ph.userData.outer) {
        ph.userData.outer.rotation.z = t * 3.2;
        ph.userData.inner.rotation.z = -t * 4.4;
        const pulse = 0.92 + Math.sin(t * 4.5) * 0.08;
        ph.scale.set(pulse, 1, pulse);
        ph.userData.outerMat.opacity = 0.50 + Math.sin(t * 4.5) * 0.24;
        ph.userData.innerMat.opacity = 0.44 + Math.cos(t * 4.5) * 0.20;
      }
      return;
    }
    applyPose(root, dt, t, state);
  }

  function disposeInstance(root) {
    if (!root || !root.userData) return;
    const ud = root.userData;
    ud._disposed = true;
    // Shared geometries/textures/materials stay cached for other instances!
    if (ud._placeholder) {
      ud._placeholder.traverse((c) => {
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        if (c.material) {
          if (Array.isArray(c.material)) c.material.forEach(m => { if (m && typeof m.dispose === 'function') m.dispose(); });
          else if (typeof c.material.dispose === 'function') c.material.dispose();
        }
      });
      ud._placeholder = null;
    }
    if (ud._skeleton) {
      if (typeof ud._skeleton.dispose === 'function') {
        ud._skeleton.dispose();
      } else if (ud._skeleton.boneTexture && typeof ud._skeleton.boneTexture.dispose === 'function') {
        ud._skeleton.boneTexture.dispose();
      }
      ud._skeleton = null;
    }
    if (ud.seekerAuraRing) {
      if (ud.seekerAuraRing.geometry && typeof ud.seekerAuraRing.geometry.dispose === 'function') ud.seekerAuraRing.geometry.dispose();
      if (ud.seekerAuraRing.material) {
        if (Array.isArray(ud.seekerAuraRing.material)) ud.seekerAuraRing.material.forEach(m => { if (m && typeof m.dispose === 'function') m.dispose(); });
        else if (typeof ud.seekerAuraRing.material.dispose === 'function') ud.seekerAuraRing.material.dispose();
      }
    }
    if (ud.handItem) {
      ud.handItem.traverse((c) => {
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        if (c.material) {
          if (Array.isArray(c.material)) c.material.forEach(m => { if (m && typeof m.dispose === 'function') m.dispose(); });
          else if (typeof c.material.dispose === 'function') c.material.dispose();
        }
      });
    }
    if (ud.stunEffectGroup) {
      ud.stunEffectGroup.traverse((c) => {
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        if (c.material) {
          if (Array.isArray(c.material)) c.material.forEach(m => { if (m && typeof m.dispose === 'function') m.dispose(); });
          else if (typeof c.material.dispose === 'function') c.material.dispose();
        }
      });
    }
    if (ud.xrayGroup) {
      ud.xrayGroup.traverse((c) => {
        if (c.userData && c.userData.__sharedAssetGeo) return;
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
      });
    }
  }

  function getDebugInfo(root) {
    const a = _cachedAsset;
    const offlineCleared = (typeof window === 'undefined') ? true : !window.__SPIDERMAN3D_OFFLINE__;
    if (!root || !root.userData || !root.userData.isSpiderman3D) {
      return {
        loaded: !!a,
        loadMode: _loadMode,
        offlineCleared,
        error: _loadError ? String(_loadError) : null,
        vertexCount: a ? a.vertexCount : 0,
        triangleCount: a ? a.triangleCount : 0,
        materialCount: a ? a.materialCount : 0,
        textureCount: a ? a.textureCount : 0,
        boneCount: a ? a.boneCount : 0,
        heightM: a ? a.heightM : 0,
        minY: 0,
        maxY: a ? a.heightM : 0,
        lastLegSwing: 0,
        runBlend: 0,
        hasHandItem: false
      };
    }
    const ud = root.userData;
    let minY = 0, maxY = TARGET_HEIGHT_M;
    if (ud._modelGroup && a) {
      minY = (a.rawMinY * a.scale) + a.groundOffsetY;
      maxY = (a.rawMaxY * a.scale) + a.groundOffsetY;
    }
    return {
      loaded: !!ud.loaded,
      loadMode: _loadMode,
      offlineCleared,
      error: _loadError ? String(_loadError) : null,
      vertexCount: a ? a.vertexCount : 0,
      triangleCount: a ? a.triangleCount : 0,
      materialCount: a ? a.materialCount : 0,
      textureCount: a ? a.textureCount : 0,
      boneCount: a ? a.boneCount : 0,
      heightM: a ? +(maxY - minY).toFixed(4) : 0,
      minY: +minY.toFixed(4),
      maxY: +maxY.toFixed(4),
      lastLegSwing: +(ud._lastLegSwing || 0).toFixed(4),
      runBlend: +(ud._runBlend || 0).toFixed(4),
      hasHandItem: !!(ud.handItem && ud.handItem.visible)
    };
  }

  // Export global API
  window.BRSpiderman3D = {
    loadAsset,
    createInstance,
    updateInstance,
    disposeInstance,
    getDebugInfo
  };
})();
