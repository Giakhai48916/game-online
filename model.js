const xraySilhouetteMat = new THREE.MeshBasicMaterial({
  color: 0xff263b, transparent: true, opacity: 0.42, depthTest: false, depthWrite: false,
  side: THREE.FrontSide
});
const exposedSilhouetteMat = new THREE.MeshBasicMaterial({
  color: 0xffb703, transparent: true, opacity: 0.50, depthTest: false, depthWrite: false,
  side: THREE.FrontSide
});
const xraySkinnedSilhouetteMat = new THREE.MeshBasicMaterial({
  color: 0xff263b, transparent: true, opacity: 0.34, depthTest: false, depthWrite: false,
  skinning: true, side: THREE.FrontSide
});
const exposedSkinnedSilhouetteMat = new THREE.MeshBasicMaterial({
  color: 0xffb703, transparent: true, opacity: 0.42, depthTest: false, depthWrite: false,
  skinning: true, side: THREE.FrontSide
});

function setXrayGroupMaterial(xrayGroup, mat) {
  if (!xrayGroup) return;
  const isExposed = (mat === exposedSilhouetteMat || mat === exposedSkinnedSilhouetteMat);
  const mode = isExposed ? 'exposed' : 'xray';
  if (xrayGroup.userData.curMatMode === mode) return;
  xrayGroup.userData.curMatMode = mode;
  xrayGroup.userData.curMat = mat;
  xrayGroup.traverse(child => {
    if (child.isSkinnedMesh) {
      child.material = isExposed ? exposedSkinnedSilhouetteMat : xraySkinnedSilhouetteMat;
    } else if (child.isMesh) {
      child.material = isExposed ? exposedSilhouetteMat : xraySilhouetteMat;
    }
  });
}

function buildMatchedXrayFromGroup(sourceGroup, mat, renderOrder = 998, trackMap = {}) {
  const rawExcludes = trackMap && trackMap.excludeSet ? trackMap.excludeSet : [];
  const excludeSet = new Set(Array.isArray(rawExcludes) ? rawExcludes.filter(Boolean) : Array.from(rawExcludes).filter(Boolean));
  const tracked = { grp: new THREE.Group(), leftLeg: null, rightLeg: null, spinWheel: null };

  function cloneNode(src, dstParent) {
    if (!src || !src.visible || excludeSet.has(src)) return;
    if (src.userData && src.userData.__xray) return;
    if (src.isSprite || src.isLight || src.isCamera || src.isLine || src.isPoints) return;

    let clone = null;
    if (src.isMesh && !src.isSkinnedMesh && src.geometry) {
      clone = new THREE.Mesh(src.geometry, mat);
      clone.renderOrder = renderOrder;
      clone.castShadow = false;
      clone.receiveShadow = false;
      clone.userData.__sharedGeo = true;
      clone.userData.__xray = true;
    } else {
      clone = new THREE.Group();
    }

    clone.position.copy(src.position);
    clone.rotation.copy(src.rotation);
    clone.scale.copy(src.scale);

    if (trackMap) {
      if (src === trackMap.leftLeg) tracked.leftLeg = clone;
      if (src === trackMap.rightLeg) tracked.rightLeg = clone;
      if (src === trackMap.spinWheel) tracked.spinWheel = clone;
    }

    if (src.children && src.children.length > 0) {
      for (let i = 0; i < src.children.length; i++) {
        cloneNode(src.children[i], clone);
      }
    }

    if (clone.isMesh || clone.children.length > 0 || clone === tracked.leftLeg || clone === tracked.rightLeg || clone === tracked.spinWheel) {
      dstParent.add(clone);
    }
  }

  if (sourceGroup && sourceGroup.children) {
    for (let i = 0; i < sourceGroup.children.length; i++) {
      cloneNode(sourceGroup.children[i], tracked.grp);
    }
  }
  return tracked;
}

function createTalismanTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#ece6c5'; g.strokeStyle = '#c8bf94'; g.lineWidth = 4;
  g.beginPath();
  g.moveTo(64, 8); g.lineTo(118, 52); g.lineTo(106, 152); g.lineTo(22, 152); g.lineTo(10, 52);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#1b1d22';
  g.beginPath();
  g.moveTo(68, 30); g.bezierCurveTo(50, 56, 86, 70, 74, 96);
  g.bezierCurveTo(64, 114, 62, 126, 66, 140); g.bezierCurveTo(50, 120, 42, 102, 52, 84);
  g.bezierCurveTo(62, 66, 42, 52, 68, 30); g.fill();
  g.strokeStyle = '#1b1d22'; g.lineWidth = 8; g.lineCap = 'round';
  g.beginPath(); g.moveTo(46, 82); g.quadraticCurveTo(32, 92, 52, 108); g.stroke();
  g.beginPath(); g.moveTo(78, 74); g.quadraticCurveTo(96, 86, 76, 106); g.stroke();
  return new THREE.CanvasTexture(c);
}
const talismanTex = createTalismanTexture();

function createObitoMaskTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const cx = 94, cy = 112;
  const bg = g.createRadialGradient(120, 100, 15, 128, 128, 140);
  bg.addColorStop(0, '#ff8547'); bg.addColorStop(0.55, '#eb6328'); bg.addColorStop(1, '#b83e12');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);

  g.strokeStyle = '#1a0c06'; g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const baseAng = (i / 9) * Math.PI * 2;
    g.lineWidth = 4.2;
    g.beginPath();
    for (let t = 0; t <= 1; t += 0.04) {
      const r = 18 + t * 145;
      const a = baseAng + t * 2.35;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * 1.08;
      if (t === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }

  g.fillStyle = '#0c0908'; g.beginPath(); g.arc(cx, cy, 18, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#5c1f0a'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#dc2626'; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#090909'; g.beginPath(); g.arc(cx, cy, 2, 0, Math.PI * 2); g.fill();
  return new THREE.CanvasTexture(c);
}
const obitoMaskTex = createObitoMaskTexture();

function createFrogSkinTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#368a24'); grad.addColorStop(0.55, '#2b7a1d'); grad.addColorStop(1, '#1e5c15');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = Math.random() > 0.45 ? 'rgba(95, 190, 55, 0.16)' : 'rgba(12, 48, 10, 0.2)';
    g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 1.2 + Math.random() * 2.2, 0, Math.PI * 2); g.fill();
  }
  return new THREE.CanvasTexture(c);
}
const frogSkinTex = createFrogSkinTexture();

function createShibaFurTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#cf9946'); grad.addColorStop(0.45, '#deb062'); grad.addColorStop(0.68, '#f0deb0'); grad.addColorStop(1, '#f7f0dc');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255, 245, 220, 0.16)' : 'rgba(135, 88, 30, 0.12)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 5);
  }
  return new THREE.CanvasTexture(c);
}
const shibaFurTex = createShibaFurTexture();

function createPixelShadesTexture() {
  const c = document.createElement('canvas'); c.width = 240; c.height = 60;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 240, 60);
  const p = 10;
  const rows = [
    "111111111111111111111111",
    "112121111111112121111111",
    "011212111000011212111110",
    "001121210000001121211100",
    "000111100000000111111000",
    "000000000000000000000000"
  ];
  for (let r = 0; r < rows.length; r++) {
    for (let col = 0; col < rows[r].length; col++) {
      const ch = rows[r][col];
      if (ch === '1') { g.fillStyle = '#0e0e11'; g.fillRect(col * p, r * p, p, p); }
      else if (ch === '2') { g.fillStyle = '#f8fafc'; g.fillRect(col * p, r * p, p, p); }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}
const pixelShadesTex = createPixelShadesTexture();

// =========================================================================
// HỆ THỐNG TEXTURE 1024x512 & ĐIÊU KHẮC MỘT KHỐI LIỀN MẠCH CHO SANS
// =========================================================================

// 1. Khối sọ Sans điêu khắc 1 mảnh liền mạch (hốc mắt lõm 3D, gò má nhẹ tự nhiên, trán tròn, cằm gọn)
function createSculptedSansSkullGeometry() {
  const segX = 64, segY = 48;
  const positions = [], uvs = [], indices = [];

  for (let j = 0; j <= segY; j++) {
    const v = j / segY;
    const phi = (v - 0.5) * Math.PI;
    const cphi = Math.cos(phi);
    const sphi = Math.sin(phi);

    for (let i = 0; i <= segX; i++) {
      const u = i / segX;
      // ang = 0 hướng thẳng về trước (-Z); ang < 0 là bên trái màn hình (+X); ang > 0 là bên phải (-X)
      const ang = (u - 0.5) * Math.PI * 2;
      const ux = -Math.sin(ang) * cphi;
      const uy = sphi;
      const uz = -Math.cos(ang) * cphi;

      let x = ux * 0.265;
      let y = uy * 0.295;
      let z = uz * 0.268;

      // Gò má phúng phính NHẸ tự nhiên đúng chuẩn chibi Undertale (không bị phồng thành 2 cục bóng)
      const cheekY = Math.exp(-Math.pow((uy + 0.34) / 0.28, 2));
      const cheekX = Math.exp(-Math.pow((Math.abs(ux) - 0.62) / 0.32, 2));
      const cheekZ = Math.exp(-Math.pow((uz + 0.55) / 0.55, 2));
      const cheek = cheekY * cheekX * cheekZ;
      x += Math.sign(ux) * 0.032 * cheek;
      z -= 0.018 * cheek;

      // Hơi thu nhẹ thái dương để sọ có đường nét rõ ràng
      const templeY = Math.exp(-Math.pow((uy - 0.05) / 0.25, 2));
      const templeX = Math.exp(-Math.pow((Math.abs(ux) - 0.85) / 0.25, 2));
      x -= Math.sign(ux) * 0.012 * templeY * templeX;

      // Hàm & cằm tròn gọn đẩy nhẹ ra trước cho nụ cười lớn
      const jawY = Math.exp(-Math.pow((uy + 0.56) / 0.28, 2));
      const jawF = Math.exp(-Math.pow(ang / 0.95, 2));
      z -= 0.024 * jawY * jawF;
      if (uy < -0.62) y += (-0.62 - uy) * 0.065;

      // Hốc mắt lõm 3D thật (bắt ánh sáng bóng đổ tự nhiên như tượng 3D mẫu)
      [-1, 1].forEach(side => {
        const da = (ang - side * 0.39) / 0.26;
        const dp = (phi + 0.05) / 0.24;
        const d2 = da * da + dp * dp;
        if (d2 < 2.2) z += 0.032 * Math.exp(-d2 * 1.4);

        // Gờ chân mày nhô nhẹ tạo biểu cảm sắc nét
        const db = (ang - side * 0.37) / 0.28;
        const dpb = (phi - 0.22) / 0.14;
        z -= 0.014 * Math.exp(-(db * db + dpb * dpb) * 1.2);
      });

      // Lõm mũi nhỏ giữa 2 mắt
      const dn = Math.pow(ang / 0.10, 2) + Math.pow((phi + 0.30) / 0.12, 2);
      if (dn < 2.0) z += 0.018 * Math.exp(-dn * 1.5);

      positions.push(x, y + 1.40, z);
      uvs.push(u, v);
    }
  }

  for (let j = 0; j < segY; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * (segX + 1) + i;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const sculptedSansSkullGeo = createSculptedSansSkullGeometry();

// Texture 1024x512 vẽ trực tiếp lên khối sọ liền mạch (mắt to đúng tỉ lệ, miệng cười rộng răng rõ, màu ngà ấm giống mẫu)
function createSansSkullFullTexture(isSeeker) {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  // Nền xương màu trắng ngà ấm có đổ khối nhẹ đỉnh đầu -> cằm (không bị cháy trắng lóa)
  const baseGrad = g.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0.0, '#f3efe8');
  baseGrad.addColorStop(0.42, '#ebe4da');
  baseGrad.addColorStop(0.76, '#ddd3c7');
  baseGrad.addColorStop(1.0, '#c2b6a8');
  g.fillStyle = baseGrad;
  g.fillRect(0, 0, W, H);

  // Hàm đổi góc (ang, phi) sang tọa độ pixel trên canvas 1024x512 (tỉ lệ 1:1 quanh mặt trước, không méo!)
  const toX = (ang) => (0.5 + ang / (Math.PI * 2)) * W;
  const toY = (phi) => (0.5 - phi / Math.PI) * H;

  // Bóng gò má & quầng hốc mắt ấm-nâu nhẹ giống tượng mẫu
  [-0.39, 0.39].forEach(ea => {
    const ex = toX(ea), ey = toY(-0.05);
    const sh = g.createRadialGradient(ex, ey + 6, 30, ex, ey + 6, 68);
    sh.addColorStop(0, 'rgba(72, 62, 56, 0.42)');
    sh.addColorStop(1, 'rgba(72, 62, 56, 0)');
    g.fillStyle = sh;
    g.beginPath(); g.arc(ex, ey + 6, 68, 0, Math.PI * 2); g.fill();
  });

  // 2 HỐC MẮT TO RÕ TỈ LỆ CHUẨN ẢNH MẪU
  const drawEye = (angCenter, tilt, isLeftEye) => {
    const cx = toX(angCenter);
    const cy = toY(-0.05);
    g.save();
    g.translate(cx, cy);
    g.rotate(tilt);

    // Hình hốc mắt lớn bầu hơi vát trên góc trong (tạo thần thái chuẩn Sans)
    g.beginPath();
    g.moveTo(-43, -6);
    g.bezierCurveTo(-44, -36, -10, -44, 24, -32);
    g.bezierCurveTo(45, -24, 46, 12, 34, 29);
    g.bezierCurveTo(18, 44, -22, 42, -36, 24);
    g.bezierCurveTo(-42, 16, -43, 6, -43, -6);
    g.closePath();

    // Nếu là mắt trái (bên phải màn hình) thì lật đối xứng ngang
    if (isLeftEye) {
      g.restore();
      g.save();
      g.translate(cx, cy);
      g.scale(-1, 1);
      g.rotate(-tilt);
      g.beginPath();
      g.moveTo(-43, -6);
      g.bezierCurveTo(-44, -36, -10, -44, 24, -32);
      g.bezierCurveTo(45, -24, 46, 12, 34, 29);
      g.bezierCurveTo(18, 44, -22, 42, -36, 24);
      g.bezierCurveTo(-42, 16, -43, 6, -43, -6);
      g.closePath();
    }

    g.fillStyle = '#07080c';
    g.fill();
    g.strokeStyle = '#181a22';
    g.lineWidth = 4;
    g.stroke();

    // Đồng tử trắng to sáng (hoặc mắt xanh vòng tròn phát sáng khi làm Người Bắt)
    if (isSeeker) {
      if (isLeftEye) {
        // Vòng sáng xanh băng đúng ảnh trái ngoài cùng của mẫu
        const glow = g.createRadialGradient(8, 3, 4, 8, 3, 30);
        glow.addColorStop(0, 'rgba(56, 189, 248, 0.95)');
        glow.addColorStop(0.55, 'rgba(14, 165, 233, 0.75)');
        glow.addColorStop(1, 'rgba(14, 165, 233, 0)');
        g.fillStyle = glow;
        g.beginPath(); g.arc(8, 3, 30, 0, Math.PI * 2); g.fill();

        g.strokeStyle = '#7dd3fc';
        g.lineWidth = 7.5;
        g.beginPath(); g.ellipse(8, 3, 15, 19, 0, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#0b1829';
        g.beginPath(); g.ellipse(8, 3, 8, 11, 0, 0, Math.PI * 2); g.fill();
      }
      // Mắt phải của Sans khi vào chế độ chiến đấu: đen trống rỗng đầy áp lực như ảnh mẫu!
    } else {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(8, 4, 15.5, 19.5, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };

  drawEye(-0.39, 0.06, false);
  drawEye( 0.39, -0.06, true);

  // LỖ MŨI TAM GIÁC HÌNH TIM LỘN NGƯỢC SẮC NÉT
  const nx = toX(0), ny = toY(-0.31);
  g.fillStyle = '#08090d';
  g.beginPath();
  g.moveTo(nx, ny - 21);
  g.bezierCurveTo(nx - 10, ny - 4, nx - 19, ny + 8, nx - 13, ny + 16);
  g.quadraticCurveTo(nx - 5, ny + 21, nx, ny + 13);
  g.quadraticCurveTo(nx + 5, ny + 21, nx + 13, ny + 16);
  g.bezierCurveTo(nx + 19, ny + 8, nx + 10, ny - 4, nx, ny - 21);
  g.closePath();
  g.fill();

  // MIỆNG CƯỜI RỘNG & TO VỚI 8 RĂNG TRẮNG SẮC NÉT ĐÚNG TỈ LỆ ẢNH MẪU
  const mLeftX = toX(-0.92), mRightX = toX(0.92);
  const mCornerY = toY(-0.36);
  const mUpperMidY = toY(-0.50);
  const mLowerMidY = toY(-0.82);

  // Bóng môi nhẹ phía dưới hàm răng
  g.save();
  g.strokeStyle = 'rgba(72, 62, 56, 0.34)';
  g.lineWidth = 14;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(mLeftX + 18, mCornerY + 14);
  g.quadraticCurveTo(nx, mLowerMidY + 18, mRightX - 18, mCornerY + 14);
  g.stroke();

  // Hình dáng miệng cười rộng kéo sát 2 má
  g.beginPath();
  g.moveTo(mLeftX, mCornerY);
  g.quadraticCurveTo(nx, mUpperMidY, mRightX, mCornerY);
  g.bezierCurveTo(mRightX - 10, mCornerY + 42, nx + 82, mLowerMidY + 4, nx, mLowerMidY);
  g.bezierCurveTo(nx - 82, mLowerMidY + 4, mLeftX + 10, mCornerY + 42, mLeftX, mCornerY);
  g.closePath();

  const teethGrad = g.createLinearGradient(0, mCornerY, 0, mLowerMidY);
  teethGrad.addColorStop(0.0, '#ffffff');
  teethGrad.addColorStop(0.75, '#f4f2ee');
  teethGrad.addColorStop(1.0, '#d8d0c5');
  g.fillStyle = teethGrad;
  g.fill();

  g.save();
  g.clip();
  // 7 đường chia tạo 8 chiếc răng to rõ, hơi xòe nhẹ theo vòng hàm
  g.strokeStyle = '#11131a';
  g.lineWidth = 6.2;
  g.lineCap = 'round';
  const toothAngles = [-0.66, -0.44, -0.22, 0.0, 0.22, 0.44, 0.66];
  toothAngles.forEach(ta => {
    const tx = toX(ta);
    const lean = ta * 16;
    g.beginPath();
    g.moveTo(tx + lean * 0.35, mCornerY - 6);
    g.lineTo(tx - lean * 0.45, mLowerMidY + 14);
    g.stroke();
  });
  g.restore();

  // Đường viền đen sắc gọn bao trọn miệng cười
  g.strokeStyle = '#0e1017';
  g.lineWidth = 7.5;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();

  // Hai nét khóe má cười đặc trưng
  g.lineWidth = 5.5;
  g.beginPath(); g.arc(mLeftX + 4, mCornerY - 2, 16, Math.PI * 0.72, Math.PI * 1.45); g.stroke();
  g.beginPath(); g.arc(mRightX - 4, mCornerY - 2, 16, -Math.PI * 0.45, Math.PI * 0.28); g.stroke();
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createSansHoodieTexture(baseHex, darkHex, lightHex) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, lightHex);
  grad.addColorStop(0.45, baseHex);
  grad.addColorStop(1, darkHex);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Texture tay áo có sọc trắng chạy dọc mặt ngoài ống tay giống ảnh mẫu
function createSansSleeveTexture(baseHex, darkHex, lightHex) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, lightHex);
  grad.addColorStop(0.5, baseHex);
  grad.addColorStop(1, darkHex);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);

  // Sọc trắng dọc mặt ngoài ống tay áo
  g.fillStyle = '#f3f6fb';
  g.fillRect(0, 108, 256, 40);
  g.fillStyle = 'rgba(0, 18, 56, 0.25)';
  g.fillRect(0, 105, 256, 3);
  g.fillRect(0, 148, 256, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSansRibbedTexture(baseHex, stripeHex) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = baseHex; g.fillRect(0, 0, 256, 64);
  g.fillStyle = stripeHex;
  for (let x = 0; x < 256; x += 10) g.fillRect(x, 0, 4, 64);
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fillRect(0, 0, 256, 6); g.fillRect(0, 58, 256, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createSansShirtTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#cfd6e0');
  grad.addColorStop(0.18, '#f1f4f8');
  grad.addColorStop(0.82, '#e2e8f0');
  grad.addColorStop(1, '#c5cedb');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(95, 110, 135, 0.24)';
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(28, 130); g.quadraticCurveTo(128, 152, 228, 130); g.stroke();
  g.beginPath(); g.moveTo(42, 188); g.quadraticCurveTo(128, 206, 214, 186); g.stroke();
  return new THREE.CanvasTexture(c);
}

function createGlowHaloTexture(hexColor) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.32, hexColor);
  grad.addColorStop(0.68, 'rgba(56, 189, 248, 0.30)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Tạo ống tay áo liền mạch theo đường cong 3D với bán kính biến đổi mượt (không còn khớp nối cục tròn!)
function createVariableTubeGeometry(points, radii, tubularSegs, radialSegs, outerDir) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [], uvs = [], indices = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const p = curve.getPointAt(t);
    // Nội suy bán kính theo t
    const fIdx = t * (radii.length - 1);
    const i0 = Math.floor(fIdx), i1 = Math.min(radii.length - 1, i0 + 1);
    const r = radii[i0] + (radii[i1] - radii[i0]) * (fIdx - i0);

    // Ổn định hướng pháp tuyến để sọc trắng luôn nằm đúng mặt ngoài ống tay áo
    const T = frames.tangents[i].clone().normalize();
    const N = outerDir.clone().addScaledVector(T, -outerDir.dot(T)).normalize();
    const B = new THREE.Vector3().crossVectors(T, N).normalize();

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const a = (v - 0.5) * Math.PI * 2; // v=0.5 ứng với hướng N (mặt ngoài tay áo -> đặt sọc trắng!)
      const ca = Math.cos(a), sa = Math.sin(a);
      const vx = p.x + r * (ca * N.x + sa * B.x);
      const vy = p.y + r * (ca * N.y + sa * B.y);
      const vz = p.z + r * (ca * N.z + sa * B.z);
      positions.push(vx, vy, vz);
      uvs.push(t, v);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = (i + 1) * (radialSegs + 1) + j;
      const c = (i + 1) * (radialSegs + 1) + (j + 1);
      const d = i * (radialSegs + 1) + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Tạo vỏ áo khoác Hoodie mở phanh liền mạch 1 mảnh (ôm vai, phồng bụng tự nhiên, hở chữ U đẹp giữa ngực)
function createOpenHoodieShellGeometry() {
  const segU = 36, segV = 22;
  const positions = [], uvs = [], indices = [];
  const yBot = 0.57, yTop = 1.04;

  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const y = yBot + v * (yTop - yBot);

    // Đường cong dáng áo chibi tròn bầu phồng giữa, gọn cổ và gọn eo
    const belly = Math.sin(v * Math.PI);
    const rx = 0.255 + belly * 0.068 - (v > 0.78 ? (v - 0.78) * 0.26 : 0);
    const rz = 0.215 + belly * 0.055 - (v > 0.78 ? (v - 0.78) * 0.18 : 0);

    // Độ mở khe áo phía trước (rộng vừa phải từ cổ đến gấu áo để lộ áo trắng)
    const gapHalfAng = 0.34 + (1 - v) * 0.06;
    const startAng = gapHalfAng;
    const endAng = Math.PI * 2 - gapHalfAng;

    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const ang = startAng + u * (endAng - startAng);
      // ang=0 là chính giữa trước (-Z), ang=PI là chính giữa lưng (+Z)
      let x = -Math.sin(ang) * rx;
      let z = -Math.cos(ang) * rz;

      // Hơi cong phồng mềm ở mép vạt áo trước tạo độ dày vải khoác
      const edgeDist = Math.min(u, 1 - u);
      if (edgeDist < 0.08) {
        const fold = (0.08 - edgeDist) / 0.08;
        z += fold * 0.028;
      }

      // Lưng áo hơi đẩy nhẹ ra sau tự nhiên
      if (z > 0) z += 0.025 * belly;

      positions.push(x, y, z + 0.015);
      uvs.push(u * 2, v);
    }
  }

  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const sansSkullTexNormal = createSansSkullFullTexture(false);
const sansSkullTexSeeker = createSansSkullFullTexture(true);
const sansHoodieTexBlue = createSansHoodieTexture('#2459cc', '#153685', '#3d76f0');
const sansHoodieTexRed = createSansHoodieTexture('#c92828', '#7d1414', '#e84545');
const sansSleeveTexBlue = createSansSleeveTexture('#2459cc', '#16398a', '#3c75ed');
const sansSleeveTexRed = createSansSleeveTexture('#c92828', '#7d1414', '#e84545');
const sansRibbedTexBlue = createSansRibbedTexture('#1d48a8', '#112c6b');
const sansRibbedTexRed = createSansRibbedTexture('#991b1b', '#691010');
const sansHoodGreyTex = createSansHoodieTexture('#c8ced8', '#8d96a6', '#e2e6ee');
const sansShirtTex = createSansShirtTexture();
const sansCyanGlowTex = createGlowHaloTexture('#38bdf8');
const sansOpenHoodieGeo = createOpenHoodieShellGeometry();

// Tạo sẵn hình học 2 tay áo đút túi liền mạch (trái & phải)
const sansLeftSleeveGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(-0.22, 0.96, 0.02),
    new THREE.Vector3(-0.34, 0.90, 0.02),
    new THREE.Vector3(-0.385, 0.77, -0.01),
    new THREE.Vector3(-0.31, 0.67, -0.10),
    new THREE.Vector3(-0.18, 0.64, -0.15)
  ],
  [0.102, 0.112, 0.116, 0.104, 0.072],
  24, 16, new THREE.Vector3(-1, 0.15, 0)
);

const sansRightSleeveGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(0.22, 0.96, 0.02),
    new THREE.Vector3(0.34, 0.90, 0.02),
    new THREE.Vector3(0.385, 0.77, -0.01),
    new THREE.Vector3(0.31, 0.67, -0.10),
    new THREE.Vector3(0.18, 0.64, -0.15)
  ],
  [0.102, 0.112, 0.116, 0.104, 0.072],
  24, 16, new THREE.Vector3(1, 0.15, 0)
);

function createPlumBlossom(scale = 1) {
  const flower = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45 });
  const centerMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, emissive: 0x4a3b00 });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 10, 8), petalMat);
    petal.scale.set(1, 1, 0.38);
    petal.position.set(Math.cos(ang) * 0.065 * scale, Math.sin(ang) * 0.065 * scale, 0);
    flower.add(petal);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.032 * scale, 8, 8), centerMat);
  core.position.z = 0.015 * scale;
  flower.add(core);
  return flower;
}

function buildAccessoryMesh(hatId) {
  const g = new THREE.Group();

  if (hatId === 'hutao') {
    const h = new THREE.Group(); h.position.y = 0.17;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.55, metalness: 0.12 });
    const brimMat = new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.5, metalness: 0.15 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 0.10, 28), brimMat);
    brim.position.y = 0.02; h.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.21, 28), darkMat);
    crown.position.y = 0.16; h.add(crown);
    const topDome = new THREE.Mesh(new THREE.SphereGeometry(0.31, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.35), darkMat);
    topDome.scale.set(1, 0.32, 1); topDome.position.y = 0.24; h.add(topDome);

    const talisman = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.30),
      new THREE.MeshStandardMaterial({ map: talismanTex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.5 })
    );
    talisman.position.set(0, 0.19, -0.345); talisman.rotation.x = -0.14; talisman.rotation.y = Math.PI;
    h.add(talisman);

    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.28, 8), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.7 }));
    twig.position.set(-0.33, 0.20, -0.05); twig.rotation.z = 0.35; h.add(twig);

    [
      { pos: [-0.35, 0.24, -0.04], rotY: -Math.PI / 2, sc: 1.05 },
      { pos: [-0.30, 0.14, -0.18], rotY: -Math.PI * 0.65, sc: 0.92 },
      { pos: [-0.36, 0.10, -0.02], rotY: -Math.PI / 2, sc: 0.78 },
      { pos: [-0.23, 0.11, -0.27], rotY: -Math.PI * 0.78, sc: 0.48 }
    ].forEach(f => {
      const fl = createPlumBlossom(f.sc);
      fl.position.set(...f.pos); fl.rotation.y = f.rotY; h.add(fl);
    });
    g.add(h);

  } else if (hatId === 'furina') {
    const h = new THREE.Group(); h.position.set(0.04, 0.19, 0.0); h.rotation.z = -0.18; h.rotation.x = 0.07;
    const blueMain = new THREE.MeshStandardMaterial({ color: 0x2236a8, roughness: 0.45, metalness: 0.12 });
    const blueDark = new THREE.MeshStandardMaterial({ color: 0x16226b, roughness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5fc, roughness: 0.4 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xdcc296, roughness: 0.28, metalness: 0.68 });
    const gemMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.5, roughness: 0.15 });

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.41, 0.045, 28), blueDark); brim.position.y = 0.01; h.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.235, 0.33, 28), blueMain); crown.position.y = 0.18; h.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.242, 0.042, 28), whiteMat); band.position.y = 0.085; h.add(band);
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.016, 10, 28), goldMat);
    rimRing.rotation.x = Math.PI / 2; rimRing.position.y = 0.33; h.add(rimRing);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2, r = 0.285;
      const sp = new THREE.Group(); sp.position.set(Math.cos(a) * r, 0.33, Math.sin(a) * r); sp.rotation.y = -a + Math.PI / 2;
      const diamond = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.15, 4), goldMat); diamond.position.y = 0.05; sp.add(diamond);
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 8, 14), goldMat); loop.position.y = 0.135; sp.add(loop);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), goldMat); pearl.position.y = 0.18; sp.add(pearl);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), gemMat);
      gem.scale.set(0.85, 1.35, 0.65); gem.position.set(0.085, -0.06, 0.015); sp.add(gem);
      h.add(sp);
    }

    const bowGroup = new THREE.Group(); bowGroup.position.set(-0.30, 0.07, -0.05); bowGroup.rotation.y = -Math.PI / 2;
    const bowL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.04), blueMain); bowL.position.set(-0.06, 0.01, 0); bowL.rotation.z = 0.25;
    const bowR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.04), blueMain); bowR.position.set(0.06, 0.01, 0); bowR.rotation.z = -0.25;
    const bowGem = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), gemMat); bowGem.scale.set(0.9, 1.3, 0.8); bowGem.position.z = 0.025;
    bowGroup.add(bowL, bowR, bowGem);
    for (let k = 0; k < 5; k++) {
      const feather = new THREE.Mesh(new THREE.SphereGeometry(0.055 - k * 0.008, 10, 8), whiteMat);
      feather.scale.set(0.95, 1.35, 0.35); feather.position.set(0.02 * k, -0.07 - k * 0.075, -0.01); feather.rotation.z = 0.18 + k * 0.05;
      bowGroup.add(feather);
    }
    h.add(bowGroup); g.add(h);

  } else if (hatId === 'obito') {
    const maskGeo = new THREE.SphereGeometry(0.228, 28, 22, 0, Math.PI, 0, Math.PI);
    const maskMat = new THREE.MeshStandardMaterial({ map: obitoMaskTex, roughness: 0.28, metalness: 0.08, side: THREE.DoubleSide });
    const mask = new THREE.Mesh(maskGeo, maskMat);
    mask.rotation.y = Math.PI; mask.scale.set(0.98, 1.13, 0.68); mask.position.set(0, 0.0, -0.075);
    g.add(mask);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.012, 8, 24), new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.8 }));
    strap.rotation.x = Math.PI / 2; g.add(strap);

  } else if (hatId === 'mahoraga') {
    const wheelHolder = new THREE.Group(); wheelHolder.position.set(0, 0.44, 0.05); wheelHolder.rotation.x = Math.PI / 2 - 0.18;
    const wheel = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4c372, roughness: 0.28, metalness: 0.72, emissive: 0x332b08, emissiveIntensity: 0.35 });
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 12, 32), goldMat));
    wheel.add(new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), goldMat));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 8), goldMat);
      spoke.position.set(Math.cos(ang) * 0.23, Math.sin(ang) * 0.23, 0); spoke.rotation.z = ang - Math.PI / 2; wheel.add(spoke);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), goldMat);
      orb.position.set(Math.cos(ang) * 0.48, Math.sin(ang) * 0.48, 0); wheel.add(orb);
    }
    wheelHolder.add(wheel); g.add(wheelHolder); g.userData.spinWheel = wheel;

  } else if (hatId === 'gojo') {
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.85, metalness: 0.05 });
    const blindfold = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.220, 0.148, 24), clothMat);
    blindfold.scale.set(0.97, 1.0, 0.99); blindfold.position.set(0, 0.035, 0); g.add(blindfold);

    const hairMat = new THREE.MeshStandardMaterial({ color: 0xe6f6ff, emissive: 0x183d54, emissiveIntensity: 0.28, roughness: 0.48 });
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.46), hairMat);
    hairCap.position.set(0, 0.04, 0); g.add(hairCap);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, hLen = 0.22 + (i % 3) * 0.045;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.072, hLen, 7), hairMat);
      spike.position.set(Math.cos(a) * 0.17, 0.22, Math.sin(a) * 0.17);
      spike.rotation.z = -Math.cos(a) * 0.52; spike.rotation.x = Math.sin(a) * 0.52; g.add(spike);
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3, hLen = 0.27 + (i % 2) * 0.05;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.076, hLen, 7), hairMat);
      spike.position.set(Math.cos(a) * 0.085, 0.29, Math.sin(a) * 0.085);
      spike.rotation.z = -Math.cos(a) * 0.24; spike.rotation.x = Math.sin(a) * 0.24; g.add(spike);
    }
    const centerSpike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.31, 7), hairMat);
    centerSpike.position.set(0, 0.33, -0.01); centerSpike.rotation.x = -0.12; g.add(centerSpike);

  } else if (hatId === 'frog') {
    const greenMat = new THREE.MeshStandardMaterial({ map: frogSkinTex, roughness: 0.62, metalness: 0.05 });
    const lipMat = new THREE.MeshStandardMaterial({ color: 0xebd71c, roughness: 0.42, metalness: 0.04 });
    const eyeYMat = new THREE.MeshStandardMaterial({ color: 0xe6cb25, roughness: 0.28 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.12, metalness: 0.2 });
    const holeMat = new THREE.MeshBasicMaterial({ color: 0x0b0e08 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const headCover = new THREE.Mesh(new THREE.SphereGeometry(0.248, 24, 20), greenMat);
    headCover.scale.set(0.96, 1.15, 1.06); headCover.position.set(0, 0.01, -0.01); g.add(headCover);
    const neckCover = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.16, 0.16, 18), greenMat);
    neckCover.position.set(0, -0.22, 0.01); g.add(neckCover);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 14), greenMat);
    snout.scale.set(0.86, 1.02, 1.02); snout.position.set(0, -0.05, -0.15); g.add(snout);

    [-1, 1].forEach(side => {
      const ridge = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), greenMat);
      ridge.scale.set(0.32, 1.35, 0.68); ridge.position.set(side * 0.22, 0.06, 0.05); ridge.rotation.y = side * 0.25; g.add(ridge);

      const eyeGroup = new THREE.Group(); eyeGroup.position.set(side * 0.155, 0.085, -0.145); eyeGroup.rotation.y = side * 0.62;
      eyeGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.015, 8, 18), greenMat));
      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.064, 16, 12), eyeYMat); eyeball.scale.set(1, 1, 0.72); eyeGroup.add(eyeball);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.041, 14, 10), pupilMat); pupil.scale.set(1, 1, 0.6); pupil.position.z = -0.032; eyeGroup.add(pupil);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), glintMat); glint.position.set(side * -0.014, 0.016, -0.055); eyeGroup.add(glint);
      g.add(eyeGroup);

      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), greenMat);
      bump.scale.set(1.05, 0.9, 0.85); bump.position.set(side * 0.052, 0.045, -0.235); g.add(bump);
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), holeMat);
      hole.scale.set(1.25, 0.62, 0.7); hole.position.set(side * 0.052, 0.040, -0.266); g.add(hole);
    });

    const upperLip = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 12), lipMat);
    upperLip.scale.set(1.18, 0.56, 0.72); upperLip.position.set(0, -0.105, -0.275); g.add(upperLip);
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(0.086, 16, 12), lipMat);
    lowerLip.scale.set(1.12, 0.58, 0.70); lowerLip.position.set(0, -0.165, -0.268); g.add(lowerLip);
    const mouthHole = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 8), holeMat);
    mouthHole.scale.set(1.35, 0.36, 0.6); mouthHole.position.set(0, -0.135, -0.320); g.add(mouthHole);

  } else if (hatId === 'shiba') {
    const furMat = new THREE.MeshStandardMaterial({ map: shibaFurTex, roughness: 0.72, metalness: 0.02 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4ead0, roughness: 0.75 });
    const earOuterMat = new THREE.MeshStandardMaterial({ color: 0xc99342, roughness: 0.72 });
    const earInnerMat = new THREE.MeshStandardMaterial({ color: 0x9c6e35, roughness: 0.8 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x1a1715, roughness: 0.28, metalness: 0.15 });
    const shadeDarkMat = new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.3 });

    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.255, 24, 20), furMat);
    headBall.scale.set(1.06, 1.0, 1.04); headBall.position.set(0, 0.01, 0); g.add(headBall);

    const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.26, 16), creamMat);
    muzzle.rotation.x = -Math.PI / 2; muzzle.scale.set(1.08, 1.0, 0.82); muzzle.position.set(0, -0.045, -0.24); g.add(muzzle);
    const muzzleBridge = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), furMat);
    muzzleBridge.scale.set(0.95, 0.72, 1.25); muzzleBridge.position.set(0, 0.0, -0.21); g.add(muzzleBridge);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), noseMat);
    nose.scale.set(1.18, 0.88, 0.9); nose.position.set(0, -0.025, -0.355); g.add(nose);

    [-1, 1].forEach(side => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), creamMat);
      cheek.scale.set(1.0, 0.85, 0.92); cheek.position.set(side * 0.155, -0.06, -0.09); g.add(cheek);

      const smirk = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.13), noseMat);
      smirk.position.set(side * 0.095, -0.105, -0.255); smirk.rotation.y = side * 0.36; smirk.rotation.x = -0.14; g.add(smirk);

      const earGrp = new THREE.Group();
      earGrp.position.set(side * 0.165, 0.225, 0.02);
      earGrp.rotation.z = side * -0.32; earGrp.rotation.x = -0.12; earGrp.rotation.y = side * -0.22;
      const outerEar = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.20, 4), earOuterMat); outerEar.scale.set(1.0, 1.0, 0.55); earGrp.add(outerEar);
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.054, 0.13, 4), earInnerMat); innerEar.scale.set(1.0, 1.0, 0.45); innerEar.position.set(0, -0.015, -0.022); earGrp.add(innerEar);
      g.add(earGrp);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.27), shadeDarkMat);
      arm.position.set(side * 0.265, 0.115, -0.13); g.add(arm);
    });

    const shadesFront = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.14),
      new THREE.MeshBasicMaterial({ map: pixelShadesTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })
    );
    shadesFront.position.set(0, 0.068, -0.268); shadesFront.rotation.y = Math.PI; g.add(shadesFront);
    const shadesTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.026, 0.022), shadeDarkMat);
    shadesTopBar.position.set(0, 0.122, -0.256); g.add(shadesTopBar);

  } else if (hatId === 'helmet') {
    const h = new THREE.Group(); h.position.y = 0.17;
    const yMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.1 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), yMat); dome.position.y = 0.02; h.add(dome);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.33, 0.04, 20), yMat); visor.position.set(0, 0.03, -0.05); h.add(visor);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    lamp.rotation.x = Math.PI / 2; lamp.position.set(0, 0.13, -0.28); h.add(lamp); g.add(h);

  } else if (hatId === 'crown') {
    const h = new THREE.Group(); h.position.y = 0.17;
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.75 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.14, 16), goldMat); base.position.y = 0.08; h.add(base);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 6), goldMat);
      spike.position.set(Math.cos(a) * 0.18, 0.20, Math.sin(a) * 0.18); h.add(spike);
    }
    g.add(h);
  }

  return g;
}

function createFlashlightMesh(scale = 1) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.35, metalness: 0.65 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.4 });
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xfffef0 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * scale, 0.06 * scale, 0.46 * scale, 14), bodyMat);
  handle.rotation.x = Math.PI / 2; g.add(handle);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.075 * scale, 0.16 * scale, 16), headMat);
  head.rotation.x = Math.PI / 2; head.position.z = -0.28 * scale; g.add(head);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095 * scale, 16), lensMat);
  lens.position.z = -0.365 * scale; lens.rotation.y = Math.PI; g.add(lens);
  return g;
}

function createRoundedLimb(rTop, rBot, len, mat, renderOrder = 0) {
  const g = new THREE.Group();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 20), mat);
  const cap1 = new THREE.Mesh(new THREE.SphereGeometry(rTop, 20, 14), mat); cap1.position.y = len / 2;
  const cap2 = new THREE.Mesh(new THREE.SphereGeometry(rBot, 20, 14), mat); cap2.position.y = -len / 2;
  if (renderOrder) { cyl.renderOrder = cap1.renderOrder = cap2.renderOrder = renderOrder; }
  g.add(cyl, cap1, cap2);
  return g;
}

function buildBodyParts(mat, renderOrder = 0) {
  const grp = new THREE.Group();
  const torso = createRoundedLimb(0.22, 0.20, 0.48, mat, renderOrder);
  torso.scale.set(1.0, 1.0, 0.72); torso.position.y = 0.96; grp.add(torso);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.14, 16), mat);
  neck.position.y = 1.32; if (renderOrder) neck.renderOrder = renderOrder; grp.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.215, 24, 20), mat);
  head.scale.set(0.95, 1.08, 0.95); head.position.y = 1.54; if (renderOrder) head.renderOrder = renderOrder; grp.add(head);

  const leftArm = createRoundedLimb(0.085, 0.095, 0.56, mat, renderOrder);
  leftArm.position.set(-0.42, 1.24, 0); leftArm.rotation.z = 1.12; grp.add(leftArm);
  const rightArm = createRoundedLimb(0.085, 0.095, 0.56, mat, renderOrder);
  rightArm.position.set(0.42, 1.24, 0); rightArm.rotation.z = -1.12; grp.add(rightArm);

  const leftLeg = createRoundedLimb(0.115, 0.09, 0.62, mat, renderOrder);
  leftLeg.position.set(-0.22, 0.40, 0); leftLeg.rotation.z = -0.44; grp.add(leftLeg);
  const rightLeg = createRoundedLimb(0.115, 0.09, 0.62, mat, renderOrder);
  rightLeg.position.set(0.22, 0.40, 0); rightLeg.rotation.z = 0.44; grp.add(rightLeg);
  return { grp, leftLeg, rightLeg };
}

// =========================================================================
// MÔ HÌNH 3D SANS CHẤT LƯỢNG CAO (ĐIÊU KHẮC LIỀN MẠCH CHUẨN ẢNH MẪU)
// =========================================================================
function buildSansCharacterMesh(isSeeker = false, includeXray = false) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.set(1.04, 1.04, 1.04);
  root.add(bodyGroup);

  const skullMat = new THREE.MeshStandardMaterial({
    map: isSeeker ? sansSkullTexSeeker : sansSkullTexNormal,
    roughness: 0.56,
    metalness: 0.02
  });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd4, roughness: 0.58, metalness: 0.02 });
  const hoodieMat = new THREE.MeshStandardMaterial({
    map: sansHoodieTexBlue,
    roughness: 0.62, metalness: 0.04,
    side: THREE.DoubleSide,
    emissive: isSeeker ? 0x0d5bd6 : 0x000000,
    emissiveIntensity: isSeeker ? 0.65 : 0
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    map: sansSleeveTexBlue,
    roughness: 0.62, metalness: 0.04,
    emissive: isSeeker ? 0x0d5bd6 : 0x000000,
    emissiveIntensity: isSeeker ? 0.65 : 0
  });
  const ribbedMat = new THREE.MeshStandardMaterial({
    map: sansRibbedTexBlue,
    roughness: 0.70,
    emissive: isSeeker ? 0x093c91 : 0x000000,
    emissiveIntensity: isSeeker ? 0.55 : 0
  });
  const hoodGreyMat = new THREE.MeshStandardMaterial({ map: sansHoodGreyTex, roughness: 0.76 });
  const hoodInnerDarkMat = new THREE.MeshStandardMaterial({ color: 0x454c59, roughness: 0.9 });
  const shirtMat = new THREE.MeshStandardMaterial({ map: sansShirtTex, roughness: 0.72 });
  const trimGreyMat = new THREE.MeshStandardMaterial({ color: 0xc2c9d4, roughness: 0.55 });
  const blackDrawstringMat = new THREE.MeshStandardMaterial({ color: 0x11131a, roughness: 0.65 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x15171e, roughness: 0.80 });
  const stripeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.52 });
  const slipperPinkMat = new THREE.MeshStandardMaterial({ color: 0xf28db2, roughness: 0.58 });
  const slipperSoleMat = new THREE.MeshStandardMaterial({ color: 0xd1658e, roughness: 0.78 });

  // 1. ĐẦU SỌ 1 KHỐI ĐIÊU KHẮC LIỀN MẠCH (MẮT TO, MIỆNG CƯỜI RỘNG, GÒ MÁ TỰ NHIÊN)
  const skullMesh = new THREE.Mesh(sculptedSansSkullGeo, skullMat);
  bodyGroup.add(skullMesh);

  // Cổ xương ngắn gọn nối sọ với áo
  const neckBone = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.115, 0.14, 16), boneMat);
  neckBone.position.set(0, 1.09, 0.0);
  bodyGroup.add(neckBone);

  // Hiệu ứng hào quang xanh nhẹ trên mắt trái khi Sans làm Người Bắt
  let sansEyeGlow = null;
  if (isSeeker) {
    sansEyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sansCyanGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sansEyeGlow.position.set(-0.104, 1.385, -0.242);
    sansEyeGlow.scale.set(0.32, 0.32, 1);
    bodyGroup.add(sansEyeGlow);
  }

  // 2. ÁO LÓT TRẮNG + VỎ ÁO HOODIE MỞ PHANH LIỀN MẠCH + VIỀN KHÓA XÁM + DÂY RÚT ĐEN
  const undershirt = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.215, 0.48, 24), shirtMat);
  undershirt.scale.set(1.0, 1.0, 0.88);
  undershirt.position.set(0, 0.80, 0.0);
  bodyGroup.add(undershirt);

  const jacketShell = new THREE.Mesh(sansOpenHoodieGeo, hoodieMat);
  bodyGroup.add(jacketShell);

  // Bo gấu áo xanh đậm gọn ở eo
  const waistHem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.268, 0.258, 0.072, 28, 1, false, -Math.PI + 0.38, Math.PI * 2 - 0.76),
    ribbedMat
  );
  waistHem.scale.set(1.02, 1.0, 0.86);
  waistHem.position.set(0, 0.555, 0.015);
  bodyGroup.add(waistHem);

  // Viền khóa kéo xám sáng & dây rút ĐEN rủ tự nhiên hai bên ngực (đúng mẫu)
  [-1, 1].forEach(side => {
    const trimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.088, 1.02, -0.178),
      new THREE.Vector3(side * 0.102, 0.82, -0.242),
      new THREE.Vector3(side * 0.098, 0.56, -0.205)
    ]);
    const trimMesh = new THREE.Mesh(new THREE.TubeGeometry(trimCurve, 14, 0.015, 8, false), trimGreyMat);
    bodyGroup.add(trimMesh);

    // Dây rút mũ màu ĐEN rủ cong nhẹ theo dáng ngực
    const strCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.112, 1.01, -0.175),
      new THREE.Vector3(side * 0.132, 0.90, -0.240),
      new THREE.Vector3(side * 0.125, 0.79, -0.248)
    ]);
    const strMesh = new THREE.Mesh(new THREE.TubeGeometry(strCurve, 12, 0.012, 8, false), blackDrawstringMat);
    bodyGroup.add(strMesh);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), blackDrawstringMat);
    knot.position.set(side * 0.125, 0.785, -0.248);
    bodyGroup.add(knot);
  });

  // 3. MŨ HOODIE XÁM SÁNG DÀY GẤP NẾP ÔM CỔ & RỦ ĐẸP PHÍA SAU LƯNG
  const hoodCollarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.115, 1.02, -0.175),
    new THREE.Vector3(-0.245, 1.08, -0.02),
    new THREE.Vector3(-0.235, 1.12, 0.16),
    new THREE.Vector3(0.0,    1.13, 0.24),
    new THREE.Vector3(0.235,  1.12, 0.16),
    new THREE.Vector3(0.245,  1.08, -0.02),
    new THREE.Vector3(0.115,  1.02, -0.175)
  ]);
  const hoodCollar = new THREE.Mesh(new THREE.TubeGeometry(hoodCollarCurve, 28, 0.062, 14, false), hoodGreyMat);
  bodyGroup.add(hoodCollar);

  // Lớp nếp gấp thứ 2 của mũ xám rủ xuống lưng (nhìn mặt sau & mặt nghiêng chuẩn ảnh mẫu)
  const hoodBackMain = new THREE.Mesh(new THREE.SphereGeometry(0.235, 22, 18), hoodGreyMat);
  hoodBackMain.scale.set(1.12, 0.72, 0.88);
  hoodBackMain.position.set(0, 0.99, 0.195);
  hoodBackMain.rotation.x = -0.32;
  bodyGroup.add(hoodBackMain);

  const hoodBackTip = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.24, 18), hoodGreyMat);
  hoodBackTip.scale.set(1.15, 1.0, 0.65);
  hoodBackTip.position.set(0, 0.97, 0.305);
  hoodBackTip.rotation.x = Math.PI * 0.58;
  bodyGroup.add(hoodBackTip);

  const hoodInnerShade = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 0.10, 18), hoodInnerDarkMat);
  hoodInnerShade.position.set(0, 1.06, 0.01);
  bodyGroup.add(hoodInnerShade);

  // 4. HAI TAY ÁO ĐÚT TÚI LIỀN MẠCH CÓ SỌC TRẮNG DỌC MẶT NGOÀI
  bodyGroup.add(new THREE.Mesh(sansLeftSleeveGeo, sleeveMat));
  bodyGroup.add(new THREE.Mesh(sansRightSleeveGeo, sleeveMat));

  // 5. QUẦN ĐÙI ĐEN CÓ SỌC TRẮNG ĐÔI HAI BÊN HÔNG
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.238, 0.14, 22), shortsMat);
  pelvis.scale.set(1.04, 1.0, 0.86);
  pelvis.position.set(0, 0.495, 0.01);
  bodyGroup.add(pelvis);

  const createLegWithSlipper = (side) => {
    const legGrp = new THREE.Group();
    legGrp.position.set(side * 0.132, 0.45, 0.01);

    // Ống quần đùi đen gọn đẹp
    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.110, 0.118, 0.22, 20), shortsMat);
    shortLeg.position.set(0, -0.05, 0);
    legGrp.add(shortLeg);

    // Sọc trắng đôi chạy dọc hông ngoài quần đùi (đúng ảnh mẫu)
    [-0.022, 0.022].forEach(zOff => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.205, 0.024), stripeWhiteMat);
      st.position.set(side * 0.112, -0.05, zOff);
      legGrp.add(st);
    });

    // Ống chân xương NGẮN tỉ lệ chibi (không dài ngoằng như bản cũ)
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.19, 14), boneMat);
    shin.position.set(0, -0.24, 0.0);
    legGrp.add(shin);

    // Khớp cổ chân & bàn chân xương nhỏ bước vào dép
    const ankleJoint = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), boneMat);
    ankleJoint.scale.set(1.1, 0.8, 1.15);
    ankleJoint.position.set(0, -0.34, -0.01);
    legGrp.add(ankleJoint);

    // Đế dép hồng phẳng kéo dài ra sau gót (dáng dép lê mở gót chuẩn ảnh mẫu)
    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.10, 0.038, 20), slipperSoleMat);
    sole.scale.set(1.04, 1.0, 1.52);
    sole.position.set(0, -0.43, -0.045);
    legGrp.add(sole);

    // Mũ dép bông hồng tròn mượt ôm phần mũi bàn chân
    const toeDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.098, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      slipperPinkMat
    );
    toeDome.scale.set(1.04, 1.02, 1.18);
    toeDome.position.set(0, -0.415, -0.088);
    legGrp.add(toeDome);

    return legGrp;
  };

  const leftLeg = createLegWithSlipper(-1);
  const rightLeg = createLegWithSlipper(1);
  bodyGroup.add(leftLeg, rightLeg);

  let seekerAuraRing = null;
  if (isSeeker) {
    seekerAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.98, 28),
      new THREE.MeshBasicMaterial({ color: 0x22b8ff, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    seekerAuraRing.rotation.x = -Math.PI / 2; seekerAuraRing.position.y = 0.05;
    root.add(seekerAuraRing);
  }

  let handItem = null;
  if (!isSeeker) {
    handItem = createFlashlightMesh(0.85);
    handItem.position.set(0.42, 0.85, -0.18);
    handItem.visible = false;
    bodyGroup.add(handItem);
  }

  const stunEffectGroup = createStunEffectGroup();
  root.add(stunEffectGroup);

  let xrayGroup = null;
  let xrayLeftLeg = null;
  let xrayRightLeg = null;
  if (includeXray) {
    const xr = buildMatchedXrayFromGroup(bodyGroup, xraySilhouetteMat, 998, {
      leftLeg,
      rightLeg,
      excludeSet: [handItem, sansEyeGlow, seekerAuraRing, stunEffectGroup]
    });
    xrayGroup = xr.grp;
    xrayLeftLeg = xr.leftLeg;
    xrayRightLeg = xr.rightLeg;
    xrayGroup.position.set(0, 0, 0);
    xrayGroup.scale.set(1.015, 1.01, 1.015);
    xrayGroup.visible = false;
    bodyGroup.add(xrayGroup);
  }

  root.userData = {
    bodyGroup,
    leftLeg,
    rightLeg,
    xrayGroup,
    xrayLeftLeg,
    xrayRightLeg,
    handItem,
    spinWheel: null,
    seekerAuraRing,
    sansEyeGlow,
    stunEffectGroup
  };
  return root;
}


// =========================================================================
// MÔ HÌNH 3D THE KNIGHT (HOLLOW KNIGHT) - ĐIÊU KHẮC LIỀN KHỐI CHẤT LƯỢNG CAO
// =========================================================================

// 1. Khối mặt nạ sứ trắng điêu khắc 1 mảnh (đầu chữ U tròn mượt, hốc mắt dọc lõm 3D thật)
function createSculptedKnightMaskGeometry() {
  const segX = 64, segY = 48;
  const positions = [], uvs = [], indices = [];

  for (let j = 0; j <= segY; j++) {
    const v = j / segY;
    const phi = (v - 0.5) * Math.PI;
    const cphi = Math.cos(phi);
    const sphi = Math.sin(phi);

    for (let i = 0; i <= segX; i++) {
      const u = i / segX;
      const ang = (u - 0.5) * Math.PI * 2;
      const ux = -Math.sin(ang) * cphi;
      const uy = sphi;
      const uz = -Math.cos(ang) * cphi;

      // Dáng siêu ellipsoid mềm tạo khuôn mặt nạ Vessel chuẩn Hollow Knight
      const p = 2.6;
      const normP = Math.pow(Math.pow(Math.abs(ux), p) + Math.pow(Math.abs(uy), p) + Math.pow(Math.abs(uz), p), 1 / p);
      const bx = ux / Math.max(1e-6, normP);
      const by = uy / Math.max(1e-6, normP);
      const bz = uz / Math.max(1e-6, normP);

      const mx = ux * 0.52 + bx * 0.48;
      const my = uy * 0.55 + by * 0.45;
      const mz = uz * 0.55 + bz * 0.45;

      const widthTaper = 1.0 + 0.08 * my - 0.06 * my * my;
      let x = mx * 0.285 * widthTaper;
      let y = my * 0.275;
      let z = mz * 0.255;

      // Hơi lõm nhẹ đỉnh giữa trán giữa 2 chân sừng giống tượng mẫu
      if (uy > 0.55) {
        const topCenter = Math.exp(-Math.pow(ux / 0.52, 2));
        y -= 0.018 * topCenter * ((uy - 0.55) / 0.45);
      }

      // 2 hốc mắt bầu dục dọc lõm sâu tự nhiên trên mặt trước (-Z)
      [-1, 1].forEach(side => {
        const da = (ang - side * 0.44) / 0.22;
        const dp = (phi + 0.10) / 0.30;
        const d2 = da * da + dp * dp;
        if (d2 < 2.2) z += 0.026 * Math.exp(-d2 * 1.55);
      });

      positions.push(x, y + 1.11, z);
      uvs.push(u, v);
    }
  }

  for (let j = 0; j < segY; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * (segX + 1) + i;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 2. Texture 1024x512 cho mặt nạ sứ trắng mượt & 2 hốc mắt đen sâu thẳm Hollow Knight
function createKnightMaskTexture() {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  // Nền sứ trắng ngà hơi ánh lạnh xanh-tím rất nhẹ ở cằm giống tượng Hollow Knight
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, '#fbfcff');
  grad.addColorStop(0.58, '#f1f3f9');
  grad.addColorStop(0.84, '#dfe5f2');
  grad.addColorStop(1.0, '#c6cfe4');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Hạt sứ cực mịn
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(130, 145, 185, 0.05)';
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }

  const toX = (ang) => (0.5 + ang / (Math.PI * 2)) * W;
  const toY = (phi) => (0.5 - phi / Math.PI) * H;

  // 2 mắt bầu dục dọc đen tuyền to tròn đặc trưng
  [-0.44, 0.44].forEach(ea => {
    const cx = toX(ea), cy = toY(-0.10);
    // Quầng bóng nhẹ quanh viền hốc mắt tạo chiều sâu 3D
    const rim = g.createRadialGradient(cx, cy + 4, 24, cx, cy + 4, 62);
    rim.addColorStop(0, 'rgba(30, 35, 58, 0.45)');
    rim.addColorStop(1, 'rgba(30, 35, 58, 0)');
    g.fillStyle = rim;
    g.beginPath(); g.ellipse(cx, cy + 4, 52, 64, 0, 0, Math.PI * 2); g.fill();

    // Lõi mắt đen trống rỗng chuẩn Void
    g.fillStyle = '#05060a';
    g.beginPath();
    g.ellipse(cx, cy, 37, 48, 0, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = '#181c2b';
    g.lineWidth = 3.5;
    g.stroke();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// 3. Áo choàng Mothwing xếp nếp chéo chẻ chữ V ngược & viền rách tua rua đặc trưng
function createKnightCloakGeometry() {
  const segU = 48, segV = 24;
  const positions = [], uvs = [], indices = [];

  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const gap = 0.04 + Math.pow(1 - v, 1.25) * 0.56;

    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const ang = gap + u * (Math.PI * 2 - 2 * gap);

      // Các đường gân nếp vải chéo nổi 3D
      const pleat = Math.sin(ang * 11.0 + v * 6.5) * 0.014 * (1 - 0.45 * v);
      // Viền gấu áo rách nhọn tua rua
      const jag = (0.042 * Math.abs(Math.sin(ang * 6.0)) + 0.018 * Math.sin(ang * 13.0)) * Math.pow(1 - v, 2.2);

      const yBot = 0.21 + jag;
      const yTop = 0.87;
      const y = yBot + v * (yTop - yBot);

      const rBase = 0.145 + Math.pow(1 - v, 0.72) * 0.195;
      const rx = (rBase + pleat) * 1.04;
      const rz = (rBase + pleat) * 0.94;
      const zShift = (1 - v) * 0.035;

      const x = -Math.sin(ang) * rx;
      const z = -Math.cos(ang) * rz + zShift;

      positions.push(x, y, z);
      uvs.push(u * 2.0, v);
    }
  }

  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createKnightCloakTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4f3cc9');
  grad.addColorStop(0.45, '#372699');
  grad.addColorStop(0.82, '#24186e');
  grad.addColorStop(1.0, '#160f47');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);

  // Vẽ các đường nếp gấp chéo sâu sắc giống tượng Hollow Knight
  for (let k = -256; k < 512; k += 18) {
    g.strokeStyle = 'rgba(130, 115, 255, 0.24)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 120, 256); g.stroke();

    g.strokeStyle = 'rgba(10, 6, 36, 0.42)';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(k + 7, 0); g.lineTo(k + 127, 256); g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createKnightNailMesh(isSeeker) {
  const nail = new THREE.Group();

  const bladeMat = new THREE.MeshStandardMaterial({
    color: isSeeker ? 0xeef6ff : 0xcbd5e1,
    roughness: 0.25, metalness: 0.65,
    emissive: isSeeker ? 0x7c5cff : 0x1e293b,
    emissiveIntensity: isSeeker ? 0.72 : 0.14
  });
  const hiltMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.5 });
  const wrapMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });

  // Lưỡi đinh kiếm (Nail) bản rộng vát nhọn 4 cạnh sắc nét
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.78, 4), bladeMat);
  blade.scale.set(1.0, 1.0, 0.26);
  blade.rotation.z = Math.PI; // Mũi kiếm hướng xuống (-Y)
  blade.position.y = -0.39;
  nail.add(blade);

  // Gờ chặn tay (crossguard) đặc trưng của Old Nail
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.055, 0.06), hiltMat);
  guard.position.y = 0.02;
  nail.add(guard);

  // Chuôi kiếm quấn dây & núm chuôi
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.22, 12), wrapMat);
  handle.position.y = 0.14;
  nail.add(handle);

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), hiltMat);
  pommel.position.y = 0.255;
  nail.add(pommel);

  return nail;
}

const knightMaskGeo = createSculptedKnightMaskGeometry();
const knightMaskTex = createKnightMaskTexture();
const knightCloakGeo = createKnightCloakGeometry();
const knightCloakTex = createKnightCloakTexture();
const knightSoulGlowTex = createGlowHaloTexture('#c4b5fd');

// Cặp sừng cong chữ U hướng vào trong + nhánh chẻ đặc trưng ở đỉnh sừng
const knightLeftHornMainGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(-0.20, 1.29, 0.00),
    new THREE.Vector3(-0.31, 1.44, -0.01),
    new THREE.Vector3(-0.34, 1.62, -0.015),
    new THREE.Vector3(-0.26, 1.78, -0.015),
    new THREE.Vector3(-0.13, 1.84, -0.01)
  ],
  [0.072, 0.064, 0.055, 0.042, 0.012],
  22, 14, new THREE.Vector3(-1, 0, 0)
);
const knightRightHornMainGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(0.20, 1.29, 0.00),
    new THREE.Vector3(0.31, 1.44, -0.01),
    new THREE.Vector3(0.34, 1.62, -0.015),
    new THREE.Vector3(0.26, 1.78, -0.015),
    new THREE.Vector3(0.13, 1.84, -0.01)
  ],
  [0.072, 0.064, 0.055, 0.042, 0.012],
  22, 14, new THREE.Vector3(1, 0, 0)
);

// Nhánh chẻ nhỏ ở đầu mỗi sừng tạo vết khứa kinh điển của The Knight
const knightLeftHornSpurGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(-0.265, 1.76, -0.015),
    new THREE.Vector3(-0.225, 1.82, -0.012),
    new THREE.Vector3(-0.175, 1.865, -0.01)
  ],
  [0.036, 0.024, 0.009],
  10, 10, new THREE.Vector3(-1, 0.3, 0)
);
const knightRightHornSpurGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(0.265, 1.76, -0.015),
    new THREE.Vector3(0.225, 1.82, -0.012),
    new THREE.Vector3(0.175, 1.865, -0.01)
  ],
  [0.036, 0.024, 0.009],
  10, 10, new THREE.Vector3(1, 0.3, 0)
);

function buildKnightCharacterMesh(isSeeker = false, includeXray = false) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.set(1.03, 1.03, 1.03);
  root.add(bodyGroup);

  const maskMat = new THREE.MeshStandardMaterial({
    map: knightMaskTex,
    roughness: 0.36, metalness: 0.04,
    emissive: isSeeker ? 0x261d4d : 0x090a14,
    emissiveIntensity: isSeeker ? 0.36 : 0.08
  });
  const hornMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6fb, roughness: 0.36, metalness: 0.04,
    emissive: isSeeker ? 0x2a1f54 : 0x080912,
    emissiveIntensity: isSeeker ? 0.32 : 0.08
  });
  const cloakMat = new THREE.MeshStandardMaterial({
    map: knightCloakTex,
    roughness: 0.68, metalness: 0.06,
    side: THREE.DoubleSide,
    emissive: isSeeker ? 0x3b24a8 : 0x0b0824,
    emissiveIntensity: isSeeker ? 0.68 : 0.14
  });
  const voidMat = new THREE.MeshStandardMaterial({ color: 0x090a10, roughness: 0.85, metalness: 0.05 });

  // 1. MẶT NẠ SỨ TRẮNG & CẶP SỪNG CONG CHẺ ĐỈNH
  bodyGroup.add(new THREE.Mesh(knightMaskGeo, maskMat));
  bodyGroup.add(new THREE.Mesh(knightLeftHornMainGeo, hornMat));
  bodyGroup.add(new THREE.Mesh(knightRightHornMainGeo, hornMat));
  bodyGroup.add(new THREE.Mesh(knightLeftHornSpurGeo, hornMat));
  bodyGroup.add(new THREE.Mesh(knightRightHornSpurGeo, hornMat));

  // 2. THÂN VOID ĐEN BÊN TRONG ÁO CHOÀNG
  const voidTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.145, 0.56, 18), voidMat);
  voidTorso.position.set(0, 0.55, 0.01);
  bodyGroup.add(voidTorso);

  // 3. ÁO CHOÀNG TÍM CHÀM XẾP NẾP + LỚP KHĂN VAI GẤP CHÉO
  bodyGroup.add(new THREE.Mesh(knightCloakGeo, cloakMat));

  // Lớp khăn quấn vai xếp chồng tạo độ dày 3D ngay dưới cổ
  const scarfWrap = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.056, 14, 28), cloakMat);
  scarfWrap.scale.set(1.06, 0.92, 0.95);
  scarfWrap.rotation.x = Math.PI / 2 + 0.14;
  scarfWrap.position.set(0, 0.825, 0.015);
  bodyGroup.add(scarfWrap);

  // Hai vạt áo choàng chéo bắt ngang trước ngực giống tượng mẫu
  [-1, 1].forEach(side => {
    const lapel = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), cloakMat);
    lapel.scale.set(0.65, 1.35, 0.45);
    lapel.position.set(side * 0.075, 0.67, -0.145);
    lapel.rotation.z = side * 0.46;
    lapel.rotation.y = side * -0.25;
    bodyGroup.add(lapel);
  });

  // 4. THANH ĐINH KIẾM (THE NAIL) ĐEO CHÉO SAU LƯNG
  const nail = createKnightNailMesh(isSeeker);
  nail.position.set(0.06, 0.72, 0.235);
  nail.rotation.z = -0.78;
  nail.rotation.x = 0.16;
  bodyGroup.add(nail);

  // 5. HAI CHÂN VOID ĐEN NHỌN NGẮN CHIBI
  const createVoidLeg = (side) => {
    const legGrp = new THREE.Group();
    legGrp.position.set(side * 0.088, 0.28, 0.01);
    const legCone = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.29, 14), voidMat);
    legCone.rotation.x = Math.PI;
    legCone.position.y = -0.14;
    legGrp.add(legCone);
    return legGrp;
  };
  const leftLeg = createVoidLeg(-1);
  const rightLeg = createVoidLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  // 6. CÁC ĐOM ĐÓM LINH HỒN (SOUL MOTES) LƠ LỬNG QUANH THE KNIGHT
  const knightSoulGroup = new THREE.Group();
  const moteCount = isSeeker ? 6 : 4;
  for (let i = 0; i < moteCount; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: knightSoulGlowTex,
      color: isSeeker ? 0xd8ccff : 0xe0f2fe,
      transparent: true,
      opacity: isSeeker ? 0.92 : 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    const ang = (i / moteCount) * Math.PI * 2;
    const rad = isSeeker ? 0.56 : 0.48;
    const hY = 0.45 + (i % 3) * 0.42;
    sp.position.set(Math.cos(ang) * rad, hY, Math.sin(ang) * rad);
    const sc = isSeeker ? (0.17 + (i % 2) * 0.06) : (0.11 + (i % 2) * 0.04);
    sp.scale.set(sc, sc, 1);
    sp.userData = { baseAng: ang, rad, baseY: hY, phase: i * 1.4 };
    knightSoulGroup.add(sp);
  }
  root.add(knightSoulGroup);

  // Vòng hào quang Linh Hồn Tím-Chàm dưới chân khi The Knight làm Người Bắt
  let seekerAuraRing = null;
  if (isSeeker) {
    seekerAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 1.02, 32),
      new THREE.MeshBasicMaterial({
        color: 0xa78bfa, transparent: true, opacity: 0.82,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
      })
    );
    seekerAuraRing.rotation.x = -Math.PI / 2;
    seekerAuraRing.position.y = 0.05;
    root.add(seekerAuraRing);
  }

  let handItem = null;
  if (!isSeeker) {
    handItem = createFlashlightMesh(0.82);
    handItem.position.set(0.36, 0.72, -0.18);
    handItem.visible = false;
    bodyGroup.add(handItem);
  }

  const stunEffectGroup = createStunEffectGroup();
  root.add(stunEffectGroup);

  let xrayGroup = null;
  let xrayLeftLeg = null;
  let xrayRightLeg = null;
  if (includeXray) {
    const xr = buildMatchedXrayFromGroup(bodyGroup, xraySilhouetteMat, 998, {
      leftLeg,
      rightLeg,
      excludeSet: [handItem, knightSoulGroup, seekerAuraRing, stunEffectGroup]
    });
    xrayGroup = xr.grp;
    xrayLeftLeg = xr.leftLeg;
    xrayRightLeg = xr.rightLeg;
    xrayGroup.position.set(0, 0, 0);
    xrayGroup.scale.set(1.015, 1.01, 1.015);
    xrayGroup.visible = false;
    bodyGroup.add(xrayGroup);
  }

  root.userData = {
    bodyGroup,
    leftLeg,
    rightLeg,
    xrayGroup,
    xrayLeftLeg,
    xrayRightLeg,
    handItem,
    spinWheel: null,
    seekerAuraRing,
    sansEyeGlow: null,
    knightSoulGroup,
    stunEffectGroup
  };
  return root;
}

function buildCharacterMesh(skinHex, hatId, isSeeker, includeXray = false, secretChar = null, skinId = null) {
  if (secretChar === 'sans' || secretChar === true) {
    return buildSansCharacterMesh(isSeeker, includeXray);
  }
  if (secretChar === 'knight') {
    return buildKnightCharacterMesh(isSeeker, includeXray);
  }
  if (!secretChar && skinId === 'hutao3d' && typeof BRHutao3D === 'object' && typeof BRHutao3D.createInstance === 'function') {
    return BRHutao3D.createInstance({ isSeeker, includeXray, hatId, isPreview: !includeXray });
  }
  if (!secretChar && skinId === 'nahida3d' && typeof BRNahida3D === 'object' && typeof BRNahida3D.createInstance === 'function') {
    return BRNahida3D.createInstance({ isSeeker, includeXray, hatId, isPreview: !includeXray });
  }
  if (!secretChar && skinId === 'spiderman3d' && typeof BRSpiderman3D === 'object' && typeof BRSpiderman3D.createInstance === 'function') {
    return BRSpiderman3D.createInstance({ isSeeker, includeXray, hatId, isPreview: !includeXray });
  }

  const root = new THREE.Group();
  const bodyColor = isSeeker ? 0xdc2626 : skinHex;
  const mat = new THREE.MeshStandardMaterial({
    color: bodyColor, roughness: 0.38, metalness: 0.06,
    emissive: isSeeker ? 0x6b0808 : 0x000000
  });

  const body = buildBodyParts(mat, 0);
  root.add(body.grp);

  let seekerAuraRing = null;
  if (isSeeker) {
    seekerAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.95, 24),
      new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
    );
    seekerAuraRing.rotation.x = -Math.PI / 2; seekerAuraRing.position.y = 0.05;
    root.add(seekerAuraRing);
  }

  let spinWheel = null;
  if (hatId && hatId !== 'none') {
    const acc = buildAccessoryMesh(hatId);
    acc.position.set(0, 1.54, 0);
    body.grp.add(acc);
    if (acc.userData.spinWheel) spinWheel = acc.userData.spinWheel;
  }

  let handItem = null;
  if (!isSeeker) {
    handItem = createFlashlightMesh(0.85);
    handItem.position.set(0.56, 1.32, -0.15);
    handItem.visible = false;
    body.grp.add(handItem);
  }

  const stunEffectGroup = createStunEffectGroup();
  root.add(stunEffectGroup);

  let xrayGroup = null;
  let xrayLeftLeg = null;
  let xrayRightLeg = null;
  let xraySpinWheel = null;
  if (includeXray) {
    const xr = buildMatchedXrayFromGroup(body.grp, xraySilhouetteMat, 998, {
      leftLeg: body.leftLeg,
      rightLeg: body.rightLeg,
      spinWheel,
      excludeSet: [handItem, seekerAuraRing, stunEffectGroup]
    });
    xrayGroup = xr.grp;
    xrayLeftLeg = xr.leftLeg;
    xrayRightLeg = xr.rightLeg;
    xraySpinWheel = xr.spinWheel;
    xrayGroup.position.set(0, 0, 0);
    xrayGroup.scale.set(1.015, 1.01, 1.015);
    xrayGroup.visible = false;
    body.grp.add(xrayGroup);
  }

  root.userData = {
    bodyGroup: body.grp, leftLeg: body.leftLeg, rightLeg: body.rightLeg,
    xrayGroup, xrayLeftLeg, xrayRightLeg, xraySpinWheel,
    handItem, spinWheel, seekerAuraRing, stunEffectGroup
  };
  return root;
}

function createNameTagSprite(text, colorHex = '#ffffff', scaleW = 1.48, scaleH = 0.34) {
  const c = document.createElement('canvas'); c.width = 290; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0, 0, 0, 0.74)'; g.fillRect(6, 10, 278, 44);
  g.strokeStyle = colorHex; g.lineWidth = 3; g.strokeRect(6, 10, 278, 44);
  g.fillStyle = colorHex; g.font = 'bold 21px Segoe UI';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 145, 33);

  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, fog: false
  }));
  sp.scale.set(scaleW, scaleH, 1); sp.position.y = 2.48;
  return sp;
}

function disposeNameTag(sp) {
  if (!sp) return;
  if (sp.material) {
    if (sp.material.map) sp.material.map.dispose();
    sp.material.dispose();
  }
}


// =========================================================================
// MÔ HÌNH 3D GASTER BLASTER (ĐẦU XƯƠNG RỒNG PHÓNG TIA TRẮNG XANH CỦA SANS)
// =========================================================================
function createGasterBlasterBoneTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#f8fafc');
  grad.addColorStop(0.5, '#e2e8f0');
  grad.addColorStop(1.0, '#b8c4d9');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);

  // Vân xương tinh tế & bóng đổ lạnh xanh nhạt
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(56, 84, 128, 0.08)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
  }
  return new THREE.CanvasTexture(c);
}
const gasterBoneTex = createGasterBlasterBoneTexture();

// Khối sọ trên Gaster Blaster điêu khắc sắc sảo (đỉnh nhọn vương miện, má loe góc cạnh, mõm rồng)
function createGasterCraniumGeometry() {
  const segX = 36, segY = 24;
  const positions = [], uvs = [], indices = [];

  for (let j = 0; j <= segY; j++) {
    const v = j / segY;
    const phi = (v - 0.5) * Math.PI;
    const cphi = Math.cos(phi), sphi = Math.sin(phi);

    for (let i = 0; i <= segX; i++) {
      const u = i / segX;
      const ang = (u - 0.5) * Math.PI * 2;
      const ux = -Math.sin(ang) * cphi;
      const uy = sphi;
      const uz = -Math.cos(ang) * cphi;

      // Dáng sọ rồng dài về trước (-Z), rộng gò má, thon đỉnh
      let x = ux * 0.44;
      let y = uy * 0.34;
      let z = uz * 0.56;

      // Đỉnh đầu nhọn hình mũi giáo đặc trưng (như ảnh mẫu)
      if (uy > 0.15) {
        const crest = Math.exp(-Math.pow(ux / 0.38, 2)) * (uy - 0.15);
        y += crest * 0.24;
        z += crest * 0.14;
      }

      // Kéo dài mõm về phía trước (-Z) và hơi thu gọn đầu mõm
      if (uz < 0) {
        const snoutF = Math.min(1, -uz);
        z -= snoutF * 0.22;
        x *= (1 - snoutF * 0.18);
      }

      // Phồng gờ gò má góc cạnh ở 2 bên mặt
      const cheek = Math.exp(-Math.pow((Math.abs(ux) - 0.72) / 0.28, 2)) * Math.exp(-Math.pow((uy + 0.18) / 0.32, 2));
      x += Math.sign(ux) * 0.11 * cheek;

      // Nén đáy sọ thành vòm miệng phẳng để khớp với răng hàm trên
      if (uy < -0.35) {
        y = -0.35 * 0.34 + (uy + 0.35) * 0.08;
      }

      // Lõm 2 hốc mắt sắc cạnh
      [-1, 1].forEach(side => {
        const da = (ang - side * 0.52) / 0.28;
        const dp = (phi - 0.02) / 0.28;
        const d2 = da * da + dp * dp;
        if (d2 < 2.2) {
          const ind = Math.exp(-d2 * 1.6);
          z += 0.08 * ind;
          x -= side * 0.03 * ind;
        }
      });

      positions.push(x, y + 0.14, z);
      uvs.push(u, v);
    }
  }

  for (let j = 0; j < segY; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * (segX + 1) + i;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const gasterCraniumGeo = createGasterCraniumGeometry();

// Cặp sừng xương cong vút ra sau hai bên đỉnh đầu Gaster Blaster
const gasterLeftHornGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(-0.34, 0.28, 0.04),
    new THREE.Vector3(-0.48, 0.42, 0.20),
    new THREE.Vector3(-0.46, 0.56, 0.46),
    new THREE.Vector3(-0.34, 0.64, 0.72)
  ],
  [0.105, 0.088, 0.056, 0.012],
  18, 12, new THREE.Vector3(-1, 0.4, 0)
);
const gasterRightHornGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(0.34, 0.28, 0.04),
    new THREE.Vector3(0.48, 0.42, 0.20),
    new THREE.Vector3(0.46, 0.56, 0.46),
    new THREE.Vector3(0.34, 0.64, 0.72)
  ],
  [0.105, 0.088, 0.056, 0.012],
  18, 12, new THREE.Vector3(1, 0.4, 0)
);

// Cặp xương quai hàm dưới góc cạnh có gai khuỷu đặc trưng (như ảnh mẫu)
const gasterLeftJawArmGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(-0.36, 0.02, 0.04),
    new THREE.Vector3(-0.38, -0.14, -0.06),
    new THREE.Vector3(-0.28, -0.18, -0.34),
    new THREE.Vector3(-0.14, -0.14, -0.60),
    new THREE.Vector3(0.0, -0.12, -0.72)
  ],
  [0.068, 0.064, 0.058, 0.052, 0.045],
  18, 10, new THREE.Vector3(-1, 0, 0)
);
const gasterRightJawArmGeo = createVariableTubeGeometry(
  [
    new THREE.Vector3(0.36, 0.02, 0.04),
    new THREE.Vector3(0.38, -0.14, -0.06),
    new THREE.Vector3(0.28, -0.18, -0.34),
    new THREE.Vector3(0.14, -0.14, -0.60),
    new THREE.Vector3(0.0, -0.12, -0.72)
  ],
  [0.068, 0.064, 0.058, 0.052, 0.045],
  18, 10, new THREE.Vector3(1, 0, 0)
);

function createGasterBlasterMesh(beamWorldLength) {
  const root = new THREE.Group();
  const skullGroup = new THREE.Group();
  root.add(skullGroup);

  const boneMat = new THREE.MeshStandardMaterial({
    map: gasterBoneTex, color: 0xf4f7fc, roughness: 0.36, metalness: 0.14,
    emissive: 0x0b1f33, emissiveIntensity: 0.25
  });
  const darkVoidMat = new THREE.MeshBasicMaterial({ color: 0x04060b });
  const cyanEyeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const whiteCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.08 });

  // 1. SỌ TRÊN + SỪNG XƯƠNG VUỐT NGƯỢC + RÃNH NỨT ĐEN GIỮA TRÁN
  skullGroup.add(new THREE.Mesh(gasterCraniumGeo, boneMat));
  skullGroup.add(new THREE.Mesh(gasterLeftHornGeo, boneMat));
  skullGroup.add(new THREE.Mesh(gasterRightHornGeo, boneMat));

  // Vết nứt đen dọc chính giữa trán ôm sát bề mặt sọ chạy thẳng xuống hốc mũi
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.655, -0.155),
    new THREE.Vector3(0, 0.556, -0.422),
    new THREE.Vector3(0, 0.402, -0.638),
    new THREE.Vector3(0, 0.212, -0.778),
    new THREE.Vector3(0, 0.125, -0.788)
  ]);
  const fissureMesh = new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 20, 0.024, 8, false), darkVoidMat);
  skullGroup.add(fissureMesh);

  // Hốc mũi giọt nước đen sâu ở chính giữa đầu mõm
  const noseHole = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 12), darkVoidMat);
  noseHole.scale.set(0.84, 1.28, 0.58);
  noseHole.position.set(0, 0.12, -0.772);
  skullGroup.add(noseHole);

  // Vòm miệng trong tối sâu
  const palate = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), darkVoidMat);
  palate.scale.set(1.05, 0.40, 1.35);
  palate.position.set(0, 0.02, -0.22);
  skullGroup.add(palate);

  // 2 HỐC MẮT SẮC LẠNH + ĐỒNG TỬ XANH PHÁT SÁNG NẰM ĐÚNG HỐC LÕM SỌ
  [-1, 1].forEach(side => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.246, 0.162, -0.592);
    eyeGrp.rotation.y = side * -0.50;
    eyeGrp.rotation.z = side * -0.22;

    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 14), darkVoidMat);
    socket.scale.set(1.22, 0.85, 0.42);
    eyeGrp.add(socket);

    const iris = new THREE.Mesh(new THREE.RingGeometry(0.042, 0.080, 18), cyanEyeMat);
    iris.position.set(side * -0.01, 0, -0.059);
    iris.rotation.y = Math.PI;
    eyeGrp.add(iris);

    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.044, 14), whiteCoreMat);
    pupil.position.set(side * -0.01, 0, -0.063);
    pupil.rotation.y = Math.PI;
    eyeGrp.add(pupil);

    const eyeHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sansCyanGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    eyeHalo.position.set(side * -0.01, 0, -0.082);
    eyeHalo.scale.set(0.36, 0.36, 1);
    eyeGrp.add(eyeHalo);

    skullGroup.add(eyeGrp);

    // Gờ xương má sắc nhọn 2 bên
    const cheekSpike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.36, 6), boneMat);
    cheekSpike.position.set(side * 0.46, 0.06, -0.02);
    cheekSpike.rotation.z = side * -0.82;
    cheekSpike.rotation.x = 0.42;
    skullGroup.add(cheekSpike);
  });

  // HÀNG RĂNG NANH HÀM TRÊN SẮC NHỌN BÁM KHÍT VIỀN HÀM
  const upperFangsSpec = [
    [-0.34, 0.02, -0.40, 0.16], [ 0.34, 0.02, -0.40, 0.16],
    [-0.24, 0.02, -0.58, 0.23], [ 0.24, 0.02, -0.58, 0.23],
    [-0.11, 0.02, -0.69, 0.17], [ 0.11, 0.02, -0.69, 0.17],
    [ 0.00, 0.02, -0.73, 0.12]
  ];
  upperFangsSpec.forEach(([fx, fy, fz, flen]) => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.038, flen, 7), toothMat);
    fang.rotation.x = Math.PI;
    fang.position.set(fx, fy - flen * 0.35, fz);
    skullGroup.add(fang);
  });

  // 2. HÀM DƯỚI CÓ KHỚP BẢN LỀ (MỞ RỘNG KHI TỤ LỰC & BẮN TIA)
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.06, 0.06);
  skullGroup.add(jawGroup);

  jawGroup.add(new THREE.Mesh(gasterLeftJawArmGeo, boneMat));
  jawGroup.add(new THREE.Mesh(gasterRightJawArmGeo, boneMat));

  // Cằm nhọn & gai khuỷu xương quai hàm
  const chinTip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.22, 6), boneMat);
  chinTip.rotation.x = -Math.PI * 0.44;
  chinTip.position.set(0, -0.14, -0.72);
  jawGroup.add(chinTip);

  [-1, 1].forEach(side => {
    const jawBarb = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.22, 6), boneMat);
    jawBarb.position.set(side * 0.42, -0.14, -0.06);
    jawBarb.rotation.z = side * -1.1;
    jawBarb.rotation.x = 0.5;
    jawGroup.add(jawBarb);
  });

  // Răng nanh hàm dưới chỉa lên
  [
    [-0.22, -0.12, -0.44, 0.14], [ 0.22, -0.12, -0.44, 0.14],
    [-0.12, -0.10, -0.60, 0.16], [ 0.12, -0.10, -0.60, 0.16],
    [ 0.00, -0.09, -0.67, 0.12]
  ].forEach(([fx, fy, fz, flen]) => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.032, flen, 7), toothMat);
    fang.position.set(fx, fy + flen * 0.42, fz);
    jawGroup.add(fang);
  });

  // 3. QUẢ CẦU NĂNG LƯỢNG TRẮNG-XANH TỤ TRONG MIỆNG
  const chargeGroup = new THREE.Group();
  chargeGroup.position.set(0, -0.14, -0.42);
  skullGroup.add(chargeGroup);

  const orbCore = new THREE.Mesh(new THREE.SphereGeometry(0.20, 18, 14), whiteCoreMat);
  const orbOuter = new THREE.Mesh(
    new THREE.SphereGeometry(0.30, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const orbRing1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.022, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const orbRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.018, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  orbRing2.rotation.y = Math.PI / 2;
  const orbHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sansCyanGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  orbHalo.scale.set(1.45, 1.45, 1);
  chargeGroup.add(orbCore, orbOuter, orbRing1, orbRing2, orbHalo);

  // 4. TIA LASER TRẮNG XANH KHỔNG LỒ BẮN THẲNG VỀ PHÍA TRƯỚC (-Z)
  const L = Math.max(1.5, beamWorldLength);
  const beamGroup = new THREE.Group();
  beamGroup.position.set(0, -0.14, -0.48);
  beamGroup.visible = false;
  root.add(beamGroup);

  const makeBeamCyl = (r, color, opacity, pierce = false) => {
    const geo = new THREE.CylinderGeometry(r, r * 1.04, L, 20, 1, true);
    geo.translate(0, L / 2, 0);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, fog: false,
      side: THREE.DoubleSide, depthTest: !pierce, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const m = new THREE.Mesh(geo, mat);
    if (pierce) m.renderOrder = 992;
    return m;
  };

  const beamCore = makeBeamCyl(0.32, 0xffffff, 0.98, false);
  const beamMid = makeBeamCyl(0.58, 0x38bdf8, 0.74, false);
  const beamAura = makeBeamCyl(0.92, 0x0284c7, 0.36, false);
  // Tia hào quang xuyên tường giúp thấy rõ đường đạn cắt qua mê cung
  const beamPierceGlow = makeBeamCyl(0.46, 0x38bdf8, 0.24, true);
  beamGroup.add(beamCore, beamMid, beamAura, beamPierceGlow);

  // Cầu lóe sáng ở miệng súng
  const muzzleBurst = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.88, fog: false, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  beamGroup.add(muzzleBurst);

  // Các vòng sóng xung kích chạy dọc toàn bộ tia laser tầm xa
  const beamRings = [];
  const ringCount = Math.max(4, Math.min(14, Math.floor(L / 4.8)));
  for (let i = 0; i < ringCount; i++) {
    const rMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.044, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.84, fog: false, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    rMesh.position.z = -(i / ringCount) * L;
    beamGroup.add(rMesh);
    beamRings.push(rMesh);
  }

  // Dùng nguồn sáng cố định từ pool trong game.js để không gây biên dịch lại shader giữa trận
  const light = { intensity: 2.8 };

  root.userData = {
    skullGroup, jawGroup, chargeGroup, orbRing1, orbRing2,
    beamGroup, beamCore, beamMid, beamAura, beamPierceGlow, muzzleBurst, beamRings,
    beamLength: L, light
  };
  return root;
}

// Tạo vòng điện xanh quanh nhân vật Người Chạy khi bị choáng 5s
function createStunEffectGroup() {
  const grp = new THREE.Group();
  const rMat1 = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const rMat2 = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.026, 8, 28), rMat1);
  ring1.rotation.x = Math.PI / 2 + 0.25;
  ring1.position.y = 0.95;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.022, 8, 28), rMat2);
  ring2.rotation.x = Math.PI / 2 - 0.28;
  ring2.position.y = 1.25;
  const ring3 = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 24), rMat1);
  ring3.rotation.x = -Math.PI / 2;
  ring3.position.y = 0.06;
  const webWrap = new THREE.Group();
  const webWrapMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc, transparent: true, opacity: 0.90, side: THREE.DoubleSide, depthWrite: false
  });
  for (let i = 0; i < 3; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.44 + (i % 2) * 0.04, 0.018, 6, 8), webWrapMat);
    band.position.y = 0.72 + i * 0.28;
    band.rotation.x = Math.PI / 2 + (i - 1) * 0.34;
    band.rotation.z = i * 0.7;
    webWrap.add(band);
  }
  webWrap.visible = false;
  grp.add(ring1, ring2, ring3, webWrap);
  grp.visible = false;
  grp.userData = { ring1, ring2, ring3, webWrap, rMat1, rMat2, lastSource: 'sans' };
  return grp;
}

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse(child => {
    if (child.geometry && child.geometry !== gasterCraniumGeo && child.geometry !== gasterLeftHornGeo && child.geometry !== gasterRightHornGeo && child.geometry !== gasterLeftJawArmGeo && child.geometry !== gasterRightJawArmGeo && child.geometry !== knightMaskGeo && child.geometry !== knightCloakGeo && child.geometry !== knightLeftHornMainGeo && child.geometry !== knightRightHornMainGeo && child.geometry !== knightLeftHornSpurGeo && child.geometry !== knightRightHornSpurGeo && child.geometry !== shadeSoulHeadGeo && !shadeTendrilGeos.includes(child.geometry)) {
      child.geometry.dispose();
    }
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach(m => {
        if (m.map && m.map !== gasterBoneTex && m.map !== sansCyanGlowTex && m.map !== knightSoulGlowTex && m.map !== voidDropletTex) m.map.dispose();
        m.dispose();
      });
    }
  });
}


// =========================================================================
// MÔ HÌNH 3D SHADE SOUL (TINH LINH HƯ KHÔNG XUYÊN TƯỜNG CỦA THE KNIGHT)
// =========================================================================
function createShadeSoulHeadGeometry() {
  const segU = 36, segV = 28;
  const positions = [], uvs = [], indices = [];

  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const theta = v * Math.PI; // 0 = mũi trước (-Z), PI = đuôi sau (+Z)
    const ct = Math.cos(theta), st = Math.sin(theta);

    let z, radScale;
    if (ct >= 0) {
      z = -ct * 0.80;
      radScale = Math.pow(st, 0.84);
    } else {
      z = -ct * 1.24;
      radScale = Math.pow(st, 1.12);
    }

    const rx = 0.52 * radScale;
    const ry = 0.58 * radScale;

    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const phi = u * Math.PI * 2;
      positions.push(Math.cos(phi) * rx, Math.sin(phi) * ry, z);
      uvs.push(u, v);
    }
  }

  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createVoidDropletTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(5, 4, 12, 0.98)');
  grad.addColorStop(0.62, 'rgba(18, 10, 38, 0.85)');
  grad.addColorStop(0.84, 'rgba(139, 92, 246, 0.45)');
  grad.addColorStop(1.0, 'rgba(139, 92, 246, 0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const shadeSoulHeadGeo = createShadeSoulHeadGeometry();
const voidDropletTex = createVoidDropletTexture();

// 7 dải tua Hư Không đen uốn lượn mềm mại phía sau đầu Shade Soul (chuẩn ảnh mẫu)
const SHADE_TENDRIL_SPECS = [
  { x0:  0.00, y0:  0.34, len: 3.35, ampY:  0.22, ampX:  0.08, r0: 0.16, phase: 0.0 },
  { x0: -0.26, y0:  0.24, len: 3.10, ampY:  0.14, ampX: -0.24, r0: 0.15, phase: 1.1 },
  { x0:  0.26, y0:  0.24, len: 3.10, ampY:  0.14, ampX:  0.24, r0: 0.15, phase: 2.2 },
  { x0: -0.34, y0: -0.02, len: 3.45, ampY: -0.08, ampX: -0.28, r0: 0.16, phase: 3.3 },
  { x0:  0.34, y0: -0.02, len: 3.45, ampY: -0.08, ampX:  0.28, r0: 0.16, phase: 4.4 },
  { x0: -0.20, y0: -0.28, len: 2.95, ampY: -0.22, ampX: -0.16, r0: 0.14, phase: 5.2 },
  { x0:  0.20, y0: -0.28, len: 2.95, ampY: -0.22, ampX:  0.16, r0: 0.14, phase: 0.7 }
];

const shadeTendrilGeos = SHADE_TENDRIL_SPECS.map(sp => {
  const pts = [
    new THREE.Vector3(sp.x0, sp.y0, 0.25),
    new THREE.Vector3(sp.x0 + sp.ampX * 0.45, sp.y0 + sp.ampY * 0.45, 0.25 + sp.len * 0.28),
    new THREE.Vector3(sp.x0 - sp.ampX * 0.35, sp.y0 + sp.ampY * 0.95, 0.25 + sp.len * 0.62),
    new THREE.Vector3(sp.x0 + sp.ampX * 0.55, sp.y0 + sp.ampY * 0.65, 0.25 + sp.len)
  ];
  return createVariableTubeGeometry(
    pts,
    [sp.r0, sp.r0 * 0.78, sp.r0 * 0.44, 0.012],
    18, 10, new THREE.Vector3(0, 1, 0)
  );
});

function createShadeSoulMesh() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const voidCoreMat = new THREE.MeshBasicMaterial({ color: 0x05040b, fog: false });
  const rimGlowMat = new THREE.MeshBasicMaterial({
    color: 0x7c5cff, transparent: true, opacity: 0.36, fog: false,
    side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const pierceBodyMat = new THREE.MeshBasicMaterial({
    color: 0x2e1065, transparent: true, opacity: 0.30, fog: false,
    depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const whiteEyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const pierceEyeMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc, transparent: true, opacity: 0.82, fog: false,
    depthTest: false, depthWrite: false
  });

  // 1. Đầu tinh linh Hư Không đen tuyền + viền sáng tím + bóng xuyên tường
  const headMesh = new THREE.Mesh(shadeSoulHeadGeo, voidCoreMat);
  bodyGroup.add(headMesh);

  const rimShell = new THREE.Mesh(shadeSoulHeadGeo, rimGlowMat);
  rimShell.scale.set(1.11, 1.11, 1.06);
  bodyGroup.add(rimShell);

  const pierceShell = new THREE.Mesh(shadeSoulHeadGeo, pierceBodyMat);
  pierceShell.scale.set(1.04, 1.04, 1.02);
  pierceShell.renderOrder = 993;
  bodyGroup.add(pierceShell);

  // 2. Hai mắt bầu dục dọc trắng rực đặc trưng của Shade Soul (nhìn thấy cả khi xuyên tường!)
  const eyeGeo = new THREE.SphereGeometry(0.145, 16, 14);
  [-1, 1].forEach(side => {
    const eye = new THREE.Mesh(eyeGeo, whiteEyeMat);
    eye.scale.set(0.66, 1.38, 0.34);
    eye.position.set(side * 0.225, 0.02, -0.665);
    eye.rotation.y = side * -0.44;
    eye.rotation.z = side * 0.14;
    bodyGroup.add(eye);

    const pEye = new THREE.Mesh(eyeGeo, pierceEyeMat);
    pEye.scale.set(0.62, 1.32, 0.30);
    pEye.position.copy(eye.position);
    pEye.rotation.copy(eye.rotation);
    pEye.renderOrder = 994;
    bodyGroup.add(pEye);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: knightSoulGlowTex, color: 0xffffff, transparent: true, opacity: 0.78,
      fog: false, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.position.set(side * 0.245, 0.02, -0.71);
    halo.scale.set(0.46, 0.56, 1);
    bodyGroup.add(halo);
  });

  // 3. 7 dải tua Hư Không đen uốn lượn phía sau
  const tendrils = [];
  shadeTendrilGeos.forEach((tGeo, idx) => {
    const tMesh = new THREE.Mesh(tGeo, voidCoreMat);
    const tRim = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({
      color: 0x6d28d9, transparent: true, opacity: 0.24, fog: false,
      side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    tRim.scale.set(1.18, 1.18, 1.02);
    const tHolder = new THREE.Group();
    tHolder.add(tMesh, tRim);
    tHolder.userData = { phase: SHADE_TENDRIL_SPECS[idx].phase };
    bodyGroup.add(tHolder);
    tendrils.push(tHolder);
  });

  // 4. Các giọt mực Hư Không đen & đốm linh hồn trắng bay rải rác theo đuôi
  const particles = [];
  for (let i = 0; i < 14; i++) {
    const isSoul = (i % 3 === 0);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: isSoul ? knightSoulGlowTex : voidDropletTex,
      color: isSoul ? 0xe0f2fe : 0xffffff,
      transparent: true,
      opacity: isSoul ? 0.88 : 0.92,
      fog: false,
      blending: isSoul ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false
    }));
    const ang = (i / 14) * Math.PI * 2;
    const rad = 0.22 + (i % 4) * 0.16;
    const zOff = 0.55 + (i / 14) * 3.2;
    const sc = isSoul ? (0.14 + (i % 2) * 0.08) : (0.18 + (i % 3) * 0.08);
    sp.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, zOff);
    sp.scale.set(sc, sc * (isSoul ? 1.0 : 0.65), 1);
    sp.userData = { baseX: Math.cos(ang) * rad, baseY: Math.sin(ang) * rad, zOff, speed: 6 + (i % 4) * 2.5, phase: i * 0.9 };
    bodyGroup.add(sp);
    particles.push(sp);
  }

  // 5. Vòng năng lượng linh hồn mỏng bao quanh thân khi lao đi
  const auraRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.028, 8, 24),
    new THREE.MeshBasicMaterial({
      color: 0xc4b5fd, transparent: true, opacity: 0.68, fog: false,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  auraRing.position.z = 0.15;
  bodyGroup.add(auraRing);

  // Dùng nguồn sáng cố định từ pool trong game.js để tránh khựng shader
  const light = { intensity: 3.2 };

  root.userData = {
    bodyGroup, tendrils, particles, auraRing, light,
    rimGlowMat, pierceBodyMat, pierceEyeMat
  };
  return root;
}

// Vòng nổ Hư Không đen-tím tại điểm phóng (giống cảnh giật lùi khi Knight tung Shade Soul trong ảnh mẫu)
function createShadeSoulBurstMesh() {
  const grp = new THREE.Group();

  const darkRingMat = new THREE.MeshBasicMaterial({
    color: 0x070510, transparent: true, opacity: 0.92, fog: false,
    side: THREE.DoubleSide, depthWrite: false
  });
  const violetRingMat = new THREE.MeshBasicMaterial({
    color: 0xa78bfa, transparent: true, opacity: 0.85, fog: false,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
  });

  // Vòng mực đen lớn vuông góc hướng bắn
  const inkRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.72, 24), darkRingMat);
  grp.add(inkRing);

  // Các tia gai mực đen tỏa ra xung quanh vòng nổ (giống hình ảnh mẫu)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55 + (i % 2) * 0.25, 5), darkRingMat);
    spike.position.set(Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0);
    spike.rotation.z = a - Math.PI / 2;
    grp.add(spike);
  }

  // Sóng linh hồn tím-trắng lan rộng
  const soulWave = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 8, 28), violetRingMat);
  grp.add(soulWave);

  // Dùng nguồn sáng cố định từ pool trong game.js để tránh khựng shader
  const light = { intensity: 3.6 };

  grp.userData = { darkRingMat, violetRingMat, soulWave, light };
  return grp;
}


// =========================================================================
// MÔ HÌNH 3D TƠ NHỆN SPIDER-MAN (0 PointLight)
// =========================================================================
function createWebShotMesh() {
  const root = new THREE.Group();
  const spinGroup = new THREE.Group();
  root.add(spinGroup);

  const silkMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false
  });
  const silverMat = new THREE.MeshBasicMaterial({
    color: 0xcbd5e1, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false
  });

  // Lõi trắng sáng ở tâm lưới tơ
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), silkMat);
  spinGroup.add(core);

  // 3 vòng tơ đồng tâm hình bát giác (concentric octagonal silk rings)
  const radii = [0.22, 0.39, 0.56];
  for (let i = 0; i < radii.length; i++) {
    const r = radii[i];
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, i === 2 ? 0.022 : 0.017, 5, 8), i % 2 === 0 ? silkMat : silverMat);
    spinGroup.add(ring);
  }

  // 8 nan hoa tơ tỏa đều từ tâm ra ngoài
  const spokeGeo = new THREE.BoxGeometry(0.022, 0.58, 0.016);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, i % 2 === 0 ? silkMat : silverMat);
    spoke.position.set(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0);
    spoke.rotation.z = a - Math.PI / 2;
    spinGroup.add(spoke);
  }

  // Đuôi sợi tơ kéo dài phía sau (+Z trong hệ tọa độ local khi rotation.y = yaw)
  const tailMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0, transparent: true, opacity: 0.65, depthWrite: false
  });
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.095, 1.35, 6, 1, true), tailMat);
  tail.rotation.x = Math.PI / 2;
  tail.position.z = 0.68;
  root.add(tail);

  root.userData = { spinGroup, silkMat, silverMat, tailMat };
  return root;
}

function createWebSplatMesh() {
  const grp = new THREE.Group();
  const silkMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false
  });

  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.14, 8), silkMat);
  grp.add(patch);

  const radii = [0.24, 0.42, 0.62];
  for (let i = 0; i < radii.length; i++) {
    const r = radii[i];
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.019, 5, 8), i === 2 ? outerMat : silkMat);
    grp.add(ring);
  }

  const spokeGeo = new THREE.BoxGeometry(0.022, 0.68, 0.012);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sp = new THREE.Mesh(spokeGeo, i % 2 === 0 ? silkMat : outerMat);
    sp.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
    sp.rotation.z = a - Math.PI / 2;
    grp.add(sp);
  }

  grp.userData = { silkMat, outerMat };
  return grp;
}

function createWebTetherMesh() {
  const grp = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc, transparent: true, opacity: 0.96, depthWrite: false
  });
  const sheenMat = new THREE.MeshBasicMaterial({
    color: 0xbfdbfe, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 6), coreMat);
  const sheen = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 1, 6), sheenMat);
  core.rotation.x = Math.PI / 2;
  sheen.rotation.x = Math.PI / 2;
  grp.add(core, sheen);
  grp.userData = { core, sheen, coreMat, sheenMat };
  return grp;
}


// =========================================================================
// MÔ HÌNH 3D LUCKY BLOCK (CHUẨN PIXEL-ART VÀNG CAM DẤU ? GIỐNG ẢNH MẪU)
// =========================================================================
function createLuckyBlockTexture() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const g = c.getContext('2d');

  // Nền pixel vàng óng (dither sáng giữa, ấm dần ra rìa giống mẫu Minecraft Lucky Block)
  const bgColors = ['#facc15', '#f5c71a', '#fde047', '#eab308'];
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const dist = Math.hypot(x - 7.5, y - 7.5);
      let col = dist < 4.5 ? '#fde047' : (dist < 7.2 ? '#facc15' : '#eab308');
      if ((x * 7 + y * 13) % 5 === 0) col = bgColors[(x + y) % bgColors.length];
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }

  // Viền khung cam đậm xung quanh khối
  for (let i = 0; i < 16; i++) {
    g.fillStyle = (i % 3 === 0) ? '#c2410c' : '#d97706';
    g.fillRect(i, 0, 1, 1);
    g.fillRect(i, 15, 1, 1);
    g.fillRect(0, i, 1, 1);
    g.fillRect(15, i, 1, 1);
  }
  // Viền trong mảnh tạo độ nổi 3D
  g.fillStyle = '#f59e0b';
  g.fillRect(1, 1, 14, 1);
  g.fillRect(1, 14, 14, 1);
  g.fillRect(1, 1, 1, 14);
  g.fillRect(14, 1, 1, 14);

  // 4 chấm ốc góc màu trắng bạc giống ảnh mẫu
  g.fillStyle = '#e5e7eb';
  g.fillRect(1, 1, 1, 1);
  g.fillRect(14, 1, 1, 1);
  g.fillRect(1, 14, 1, 1);
  g.fillRect(14, 14, 1, 1);

  // Bóng đổ cam-nâu phía dưới-phải dấu hỏi chấm
  const qPixels = [
    [5, 3], [6, 3], [7, 3], [8, 3], [9, 3], [10, 3],
    [4, 4], [5, 4], [6, 4], [9, 4], [10, 4], [11, 4],
    [4, 5], [5, 5], [10, 5], [11, 5],
    [4, 6], [5, 6], [9, 6], [10, 6], [11, 6],
    [8, 7], [9, 7], [10, 7],
    [7, 8], [8, 8], [9, 8],
    [7, 9], [8, 9],
    [7, 11], [8, 11],
    [7, 12], [8, 12]
  ];

  g.fillStyle = '#b45309';
  qPixels.forEach(([qx, qy]) => {
    if (qx + 1 < 15 && qy + 1 < 15) g.fillRect(qx + 1, qy + 1, 1, 1);
  });

  // Dấu ? màu trắng sáng nổi bật
  g.fillStyle = '#f8fafc';
  qPixels.forEach(([qx, qy]) => {
    g.fillRect(qx, qy, 1, 1);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

const luckyBlockTex = createLuckyBlockTexture();

function createLuckyBlockMesh() {
  const grp = new THREE.Group();

  const cubeMat = new THREE.MeshStandardMaterial({
    map: luckyBlockTex,
    roughness: 0.35,
    metalness: 0.12,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.32
  });
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), cubeMat);
  cube.position.y = 1.05;
  grp.add(cube);

  // Vòng sáng vàng lấp lánh trên mặt thảm bên dưới khối
  const glowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.84, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15, transparent: true, opacity: 0.78,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    })
  );
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.05;
  grp.add(glowRing);

  // Dùng luckyBlockLight cố định trong game.js để không gây khựng shader khi khối xuất hiện
  const light = { intensity: 1.8 };

  grp.userData = { cube, glowRing, light };
  return grp;
}


// =========================================================================
// SỰ KIỆN NGẪU NHIÊN: MÁY PHÁT ĐIỆN, MÁY PHÁT TÍN HIỆU, CÁNH CỬA BÍ ẨN
// VÀ HÀNH LANG PHÁN XÉT 3D (UNDERTALE JUDGEMENT HALL / FINAL CORRIDOR)
// (Không tạo PointLight động trong các model để giữ 0 lần biên dịch lại shader!)
// =========================================================================

function createHazardStripeTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#eab308'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#18181b';
  for (let x = -64; x < 192; x += 32) {
    g.beginPath();
    g.moveTo(x, 64); g.lineTo(x + 16, 64); g.lineTo(x + 48, 0); g.lineTo(x + 32, 0);
    g.closePath(); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
const hazardStripeTex = createHazardStripeTexture();

function createGeneratorPanelTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#181c22'; g.fillRect(0, 0, 256, 192);
  g.strokeStyle = '#64748b'; g.lineWidth = 5; g.strokeRect(6, 6, 244, 180);
  // Đồng hồ đo điện áp đỏ cảnh báo
  g.fillStyle = '#090d14'; g.beginPath(); g.arc(68, 72, 38, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f59e0b'; g.lineWidth = 4; g.stroke();
  g.strokeStyle = '#ef4444'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(68, 72); g.lineTo(44, 92); g.stroke();
  // Biểu tượng tia sét cảnh báo
  g.fillStyle = '#facc15';
  g.beginPath();
  g.moveTo(186, 30); g.lineTo(156, 86); g.lineTo(180, 86);
  g.lineTo(164, 134); g.lineTo(212, 72); g.lineTo(186, 72);
  g.closePath(); g.fill();
  // Thanh báo lỗi POWER OFF
  g.fillStyle = '#7f1d1d'; g.fillRect(22, 136, 212, 34);
  g.fillStyle = '#fca5a5'; g.font = 'bold 20px Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('POWER OUTAGE', 128, 153);
  return new THREE.CanvasTexture(c);
}
const generatorPanelTex = createGeneratorPanelTexture();

function createPowerGeneratorMesh() {
  const grp = new THREE.Group();
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.55, metalness: 0.65 });
  const bodyYellow = new THREE.MeshStandardMaterial({ color: 0xd99b18, roughness: 0.45, metalness: 0.35 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardStripeTex, roughness: 0.5, metalness: 0.2 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xb86b35, roughness: 0.35, metalness: 0.72 });
  const panelMat = new THREE.MeshBasicMaterial({ map: generatorPanelTex, fog: false });

  // Đế khung thép + sọc cảnh báo
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 1.18), hazardMat);
  base.position.y = 0.12; grp.add(base);

  // Thân máy phát điện công nghiệp
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.96, 0.96), bodyYellow);
  body.position.y = 0.72; grp.add(body);

  // Nắp thép trên & các khe tản nhiệt
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.14, 1.04), steelDark);
  topCap.position.y = 1.25; grp.add(topCap);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 1.01), steelDark);
    fin.position.set(i * 0.24, 0.74, 0); grp.add(fin);
  }

  // Hai ống xả & cuộn đồng
  [-0.42, 0.42].forEach(ox => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.56, 10), steelDark);
    pipe.position.set(ox, 1.56, -0.22); grp.add(pipe);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 8, 16), copperMat);
    coil.position.set(ox, 0.76, 0.50); grp.add(coil);
  });

  // Bảng điều khiển phát sáng nhẹ (nhìn thấy trong bóng tối cúp điện)
  const frontPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), panelMat);
  frontPanel.position.set(0, 0.76, 0.49); grp.add(frontPanel);
  const backPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), panelMat);
  backPanel.position.set(0, 0.76, -0.49); backPanel.rotation.y = Math.PI; grp.add(backPanel);

  // Đèn báo hiệu đỏ-vàng xoay trên đỉnh (fog: false để hắt sáng xuyên sương mù khi tới gần)
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.14, 12), steelDark);
  beaconBase.position.set(0, 1.38, 0.16); grp.add(beaconBase);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, fog: false });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), beaconMat);
  beacon.position.set(0, 1.54, 0.16); grp.add(beacon);

  const beaconHaloMat = new THREE.MeshBasicMaterial({
    color: 0xff8c1a, transparent: true, opacity: 0.48, fog: false,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const beaconHalo = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), beaconHaloMat);
  beaconHalo.position.set(0, 1.54, 0.16); grp.add(beaconHalo);

  // Vòng sáng vàng cam dưới sàn
  const floorRingMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    fog: false, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const floorRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.36, 28), floorRingMat);
  floorRing.rotation.x = -Math.PI / 2; floorRing.position.y = 0.04; grp.add(floorRing);

  const sign = createNameTagSprite('⚡ MÁY PHÁT ĐIỆN [E]', '#fde047', 2.25, 0.50);
  sign.position.set(0, 2.38, 0); grp.add(sign);

  grp.userData = { beacon, beaconMat, beaconHalo, floorRing };
  return grp;
}

function createSignalTowerMesh() {
  const grp = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.5, emissive: 0x0369a1, emissiveIntensity: 0.55 });
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45, side: THREE.DoubleSide });

  // Đế lục giác + thân trạm phát sóng
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 0.24, 6), frameMat);
  base.position.y = 0.12; grp.add(base);

  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.96, 0.74), frameMat);
  cabinet.position.y = 0.72; grp.add(cabinet);

  // Màn hình sóng nhiễu xanh cyan
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false });
  const screen1 = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.36), screenMat);
  screen1.position.set(0, 0.86, 0.38); grp.add(screen1);
  const screen2 = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.36), screenMat);
  screen2.position.set(0, 0.86, -0.38); screen2.rotation.y = Math.PI; grp.add(screen2);

  // Cột ăng-ten cao vươn lên
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.10, 1.85, 10), frameMat);
  mast.position.y = 2.02; grp.add(mast);

  // Cụm chảo parabol xoay
  const dishGroup = new THREE.Group();
  dishGroup.position.set(0, 2.38, 0);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), dishMat);
  dish.rotation.x = Math.PI * 0.65;
  dishGroup.add(dish);
  const feedRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8), accentMat);
  feedRod.position.set(0, 0.08, 0.22); feedRod.rotation.x = Math.PI * 0.35;
  dishGroup.add(feedRod);
  const feedTip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0x7dd3fc, fog: false }));
  feedTip.position.set(0, 0.15, 0.38);
  dishGroup.add(feedTip);
  grp.add(dishGroup);

  // Đỉnh chớp xanh cyan nổi bật
  const tipOrbMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false });
  const tipOrb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), tipOrbMat);
  tipOrb.position.set(0, 2.98, 0); grp.add(tipOrb);

  // 2 vòng sóng phát tín hiệu lan tỏa
  const waveMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide,
    fog: false, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const waveRing1 = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 24), waveMat);
  waveRing1.rotation.x = -Math.PI / 2; waveRing1.position.y = 2.98; grp.add(waveRing1);
  const waveRing2 = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 24), waveMat.clone());
  waveRing2.rotation.x = -Math.PI / 2; waveRing2.position.y = 2.98; grp.add(waveRing2);

  // Vòng sáng xanh dưới sàn
  const floorRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.25, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.82, side: THREE.DoubleSide,
      fog: false, depthWrite: false, blending: THREE.AdditiveBlending
    })
  );
  floorRing.rotation.x = -Math.PI / 2; floorRing.position.y = 0.04; grp.add(floorRing);

  const sign = createNameTagSprite('📡 MÁY PHÁT TÍN HIỆU [E]', '#7dd3fc', 2.45, 0.50);
  sign.position.set(0, 3.35, 0); grp.add(sign);

  grp.userData = { dishGroup, tipOrb, tipOrbMat, waveRing1, waveRing2, floorRing };
  return grp;
}

// =========================================================================
// BIỂU TƯỢNG DELTA RUNE 3D (UNDERTALE) & CÁNH CỬA BÍ ẨN TRONG MÊ CUNG
// =========================================================================
function buildDeltaRune3D(scale = 1, emissiveHex = 0xf59e0b) {
  const grp = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15, roughness: 0.25, metalness: 0.42,
    emissive: emissiveHex, emissiveIntensity: 0.42
  });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x6b3a07 });

  // Quả cầu trung tâm
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), goldMat);
  orb.scale.set(1, 1, 0.42);
  grp.add(orb);
  const orbRim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 8, 24), outlineMat);
  grp.add(orbRim);

  // Đôi cánh xòe hai bên (giống ảnh Undertale Judgement Hall)
  [-1, 1].forEach(side => {
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -0.10);
    wingShape.quadraticCurveTo(0.28, -0.22, 0.72, -0.02);
    wingShape.quadraticCurveTo(0.88, 0.14, 0.80, 0.36);
    wingShape.quadraticCurveTo(0.56, 0.40, 0.30, 0.24);
    wingShape.quadraticCurveTo(0.14, 0.18, 0, 0.12);
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.14, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 2
    });
    wingGeo.translate(0, 0, -0.07);
    const wing = new THREE.Mesh(wingGeo, goldMat);
    wing.position.set(side * 0.36, 0.06, 0);
    wing.scale.x = side;
    grp.add(wing);
  });

  // 3 tam giác bên dưới (2 tam giác hướng lên, 1 tam giác chính giữa hướng xuống)
  const triDefs = [
    { x: -0.40, y: -0.58, inv: false },
    { x: 0.0,   y: -0.58, inv: true  },
    { x: 0.40,  y: -0.58, inv: false }
  ];
  triDefs.forEach(td => {
    const s = new THREE.Shape();
    if (!td.inv) {
      s.moveTo(0, 0.22); s.lineTo(-0.20, -0.16); s.lineTo(0.20, -0.16); s.closePath();
    } else {
      s.moveTo(-0.20, 0.18); s.lineTo(0.20, 0.18); s.lineTo(0, -0.20); s.closePath();
    }
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.12, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2
    });
    geo.translate(0, 0, -0.06);
    const tri = new THREE.Mesh(geo, goldMat);
    tri.position.set(td.x, td.y, 0);
    grp.add(tri);
  });

  grp.scale.setScalar(scale);
  return grp;
}

function createMysteryDoorMesh() {
  const grp = new THREE.Group();
  const archGold = new THREE.MeshStandardMaterial({ color: 0xd98a16, roughness: 0.38, metalness: 0.35, emissive: 0x5c3004, emissiveIntensity: 0.35 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.6 });
  const purpleDrape = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.65, emissive: 0x3b176e, emissiveIntensity: 0.32 });
  const pearlMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, fog: false });

  // Bệ đá vàng
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.85), archGold);
  step.position.y = 0.08; grp.add(step);

  // Hai trụ khung cửa
  [-0.82, 0.82].forEach(px => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 2.6, 12), archGold);
    col.position.set(px, 1.38, 0); grp.add(col);
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.14, 12), darkTrim);
    baseRing.position.set(px, 0.20, 0); grp.add(baseRing);
    // Rèm tím hoàng gia rủ 2 bên
    const curtain = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 2.25, 10), purpleDrape);
    curtain.position.set(px * 0.78, 1.28, 0.14); grp.add(curtain);
    const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), pearlMat);
    clasp.position.set(px * 0.78, 2.48, 0.18); grp.add(clasp);
  });

  // Thanh vòm trên & rèm võng tím
  const archTop = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.15, 10, 20, Math.PI), archGold);
  archTop.position.set(0, 2.65, 0); grp.add(archTop);
  const swag = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.11, 8, 16, Math.PI), purpleDrape);
  swag.rotation.z = Math.PI; swag.position.set(0, 2.52, 0.16); swag.scale.set(1, 0.45, 0.7); grp.add(swag);

  // Lõi cổng ánh sáng vàng ấm (mời gọi bước vào Hành Lang Phán Xét)
  const portalShape = new THREE.Shape();
  portalShape.moveTo(-0.68, 0);
  portalShape.lineTo(-0.68, 2.50);
  portalShape.absarc(0, 2.50, 0.68, Math.PI, 0, true);
  portalShape.lineTo(0.68, 0);
  portalShape.closePath();
  const portalMat = new THREE.MeshBasicMaterial({
    color: 0xfff3b0, transparent: true, opacity: 0.90, side: THREE.DoubleSide, fog: false
  });
  const portalPane = new THREE.Mesh(new THREE.ShapeGeometry(portalShape, 18), portalMat);
  portalPane.position.set(0, 0.15, 0); grp.add(portalPane);

  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b, transparent: true, opacity: 0.35, side: THREE.DoubleSide,
    fog: false, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const portalAura = new THREE.Mesh(new THREE.ShapeGeometry(portalShape, 18), auraMat);
  portalAura.scale.set(1.16, 1.06, 1); portalAura.position.set(0, 0.12, 0.03); grp.add(portalAura);

  // Biểu tượng Delta Rune vàng trên đỉnh vòm cửa
  const crest = buildDeltaRune3D(0.42, 0xd97706);
  crest.position.set(0, 3.12, 0.16); grp.add(crest);

  // Vòng sáng vàng tím dưới chân cửa
  const floorRing = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.42, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfde047, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      fog: false, depthWrite: false, blending: THREE.AdditiveBlending
    })
  );
  floorRing.rotation.x = -Math.PI / 2; floorRing.position.y = 0.04; grp.add(floorRing);

  const sign = createNameTagSprite('🚪 CÁNH CỬA BÍ ẨN [E]', '#fde047', 2.35, 0.50);
  sign.position.set(0, 3.85, 0); grp.add(sign);

  grp.userData = { portalMat, auraMat, floorRing, crest };
  return grp;
}

// =========================================================================
// HÀNH LANG PHÁN XÉT 3D — UNDERTALE JUDGEMENT HALL / FINAL CORRIDOR
// Dựng theo đúng 3 ảnh mẫu: sàn gạch caro vàng-cam có viền lồng, hàng cột vàng
// đồ sộ, cửa sổ kính màu vòm nhọn mang ấn Delta Rune, tia nắng xiên, bụi vàng,
// rèm tím hoàng gia đính cúc trắng & cửa Phán Xét rực sáng cuối hành lang!
// =========================================================================

function createJudgementFloorTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const half = 256;
  const tiles = [
    { x: 0,    y: 0,    bg: '#ebb338', inner: '#f3ca55', border: '#cf821b' },
    { x: half, y: 0,    bg: '#c85c16', inner: '#b34b10', border: '#e39633' },
    { x: 0,    y: half, bg: '#c85c16', inner: '#b34b10', border: '#e39633' },
    { x: half, y: half, bg: '#ebb338', inner: '#f3ca55', border: '#cf821b' }
  ];
  tiles.forEach(t => {
    g.fillStyle = t.bg; g.fillRect(t.x, t.y, half, half);
    // Viền ngoài tinh tế ngăn từng viên gạch (giống ảnh 2)
    g.strokeStyle = 'rgba(138, 62, 12, 0.55)'; g.lineWidth = 6;
    g.strokeRect(t.x + 3, t.y + 3, half - 6, half - 6);
    // Ô vuông lồng bên trong sắc nét (đặc trưng sàn Judgement Hall ảnh 1 & 2)
    g.fillStyle = t.inner; g.fillRect(t.x + 26, t.y + 26, half - 52, half - 52);
    g.strokeStyle = t.border; g.lineWidth = 7;
    g.strokeRect(t.x + 26, t.y + 26, half - 52, half - 52);
    // Ánh bóng nhẹ của đá cẩm thạch vàng
    const sheen = g.createLinearGradient(t.x, t.y, t.x + half, t.y + half);
    sheen.addColorStop(0, 'rgba(255, 250, 210, 0.16)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(120, 48, 8, 0.10)');
    g.fillStyle = sheen; g.fillRect(t.x, t.y, half, half);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 13.5);
  return tex;
}

function createJudgementWallTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  // Tường vàng hoàng hôn có độ chuyển ấm sâu sang trần nâu cam (không chói lóa)
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#9e530e');
  grad.addColorStop(0.20, '#c88d1e');
  grad.addColorStop(0.58, '#dfb236');
  grad.addColorStop(0.90, '#c99322');
  grad.addColorStop(1, '#9c6212');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 512);
  // Đường chỉ đá mờ tinh tế
  g.strokeStyle = 'rgba(130, 74, 10, 0.12)'; g.lineWidth = 2;
  for (let y = 64; y < 512; y += 64) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

function createJudgementWindowTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 768;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 768);

  // Vẽ khung cắt vòm gothic nhọn (giống ảnh 1 & ảnh 3)
  g.save();
  g.beginPath();
  g.moveTo(34, 748);
  g.lineTo(34, 330);
  g.quadraticCurveTo(34, 110, 256, 22);
  g.quadraticCurveTo(478, 110, 478, 330);
  g.lineTo(478, 748);
  g.closePath();
  g.clip();

  // Ánh sáng mặt trời vàng kem rực rỡ phía sau kính màu
  const bg = g.createRadialGradient(256, 260, 40, 256, 360, 480);
  bg.addColorStop(0, '#fffff2');
  bg.addColorStop(0.45, '#fff6c2');
  bg.addColorStop(0.82, '#ffe57f');
  bg.addColorStop(1, '#f7c948');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 768);

  // Lưới khung chì chia ô kính màu
  g.strokeStyle = '#c49022'; g.lineWidth = 8;
  for (let x = 110; x <= 402; x += 73) {
    g.beginPath(); g.moveTo(x, 20); g.lineTo(x, 750); g.stroke();
  }
  for (let y = 130; y <= 720; y += 84) {
    g.beginPath(); g.moveTo(30, y); g.lineTo(482, y); g.stroke();
  }

  // Ấn Delta Rune bằng kính màu vàng đậm nổi bật giữa ô cửa (y hệt ảnh 1!)
  g.fillStyle = '#f2be22';
  g.strokeStyle = '#92540c';
  g.lineWidth = 7;

  // Quả cầu trung tâm
  g.beginPath(); g.arc(256, 290, 54, 0, Math.PI * 2); g.fill(); g.stroke();

  // Đôi cánh kính màu
  [-1, 1].forEach(s => {
    g.beginPath();
    g.moveTo(256 + s * 64, 272);
    g.quadraticCurveTo(256 + s * 135, 225, 256 + s * 188, 250);
    g.quadraticCurveTo(256 + s * 194, 305, 256 + s * 145, 326);
    g.quadraticCurveTo(256 + s * 98, 336, 256 + s * 64, 314);
    g.closePath(); g.fill(); g.stroke();
  });

  // 3 tam giác bên dưới
  const drawTri = (cx, cy, inv) => {
    g.beginPath();
    if (!inv) { g.moveTo(cx, cy - 38); g.lineTo(cx - 36, cy + 32); g.lineTo(cx + 36, cy + 32); }
    else { g.moveTo(cx - 36, cy - 30); g.lineTo(cx + 36, cy - 30); g.lineTo(cx, cy + 38); }
    g.closePath(); g.fill(); g.stroke();
  };
  drawTri(178, 435, false);
  drawTri(256, 435, true);
  drawTri(334, 435, false);

  g.restore();

  // Đường viền khung vòm nâu vàng đậm ôm ngoài cửa sổ
  g.strokeStyle = '#b47412'; g.lineWidth = 18;
  g.beginPath();
  g.moveTo(34, 748);
  g.lineTo(34, 330);
  g.quadraticCurveTo(34, 110, 256, 22);
  g.quadraticCurveTo(478, 110, 478, 330);
  g.lineTo(478, 748);
  g.closePath(); g.stroke();

  return new THREE.CanvasTexture(c);
}

function createSunbeamTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  const vGrad = g.createLinearGradient(0, 0, 0, 512);
  vGrad.addColorStop(0, 'rgba(255, 248, 196, 0.42)');
  vGrad.addColorStop(0.45, 'rgba(255, 224, 128, 0.24)');
  vGrad.addColorStop(0.85, 'rgba(255, 196, 78, 0.08)');
  vGrad.addColorStop(1, 'rgba(255, 180, 50, 0.0)');
  g.fillStyle = vGrad; g.fillRect(0, 0, 256, 512);

  // Làm mềm hai biên ngang của dải nắng để không bị cạnh cứng
  g.globalCompositeOperation = 'destination-in';
  const hGrad = g.createLinearGradient(0, 0, 256, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.22, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.78, 'rgba(0,0,0,1)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hGrad; g.fillRect(0, 0, 256, 512);
  return new THREE.CanvasTexture(c);
}

function createGoldDustTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 254, 232, 1)');
  grad.addColorStop(0.35, 'rgba(254, 226, 118, 0.78)');
  grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function buildJudgementHall3D() {
  const root = new THREE.Group();
  const originWX = MYSTERY_ORIGIN_X * WORLD_SCALE; // 1250
  const startWZ = MYSTERY_START_Y * WORLD_SCALE;   // 1250
  const endWZ = MYSTERY_END_Y * WORLD_SCALE;       // 1210
  const hallLen = (startWZ - endWZ) + 6.0;         // 46m tổng chiều dài
  const centerWZ = (startWZ + 3.0 + endWZ - 3.0) / 2;
  const hallW = 12.2;
  const hallH = 8.4;

  const floorTex = createJudgementFloorTexture();
  const wallTex = createJudgementWallTexture();
  const winTex = createJudgementWindowTexture();
  const beamTex = createSunbeamTexture();
  const dustTex = createGoldDustTexture();

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.45, metalness: 0.08 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.80, metalness: 0.02 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x6b2506, roughness: 0.88 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xb8620a, roughness: 0.50, metalness: 0.08 });
  const pillarBaseMat = new THREE.MeshStandardMaterial({ color: 0x8a4406, roughness: 0.58 });
  const darkRimMat = new THREE.MeshStandardMaterial({ color: 0x3b1402, roughness: 0.72 });
  const archRibMat = new THREE.MeshStandardMaterial({ color: 0x7c2d08, roughness: 0.68 });
  const winMat = new THREE.MeshBasicMaterial({ map: winTex, transparent: true, fog: false });
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex, transparent: true, opacity: 0.42, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });

  // 1. Sàn gạch caro vàng-cam có viền lồng
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallLen), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(originWX, 0, centerWZ);
  root.add(floor);

  // 2. Trần nâu cam hoàng hôn cao vút
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallLen), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(originWX, hallH, centerWZ);
  root.add(ceil);

  // 3. Tường trái, tường phải + len chân tường tối màu (giống ảnh 3)
  [-1, 1].forEach(side => {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(hallLen, hallH), wallMat);
    wall.position.set(originWX + side * (hallW / 2), hallH / 2, centerWZ);
    wall.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    root.add(wall);

    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, hallLen), darkRimMat);
    baseboard.position.set(originWX + side * (hallW / 2 - 0.09), 0.14, centerWZ);
    root.add(baseboard);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, hallLen), archRibMat);
    cornice.position.set(originWX + side * (hallW / 2 - 0.16), hallH - 0.17, centerWZ);
    root.add(cornice);
  });

  // 4. Tường sau (lối vào sau lưng người chơi) + khung vòm + Delta Rune nhỏ (giống ảnh 1)
  const backZ = startWZ + 3.0;
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallH), wallMat);
  backWall.position.set(originWX, hallH / 2, backZ);
  backWall.rotation.y = Math.PI;
  root.add(backWall);
  const backArch = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.18, 8, 20, Math.PI), pillarMat);
  backArch.position.set(originWX, 3.0, backZ - 0.08); root.add(backArch);
  const backVoid = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.1), new THREE.MeshBasicMaterial({ color: 0x3b1706 }));
  backVoid.position.set(originWX, 1.55, backZ - 0.04); backVoid.rotation.y = Math.PI; root.add(backVoid);
  const backCrest = buildDeltaRune3D(0.42, 0xb45309);
  backCrest.position.set(originWX, 4.95, backZ - 0.12); backCrest.rotation.y = Math.PI; root.add(backCrest);

  // 5. Hàng cột vàng cổ điển 2 bên + Vòm trần liên kết + Cửa sổ kính màu Delta Rune + Tia nắng xiên
  const pillarColliders = []; // Lưu theo game units để va chạm chính xác
  const sunbeams = [];
  const pillarCount = 6;
  const zFirst = startWZ - 2.6;
  const zStep = 6.2;

  for (let i = 0; i < pillarCount; i++) {
    const pz = zFirst - i * zStep;

    // Dầm vòm trần ngang nối kín giữa 2 đầu cột (liền mạch, không lộ chân vòm thừa)
    const ceilingBeam = new THREE.Mesh(new THREE.BoxGeometry(hallW - 0.2, 0.56, 0.78), archRibMat);
    ceilingBeam.position.set(originWX, hallH - 0.28, pz);
    root.add(ceilingBeam);
    const ceilingArch = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.24, 8, 22, Math.PI), archRibMat);
    ceilingArch.position.set(originWX, hallH - 1.35, pz);
    ceilingArch.scale.set(1, 0.34, 1);
    root.add(ceilingArch);

    [-1, 1].forEach(side => {
      const px = originWX + side * 3.85;
      const pGrp = new THREE.Group();
      pGrp.position.set(px, 0, pz);

      // Đế cột bậc thang có viền tối sắc nét (giống ảnh 1 & 2)
      const rimBot = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.84, 0.12, 20), darkRimMat);
      rimBot.position.y = 0.06; pGrp.add(rimBot);
      const step1 = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.77, 0.24, 20), pillarBaseMat);
      step1.position.y = 0.24; pGrp.add(step1);
      const rimMid = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.10, 20), darkRimMat);
      rimMid.position.y = 0.40; pGrp.add(rimMid);
      const step2 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.61, 0.18, 20), pillarBaseMat);
      step2.position.y = 0.54; pGrp.add(step2);

      // Thân cột tròn sừng sững
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.51, hallH - 1.65, 22), pillarMat);
      shaft.position.y = 0.63 + (hallH - 1.65) / 2; pGrp.add(shaft);

      // Đầu cột loe cổ điển nối trần
      const capRing = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.48, 0.36, 20), pillarBaseMat);
      capRing.position.y = hallH - 0.86; pGrp.add(capRing);
      const capTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.52, 1.42), archRibMat);
      capTop.position.y = hallH - 0.42; pGrp.add(capTop);

      root.add(pGrp);
      pillarColliders.push({ x: px / WORLD_SCALE, y: pz / WORLD_SCALE, r: 0.72 / WORLD_SCALE });
    });

    // Cửa sổ kính màu Delta Rune nằm giữa từng cặp cột trên CẢ 2 tường
    const wzWin = pz - zStep * 0.5;
    if (wzWin > endWZ - 0.5) {
      [-1, 1].forEach(side => {
        const wx = originWX + side * (hallW / 2 - 0.06);
        const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 5.2), winMat);
        winMesh.position.set(wx, 4.15, wzWin);
        winMesh.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        root.add(winMesh);

        // Bệ cửa sổ nhô nhẹ tạo chiều sâu 3D
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 3.6), pillarBaseMat);
        sill.position.set(originWX + side * (hallW / 2 - 0.18), 1.52, wzWin);
        root.add(sill);
      });

      // Tia nắng vàng xiên chéo rực rỡ từ cửa sổ trái đổ xuống nền gạch caro (giống ảnh 2 & 3!)
      const beamPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 9.2), beamMat);
      beamPlane.position.set(originWX - 2.55, 3.25, wzWin);
      beamPlane.rotation.set(0, 0, 0.72);
      root.add(beamPlane);

      const beamPlaneDepth = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 9.0), beamMat);
      beamPlaneDepth.position.set(originWX - 2.55, 3.25, wzWin);
      beamPlaneDepth.rotation.set(0, 0.34, 0.72);
      root.add(beamPlaneDepth);
      sunbeams.push(beamPlane, beamPlaneDepth);

      // Vệt nắng vàng mềm hắt lên nền gạch caro
      const floorPatch = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 3.4),
        new THREE.MeshBasicMaterial({
          color: 0xfff0a0, transparent: true, opacity: 0.18,
          depthWrite: false, blending: THREE.AdditiveBlending, fog: false
        })
      );
      floorPatch.rotation.x = -Math.PI / 2;
      floorPatch.position.set(originWX - 0.4, 0.018, wzWin);
      root.add(floorPatch);
    }
  }

  // 6. TƯỜNG CUỐI HÀNH LANG: RÈM TÍM HOÀNG GIA + CÚC TRẮNG + DELTA RUNE 3D + CỬA PHÁN XÉT RỰC SÁNG!
  const farZ = endWZ - 2.4;
  const farWall = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallH), wallMat);
  farWall.position.set(originWX, hallH / 2, farZ);
  root.add(farWall);

  // Quầng hào quang hoàng hôn dịu ấm cuối hành lang (giữ rõ nét rèm tím & Delta Rune)
  const sunsetGlow = new THREE.Mesh(
    new THREE.CircleGeometry(4.8, 32),
    new THREE.MeshBasicMaterial({
      map: dustTex, color: 0xf59e0b, transparent: true, opacity: 0.24,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    })
  );
  sunsetGlow.position.set(originWX, 3.6, farZ + 0.06);
  root.add(sunsetGlow);

  // Rèm nhung tím hoàng gia 2 bên + rèm võng trên + 2 cúc tròn trắng ngọc (chuẩn ảnh 1 góc phải trên!)
  const purpleVelvet = new THREE.MeshStandardMaterial({ color: 0x6b46d9, roughness: 0.56, metalness: 0.04, emissive: 0x2a1466, emissiveIntensity: 0.35 });
  const purpleDark = new THREE.MeshStandardMaterial({ color: 0x45269e, roughness: 0.70, emissive: 0x190945, emissiveIntensity: 0.28 });
  const pearlClaspMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.20, emissive: 0xe2e8f0, emissiveIntensity: 0.25 });

  [-2.85, 2.85].forEach(cx => {
    for (let fold = -1; fold <= 1; fold++) {
      const drape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.30, 6.45, 12),
        fold === 0 ? purpleVelvet : purpleDark
      );
      drape.position.set(originWX + cx + fold * 0.25, 3.22, farZ + 0.48 + (fold === 0 ? 0.08 : 0));
      root.add(drape);
    }
    const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), pearlClaspMat);
    clasp.scale.set(1, 1, 0.65);
    clasp.position.set(originWX + cx, 6.48, farZ + 0.64);
    root.add(clasp);
    const claspOutline = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.038, 8, 22), darkRimMat);
    claspOutline.position.set(originWX + cx, 6.48, farZ + 0.64);
    root.add(claspOutline);
  });

  // Tấm rèm tím rủ võng nối giữa 2 cúc trắng
  const swagShape = new THREE.Shape();
  swagShape.moveTo(-2.85, 0.35);
  swagShape.quadraticCurveTo(0, -0.45, 2.85, 0.35);
  swagShape.lineTo(2.85, -0.35);
  swagShape.quadraticCurveTo(0, -1.55, -2.85, -0.35);
  swagShape.closePath();
  const swagGeo = new THREE.ExtrudeGeometry(swagShape, {
    depth: 0.18, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2
  });
  const swagMesh = new THREE.Mesh(swagGeo, purpleVelvet);
  swagMesh.position.set(originWX, 6.28, farZ + 0.44);
  root.add(swagMesh);

  // Ấn Delta Rune 3D mạ vàng nổi bật, hoàn toàn không bị che khuất phía trên cửa Phán Xét (chuẩn ảnh 1)
  const grandDeltaRune = buildDeltaRune3D(1.06, 0xb45309);
  grandDeltaRune.position.set(originWX, 4.92, farZ + 0.36);
  root.add(grandDeltaRune);

  // Cửa vòm Phán Xét rực sáng ngay chính giữa cuối hành lang (không bị Z-fighting với khung)
  const endPortalShape = new THREE.Shape();
  endPortalShape.moveTo(-1.18, 0);
  endPortalShape.lineTo(-1.18, 2.25);
  endPortalShape.quadraticCurveTo(-1.18, 3.15, 0, 3.52);
  endPortalShape.quadraticCurveTo(1.18, 3.15, 1.18, 2.25);
  endPortalShape.lineTo(1.18, 0);
  endPortalShape.closePath();

  const endFrameGeo = new THREE.ExtrudeGeometry(endPortalShape, {
    depth: 0.20, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.08, bevelSegments: 2
  });
  const endFrame = new THREE.Mesh(endFrameGeo, pillarBaseMat);
  endFrame.scale.set(1.15, 1.05, 1);
  endFrame.position.set(originWX, 0, farZ + 0.04);
  root.add(endFrame);

  const endPortalMat = new THREE.MeshBasicMaterial({
    color: 0xfff7c2, transparent: true, opacity: 0.96, fog: false
  });
  const endPortal = new THREE.Mesh(new THREE.ShapeGeometry(endPortalShape, 20), endPortalMat);
  endPortal.position.set(originWX, 0.02, farZ + 0.38);
  root.add(endPortal);

  const endPortalGlowMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b, transparent: true, opacity: 0.28,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  const endPortalGlow = new THREE.Mesh(new THREE.ShapeGeometry(endPortalShape, 20), endPortalGlowMat);
  endPortalGlow.scale.set(1.18, 1.06, 1);
  endPortalGlow.position.set(originWX, 0.0, farZ + 0.43);
  root.add(endPortalGlow);

  // Vòng sáng vàng chỉ điểm đứng mở cửa ngay trước ngưỡng cửa Phán Xét
  const endFloorRing = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.52, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfde047, transparent: true, opacity: 0.80, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    })
  );
  endFloorRing.rotation.x = -Math.PI / 2;
  endFloorRing.position.set(originWX, 0.03, endWZ);
  root.add(endFloorRing);

  const endSign = createNameTagSprite('✦ MỞ CỬA PHÁN XÉT [E] ✦', '#fef08a', 2.55, 0.48);
  endSign.position.set(originWX, 3.55, farZ + 0.62);
  root.add(endSign);

  // 7. 140 hạt bụi vàng bay lững lờ trong tia nắng hoàng hôn
  const dustCount = 140;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustBase = [];
  for (let i = 0; i < dustCount; i++) {
    const bx = originWX + (Math.random() - 0.5) * (hallW - 1.6);
    const by = 0.4 + Math.random() * (hallH - 1.2);
    const bz = endWZ - 1.0 + Math.random() * (startWZ - endWZ + 2.5);
    dustPositions[i * 3] = bx;
    dustPositions[i * 3 + 1] = by;
    dustPositions[i * 3 + 2] = bz;
    dustBase.push({ bx, by, bz, phase: Math.random() * Math.PI * 2, spd: 0.35 + Math.random() * 0.55 });
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    map: dustTex, color: 0xfff4b0, size: 0.24, transparent: true, opacity: 0.82,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  root.add(dustPoints);

  root.userData = {
    pillarColliders,
    sunbeams,
    sunsetGlow,
    endPortalGlow,
    endPortalGlowMat,
    endFloorRing,
    grandDeltaRune,
    dustPoints,
    dustBase,
    minX: originWX - hallW / 2 + 0.55,
    maxX: originWX + hallW / 2 - 0.55,
    minZ: farZ + 0.9,
    maxZ: backZ - 0.7
  };
  return root;
}

// Bẫy tàng hình của Người Bắt (chỉ Người Bắt nhìn thấy, Người Chạy không thể thấy!)
// Dùng chung geometry tĩnh + hỗ trợ Chế độ mượt (applyTrapQuality: giảm còn 3 draw call đục, 0 additive overdraw)
let _sharedTrapGeos = null;
function getSharedTrapGeos() {
  if (_sharedTrapGeos) return _sharedTrapGeos;
  _sharedTrapGeos = {
    basePlate: new THREE.CylinderGeometry(0.56, 0.64, 0.07, 16),
    jawRim: new THREE.TorusGeometry(0.50, 0.055, 8, 20),
    tooth: new THREE.ConeGeometry(0.055, 0.17, 5),
    core: new THREE.CylinderGeometry(0.20, 0.22, 0.09, 14),
    floorRing: new THREE.RingGeometry(0.62, 0.94, 24)
  };
  return _sharedTrapGeos;
}

function applyTrapQuality(trapGroup, isLow) {
  if (!trapGroup || !trapGroup.userData) return;
  const ud = trapGroup.userData;
  const low = !!isLow;
  if (ud.teethGroup) ud.teethGroup.visible = !low;
  if (ud.floorRing) ud.floorRing.visible = !low;
  if (ud.metalMat) {
    const wantTrans = !low;
    if (ud.metalMat.transparent !== wantTrans) {
      ud.metalMat.transparent = wantTrans;
      ud.metalMat.opacity = low ? 1.0 : 0.90;
      ud.metalMat.needsUpdate = true;
    }
  }
  if (ud.jawMat) {
    const wantTrans = !low;
    if (ud.jawMat.transparent !== wantTrans) {
      ud.jawMat.transparent = wantTrans;
      ud.jawMat.opacity = low ? 1.0 : 0.92;
      ud.jawMat.needsUpdate = true;
    }
  }
  if (ud.coreMat) {
    const wantTrans = !low;
    if (ud.coreMat.transparent !== wantTrans) {
      ud.coreMat.transparent = wantTrans;
      ud.coreMat.opacity = low ? 1.0 : 0.88;
      ud.coreMat.needsUpdate = true;
    }
  }
}

function createSeekerTrapMesh() {
  const g = new THREE.Group();
  const geos = getSharedTrapGeos();

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x3b1219, roughness: 0.35, metalness: 0.72, transparent: true, opacity: 0.90
  });
  const jawMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db, roughness: 0.25, metalness: 0.85, transparent: true, opacity: 0.92
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xff2a48, transparent: true, opacity: 0.88, fog: false
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff3b5c, transparent: true, opacity: 0.62, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });

  // Đế đĩa bẫy kẹp thép
  const basePlate = new THREE.Mesh(geos.basePlate, metalMat);
  basePlate.position.y = 0.04;
  g.add(basePlate);

  // Vòng kẹp hai bên + răng cưa sắc bén (gói gọn trong teethGroup để tắt nhanh ở Chế độ mượt)
  const jawRim = new THREE.Mesh(geos.jawRim, jawMat);
  jawRim.rotation.x = Math.PI / 2;
  jawRim.position.y = 0.11;
  g.add(jawRim);

  const teethGroup = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tooth = new THREE.Mesh(geos.tooth, jawMat);
    tooth.position.set(Math.cos(a) * 0.48, 0.20, Math.sin(a) * 0.48);
    teethGroup.add(tooth);
  }
  g.add(teethGroup);

  // Tâm cảm biến phát sáng đỏ
  const core = new THREE.Mesh(geos.core, coreMat);
  core.position.y = 0.09;
  g.add(core);

  // Vòng aura cảnh báo trên sàn (chỉ hiện cho Người Bắt ở chế độ thường)
  const floorRing = new THREE.Mesh(geos.floorRing, ringMat);
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.03;
  g.add(floorRing);

  // Nhãn mini nổi để Người Bắt dễ thấy từ xa qua hành lang
  const badge = createNameTagSprite('🪤 BẪY', '#fda4af', 1.15, 0.30);
  badge.position.set(0, 0.92, 0);
  g.add(badge);

  g.userData = { core, coreMat, floorRing, ringMat, badge, teethGroup, metalMat, jawMat };
  return g;
}
