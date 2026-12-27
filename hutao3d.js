// =========================================================================
// HUTAO 3D (MMD PMX 2.0/2.1 BINARY LOADER + RIG + SPRING-DAMPER PHYSICS)
// Exposes window.BRHutao3D — Zero external CDN dependencies (uses THREE r128)
// =========================================================================
(function () {
  'use strict';

  const ASSET_BASE = 'assets/hutao3d/';
  const PMX_FILENAME = 'Hutao_NormalCos_1.0.pmx';
  const OFFLINE_BUNDLES = [
    ASSET_BASE + 'hutao3d_bundle_pmx.js',
    ASSET_BASE + 'hutao3d_bundle_tex1.js',
    ASSET_BASE + 'hutao3d_bundle_tex2.js'
  ];
  const TARGET_HEIGHT_M = 1.72; // Matches existing Backrooms characters (1.68–1.77m)

  // Canonical exact on-disk casing map for Linux / GitHub Pages case-sensitivity
  const CANONICAL_TEX_MAP = {
    'tex_basebody_hutao.png': 'tex_BaseBody_Hutao.png',
    'tex_cat_hutao.png': 'tex_Cat_Hutao.png',
    'tex_cloth_hutao.png': 'tex_Cloth_Hutao.png',
    'tex_eye_hutao.png': 'tex_Eye_Hutao.png',
    'tex_facial_hutao.png': 'tex_Facial_Hutao.png',
    'tex_glasses_inukko.png': 'tex_Glasses_Inukko.png',
    'tex_hair_hutao.png': 'tex_Hair_Hutao.png',
    'tex_hat_hutao.png': 'tex_Hat_Hutao.png',
    'tex_head_hutao.png': 'tex_Head_Hutao.png',
    'tex_inner_spats_hutao.png': 'tex_Inner_Spats_Hutao.png',
    'tex_shose_socks_hutao.png': 'tex_Shose_Socks_Hutao.png',
    'matcap_cloth4.png': 'matcap_cloth4.png',
    'matcap_cloth5.png': 'matcap_cloth5.png',
    'matcap_cloth6.png': 'matcap_cloth6.png',
    'matcap_hair1.png': 'matcap_Hair1.png',
    'matcap_skin4.png': 'matcap_skin4.png',
    'matcap_skin6.png': 'matcap_skin6.png',
    'matcap_skin7_2.png': 'matcap_skin7_2.png',
    'matcap_tear3.png': 'matcap_Tear3.png',
    'toonmap5.png': 'ToonMap5.png',
    'toonmap8.png': 'ToonMap8.png',
    'toonmap11.png': 'ToonMap11.png',
    'toonmap12.png': 'ToonMap12.png',
    'toonmap17.png': 'ToonMap17.png',
    'toonmap19.png': 'ToonMap19.png',
    'toonmap20.png': 'ToonMap20.png',
    'toonmap22.png': 'ToonMap22.png',
    'toonmap24.png': 'ToonMap24.png',
    'toonmap25.png': 'ToonMap25.png',
    'toonmap27.png': 'ToonMap27.png'
  };

  // Materials hidden in default NormalCos clothed look:
  // Optional/adult/effect overlays (cat ears/tail, glasses, tears, sweat, plasters, nipless, blush)
  const HIDDEN_MAT_INDICES = new Set([
    12, // Tears (涙)
    15, // Blush2 (赤面, alpha 0)
    16, // Band-aid Top (絆創膏上)
    17, // Blush1 (照れ, alpha 0)
    18, // Cat Ear Hair (耳毛, alpha 0)
    19, // Cat Tail (しっぽ, alpha 0)
    20, // Cat Ear (猫耳, alpha 0)
    21, // Cat Tail Ribbon (しっぽリボン, alpha 0)
    22, // Sweat (汗)
    24, // Band-aid Under (絆創膏下)
    25, // Nipless2 (肌色ニプレス)
    26, // Glasses Frame (めがねフレーム)
    27  // Glasses Lens (めがねレンズ)
  ]);

  // Shoes materials enabled by default (matches official Genshin Hu Tao NormalCos)
  const SHOW_SHOE_MAT_INDICES = new Set([47, 48, 49]); // Shose_Brown, Shose_Black, Shose_Metal
  const SHOE_VERTEX_MORPH_NAME = '\u004f\u004e_\u9774(\u9802\u70b9)';

  // Double-sided materials (hair, coat, hat, ribbons, socks, shoes, eyebrows/lashes)
  const FORCE_FRONT_MAT_INDICES = new Set([0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 14]);

  // Metal/gem materials for specular contrast without glare
  const METAL_MAT_INDICES = new Set([29, 30, 33, 35, 40, 44, 46, 49]);
  const GEM_MAT_INDICES = new Set([41, 45]);
  const EYE_MAT_INDICES = new Set([8, 9, 10]);
  const FACE_MAT_INDICES = new Set([2, 3, 7, 11, 14]);
  const ALPHA_CUTOUT_MAT_INDICES = new Set([7, 10, 11, 13, 14]);
  // Flush face detail overlays (brows, eyes, highlights, lashes, facial overlays)
  // skipped from the X-Ray silhouette to avoid patchy alpha overdraw inside the head.
  const XRAY_SKIP_MAT_INDICES = new Set([7, 8, 9, 10, 11, 13, 14]);

  // Singleton asset cache (parsed & built once, shared by all instances)
  let _assetPromise = null;
  let _cachedAsset = null;
  let _loadError = null;
  let _loadMode = null;
  const _scriptPromises = Object.create(null);

  // =========================================================================
  // 1. BINARY READER FOR PMX 2.0 / 2.1
  // =========================================================================
  function createReader(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    let pos = 0;
    const decUtf8 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    const decUtf16 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-16le') : null;

    const r = {
      get pos() { return pos; },
      set pos(v) { pos = v; },
      length: bytes.length,
      u8() { return bytes[pos++]; },
      s8() { const v = view.getInt8(pos); pos += 1; return v; },
      i16() { const v = view.getInt16(pos, true); pos += 2; return v; },
      u16() { const v = view.getUint16(pos, true); pos += 2; return v; },
      i32() { const v = view.getInt32(pos, true); pos += 4; return v; },
      f32() { const v = view.getFloat32(pos, true); pos += 4; return v; },
      skip(n) { pos += n; },
      idx(size) {
        if (size === 1) return r.s8();
        if (size === 2) return r.i16();
        return r.i32();
      },
      uIdx(size) {
        if (size === 1) return r.u8();
        if (size === 2) return r.u16();
        return r.i32();
      },
      ascii(n) {
        let s = '';
        for (let i = 0; i < n; i++) s += String.fromCharCode(bytes[pos++]);
        return s;
      },
      text(enc) {
        const len = r.i32();
        if (len <= 0) return '';
        const slice = bytes.subarray(pos, pos + len);
        pos += len;
        if (enc === 0) {
          if (decUtf16) return decUtf16.decode(slice);
          let s = '';
          for (let i = 0; i < slice.length; i += 2) {
            s += String.fromCharCode(slice[i] | (slice[i + 1] << 8));
          }
          return s;
        }
        if (decUtf8) return decUtf8.decode(slice);
        let s = '';
        for (let i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]);
        return s;
      }
    };
    return r;
  }

  function parsePMX(arrayBuffer) {
    const r = createReader(arrayBuffer);
    const sig = r.ascii(4);
    if (sig !== 'PMX ') {
      throw new Error('Invalid PMX signature: ' + sig);
    }
    const version = r.f32();
    const gCount = r.u8();
    const globals = new Uint8Array(gCount);
    for (let i = 0; i < gCount; i++) globals[i] = r.u8();

    const enc = globals[0];       // 0 = UTF-16LE, 1 = UTF-8
    const addUV = globals[1];
    const vIdxSize = globals[2];
    const tIdxSize = globals[3];
    const mIdxSize = globals[4];
    const bIdxSize = globals[5];
    const moIdxSize = globals[6];
    const rIdxSize = globals[7];

    const nameJP = r.text(enc);
    const nameEN = r.text(enc);
    r.text(enc); // commentJP
    r.text(enc); // commentEN

    // --- Vertices ---
    // Convert MMD left-handed (x, y, z) [-Z fwd, +X left]
    // to Three.js right-handed (-x, y, z) [-Z fwd, -X left, +X right]
    const vertCount = r.i32();
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const skinIndices = new Uint16Array(vertCount * 4);
    const skinWeights = new Float32Array(vertCount * 4);

    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const i2 = i * 2;
      const i4 = i * 4;

      positions[i3]     = -r.f32();
      positions[i3 + 1] =  r.f32();
      positions[i3 + 2] =  r.f32();

      let nx = -r.f32();
      let ny =  r.f32();
      let nz =  r.f32();
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals[i3]     = nx / nl;
      normals[i3 + 1] = ny / nl;
      normals[i3 + 2] = nz / nl;

      uvs[i2]     = r.f32();
      uvs[i2 + 1] = r.f32();
      if (addUV > 0) r.skip(addUV * 16);

      const wt = r.u8();
      if (wt === 0) {
        // BDEF1
        const b0 = r.idx(bIdxSize);
        skinIndices[i4] = b0 >= 0 ? b0 : 0;
        skinWeights[i4] = 1;
      } else if (wt === 1) {
        // BDEF2
        const b0 = r.idx(bIdxSize);
        const b1 = r.idx(bIdxSize);
        const w0 = r.f32();
        skinIndices[i4]     = b0 >= 0 ? b0 : 0;
        skinIndices[i4 + 1] = b1 >= 0 ? b1 : 0;
        skinWeights[i4]     = w0;
        skinWeights[i4 + 1] = 1 - w0;
      } else if (wt === 2 || wt === 4) {
        // BDEF4 / QDEF
        const b0 = r.idx(bIdxSize);
        const b1 = r.idx(bIdxSize);
        const b2 = r.idx(bIdxSize);
        const b3 = r.idx(bIdxSize);
        const w0 = r.f32();
        const w1 = r.f32();
        const w2 = r.f32();
        const w3 = r.f32();
        const sum = w0 + w1 + w2 + w3 || 1;
        skinIndices[i4]     = b0 >= 0 ? b0 : 0;
        skinIndices[i4 + 1] = b1 >= 0 ? b1 : 0;
        skinIndices[i4 + 2] = b2 >= 0 ? b2 : 0;
        skinIndices[i4 + 3] = b3 >= 0 ? b3 : 0;
        skinWeights[i4]     = w0 / sum;
        skinWeights[i4 + 1] = w1 / sum;
        skinWeights[i4 + 2] = w2 / sum;
        skinWeights[i4 + 3] = w3 / sum;
      } else if (wt === 3) {
        // SDEF -> treat cleanly as BDEF2
        const b0 = r.idx(bIdxSize);
        const b1 = r.idx(bIdxSize);
        const w0 = r.f32();
        r.skip(36); // C, R0, R1
        skinIndices[i4]     = b0 >= 0 ? b0 : 0;
        skinIndices[i4 + 1] = b1 >= 0 ? b1 : 0;
        skinWeights[i4]     = w0;
        skinWeights[i4 + 1] = 1 - w0;
      }
      r.skip(4); // edge scale
    }

    // --- Indices (flip winding for diag(-1,1,1) handedness conversion) ---
    const idxCount = r.i32();
    const indices = new Uint32Array(idxCount);
    for (let i = 0; i < idxCount; i += 3) {
      const a = r.uIdx(vIdxSize);
      const b = r.uIdx(vIdxSize);
      const c = r.uIdx(vIdxSize);
      indices[i]     = a;
      indices[i + 1] = c;
      indices[i + 2] = b;
    }

    // --- Textures ---
    const texCount = r.i32();
    const textures = [];
    for (let i = 0; i < texCount; i++) {
      textures.push(r.text(enc));
    }

    // --- Materials ---
    const matCount = r.i32();
    const materials = [];
    let faceOffset = 0;
    for (let i = 0; i < matCount; i++) {
      const mNameJP = r.text(enc);
      const mNameEN = r.text(enc);
      const diffuse = [r.f32(), r.f32(), r.f32(), r.f32()];
      const specular = [r.f32(), r.f32(), r.f32()];
      const shininess = r.f32();
      const ambient = [r.f32(), r.f32(), r.f32()];
      const flag = r.u8();
      r.skip(20); // edge color + size
      const texIdx = r.idx(tIdxSize);
      const sphIdx = r.idx(tIdxSize);
      const sphMode = r.u8();
      const toonFlag = r.u8();
      const toonIdx = toonFlag === 0 ? r.idx(tIdxSize) : r.u8();
      r.text(enc); // memo
      const indexCount = r.i32();
      materials.push({
        index: i, nameJP: mNameJP, nameEN: mNameEN,
        diffuse, specular, shininess, ambient, flag,
        texIdx, sphIdx, sphMode, toonFlag, toonIdx,
        indexOffset: faceOffset, indexCount
      });
      faceOffset += indexCount;
    }

    // --- Bones ---
    const boneCount = r.i32();
    const bones = [];
    for (let i = 0; i < boneCount; i++) {
      const bNameJP = r.text(enc);
      const bNameEN = r.text(enc);
      const px = -r.f32();
      const py =  r.f32();
      const pz =  r.f32();
      const parentIndex = r.idx(bIdxSize);
      const layer = r.i32();
      const flag = r.u16();
      if (flag & 0x0001) r.idx(bIdxSize); else r.skip(12);
      let grantParent = -1;
      let grantRatio = 0;
      if (flag & 0x0300) {
        grantParent = r.idx(bIdxSize);
        grantRatio = r.f32();
      }
      if (flag & 0x0400) r.skip(12); // fixed axis
      if (flag & 0x0800) r.skip(24); // local axis
      if (flag & 0x2000) r.skip(4);  // external parent key
      if (flag & 0x0020) {
        r.idx(bIdxSize); r.i32(); r.f32();
        const lc = r.i32();
        for (let k = 0; k < lc; k++) {
          r.idx(bIdxSize);
          const hl = r.u8();
          if (hl) r.skip(24);
        }
      }
      bones.push({
        index: i, nameJP: bNameJP, nameEN: bNameEN,
        pos: [px, py, pz], parentIndex, layer, flag, grantParent, grantRatio
      });
    }

    // --- Morphs (only extract needed vertex morphs: Blink, Smile, Shoes) ---
    const morphCount = r.i32();
    const vertexMorphs = {};
    for (let i = 0; i < morphCount; i++) {
      const moJP = r.text(enc);
      const moEN = r.text(enc);
      r.u8(); // panel
      const moType = r.u8();
      const count = r.i32();
      const want = (
        moType === 1 && (
          moJP === '\u307e\u3070\u305f\u304d' || moEN === 'Blink' ||
          moJP === '\u306b\u3063\u3053\u308a' || moEN === 'Smile3' ||
          moJP === '\u7b11\u3044' || moEN === 'Laughter_Eye' ||
          moJP === SHOE_VERTEX_MORPH_NAME || moEN === 'ON_Shose(Vertex)'
        )
      );
      if (want) {
        const vIndices = new Uint32Array(count);
        const deltas = new Float32Array(count * 3);
        for (let k = 0; k < count; k++) {
          vIndices[k] = r.uIdx(vIdxSize);
          deltas[k * 3]     = -r.f32();
          deltas[k * 3 + 1] =  r.f32();
          deltas[k * 3 + 2] =  r.f32();
        }
        vertexMorphs[moJP] = { nameJP: moJP, nameEN: moEN, count, vIndices, deltas };
      } else {
        let sz = 0;
        switch (moType) {
          case 0: case 9: sz = moIdxSize + 4; break;
          case 1: sz = vIdxSize + 12; break;
          case 2: sz = bIdxSize + 28; break;
          case 3: case 4: case 5: case 6: case 7: sz = vIdxSize + 16; break;
          case 8: sz = mIdxSize + 1 + 4 * 28; break;
          case 10: sz = rIdxSize + 1 + 24; break;
        }
        r.skip(sz * count);
      }
    }

    return {
      version, nameJP, nameEN,
      vertCount, positions, normals, uvs, skinIndices, skinWeights,
      indices, textures, materials, bones, vertexMorphs
    };
  }

  // =========================================================================
  // 2. TEXTURE & MATERIAL BUILDER (CRISP ANIME LOOK IN BACKROOMS LIGHTING)
  // =========================================================================
  function resolveTextureUrl(rawPath) {
    if (!rawPath) return null;
    let clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (clean.toLowerCase().endsWith('.bmp')) {
      clean = clean.slice(0, -4) + '.png';
    }
    const slashIdx = clean.lastIndexOf('/');
    if (slashIdx >= 0) {
      const dir = clean.slice(0, slashIdx + 1);
      const base = clean.slice(slashIdx + 1);
      const canonical = CANONICAL_TEX_MAP[base.toLowerCase()];
      if (canonical) clean = dir + canonical;
    } else {
      const canonical = CANONICAL_TEX_MAP[clean.toLowerCase()];
      if (canonical) clean = canonical;
    }
    return ASSET_BASE + clean;
  }

  function loadTexture(loader, url) {
    return new Promise((resolve) => {
      loader.load(
        url,
        (tex) => {
          tex.flipY = false; // PMX top-left UV origin
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = 4;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        () => {
          console.warn('[BRHutao3D] Failed to load texture:', typeof url === 'string' && url.startsWith('data:') ? 'data-uri-texture' : url);
          resolve(null);
        }
      );
    });
  }

  function createMaterialForPMX(pmxMat, mapTex, hasMorphs) {
    const idx = pmxMat.index;
    const isMetal = METAL_MAT_INDICES.has(idx);
    const isGem = GEM_MAT_INDICES.has(idx);
    const isEye = EYE_MAT_INDICES.has(idx);
    const isCutout = ALPHA_CUTOUT_MAT_INDICES.has(idx);
    const isSkin = (idx === 0 || idx === 1 || idx === 2 || idx === 3);
    const isInnerMouth = (idx === 4 || idx === 5 || idx === 6);
    const isHair = (idx === 23);
    const doubleSided = !FORCE_FRONT_MAT_INDICES.has(idx) || ((pmxMat.flag & 0x01) !== 0);

    // Warm anime emissive fill using each material's own diffuse map keeps Hu Tao's
    // MMD NormalCos palette crisp and warm peach-ivory without cool gray shadow bands
    // under the chin/knees or white overexposure blowout.
    let emissiveColor = 0xfff6ee;
    let emissiveIntensity = 0.16;
    let roughness = 0.84;
    let metalness = 0.0;

    if (idx === 10) {
      // Eye highlight sparkle
      emissiveColor = 0xffffff;
      emissiveIntensity = 0.58;
      roughness = 0.20;
    } else if (idx === 9) {
      // Plum-blossom iris
      emissiveColor = 0xffffff;
      emissiveIntensity = 0.34;
      roughness = 0.26;
    } else if (idx === 8) {
      // Sclera (clean anime white without blowout)
      emissiveColor = 0xfffaf6;
      emissiveIntensity = 0.28;
      roughness = 0.36;
    } else if (idx === 7 || idx === 11 || idx === 13 || idx === 14) {
      // Brows, lashes, nose line, facial expression overlays
      emissiveColor = 0xfff6ee;
      emissiveIntensity = 0.08;
      roughness = 0.90;
    } else if (idx === 2 || idx === 3) {
      // Face, neck & ears (warm peach-ivory anime skin)
      emissiveColor = 0xffe6d8;
      emissiveIntensity = 0.22;
      roughness = 0.90;
    } else if (isSkin) {
      // Body skin (warm peach-ivory, suppresses cool gray knee/collar shadows)
      emissiveColor = 0xffe6d8;
      emissiveIntensity = 0.18;
      roughness = 0.90;
    } else if (isInnerMouth) {
      emissiveColor = 0xffe8e0;
      emissiveIntensity = 0.14;
      roughness = 0.88;
    } else if (isGem) {
      // Pyro Vision & ring jewel
      emissiveColor = 0xffffff;
      emissiveIntensity = 0.52;
      roughness = 0.18;
      metalness = 0.25;
    } else if (isMetal) {
      // Gold coat embroidery, buttons, waist brooch, rings, shoe buckles
      emissiveColor = 0xfff4d6;
      emissiveIntensity = 0.18;
      roughness = 0.32;
      metalness = 0.72;
    } else if (isHair) {
      // Deep espresso hair with vibrant crimson-tips
      emissiveColor = 0xffeef0;
      emissiveIntensity = 0.20;
      roughness = 0.68;
    }

    const color = new THREE.Color(pmxMat.diffuse[0], pmxMat.diffuse[1], pmxMat.diffuse[2]);
    const matParams = {
      color,
      map: mapTex || null,
      emissive: new THREE.Color(emissiveColor),
      emissiveMap: mapTex || null,
      emissiveIntensity: mapTex ? emissiveIntensity : 0.08,
      roughness,
      metalness,
      skinning: true,
      morphTargets: !!hasMorphs,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
    };

    if (isCutout) {
      matParams.alphaTest = 0.35;
      matParams.transparent = false;
    }

    const mat = new THREE.MeshStandardMaterial(matParams);
    mat.name = pmxMat.nameEN || pmxMat.nameJP || ('mat_' + idx);
    return mat;
  }

  // =========================================================================
  // 3. BUILD SHARED PMX ASSET (GEOMETRIES SPLIT PER VISIBLE MATERIAL + SKELETON)
  // =========================================================================
  function buildBoneLookup(bones) {
    const byJP = Object.create(null);
    const byEN = Object.create(null);
    for (let i = 0; i < bones.length; i++) {
      if (bones[i].nameJP) byJP[bones[i].nameJP] = i;
      if (bones[i].nameEN && byEN[bones[i].nameEN] === undefined) byEN[bones[i].nameEN] = i;
    }
    const find = (jp, en, fallback) => {
      if (jp && byJP[jp] !== undefined) return byJP[jp];
      if (en && byEN[en] !== undefined) return byEN[en];
      return (fallback !== undefined && fallback >= 0 && fallback < bones.length) ? fallback : -1;
    };
    const chain = (pairs) => {
      const out = [];
      for (let i = 0; i < pairs.length; i++) {
        const idx = find(pairs[i][0], pairs[i][1], pairs[i][2]);
        if (idx >= 0) out.push(idx);
      }
      return out;
    };
    return {
      root: find('全ての親', 'Root', 0),
      center: find('センター', 'Center', 7),
      groove: find('グルーブ', 'groove', 8),
      waist: find('腰', 'waist', 9),
      lowerBody: find('下半身', 'LowerBody', 10),
      upperBody: find('上半身', 'UpperBody', 83),
      upperBody2: find('上半身2', 'UpperBody2', 84),
      neck: find('首', 'Neck', 161),
      head: find('頭', 'Head', 162),
      bothEyes: find('両目', 'Both_Eyes', 163),
      // Legs use D bones which hold actual mesh skin weights
      legL: find('左足D', 'LegD.L', 12),
      kneeL: find('左ひざD', 'KneeD.L', 13),
      footL: find('左足首D', 'FootD.L', 14),
      legR: find('右足D', 'LegD.R', 25),
      kneeR: find('右ひざD', 'KneeD.R', 26),
      footR: find('右足首D', 'FootD.R', 27),
      // Arms
      shoulderL: find('左肩', 'Shoulder.L', 86),
      armL: find('左腕', 'Arm.L', 88),
      elbowL: find('左ひじ', 'Elbow.L', 90),
      wristL: find('左手首', 'Wrist.L', 92),
      shoulderR: find('右肩', 'Shoulder.R', 124),
      armR: find('右腕', 'Arm.R', 126),
      elbowR: find('右ひじ', 'Elbow.R', 128),
      wristR: find('右手首', 'Wrist.R', 130),
      // Physics chains (2nd-order spring-damper)
      // NOTE: dragX, dragZ, and maxA are TOTAL CUMULATIVE chain angles (radians)
      // distributed across the chain by normalized root-to-tip weights (sum = 1.0),
      // so 11-bone twin-tails and 7-bone coat tails NEVER over-curl past horizontal!
      physicsChains: [
        // Twin-tails (iconic long flowing hair: max ~62° cumulative trail)
        { kind: 'hair', stiff: 36, damp: 6.4, dragX: 0.72, dragZ: 0.48, maxA: 1.08, sideSign: -1,
          bones: chain([['ツインテ1P.L',null,190],['ツインテ1-1.L',null,191],['ツインテ1-2.L',null,192],['ツインテ1-3.L',null,193],['ツインテ1-4.L',null,194],['ツインテ1-5.L',null,195],['ツインテ1-6.L',null,196],['ツインテ1-7.L',null,197],['ツインテ1-8.L',null,198],['ツインテ1-9.L',null,199],['ツインテ1-10.L',null,200]]) },
        { kind: 'hair', stiff: 36, damp: 6.4, dragX: 0.72, dragZ: 0.48, maxA: 1.08, sideSign: 1,
          bones: chain([['ツインテ1P.R',null,204],['ツインテ1-1.R',null,205],['ツインテ1-2.R',null,206],['ツインテ1-3.R',null,207],['ツインテ1-4.R',null,208],['ツインテ1-5.R',null,209],['ツインテ1-6.R',null,210],['ツインテ1-7.R',null,211],['ツインテ1-8.R',null,212],['ツインテ1-9.R',null,213],['ツインテ1-10.R',null,214]]) },
        // Side hair locks
        { kind: 'sideHair', stiff: 58, damp: 9.2, dragX: 0.24, dragZ: 0.20, maxA: 0.36, sideSign: -1,
          bones: chain([['横髪2-1.L',null,181],['横髪2-2.L',null,182],['横髪2-3.L',null,183]]) },
        { kind: 'sideHair', stiff: 58, damp: 9.2, dragX: 0.24, dragZ: 0.20, maxA: 0.36, sideSign: 1,
          bones: chain([['横髪2-1.R',null,185],['横髪2-2.R',null,186],['横髪2-3.R',null,187]]) },
        // Hat ribbons & string (max ~55° cumulative trail)
        { kind: 'ribbon', stiff: 42, damp: 7.2, dragX: 0.68, dragZ: 0.44, maxA: 0.96, sideSign: -1,
          bones: chain([['帽子リボン親.L',null,217],['帽子リボン1.L',null,218],['帽子リボン2.L',null,219],['帽子リボン3.L',null,220]]) },
        { kind: 'ribbon', stiff: 42, damp: 7.2, dragX: 0.68, dragZ: 0.44, maxA: 0.96, sideSign: 1,
          bones: chain([['帽子リボン親.R',null,221],['帽子リボン1.R',null,222],['帽子リボン2.R',null,223],['帽子リボン3.R',null,224]]) },
        { kind: 'ribbon', stiff: 54, damp: 8.8, dragX: 0.28, dragZ: 0.22, maxA: 0.36, sideSign: -1,
          bones: chain([['帽子ひも',null,216]]) },
        // Back coat tails (裾: max ~39° cumulative billow, never flips up like wings)
        { kind: 'coat', stiff: 48, damp: 7.8, dragX: 0.50, dragZ: 0.32, maxA: 0.66, sideSign: -0.4,
          bones: chain([['裾_1_1.L',null,32],['裾_2_1.L',null,33],['裾_3_1.L',null,34],['裾_4_1.L',null,35],['裾_5_1.L',null,36],['裾_6_1.L',null,37]]) },
        { kind: 'coat', stiff: 48, damp: 7.8, dragX: 0.50, dragZ: 0.34, maxA: 0.68, sideSign: -0.8,
          bones: chain([['裾_1_2.L',null,38],['裾_2_2.L',null,39],['裾_3_2.L',null,40],['裾_4_2.L',null,41],['裾_5_2.L',null,42],['裾_6_2.L',null,43]]) },
        { kind: 'coat', stiff: 48, damp: 7.8, dragX: 0.52, dragZ: 0.36, maxA: 0.70, sideSign: -1.0,
          bones: chain([['裾_1_3.L',null,44],['裾_2_3.L',null,45],['裾_3_3.L',null,46],['裾_4_3.L',null,47],['裾_5_3.L',null,48],['裾_6_3.L',null,49],['裾_7_3.L',null,50]]) },
        { kind: 'coat', stiff: 48, damp: 7.8, dragX: 0.50, dragZ: 0.32, maxA: 0.66, sideSign: 0.4,
          bones: chain([['裾_1_1.R',null,51],['裾_2_1.R',null,52],['裾_3_1.R',null,53],['裾_4_1.R',null,54],['裾_5_1.R',null,55],['裾_6_1.R',null,56]]) },
        { kind: 'coat', stiff: 48, damp: 7.8, dragX: 0.50, dragZ: 0.34, maxA: 0.68, sideSign: 0.8,
          bones: chain([['裾_1_2.R',null,57],['裾_2_2.R',null,58],['裾_3_2.R',null,59],['裾_4_2.R',null,60],['裾_5_2.R',null,61],['裾_6_2.R',null,62]]) },
        { kind: 'coat', stiff: 48, damp: 7.8, dragX: 0.52, dragZ: 0.36, maxA: 0.70, sideSign: 1.0,
          bones: chain([['裾_1_3.R',null,63],['裾_2_3.R',null,64],['裾_3_3.R',null,65],['裾_4_3.R',null,66],['裾_5_3.R',null,67],['裾_6_3.R',null,68],['裾_7_3.R',null,69]]) },
        // Front hem & Obi sash ribbons
        { kind: 'frontHem', stiff: 54, damp: 8.8, dragX: 0.22, dragZ: 0.16, maxA: 0.36, sideSign: 0,
          bones: chain([['前裾親',null,70],['前裾1',null,71]]) },
        { kind: 'obi', stiff: 42, damp: 7.0, dragX: 0.60, dragZ: 0.42, maxA: 0.88, sideSign: -0.6,
          bones: chain([['帯1.L',null,73],['帯2.L',null,74],['帯3.L',null,75],['帯4.L',null,76],['帯5.L',null,77]]) },
        { kind: 'obi', stiff: 42, damp: 7.0, dragX: 0.60, dragZ: 0.42, maxA: 0.88, sideSign: 0.6,
          bones: chain([['帯1.R',null,78],['帯2.R',null,79],['帯3.R',null,80],['帯4.R',null,81],['帯5.R',null,82]]) }
      ]
    };
  }

  function buildSkeletonData(pmxBones) {
    const bones = new Array(pmxBones.length);
    const rootBones = [];
    for (let i = 0; i < pmxBones.length; i++) {
      const b = new THREE.Bone();
      b.name = pmxBones[i].nameEN || pmxBones[i].nameJP || ('bone_' + i);
      bones[i] = b;
    }
    const restLocalPos = new Array(pmxBones.length);
    for (let i = 0; i < pmxBones.length; i++) {
      const pb = pmxBones[i];
      const pi = pb.parentIndex;
      if (pi >= 0 && pi < pmxBones.length) {
        const parent = pmxBones[pi];
        const lx = pb.pos[0] - parent.pos[0];
        const ly = pb.pos[1] - parent.pos[1];
        const lz = pb.pos[2] - parent.pos[2];
        bones[i].position.set(lx, ly, lz);
        restLocalPos[i] = [lx, ly, lz];
        bones[pi].add(bones[i]);
      } else {
        bones[i].position.set(pb.pos[0], pb.pos[1], pb.pos[2]);
        restLocalPos[i] = [pb.pos[0], pb.pos[1], pb.pos[2]];
        rootBones.push(bones[i]);
      }
    }
    const holder = new THREE.Group();
    for (let i = 0; i < rootBones.length; i++) holder.add(rootBones[i]);
    holder.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(bones);
    const boneInverses = skel.boneInverses.map(m => m.clone());
    return { bones: pmxBones, restLocalPos, boneInverses };
  }

  function createAssetFromPMX(pmx, texMap) {
    // 1. Bake ON_靴(頂点) vertex morph so socks/feet fit cleanly inside Hu Tao's shoes
    const basePos = new Float32Array(pmx.positions);
    const shoeMorph = pmx.vertexMorphs[SHOE_VERTEX_MORPH_NAME];
    if (shoeMorph) {
      for (let k = 0; k < shoeMorph.count; k++) {
        const vi = shoeMorph.vIndices[k] * 3;
        basePos[vi]     += shoeMorph.deltas[k * 3];
        basePos[vi + 1] += shoeMorph.deltas[k * 3 + 1];
        basePos[vi + 2] += shoeMorph.deltas[k * 3 + 2];
      }
    }

    // 2. Build dense morph delta lookup maps (Blink = target 0, Smile = target 1)
    const blinkMorph = pmx.vertexMorphs['\u307e\u3070\u305f\u304d'] || Object.values(pmx.vertexMorphs).find(m => m.nameEN === 'Blink');
    const smileMorph = pmx.vertexMorphs['\u306b\u3063\u3053\u308a'] || Object.values(pmx.vertexMorphs).find(m => m.nameEN === 'Smile3');
    const makeDeltaMap = (mo) => {
      if (!mo) return null;
      const m = new Float32Array(pmx.vertCount * 3);
      const mask = new Uint8Array(pmx.vertCount);
      for (let k = 0; k < mo.count; k++) {
        const vi = mo.vIndices[k];
        mask[vi] = 1;
        m[vi * 3]     = mo.deltas[k * 3];
        m[vi * 3 + 1] = mo.deltas[k * 3 + 1];
        m[vi * 3 + 2] = mo.deltas[k * 3 + 2];
      }
      return { data: m, mask };
    };
    const blinkMap = makeDeltaMap(blinkMorph);
    const smileMap = makeDeltaMap(smileMorph);

    // 3. Build one tight BufferGeometry per visible material & compute exact Box3 bounds
    let minY = Infinity, maxY = -Infinity;
    let totalVisibleVerts = 0;
    let totalVisibleTris = 0;
    const subMeshes = [];
    const usedTexUrls = new Set();

    for (let mi = 0; mi < pmx.materials.length; mi++) {
      const pm = pmx.materials[mi];
      if (pm.indexCount <= 0) continue;
      if (HIDDEN_MAT_INDICES.has(mi)) continue;
      if (!SHOW_SHOE_MAT_INDICES.has(mi) && pm.diffuse[3] <= 0.001) continue;

      const remap = new Int32Array(pmx.vertCount);
      remap.fill(-1);
      const localVerts = [];
      const localIdx = new Uint32Array(pm.indexCount);

      let hasBlink = false;
      let hasSmile = false;

      for (let k = 0; k < pm.indexCount; k++) {
        const gv = pmx.indices[pm.indexOffset + k];
        let lv = remap[gv];
        if (lv === -1) {
          lv = localVerts.length;
          remap[gv] = lv;
          localVerts.push(gv);
          const y = basePos[gv * 3 + 1];
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (blinkMap && blinkMap.mask[gv]) hasBlink = true;
          if (smileMap && smileMap.mask[gv]) hasSmile = true;
        }
        localIdx[k] = lv;
      }

      const lCount = localVerts.length;
      const gPos = new Float32Array(lCount * 3);
      const gNor = new Float32Array(lCount * 3);
      const gUv  = new Float32Array(lCount * 2);
      const gSi  = new Uint16Array(lCount * 4);
      const gSw  = new Float32Array(lCount * 4);

      const bTarget = hasBlink ? new Float32Array(lCount * 3) : null;
      const sTarget = hasSmile ? new Float32Array(lCount * 3) : null;

      for (let lv = 0; lv < lCount; lv++) {
        const gv = localVerts[lv];
        const g3 = gv * 3, l3 = lv * 3;
        const g2 = gv * 2, l2 = lv * 2;
        const g4 = gv * 4, l4 = lv * 4;

        gPos[l3]     = basePos[g3];
        gPos[l3 + 1] = basePos[g3 + 1];
        gPos[l3 + 2] = basePos[g3 + 2];

        gNor[l3]     = pmx.normals[g3];
        gNor[l3 + 1] = pmx.normals[g3 + 1];
        gNor[l3 + 2] = pmx.normals[g3 + 2];

        gUv[l2]     = pmx.uvs[g2];
        gUv[l2 + 1] = pmx.uvs[g2 + 1];

        gSi[l4]     = pmx.skinIndices[g4];
        gSi[l4 + 1] = pmx.skinIndices[g4 + 1];
        gSi[l4 + 2] = pmx.skinIndices[g4 + 2];
        gSi[l4 + 3] = pmx.skinIndices[g4 + 3];

        gSw[l4]     = pmx.skinWeights[g4];
        gSw[l4 + 1] = pmx.skinWeights[g4 + 1];
        gSw[l4 + 2] = pmx.skinWeights[g4 + 2];
        gSw[l4 + 3] = pmx.skinWeights[g4 + 3];

        if (bTarget) {
          bTarget[l3]     = basePos[g3]     + blinkMap.data[g3];
          bTarget[l3 + 1] = basePos[g3 + 1] + blinkMap.data[g3 + 1];
          bTarget[l3 + 2] = basePos[g3 + 2] + blinkMap.data[g3 + 2];
        }
        if (sTarget) {
          sTarget[l3]     = basePos[g3]     + smileMap.data[g3];
          sTarget[l3 + 1] = basePos[g3 + 1] + smileMap.data[g3 + 1];
          sTarget[l3 + 2] = basePos[g3 + 2] + smileMap.data[g3 + 2];
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(gNor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(gUv, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(gSi, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(gSw, 4));
      geo.setIndex(new THREE.BufferAttribute(localIdx, 1));

      const hasMorphs = hasBlink || hasSmile;
      const morphTargets = [];
      let blinkTargetIdx = -1;
      let smileTargetIdx = -1;
      if (hasBlink) {
        blinkTargetIdx = morphTargets.length;
        morphTargets.push(new THREE.BufferAttribute(bTarget, 3));
      }
      if (hasSmile) {
        smileTargetIdx = morphTargets.length;
        morphTargets.push(new THREE.BufferAttribute(sTarget, 3));
      }
      if (hasMorphs) {
        geo.morphAttributes.position = morphTargets;
      }

      const texPath = pm.texIdx >= 0 ? pmx.textures[pm.texIdx] : null;
      const texUrl = resolveTextureUrl(texPath);
      const mapTex = texUrl ? texMap[texUrl] : null;
      if (texUrl && mapTex) usedTexUrls.add(texUrl);

      const mat = createMaterialForPMX(pm, mapTex, hasMorphs);
      totalVisibleVerts += lCount;
      totalVisibleTris += Math.floor(pm.indexCount / 3);

      subMeshes.push({
        matIndex: mi,
        pmxIndex: mi,
        geometry: geo,
        material: mat,
        blinkTargetIdx,
        smileTargetIdx,
        castShadow: !FACE_MAT_INDICES.has(mi) && !EYE_MAT_INDICES.has(mi) && mi !== 13,
        receiveShadow: true
      });
    }

    const rawSpan = (maxY - minY) || 1;
    const scale = TARGET_HEIGHT_M / rawSpan;
    const groundOffsetY = -minY * scale;

    const skelData = buildSkeletonData(pmx.bones);
    const rig = buildBoneLookup(pmx.bones);

    let physicsBoneCount = 0;
    for (let c = 0; c < rig.physicsChains.length; c++) {
      physicsBoneCount += rig.physicsChains[c].bones.length;
    }

    return {
      subMeshes,
      skelData,
      rig,
      scale,
      groundOffsetY,
      rawMinY: minY,
      rawMaxY: maxY,
      heightM: TARGET_HEIGHT_M,
      vertexCount: totalVisibleVerts,
      pmxVertexCount: pmx.vertCount,
      triangleCount: totalVisibleTris,
      materialCount: subMeshes.length,
      textureCount: usedTexUrls.size,
      boneCount: pmx.bones.length,
      physicsBoneCount
    };
  }

  function collectActiveTextureUrls(pmx) {
    const uniqueUrls = new Set();
    for (let i = 0; i < pmx.materials.length; i++) {
      if (HIDDEN_MAT_INDICES.has(i)) continue;
      const pm = pmx.materials[i];
      if (!SHOW_SHOE_MAT_INDICES.has(i) && pm.diffuse[3] <= 0.001) continue;
      if (pm.texIdx >= 0 && pm.texIdx < pmx.textures.length) {
        const url = resolveTextureUrl(pmx.textures[pm.texIdx]);
        if (url) uniqueUrls.add(url);
      }
    }
    return Array.from(uniqueUrls);
  }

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
      const off = window.__HUTAO3D_OFFLINE__;
      if (off) {
        off.pmxB64 = null;
        off.textures = null;
      }
      delete window.__HUTAO3D_OFFLINE__;
    } catch (_) {
      window.__HUTAO3D_OFFLINE__ = null;
    }
  }

  function loadFromOfflineBundles(isFallback) {
    return Promise.all(OFFLINE_BUNDLES.map(injectScript))
      .then(() => {
        const off = window.__HUTAO3D_OFFLINE__;
        if (!off || !off.pmxB64 || !off.textures) {
          throw new Error('Offline Hutao 3D bundles did not initialize __HUTAO3D_OFFLINE__');
        }
        const buf = base64ToArrayBuffer(off.pmxB64);
        // Free PMX base64 string immediately after decoding
        off.pmxB64 = null;
        const pmx = parsePMX(buf);
        const urlList = collectActiveTextureUrls(pmx);

        // Build lowercase fallback map just in case
        const texLookupLower = Object.create(null);
        const texKeys = Object.keys(off.textures);
        for (let i = 0; i < texKeys.length; i++) {
          texLookupLower[texKeys[i].toLowerCase()] = off.textures[texKeys[i]];
        }

        const loader = new THREE.TextureLoader();
        return Promise.all(urlList.map((u) => {
          const dataUri = off.textures[u] || texLookupLower[u.toLowerCase()] || null;
          if (!dataUri) {
            console.warn('[BRHutao3D] Missing texture in offline bundle:', u);
            return Promise.resolve([u, null]);
          }
          return loadTexture(loader, dataUri).then(tex => [u, tex]);
        })).then((pairs) => {
          const texMap = Object.create(null);
          for (let i = 0; i < pairs.length; i++) texMap[pairs[i][0]] = pairs[i][1];
          _cachedAsset = createAssetFromPMX(pmx, texMap);
          _loadMode = isFallback ? 'http-fallback-bundle' : 'file-bundle';
          // Release all offline base64 strings once textures are decoded & ready
          releaseOfflineGlobals();
          return _cachedAsset;
        });
      });
  }

  function loadFromHttp() {
    return fetch(ASSET_BASE + encodeURIComponent(PMX_FILENAME))
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status + ' loading ' + PMX_FILENAME);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const pmx = parsePMX(buf);
        const urlList = collectActiveTextureUrls(pmx);
        const loader = new THREE.TextureLoader();
        return Promise.all(urlList.map(u => loadTexture(loader, u).then(tex => [u, tex])))
          .then((pairs) => {
            const texMap = Object.create(null);
            for (let i = 0; i < pairs.length; i++) texMap[pairs[i][0]] = pairs[i][1];
            _cachedAsset = createAssetFromPMX(pmx, texMap);
            _loadMode = 'http-fetch';
            return _cachedAsset;
          });
      });
  }

  function notifyLoadError(err) {
    const msg = err && err.message ? err.message : String(err);
    console.error('[BRHutao3D] Asset load error:', err);
    if (typeof showToast === 'function') {
      try {
        showToast('Không thể tải mô hình Hutao 3D: ' + msg, 'warn');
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
          console.warn('[BRHutao3D] HTTP fetch failed, falling back to offline bundles:', httpErr && httpErr.message ? httpErr.message : httpErr);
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
  // 4. COMPATIBLE HELPER OBJECTS (FLASHLIGHT, XRAY, AURA, STUN, PLACEHOLDER)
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
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.026, 8, 28), rMat1);
    ring1.rotation.x = Math.PI / 2 + 0.25; ring1.position.y = 0.95;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.022, 8, 28), rMat2);
    ring2.rotation.x = Math.PI / 2 - 0.28; ring2.position.y = 1.25;
    const ring3 = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 24), rMat1);
    ring3.rotation.x = -Math.PI / 2; ring3.position.y = 0.06;
    grp.add(ring1, ring2, ring3);
    grp.visible = false;
    grp.userData = { ring1, ring2, rMat1, rMat2, lastSource: 'sans' };
    return grp;
  }

  function createLoadingRing() {
    const g = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24, transparent: true, opacity: 0.72,
      side: THREE.DoubleSide, depthWrite: false
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48, transparent: true, opacity: 0.62,
      side: THREE.DoubleSide, depthWrite: false
    });
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.36, 32, 1, 0, Math.PI * 1.45), outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.025;
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.21, 0.24, 32, 1, Math.PI * 0.4, Math.PI * 1.25), innerMat);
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
  // 5. INSTANCE CREATION (SEAMLESS PLACEHOLDER -> FULL PMX SKELETAL SWAP)
  // =========================================================================
  function mountAssetIntoInstance(root, asset) {
    const ud = root.userData;
    if (ud._disposed || ud.loaded) return;

    // Remove placeholder
    if (ud._placeholder) {
      ud.bodyGroup.remove(ud._placeholder);
      ud._placeholder.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      });
      ud._placeholder = null;
    }

    // Clone independent Bone hierarchy & Skeleton sharing cached inverse bind matrices
    const sd = asset.skelData;
    const bones = new Array(sd.bones.length);
    const rootBones = [];
    for (let i = 0; i < sd.bones.length; i++) {
      const b = new THREE.Bone();
      b.name = sd.bones[i].nameEN || sd.bones[i].nameJP || ('bone_' + i);
      b.rotation.order = 'XYZ';
      const lp = sd.restLocalPos[i];
      b.position.set(lp[0], lp[1], lp[2]);
      bones[i] = b;
    }
    for (let i = 0; i < sd.bones.length; i++) {
      const pi = sd.bones[i].parentIndex;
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
    const blinkMeshes = [];
    const smileMeshes = [];

    for (let i = 0; i < asset.subMeshes.length; i++) {
      const sm = asset.subMeshes[i];
      const mesh = new THREE.SkinnedMesh(sm.geometry, sm.material);
      mesh.frustumCulled = false;
      mesh.castShadow = sm.castShadow;
      mesh.receiveShadow = sm.receiveShadow;
      modelGroup.add(mesh);
      // Pass explicit identity bindMatrix so Three.js r128 does NOT overwrite sd.boneInverses!
      mesh.bind(skeleton, identityBindMatrix);
      if (sm.blinkTargetIdx >= 0) {
        blinkMeshes.push({ mesh, idx: sm.blinkTargetIdx });
      }
      if (sm.smileTargetIdx >= 0) {
        smileMeshes.push({ mesh, idx: sm.smileTargetIdx });
        if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[sm.smileTargetIdx] = 0.28;
      }
      skinnedMeshes.push(mesh);
    }

    ud.bodyGroup.add(modelGroup);
    modelGroup.updateMatrixWorld(true);

    // Build exact 1:1 live-skinned X-Ray silhouette sharing the live skeleton
    if (ud.xrayGroup) {
      const xrMat = getInitialXraySkinnedMat();
      const xrayModelGroup = new THREE.Group();
      xrayModelGroup.scale.setScalar(asset.scale);
      xrayModelGroup.position.set(0, asset.groundOffsetY, 0);
      for (let i = 0; i < asset.subMeshes.length; i++) {
        const sm = asset.subMeshes[i];
        const pmxIdx = sm.pmxIndex !== undefined ? sm.pmxIndex : sm.matIndex;
        if (XRAY_SKIP_MAT_INDICES.has(pmxIdx)) continue;
        const xrMesh = new THREE.SkinnedMesh(sm.geometry, xrMat);
        xrMesh.frustumCulled = false;
        xrMesh.castShadow = false;
        xrMesh.receiveShadow = false;
        xrMesh.renderOrder = 998;
        xrMesh.userData.__xray = true;
        xrMesh.userData.__sharedAssetGeo = true;
        xrayModelGroup.add(xrMesh);
        // Bind to the exact same live skeleton with identity bindMatrix (r128 safe)
        xrMesh.bind(skeleton, identityBindMatrix);
      }
      ud.xrayGroup.add(xrayModelGroup);
      ud.xrayGroup.userData.curMat = null;
      ud.xrayGroup.userData.curMatMode = null;
    }

    // Initialize physics state (2nd-order spring-damper per chain bone)
    const chainStates = asset.rig.physicsChains.map((def) => ({
      def,
      seg: def.bones.map(() => ({ ax: 0, az: 0, vx: 0, vz: 0 }))
    }));

    ud._asset = asset;
    ud._modelGroup = modelGroup;
    ud._bones = bones;
    ud._skeleton = skeleton;
    ud._skinnedMeshes = skinnedMeshes;
    ud._blinkMeshes = blinkMeshes;
    ud._smileMeshes = smileMeshes;
    ud._physics = chainStates;
    ud._tmpVec = new THREE.Vector3();
    ud.loaded = true;

    // Apply initial relaxed A-pose lowering right away so frame 1 looks natural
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

    // Sleek minimal loading floor ring shown briefly (~150ms) while PMX loads asynchronously
    const placeholder = createLoadingRing();
    bodyGroup.add(placeholder);

    // Dummy pivot objects so legacy code touching leftLeg/rightLeg won't throw
    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();

    let seekerAuraRing = null;
    if (isSeeker) {
      seekerAuraRing = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.95, 28),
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
      handItem = createFallbackFlashlight(0.72);
      handItem.position.set(0.32, 0.88, -0.22);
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
      isHutao3D: true,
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
      _blinkMeshes: null,
      _smileMeshes: null,
      _physics: null,
      _tmpVec: null,
      // Animation & debug telemetry
      _runBlend: 0,
      _phase: Math.random() * Math.PI * 2,
      _nextBlinkAt: 1.8 + Math.random() * 2.2,
      _blinkTimer: -1,
      _blinkVal: 0,
      _lastHairSwing: 0,
      _lastLegSwing: 0,
      _smoothSpeed: 0,
      _smoothYawVel: 0,
      _prevSpeed: 0,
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
  // 6. PROCEDURAL SKELETAL ANIMATION + 2ND-ORDER SPRING-DAMPER PHYSICS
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

    // Update shadow flag only on change
    const wantShadow = !lowGfx;
    if (ud._shadowState !== wantShadow && ud._skinnedMeshes) {
      ud._shadowState = wantShadow;
      for (let i = 0; i < ud._skinnedMeshes.length; i++) {
        const sm = asset.subMeshes[i];
        ud._skinnedMeshes[i].castShadow = wantShadow && sm.castShadow;
      }
    }

    // Smooth blend between idle & run
    const speedNorm = moving ? clamp(rawSpeed > 0.01 ? rawSpeed / 4.2 : 1.0, 0.28, 1.45) : 0;
    const blendTarget = moving ? 1 : 0;
    ud._runBlend += (blendTarget - ud._runBlend) * Math.min(1, dt * 11);
    const rB = ud._runBlend;
    const iB = 1 - rB;

    const accel = (rawSpeed - ud._prevSpeed) / dt;
    ud._prevSpeed = rawSpeed;
    const smoothSpeed = ud._smoothSpeed + (rawSpeed - ud._smoothSpeed) * Math.min(1, dt * 10);
    ud._smoothSpeed = smoothSpeed;
    const smoothYawVel = ud._smoothYawVel + (rawYawVel - ud._smoothYawVel) * Math.min(1, dt * 10);
    ud._smoothYawVel = smoothYawVel;

    // Stride phase advances proportionally to running speed
    const freq = 1.65 + (6.6 * clamp(speedNorm, 0.5, 1.4) - 1.65) * rB;
    ud._phase += dt * freq * Math.PI * 2 * (rB > 0.05 ? 1 : 0.35);
    const ph = ud._phase;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    const s2 = Math.sin(ph * 2);

    // Subtle idle breath & weight sway
    const breath = Math.sin(t * 2.1);
    const sway = Math.sin(t * 0.95);

    // ---- Center / Hips vertical bounce (grounded in idle, lively in run) ----
    const centerB = bones[rig.center];
    if (centerB) {
      const rest = asset.skelData.restLocalPos[rig.center];
      const runBob = Math.abs(Math.sin(ph)) * 0.42 * rB * clamp(speedNorm, 0.5, 1.2);
      const idleBob = breath * 0.045 * iB;
      centerB.position.set(rest[0], rest[1] + runBob + idleBob, rest[2]);
    }

    // ---- Lower Body / Hip twist ----
    const lowerB = bones[rig.lowerBody];
    if (lowerB) {
      lowerB.rotation.set(
        0.04 * rB,
        s * 0.14 * rB + sway * 0.025 * iB,
        sway * 0.018 * iB - s * 0.045 * rB
      );
    }

    // ---- Spine / Torso (breathing + forward lean during run) ----
    const ub1 = bones[rig.upperBody];
    if (ub1) {
      ub1.rotation.set(
        (-0.18 * rB - 0.012 * breath * iB), // Note: negative X leans torso FORWARD toward -Z!
        -s * 0.12 * rB - sway * 0.022 * iB,
        s * 0.03 * rB - sway * 0.012 * iB
      );
    }
    const ub2 = bones[rig.upperBody2];
    if (ub2) {
      ub2.rotation.set(
        (-0.08 * rB - 0.018 * breath * iB),
        -s * 0.08 * rB + sway * 0.015 * iB,
        0
      );
    }

    // ---- Neck & Head (look slightly up to counter forward lean + lively nod) ----
    const neckB = bones[rig.neck];
    if (neckB) {
      neckB.rotation.set(
        0.09 * rB + 0.015 * breath * iB,
        clamp(-smoothYawVel * 0.04, -0.14, 0.14),
        0
      );
    }
    const headB = bones[rig.head];
    if (headB) {
      headB.rotation.set(
        0.13 * rB + 0.022 * Math.sin(t * 1.4) * iB - 0.03 * s2 * rB,
        Math.sin(t * 0.65) * 0.065 * iB + clamp(-smoothYawVel * 0.05, -0.18, 0.18),
        Math.sin(t * 0.8) * 0.038 * iB + Math.sin(ph) * 0.035 * rB
      );
    }

    // ---- Arms: Lowered naturally from MMD A-pose (NEVER stiff!) ----
    // Under (-x, y, z): Left arm is at -X -> +Z lowers toward body; Right arm is at +X -> -Z lowers toward body.
    // With euler order 'XYZ', Rz acts first (lowering arm), then Ry, then Rx (forward/back swing).
    const holdItem = !!(ud.handItem && ud.handItem.visible);
    const armDownAngle = 0.56; // ~32 deg downward from ~44 deg A-pose => graceful ~12 deg clearance
    const shoulderL = bones[rig.shoulderL];
    const shoulderR = bones[rig.shoulderR];
    if (shoulderL) shoulderL.rotation.set(0, 0, 0.06 + breath * 0.018 * iB);
    if (shoulderR) shoulderR.rotation.set(0, 0, -0.06 - breath * 0.018 * iB);

    const armL = bones[rig.armL];
    const elbowL = bones[rig.elbowL];
    const wristL = bones[rig.wristL];
    if (armL) {
      const idleSwingL = Math.sin(t * 1.1) * 0.035 * iB;
      const runSwingL = -s * 0.68 * rB * clamp(speedNorm, 0.6, 1.2);
      armL.rotation.set(idleSwingL + runSwingL, -0.08 * rB, armDownAngle + 0.035 * breath * iB + 0.08 * rB);
    }
    if (elbowL) {
      // Arm is already lowered to nearly vertical by armL.rz, so positive X bends forearm FORWARD (-Z)
      const runBendL = 0.72 * rB + Math.max(0, -s) * 0.42 * rB;
      const idleBendL = 0.16 + 0.04 * Math.sin(t * 1.1);
      elbowL.rotation.set(idleBendL * iB + runBendL, 0, 0.06 * iB);
    }
    if (wristL) {
      wristL.rotation.set(0.06 * iB, -0.05 * iB, 0.06 * Math.sin(t * 1.8) * iB);
    }

    const armR = bones[rig.armR];
    const elbowR = bones[rig.elbowR];
    const wristR = bones[rig.wristR];
    if (armR) {
      const idleSwingR = -Math.sin(t * 1.1) * 0.035 * iB;
      const runSwingR = holdItem ? 0.36 : (s * 0.68 * rB * clamp(speedNorm, 0.6, 1.2));
      const holdX = holdItem ? 0.38 * iB : 0;
      armR.rotation.set(idleSwingR + runSwingR + holdX, 0.08 * rB, -armDownAngle - 0.035 * breath * iB - 0.08 * rB);
    }
    if (elbowR) {
      const runBendR = holdItem ? 0.92 : (0.72 * rB + Math.max(0, s) * 0.42 * rB);
      const idleBendR = holdItem ? 0.88 : (0.16 + 0.04 * Math.sin(t * 1.1));
      elbowR.rotation.set(idleBendR * iB + runBendR, 0, -0.06 * iB);
    }
    if (wristR) {
      wristR.rotation.set(0, holdItem ? 0.12 : 0.08 * iB, -0.06 * Math.sin(t * 1.8) * iB);
    }

    // ---- Legs (using D bones directly): Idle stance + crisp anime run cycle ----
    const legAmp = 0.72 * rB * clamp(speedNorm, 0.65, 1.25);
    const legLX = s * legAmp + 0.02 * iB;
    const legRX = -s * legAmp - 0.02 * iB;
    // Knee bends backward (+Z) -> negative rotation around +X!
    const kneeLX = -Math.max(0.04, -s * 0.95 + 0.35) * rB - 0.03 * iB;
    const kneeRX = -Math.max(0.04,  s * 0.95 + 0.35) * rB - 0.03 * iB;
    const footLX = (s * 0.28 - 0.18) * rB;
    const footRX = (-s * 0.28 - 0.18) * rB;

    const legL = bones[rig.legL];
    const kneeL = bones[rig.kneeL];
    const footL = bones[rig.footL];
    if (legL) legL.rotation.set(legLX, 0, -0.03 * iB);
    if (kneeL) kneeL.rotation.set(kneeLX, 0, 0);
    if (footL) footL.rotation.set(footLX, 0, 0);

    const legR = bones[rig.legR];
    const kneeR = bones[rig.kneeR];
    const footR = bones[rig.footR];
    if (legR) legR.rotation.set(legRX, 0, 0.03 * iB);
    if (kneeR) kneeR.rotation.set(kneeRX, 0, 0);
    if (footR) footR.rotation.set(footRX, 0, 0);

    ud._lastLegSwing = Math.max(Math.abs(legLX), Math.abs(legRX));

    // ---- Facial Blink Morph (real PMX vertex morph 'まばたき') ----
    if (t >= ud._nextBlinkAt && ud._blinkTimer < 0) {
      ud._blinkTimer = 0;
    }
    let blinkVal = 0;
    if (ud._blinkTimer >= 0) {
      ud._blinkTimer += dt;
      const dur = 0.19;
      if (ud._blinkTimer < dur * 0.42) {
        blinkVal = ud._blinkTimer / (dur * 0.42);
      } else if (ud._blinkTimer < dur) {
        blinkVal = 1 - (ud._blinkTimer - dur * 0.42) / (dur * 0.58);
      } else {
        ud._blinkTimer = -1;
        ud._nextBlinkAt = t + (Math.random() < 0.18 ? 0.28 : (2.6 + Math.random() * 2.8));
      }
    }
    blinkVal = clamp(blinkVal, 0, 1);
    ud._blinkVal = blinkVal;
    if (ud._blinkMeshes) {
      for (let i = 0; i < ud._blinkMeshes.length; i++) {
        const bm = ud._blinkMeshes[i];
        if (bm.mesh.morphTargetInfluences) bm.mesh.morphTargetInfluences[bm.idx] = blinkVal;
      }
    }

    // ---- Real 2nd-Order Spring-Damper Secondary Physics ----
    const physics = ud._physics;
    const subSteps = lowGfx ? 1 : (dt > 0.02 ? 2 : 1);
    const h = dt / subSteps;
    const velDrive = moving ? clamp(Math.max(smoothSpeed, 1.5) / 4.2, 0.25, 1.5) : clamp(smoothSpeed / 4.2, 0, 1.2);
    const stopImpulse = clamp(-accel * 0.025, -0.35, 0.35);
    const turnForce = clamp(smoothYawVel * 0.16, -0.58, 0.58);
    let maxHairSwing = 0;

    for (let ci = 0; ci < physics.length; ci++) {
      const ch = physics[ci];
      const def = ch.def;
      const segs = ch.seg;
      const n = def.bones.length;

      // Normalize per-bone bend weights along chain so total cumulative angle stays bounded!
      // Stronger bend near root, tapering gently toward tips for a natural trailing S-curve.
      let wSum = 0;
      for (let si = 0; si < n; si++) {
        const frac = n > 1 ? (si / (n - 1)) : 0;
        wSum += (1.0 - 0.58 * frac);
      }
      wSum = wSum || 1;
      let chainDeflect = 0;

      for (let si = 0; si < n; si++) {
        const frac = n > 1 ? (si / (n - 1)) : 0;
        const w = (1.0 - 0.58 * frac) / wSum;
        const sg = segs[si];

        // Gentle layered ambient breeze even in idle / preview (scaled by chain weight)
        const breezeTotal = (def.kind === 'hair' || def.kind === 'ribbon') ? 0.14 : 0.06;
        const breezeX = Math.sin(t * 2.15 - si * 0.52 + ci * 0.7) * breezeTotal * w;
        const breezeZ = Math.cos(t * 1.65 - si * 0.44 + ci * 1.1) * breezeTotal * 0.8 * w;

        // Movement drag pulls dangling chains backward (+Z -> negative Rx)
        const backwardDrag = -(velDrive * def.dragX + stopImpulse * 0.32) * w;
        // Running bounce creates a subtle travelling wave ripple down the chain
        const flutterTotal = (def.kind === 'hair' || def.kind === 'ribbon') ? 0.28 : 0.16;
        const runFlutterX = rB * flutterTotal * Math.sin(ph * 2 - si * 0.55) * w;
        const runFlutterZ = rB * flutterTotal * 0.65 * Math.cos(ph - si * 0.48) * (def.sideSign || 1) * w;

        // Turn inertia flings twin-tails, ribbons, and coat outward tangentially
        const turnZ = turnForce * def.dragZ * w;
        const flareOut = rB * (def.kind === 'coat' ? 0.14 : 0.08) * def.sideSign * w;

        let targetX = breezeX + backwardDrag + runFlutterX;
        let targetZ = breezeZ + turnZ + runFlutterZ + flareOut;

        // Keep back coat from clipping forward through thighs during runs
        if (def.kind === 'coat') {
          targetX = Math.min(targetX, (0.04 - Math.max(0, Math.abs(legLX)) * 0.18) * w);
        } else if (def.kind === 'frontHem') {
          targetX = Math.max(targetX, Math.max(legLX, legRX) * 0.45 * w);
        }

        const k = def.stiff * (1.15 - frac * 0.45);
        const d = def.damp * (1.10 - frac * 0.28);

        for (let step = 0; step < subSteps; step++) {
          const axAccel = (targetX - sg.ax) * k - sg.vx * d;
          const azAccel = (targetZ - sg.az) * k - sg.vz * d;
          sg.vx += axAccel * h;
          sg.vz += azAccel * h;
          sg.ax += sg.vx * h;
          sg.az += sg.vz * h;
        }

        const segMax = def.maxA * w;
        sg.ax = clamp(sg.ax, -segMax, segMax);
        sg.az = clamp(sg.az, -segMax, segMax);

        const b = bones[def.bones[si]];
        if (b) {
          b.rotation.set(sg.ax, 0, sg.az);
        }

        if (def.kind === 'hair' || def.kind === 'ribbon') {
          chainDeflect += Math.hypot(sg.ax, sg.az);
        }
      }

      if (chainDeflect > maxHairSwing) maxHairSwing = chainDeflect;
    }
    ud._lastHairSwing = maxHairSwing;

    // ---- Keep flashlight attached cleanly to right wrist in bodyGroup space ----
    if (ud.handItem && ud.handItem.visible && wristR && ud._tmpVec) {
      ud._modelGroup.updateMatrixWorld(true);
      wristR.getWorldPosition(ud._tmpVec);
      ud.bodyGroup.worldToLocal(ud._tmpVec);
      ud.handItem.position.set(ud._tmpVec.x, ud._tmpVec.y, ud._tmpVec.z - 0.12);
      ud.handItem.rotation.set(0, 0, 0);
    }

    // ---- Seeker aura ring gentle pulse ----
    if (ud.seekerAuraRing) {
      const pulse = 1 + Math.sin(t * 5.0) * 0.06;
      ud.seekerAuraRing.scale.set(pulse, pulse, 1);
    }

    // Keep preview grounded cleanly
    if (isPreview) {
      ud.bodyGroup.position.y = 0;
      ud.bodyGroup.rotation.z = 0;
    }
  }

  function updateInstance(root, dt, t, state) {
    if (!root || !root.userData || !root.userData.isHutao3D) return;
    if (!root.userData.loaded) {
      // Gentle subtle loading floor ring rotation & opacity pulse while loading
      const ph = root.userData._placeholder;
      if (ph && ph.userData && ph.userData.outer) {
        ph.userData.outer.rotation.z = t * 3.2;
        ph.userData.inner.rotation.z = -t * 4.4;
        const pulse = 0.92 + Math.sin(t * 4.5) * 0.08;
        ph.scale.set(pulse, 1, pulse);
        ph.userData.outerMat.opacity = 0.48 + Math.sin(t * 4.5) * 0.24;
        ph.userData.innerMat.opacity = 0.42 + Math.cos(t * 4.5) * 0.20;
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
    const offlineCleared = (typeof window === 'undefined') ? true : !window.__HUTAO3D_OFFLINE__;
    if (!root || !root.userData || !root.userData.isHutao3D) {
      return {
        loaded: !!a,
        loadMode: _loadMode,
        offlineCleared,
        error: _loadError ? String(_loadError) : null,
        vertexCount: a ? a.vertexCount : 0,
        pmxVertexCount: a ? a.pmxVertexCount : 0,
        materialCount: a ? a.materialCount : 0,
        textureCount: a ? a.textureCount : 0,
        boneCount: a ? a.boneCount : 0,
        physicsBoneCount: a ? a.physicsBoneCount : 0,
        heightM: a ? a.heightM : 0,
        minY: 0,
        maxY: a ? a.heightM : 0,
        blinkValue: 0,
        lastHairSwing: 0,
        lastLegSwing: 0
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
      pmxVertexCount: a ? a.pmxVertexCount : 0,
      triangleCount: a ? a.triangleCount : 0,
      materialCount: a ? a.materialCount : 0,
      textureCount: a ? a.textureCount : 0,
      boneCount: a ? a.boneCount : 0,
      physicsBoneCount: a ? a.physicsBoneCount : 0,
      heightM: a ? +(maxY - minY).toFixed(4) : 0,
      minY: +minY.toFixed(4),
      maxY: +maxY.toFixed(4),
      blinkValue: +(ud._blinkVal || 0).toFixed(4),
      lastHairSwing: +(ud._lastHairSwing || 0).toFixed(4),
      lastLegSwing: +(ud._lastLegSwing || 0).toFixed(4),
      runBlend: +(ud._runBlend || 0).toFixed(4),
      hasHandItem: !!(ud.handItem && ud.handItem.visible)
    };
  }

  // Export global API
  window.BRHutao3D = {
    loadAsset,
    createInstance,
    updateInstance,
    disposeInstance,
    getDebugInfo
  };
})();
