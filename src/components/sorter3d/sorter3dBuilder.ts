import * as THREE from 'three';
import type { CameraPresetId, SorterMachinePreset } from '@/types/sorter3d';

export interface AndonLightMaterials {
  red: THREE.MeshStandardMaterial;
  amber: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
}

export interface MachineRigRefs {
  root: THREE.Group;
  shroudMeshes: THREE.Mesh[];
  vibratorMeshes: THREE.Mesh[];
  wiperMeshes: THREE.Mesh[];
  dustOverlayMaterials: THREE.MeshBasicMaterial[];
  beltTextures: THREE.CanvasTexture[];
  rollerMeshes: THREE.Mesh[];
  andonLights: AndonLightMaterials[];
  nozzlePositionsStage1: THREE.Vector3[];
  nozzlePositionsStage2: THREE.Vector3[];
  scanLineYStage1: number;
  scanLineYStage2: number;
  ejectYStage1: number;
  ejectYStage2: number;
  chuteSpanX: number;
  chuteCentersX: number[];
  /** For belt & dual_stage stepped belts, explicit kinematic waypoints */
  stage1BeltStartX: number;
  stage1BeltEndX: number;
  stage1BeltY: number;
  stage1SplitterX: number;
  stage2BeltStartX: number;
  stage2BeltEndX: number;
  stage2BeltY: number;
  stage2SplitterX: number;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

/**
 * Generates a tileable procedural brushed 304 stainless steel bump texture.
 */
export function createBrushedSteelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#848484';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const shade = 118 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 480; i++) {
    const y = Math.floor(Math.random() * 256);
    const x = Math.floor(Math.random() * 256);
    const w = 28 + Math.floor(Math.random() * 110);
    const alpha = 0.08 + Math.random() * 0.14;
    ctx.fillStyle =
      Math.random() > 0.5
        ? `rgba(250,252,255,${alpha})`
        : `rgba(25,35,50,${alpha})`;
    ctx.fillRect(x, y, w, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a subtle industrial epoxy factory floor tile texture with safety border accents.
 */
export function createFactoryFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#182232';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle epoxy concrete micro-speckle
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = Math.random() > 0.5 ? 255 : 10;
    ctx.fillStyle = `rgba(${v},${v},${v},0.025)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Clean expansion joint lines (2x2 industrial concrete tiles)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 510, 510);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a tileable procedural conveyor belt albedo texture (food-grade PU blue/ivory for BS/P-LQL5/LM2, dark grip belt for BF).
 */
export function createConveyorBeltTexture(
  variant: 'food_blue' | 'food_white' | 'heavy_dark',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base =
    variant === 'heavy_dark'
      ? '#1f2937'
      : variant === 'food_white'
        ? '#e8eef5'
        : '#1d4ed8';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Fine transverse conveyor ribs for unmistakable speed read
  const stripeStep = 16;
  for (let y = 0; y < 256; y += stripeStep) {
    ctx.fillStyle =
      variant === 'food_white'
        ? 'rgba(15, 23, 42, 0.08)'
        : 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle =
      variant === 'food_white'
        ? 'rgba(255, 255, 255, 0.45)'
        : 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(0, y + 2, 256, 2);
  }

  // Longitudinal tracking lanes
  ctx.strokeStyle =
    variant === 'food_white'
      ? 'rgba(0, 86, 179, 0.22)'
      : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 32; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates an authentic Hopphat Technologies white powder-coated front optical hood fascia texture
 * inspired directly by hopphattech.vn (RC5, PA10-GV, P-LQL5, LM2, LMS4):
 * - Satin white panel with subtle recessed seam
 * - Signature blue Hopphat curved-arc logo + model designation
 * - Signature crimson-red segmented horizontal stripe across the optical hood
 * - Optional vertical crimson-red + forest-green accent bars near the HMI bezel
 */
export function createHopphatFasciaTexture(
  shortCode: string,
  subtitle: string,
  includeGreenRedStripes: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Clean satin white powder coat background
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#f5f7fa');
  grad.addColorStop(1, '#e6ecf2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Top & bottom machined panel seam lines
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 1024, 4);
  ctx.fillRect(0, 250, 1024, 6);

  // Signature Hopphat Blue Swoosh Logo (left side)
  ctx.save();
  ctx.strokeStyle = '#0056b3';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(82, 92, 46, Math.PI * 0.52, Math.PI * 1.48);
  ctx.stroke();

  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(86, 88, 38, Math.PI * 0.85, Math.PI * 1.45);
  ctx.stroke();

  ctx.fillStyle = '#0b3b75';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.fillText('Hopphat', 62, 104);

  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('TECHNOLOGIES', 120, 124);
  ctx.restore();

  // Vertical divider + Crisp Model Badge (like "RC5 COLOR SORTER" / "P-LQL5" / "LM2")
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(262, 58, 3, 72);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(shortCode, 282, 98);

  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(subtitle.toUpperCase(), 284, 124);

  // Signature Hopphat Horizontal Crimson-Red Segmented Stripe (iconic across RC5, P-LQL5, LM2, LMS4)
  ctx.fillStyle = '#c81e2b';
  let sx = 48;
  const endX = includeGreenRedStripes ? 740 : 940;
  while (sx < endX) {
    const segW = sx === 48 ? 170 : 58;
    ctx.fillRect(sx, 166, Math.min(segW, endX - sx), 14);
    sx += segW + 18;
  }

  // Subtle metallic grey hairline underneath red stripe
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(48, 190, endX - 48, 4);

  // Signature Vertical Crimson-Red + Forest-Green Stripes (as seen on hopphattech.vn chute sorters)
  if (includeGreenRedStripes) {
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(776, 18, 22, 220);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(808, 18, 22, 220);
    ctx.fillStyle = '#334155';
    ctx.fillRect(840, 18, 8, 220);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a realistic miniature AMD Linux AI HMI touchscreen UI canvas texture
 * for the physical 3D touchscreen mounted on the machine body.
 */
export function createEmbeddedHmiTexture(
  modelCode: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  // Deep AMD Industrial Blue screen background
  const bg = ctx.createLinearGradient(0, 0, 0, 384);
  bg.addColorStop(0, '#0a254d');
  bg.addColorStop(1, '#0e3b75');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 384);

  // Top Status Bar
  ctx.fillStyle = '#061a38';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('AMD 安美达', 14, 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(modelCode, 150, 27);
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('0.705 MPa', 402, 27);

  // Live Optical Waveform Monitor Preview Box
  ctx.fillStyle = '#041226';
  ctx.fillRect(16, 54, 480, 92);
  ctx.strokeStyle = '#1e4e8c';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 54, 480, 92);

  // Waveform lines (R/G/B)
  const drawWave = (color: string, baseY: number, amp: number, phase: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 22; x < 490; x += 6) {
      const t = (x - 22) / 468;
      const w =
        Math.sin(t * Math.PI * 2 + phase) * amp +
        Math.sin(t * Math.PI * 7) * 5;
      const y = baseY + w;
      if (x === 22) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  drawWave('#ef4444', 96, 12, 0.2);
  drawWave('#22c55e', 102, 10, 0.9);
  drawWave('#38bdf8', 88, 16, 1.5);

  // 6 Industrial Function Tiles (2x3)
  const labels = ['Độ nhạy AI', 'Cấp liệu', 'Súng hơi', 'Lau kính', 'Test Van', 'Sóng nền'];
  const tileColors = ['#0284c7', '#2563eb', '#0d9488', '#0891b2', '#4f46e5', '#1d4ed8'];
  for (let i = 0; i < 6; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const tx = 16 + col * 164;
    const ty = 160 + row * 78;
    ctx.fillStyle = tileColors[i];
    ctx.fillRect(tx, ty, 152, 66);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx, ty, 152, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(labels[i], tx + 16, ty + 40);
  }

  // Bottom Control Bar
  ctx.fillStyle = '#05152d';
  ctx.fillRect(0, 326, 512, 58);
  ctx.fillStyle = '#059669';
  ctx.fillRect(16, 336, 148, 38);
  ctx.fillStyle = '#0056b3';
  ctx.fillRect(182, 336, 148, 38);
  ctx.fillRect(348, 336, 148, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('RUN / START', 38, 360);
  ctx.fillText('FEEDER ON', 210, 360);
  ctx.fillText('EJECTOR ON', 372, 360);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates an analog pneumatic pressure gauge dial texture (0 - 1.0 MPa).
 */
export function createPressureGaugeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Green safe pressure arc (0.6 - 0.8 MPa)
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(64, 64, 44, -Math.PI * 0.35, Math.PI * 0.1);
  ctx.stroke();

  // Red overpressure arc
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(64, 64, 44, Math.PI * 0.12, Math.PI * 0.32);
  ctx.stroke();

  // Needle pointing at 0.70 MPa
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(96, 44);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(64, 64, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('MPa', 48, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a soft radial contact shadow disc for grounding the industrial machine on the factory floor.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.78)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.38)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Generates an organic curved kernel geometry (kidney-curved cashew or plump oval bean) for InstancedMesh.
 */
export function createKernelGeometry(curved: boolean): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.052, 12, 9);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    if (curved) {
      // Authentic cashew kidney silhouette: fuller head, curved waist, tapered tail
      const normX = x / 0.052; // -1..1
      const bend = normX * normX * 0.022;
      y += bend;
      const taper = 1.0 - 0.22 * Math.max(0, normX);
      y *= taper;
      z *= 0.82 * taper;
    } else {
      // Coffee bean / grain subtle flat underside
      if (y < 0) y *= 0.68;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Returns calibrated camera presets tailored to each machine's real-world Hopphat silhouette.
 */
export function getCameraPresetForMachine(
  preset: SorterMachinePreset,
  camId: CameraPresetId,
): { pos: [number, number, number]; target: [number, number, number] } {
  if (preset.architecture === 'belt') {
    switch (camId) {
      case 'optical':
        return { pos: [2.15, 2.55, 2.35], target: [0.85, 1.85, 0.0] };
      case 'ejector':
        return { pos: [2.75, 1.85, 1.95], target: [1.18, 1.42, 0.0] };
      case 'chute_out':
        return { pos: [2.85, 1.15, 2.15], target: [1.22, 0.62, 0.0] };
      default:
        return { pos: [4.55, 3.25, 4.95], target: [0.05, 1.52, 0.0] };
    }
  }

  if (preset.architecture === 'dual_stage') {
    // Stepped 2-tier P-LQL5 horizontal belt machine (matches hopphattech.vn/p-lql5!)
    switch (camId) {
      case 'optical':
        return { pos: [0.85, 3.25, 3.05], target: [-0.25, 2.55, 0.0] };
      case 'ejector':
        return { pos: [3.35, 1.95, 2.65], target: [1.65, 1.32, 0.0] };
      case 'chute_out':
        return { pos: [3.2, 1.15, 2.75], target: [1.55, 0.58, 0.0] };
      default:
        return { pos: [5.15, 3.6, 6.45], target: [0.15, 1.75, 0.0] };
    }
  }

  // Compact LM2 slow-belt/2-chute (matches hopphattech.vn/lm2)
  if (preset.id === 'AMD_LM2') {
    switch (camId) {
      case 'optical':
        return { pos: [1.75, 2.25, 2.25], target: [0.0, 1.85, 0.05] };
      case 'ejector':
        return { pos: [1.75, 1.58, 2.1], target: [0.0, 1.38, 0.08] };
      case 'chute_out':
        return { pos: [1.95, 1.05, 2.25], target: [0.0, 0.72, 0.05] };
      default:
        return { pos: [3.25, 2.45, 3.95], target: [0.0, 1.48, 0.0] };
    }
  }

  // Standard Slanted Chute Sorters (RC5 5-chute & NY3-E 3-chute — matches hopphattech.vn/rc5!)
  const wScale = preset.chuteCount >= 5 ? 1.12 : 0.94;
  switch (camId) {
    case 'optical':
      return { pos: [1.95 * wScale, 2.42, 2.65], target: [0, 1.92, 0.16] };
    case 'ejector':
      return { pos: [1.85 * wScale, 1.68, 2.4], target: [0, 1.42, 0.18] };
    case 'chute_out':
      return { pos: [2.05 * wScale, 1.05, 2.55], target: [0, 0.65, 0.16] };
    default:
      return { pos: [3.85 * wScale, 2.85, 4.95], target: [0, 1.62, 0.0] };
  }
}

/**
 * Builds a realistic, composite procedural 3D industrial color sorter matching
 * real Hopphat Technologies / AMD hardware silhouettes from hopphattech.vn.
 */
export function buildSorterMachine3D(
  preset: SorterMachinePreset,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
): MachineRigRefs {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const brushedTex = trackTex(createBrushedSteelTexture(maxAnisotropy));
  const gaugeTex = trackTex(createPressureGaugeTexture(maxAnisotropy));
  const hmiTex = trackTex(createEmbeddedHmiTexture(preset.code, maxAnisotropy));

  // ==================== AUTHENTIC INDUSTRIAL PBR MATERIALS ====================
  // Satin white powder-coated sheet metal (signature Hopphat RC5 / NY3-E / P-LQL5 / LM2 optical hood)
  const whitePowderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      metalness: 0.1,
      roughness: 0.32,
    }),
  );

  // Brushed 304 Food-Grade Stainless Steel (hoppers, chutes, tubular frames, discharge cones)
  const inoxMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6dee8,
      metalness: 0.88,
      roughness: 0.24,
      bumpMap: brushedTex,
      bumpScale: 0.008,
    }),
  );

  // Mirror-polished stainless steel (inclined chute bed & V-discharge hoppers)
  const chutePlateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8eff7,
      metalness: 0.94,
      roughness: 0.14,
      bumpMap: brushedTex,
      bumpScale: 0.004,
    }),
  );

  // Matte Charcoal Structural Steel (signature RC5/NY3-E structural frame & chute housing)
  const charcoalFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262d38,
      metalness: 0.42,
      roughness: 0.56,
    }),
  );

  // Heavy Matte Black Anti-Vibration Rubber (signature tall conical boots on P-LQL5, LM2, BS/BF)
  const rubberBootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14171c,
      metalness: 0.06,
      roughness: 0.84,
    }),
  );

  // Anodized AMD Industrial Blue (ejector manifold blocks & accents)
  const amdBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0056b3,
      metalness: 0.36,
      roughness: 0.34,
    }),
  );

  // Signature Hopphat Crimson Red Accent
  const hopphatRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc81e2b,
      metalness: 0.18,
      roughness: 0.35,
    }),
  );

  // Machined Brass (high-frequency solenoid ejector nozzles & pneumatic fittings)
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdba844,
      metalness: 0.9,
      roughness: 0.22,
    }),
  );

  // Blue Polyurethane Pneumatic Air Tube
  const airTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      metalness: 0.08,
      roughness: 0.32,
    }),
  );

  // Camera Optical Lens Barrel & Blue AR Glass
  const lensBarrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.65,
      roughness: 0.28,
    }),
  );
  const lensGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      metalness: 0.9,
      roughness: 0.06,
    }),
  );

  // Optical Chamber Tempered Inspection Glass
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      metalness: 0.04,
      roughness: 0.06,
      transparent: true,
      opacity: isSoftwareGl ? 0.24 : 0.2,
      transmission: isSoftwareGl ? 0 : 0.65,
      ior: 1.52,
      depthWrite: false,
    }),
  );

  // Polycarbonate FRL Filter Bowl Glass
  const bowlGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.38,
      roughness: 0.1,
      metalness: 0.1,
      depthWrite: false,
    }),
  );

  // High-CRI Optical Chamber LED Light Bar
  const ledMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: preset.ledAccentHex,
      emissive: new THREE.Color(preset.ledAccentHex),
      emissiveIntensity: 2.0,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );

  // Subtle Optical Scan Plane
  const laserPlaneMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Embedded 3D HMI Screen Glass
  const embeddedHmiMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hmiTex,
      emissiveMap: hmiTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.62,
      roughness: 0.14,
      metalness: 0.08,
    }),
  );

  const gaugeDialMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gaugeTex,
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.05,
    }),
  );

  const goodOutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x059669,
      metalness: 0.22,
      roughness: 0.45,
    }),
  );

  const rejectOutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      metalness: 0.22,
      roughness: 0.45,
    }),
  );

  const wiperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.55,
      roughness: 0.35,
    }),
  );

  const eStopYellowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.35,
      metalness: 0.1,
    }),
  );
  const startGreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      emissive: 0x16a34a,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  const stopRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xdc2626,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
  );

  const shroudMeshes: THREE.Mesh[] = [];
  const vibratorMeshes: THREE.Mesh[] = [];
  const wiperMeshes: THREE.Mesh[] = [];
  const dustOverlayMaterials: THREE.MeshBasicMaterial[] = [];
  const beltTextures: THREE.CanvasTexture[] = [];
  const rollerMeshes: THREE.Mesh[] = [];
  const andonLights: AndonLightMaterials[] = [];
  const nozzlePositionsStage1: THREE.Vector3[] = [];
  const nozzlePositionsStage2: THREE.Vector3[] = [];

  const addMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    isShroud = false,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = !isSoftwareGl && !isShroud;
    m.receiveShadow = !isSoftwareGl;
    root.add(m);
    if (isShroud) {
      const cloneMat = (mat as THREE.MeshStandardMaterial).clone();
      trackMat(cloneMat);
      m.material = cloneMat;
      m.userData.baseOpacity = 1;
      shroudMeshes.push(m);
    }
    return m;
  };

  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    isShroud = false,
  ): THREE.Mesh => addMesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, isShroud);

  /**
   * Reusable 3-Tier Industrial Andon Signal Tower Light (Red / Amber / Green)
   * seen atop Hopphat P-LQL5, LMS4, BS/BF, and RC machines.
   */
  const addAndonTower = (x: number, y: number, z: number) => {
    const pole = addMesh(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 10), inoxMat, x, y + 0.12, z);
    void pole;
    addMesh(new THREE.CylinderGeometry(0.042, 0.046, 0.04, 14), charcoalFrameMat, x, y + 0.24, z);

    const greenMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x22c55e,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      }),
    );
    const amberMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.12,
        roughness: 0.2,
      }),
    );
    const redMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.12,
        roughness: 0.2,
      }),
    );

    const tierGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.068, 14);
    addMesh(tierGeo.clone(), greenMat, x, y + 0.295, z);
    addMesh(tierGeo.clone(), amberMat, x, y + 0.365, z);
    addMesh(tierGeo.clone(), redMat, x, y + 0.435, z);
    addMesh(new THREE.CylinderGeometry(0.036, 0.04, 0.025, 14), whitePowderMat, x, y + 0.482, z);

    andonLights.push({ red: redMat, amber: amberMat, green: greenMat });
  };

  /**
   * Reusable Twin Pneumatic Air Filter / Water Separator (FRL) + Pressure Gauge + Blue PU Tubes
   * seen mounted on the right flank of real Hopphat sorters.
   */
  const addPneumaticFrlUnit = (
    x: number,
    y: number,
    z: number,
    manifoldTarget: THREE.Vector3,
  ) => {
    // Aluminum mounting bracket + manifold header
    addBox(0.26, 0.07, 0.12, charcoalFrameMat, x, y + 0.14, z);
    // Two transparent polycarbonate filter bowls with internal bronze elements
    for (const dx of [-0.065, 0.065]) {
      addMesh(new THREE.CylinderGeometry(0.042, 0.038, 0.22, 14), bowlGlassMat, x + dx, y, z);
      addMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 10), brassMat, x + dx, y + 0.02, z);
      addMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.025, 12), charcoalFrameMat, x + dx, y - 0.11, z);
    }
    // Pressure regulator adjustment knob on top
    addMesh(new THREE.CylinderGeometry(0.028, 0.032, 0.07, 12), charcoalFrameMat, x - 0.065, y + 0.21, z);
    // Analog pressure gauge facing +Z
    const gaugeBody = addMesh(new THREE.CylinderGeometry(0.048, 0.048, 0.03, 16), inoxMat, x + 0.065, y + 0.18, z + 0.055);
    gaugeBody.rotation.x = Math.PI / 2;
    const dial = addMesh(new THREE.CircleGeometry(0.042, 16), gaugeDialMat, x + 0.065, y + 0.18, z + 0.072);
    void dial;

    // Curved blue polyurethane pneumatic feed hoses to the ejector manifold
    const curve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x + 0.065, y + 0.16, z - 0.02),
      new THREE.Vector3(x + 0.12, y + 0.42, z - 0.12),
      new THREE.Vector3((x + manifoldTarget.x) * 0.5, manifoldTarget.y + 0.12, manifoldTarget.z),
      manifoldTarget.clone(),
    ]);
    addMesh(new THREE.TubeGeometry(curve1, 18, 0.015, 8, false), airTubeMat, 0, 0, 0);
  };

  /**
   * Signature Tall Black Tapered Conical Anti-Vibration Rubber Boots (P-LQL5, LM2, LMS4, LQ4).
   */
  const addConicalRubberBoot = (x: number, z: number, height = 0.52) => {
    // Bottom wide rubber grip pad
    addMesh(new THREE.CylinderGeometry(0.095, 0.105, 0.04, 14), rubberBootMat, x, 0.02, z);
    // Tall tapered conical black anti-vibration boot
    addMesh(new THREE.CylinderGeometry(0.048, 0.092, height - 0.08, 14), rubberBootMat, x, 0.04 + (height - 0.08) / 2, z);
    // Stainless steel threaded top collar
    addMesh(new THREE.CylinderGeometry(0.056, 0.056, 0.045, 14), inoxMat, x, height - 0.02, z);
  };

  /**
   * Reusable Embedded 3D HMI Touchscreen Panel + E-Stop + Physical Start/Stop Pushbuttons.
   */
  const addEmbeddedHmiBezel = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotX = 0,
    rotY = 0,
  ) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.set(rotX, rotY, 0);

    const bezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.07, h + 0.07, 0.04)), charcoalFrameMat);
    grp.add(bezel);
    const screen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), embeddedHmiMat);
    screen.position.z = 0.022;
    grp.add(screen);

    // Physical Start (Green), Stop (Red) and E-Stop Mushroom Button right beside screen
    const btnX = w / 2 + 0.085;
    const gBtn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 12)), startGreenMat);
    gBtn.rotation.x = Math.PI / 2;
    gBtn.position.set(btnX, 0.07, 0.016);
    grp.add(gBtn);

    const rBtn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 12)), stopRedMat);
    rBtn.rotation.x = Math.PI / 2;
    rBtn.position.set(btnX, 0.015, 0.016);
    grp.add(rBtn);

    const eBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.056, 0.022)), eStopYellowMat);
    eBase.position.set(btnX, -0.065, 0.012);
    grp.add(eBase);
    const eCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.018, 0.026, 12)), hopphatRedMat);
    eCap.rotation.x = Math.PI / 2;
    eCap.position.set(btnX, -0.065, 0.032);
    grp.add(eCap);

    root.add(grp);
  };

  /**
   * Reusable Internal Multi-Camera Lens Array (visible behind inspection glass & in X-Ray mode).
   */
  const addCameraLensRow = (
    count: number,
    span: number,
    axis: 'x' | 'z',
    cx: number,
    cy: number,
    cz: number,
    aimDir: 'z_neg' | 'z_pos' | 'down',
  ) => {
    const barrelGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.11, 14));
    const glassGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 14));
    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
      const offset = frac * span;
      const px = axis === 'x' ? cx + offset : cx;
      const pz = axis === 'z' ? cz + offset : cz;
      const b = new THREE.Mesh(barrelGeo, lensBarrelMat);
      const l = new THREE.Mesh(glassGeo, lensGlassMat);
      if (aimDir === 'z_neg' || aimDir === 'z_pos') {
        b.rotation.x = Math.PI / 2;
        l.rotation.x = Math.PI / 2;
        b.position.set(px, cy, pz);
        l.position.set(px, cy, pz + (aimDir === 'z_neg' ? -0.056 : 0.056));
      } else {
        b.position.set(px, cy, pz);
        l.position.set(px, cy - 0.056, pz);
      }
      root.add(b, l);
    }
  };

  let scanLineYStage1 = 1.9;
  let scanLineYStage2 = 1.15;
  let ejectYStage1 = 1.48;
  let ejectYStage2 = 0.88;
  let chuteSpanX = 1.6;
  const chuteCentersX: number[] = [];

  // Default belt waypoints (populated accurately for belt & dual_stage)
  let stage1BeltStartX = -1.12;
  let stage1BeltEndX = 0.96;
  let stage1BeltY = 2.02;
  let stage1SplitterX = 1.44;
  let stage2BeltStartX = 0.25;
  let stage2BeltEndX = 1.65;
  let stage2BeltY = 1.28;
  let stage2SplitterX = 2.1;

  if (preset.architecture === 'belt') {
    /* ========================================================================
     * HORIZONTAL WIDE BELT ARCHITECTURE (Matches Hopphat LMS4 / LQ4 / BS1200 / BF1200)
     * ======================================================================== */
    const isHeavyBf = preset.id === 'AMD_BF1200';
    const beltD = isHeavyBf ? 1.48 : 1.32;
    const beltY = 1.92;
    stage1BeltStartX = -1.25;
    stage1BeltEndX = 0.92;
    stage1BeltY = beltY + 0.14;
    stage1SplitterX = 1.42;
    chuteSpanX = beltD * 0.82;
    chuteCentersX.push(0);

    // 6 Tall Black Conical Rubber Boots + Tubular 304 Stainless Frame (signature Hopphat belt chassis!)
    const legX = [-1.62, -0.15, 1.38];
    const legZ = [-beltD / 2 - 0.1, beltD / 2 + 0.1];
    for (const lx of legX) {
      for (const lz of legZ) {
        addConicalRubberBoot(lx, lz, 0.48);
        addBox(0.085, 1.45, 0.085, inoxMat, lx, 1.18, lz);
      }
    }
    // Lower horizontal stainless crossbeams & tie-bars
    addBox(3.15, 0.08, 0.08, inoxMat, -0.12, 0.56, legZ[0]);
    addBox(3.15, 0.08, 0.08, inoxMat, -0.12, 0.56, legZ[1]);
    for (const lx of legX) {
      addBox(0.08, 0.08, beltD + 0.22, inoxMat, lx, 0.56, 0);
    }

    // Main horizontal brushed 304 stainless conveyor side rails
    addBox(2.85, 0.22, 0.1, inoxMat, -0.18, beltY - 0.04, beltD / 2 + 0.08, true);
    addBox(2.85, 0.22, 0.1, inoxMat, -0.18, beltY - 0.04, -beltD / 2 - 0.08, true);

    // Side AC Inverter Drive Motor Housing
    const motor = addMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.34, 16), charcoalFrameMat, -1.28, beltY - 0.45, beltD / 2 + 0.16);
    motor.rotation.x = Math.PI / 2;
    addBox(0.18, 0.18, 0.14, amdBlueMat, -1.28, beltY - 0.28, beltD / 2 + 0.16);

    // Left Elevated Stainless Feed Hopper + 4 Vibrator Spreader Channels + Protective Guard Cage
    addBox(0.86, 0.66, beltD * 0.88, inoxMat, -1.36, beltY + 0.92, 0, true);
    addBox(0.94, 0.07, beltD * 0.94, charcoalFrameMat, -1.36, beltY + 1.26, 0);
    // Guard cage vertical stainless posts around hopper
    for (const gx of [-1.72, -0.94]) {
      for (const gz of [-beltD / 2 - 0.04, beltD / 2 + 0.04]) {
        addBox(0.04, 1.32, 0.04, inoxMat, gx, beltY + 0.65, gz);
      }
    }
    const vibTray = addBox(0.76, 0.06, beltD * 0.84, chutePlateMat, -1.14, beltY + 0.38, 0);
    vibTray.rotation.z = -0.2;
    vibratorMeshes.push(vibTray);

    // Rotating Machined Head & Tail Rollers
    const rollerGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.12, beltD + 0.04, 20));
    rollerGeo.rotateX(Math.PI / 2);
    const rearRoller = new THREE.Mesh(rollerGeo, inoxMat);
    rearRoller.position.set(-1.38, beltY - 0.02, 0);
    root.add(rearRoller);
    const frontRoller = new THREE.Mesh(rollerGeo, inoxMat);
    frontRoller.position.set(0.88, beltY - 0.02, 0);
    root.add(frontRoller);
    rollerMeshes.push(rearRoller, frontRoller);

    // Scrolling Procedural Conveyor Belt Surface
    const bTex = trackTex(
      createConveyorBeltTexture(isHeavyBf ? 'heavy_dark' : 'food_blue', maxAnisotropy),
    );
    beltTextures.push(bTex);
    const beltMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: bTex,
        color: 0xffffff,
        roughness: isHeavyBf ? 0.78 : 0.4,
        metalness: 0.05,
      }),
    );
    addBox(2.28, 0.055, beltD, beltMat, -0.25, beltY + 0.085, 0);

    // Signature Hopphat Satin-White Optical Camera Gantry Hood at discharge end
    addBox(0.96, 0.84, beltD + 0.28, whitePowderMat, 1.06, beltY + 0.56, 0, true);
    // Front & Back Fascia Decals with Hopphat Swoosh + Red Segmented Stripe
    const fasciaTex = trackTex(
      createHopphatFasciaTexture(
        preset.shortName,
        isHeavyBf ? 'HEAVY BELT SORTER · 256 LD' : 'OPTICAL BELT SORTER · 192 LD',
        false,
        maxAnisotropy,
      ),
    );
    const fasciaMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: fasciaTex,
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const frontFascia = addMesh(
      new THREE.PlaneGeometry(0.94, 0.34),
      fasciaMat,
      1.06,
      beltY + 0.72,
      beltD / 2 + 0.146,
    );
    void frontFascia;
    // Red racing trim band along side of optical box
    addBox(0.98, 0.045, beltD + 0.3, hopphatRedMat, 1.06, beltY + 0.94, 0);

    // 3-Tier Industrial Andon Signal Tower Light on top of Optical Gantry
    addAndonTower(1.18, beltY + 0.98, beltD / 2 - 0.12);

    // Internal Optical Camera Array (8 HD Cameras) + Glowing Dual LED Bars
    addCameraLensRow(4, beltD * 0.74, 'z', 1.02, beltY + 0.42, 0, 'down');
    addBox(0.11, 0.06, beltD * 0.92, ledMat, 1.14, beltY + 0.32, 0);
    addBox(0.11, 0.06, beltD * 0.92, ledMat, 0.94, beltY - 0.34, 0);

    // Tempered Optical Glass + Dynamic Dust Layer + 3D Wiper Bar
    const glassPane = addMesh(new THREE.PlaneGeometry(0.46, beltD * 0.92), glassMat, 1.08, beltY + 0.06, 0);
    glassPane.rotation.y = Math.PI / 2;
    glassPane.renderOrder = 3;

    const dustMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd6c7b2,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    dustOverlayMaterials.push(dustMat);
    const dustPane = addMesh(new THREE.PlaneGeometry(0.44, beltD * 0.9), dustMat, 1.1, beltY + 0.06, 0);
    dustPane.rotation.y = Math.PI / 2;
    dustPane.renderOrder = 4;

    const wiper = addBox(0.05, 0.05, 0.12, wiperMat, 1.11, beltY + 0.12, 0);
    wiperMeshes.push(wiper);

    // Optical Scan Plane & Ejector Manifold
    scanLineYStage1 = 1.68;
    ejectYStage1 = 1.36;
    const scanPlane = addMesh(new THREE.PlaneGeometry(0.42, beltD * 0.92), laserPlaneMat, 1.16, scanLineYStage1, 0);
    scanPlane.rotation.x = Math.PI / 2;

    addBox(0.24, 0.22, beltD + 0.14, amdBlueMat, 0.92, ejectYStage1, 0);
    const visualNozzles = isHeavyBf ? 16 : 12;
    const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.023, 0.12, 8));
    nozzleGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < visualNozzles; i++) {
      const frac = (i + 0.5) / visualNozzles - 0.5;
      const nz = frac * beltD * 0.86;
      const tip = new THREE.Mesh(nozzleGeo, brassMat);
      tip.position.set(1.06, ejectYStage1, nz);
      root.add(tip);
      nozzlePositionsStage1.push(new THREE.Vector3(1.12, ejectYStage1, nz));
    }

    // Stainless Twin-Stream Discharge Chamber + Splitter Blade
    addBox(1.14, 1.05, beltD + 0.16, inoxMat, 1.38, 0.72, 0, true);
    const splitter = addBox(0.035, 0.72, beltD * 0.94, chutePlateMat, stage1SplitterX, 0.82, 0);
    splitter.rotation.z = -0.14;
    addBox(0.46, 0.09, beltD * 0.9, goodOutMat, 1.12, 0.2, 0);
    addBox(0.46, 0.09, beltD * 0.9, rejectOutMat, 1.68, 0.2, 0);

    // Articulated Swivel Stainless Arm + Embedded 3D HMI Touchscreen Console (signature LMS4 detail!)
    addBox(0.06, 0.06, 0.42, inoxMat, 0.42, beltY + 0.05, beltD / 2 + 0.28);
    addBox(0.06, 0.36, 0.06, inoxMat, 0.42, beltY - 0.1, beltD / 2 + 0.48);
    addEmbeddedHmiBezel(0.42, beltY - 0.28, beltD / 2 + 0.52, 0.44, 0.32, -0.18, 0.12);

    // External Twin Pneumatic FRL Filter Unit on front-right leg
    addPneumaticFrlUnit(
      1.38,
      0.98,
      beltD / 2 + 0.22,
      new THREE.Vector3(0.95, ejectYStage1, beltD / 2),
    );
  } else if (preset.architecture === 'dual_stage') {
    /* ========================================================================
     * STEPPED 2-STAGE HORIZONTAL BELT ARCHITECTURE (Matches Hopphat P-LQL5!)
     * Stage 1 (Upper-Left Elevated Platform) -> Intermediate Chute -> Stage 2 (Lower-Right Stepped Belt)
     * ======================================================================== */
    const beltD = 1.24;
    chuteSpanX = beltD * 0.8;
    chuteCentersX.push(0);

    // Stage 1 Geometry Coordinates (Upper-Left Elevated Tier)
    stage1BeltY = 2.48;
    stage1BeltStartX = -2.25;
    stage1BeltEndX = -0.68;
    scanLineYStage1 = 2.16;
    ejectYStage1 = 1.88;
    stage1SplitterX = -0.24;

    // Stage 2 Geometry Coordinates (Lower-Right Stepped Resorting Tier)
    stage2BeltY = 1.38;
    stage2BeltStartX = -0.08;
    stage2BeltEndX = 1.32;
    scanLineYStage2 = 1.06;
    ejectYStage2 = 0.8;
    stage2SplitterX = 1.76;

    // Industrial Steel Riser Plinth under Stage 1 (exactly like hopphattech.vn/p-lql5!)
    addBox(2.55, 0.92, beltD + 0.44, whitePowderMat, -1.45, 0.46, 0);
    addBox(2.6, 0.06, beltD + 0.48, charcoalFrameMat, -1.45, 0.03, 0);

    // Stage 1 Conical Rubber Boots resting atop the riser plinth
    for (const lx of [-2.48, -0.46]) {
      for (const lz of [-beltD / 2 - 0.08, beltD / 2 + 0.08]) {
        addMesh(new THREE.CylinderGeometry(0.05, 0.085, 0.34, 12), rubberBootMat, lx, 1.09, lz);
        addBox(0.075, 1.18, 0.075, inoxMat, lx, 1.84, lz);
      }
    }
    // Stage 1 horizontal stainless frame rails
    addBox(2.15, 0.16, 0.09, inoxMat, -1.46, stage1BeltY - 0.12, beltD / 2 + 0.08, true);
    addBox(2.15, 0.16, 0.09, inoxMat, -1.46, stage1BeltY - 0.12, -beltD / 2 - 0.08, true);

    // Stage 1 Multi-Lane Stainless Feed Hopper + 5 Vibrator Channels
    addBox(0.76, 0.62, beltD * 0.88, inoxMat, -2.35, stage1BeltY + 0.72, 0, true);
    addBox(0.84, 0.06, beltD * 0.94, charcoalFrameMat, -2.35, stage1BeltY + 1.04, 0);
    for (let v = 0; v < 5; v++) {
      const vz = ((v + 0.5) / 5 - 0.5) * beltD * 0.8;
      const vt = addBox(0.46, 0.045, beltD * 0.14, chutePlateMat, -2.14, stage1BeltY + 0.28, vz);
      vt.rotation.z = -0.18;
      vibratorMeshes.push(vt);
    }

    // Stage 1 Conveyor Rollers + Food-Grade White PU Belt
    const rollerGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.095, beltD + 0.03, 18));
    rollerGeo.rotateX(Math.PI / 2);
    const s1Rear = new THREE.Mesh(rollerGeo, inoxMat);
    s1Rear.position.set(-2.22, stage1BeltY - 0.08, 0);
    const s1Front = new THREE.Mesh(rollerGeo, inoxMat);
    s1Front.position.set(-0.74, stage1BeltY - 0.08, 0);
    root.add(s1Rear, s1Front);
    rollerMeshes.push(s1Rear, s1Front);

    const bTex1 = trackTex(createConveyorBeltTexture('food_white', maxAnisotropy));
    beltTextures.push(bTex1);
    const beltMat1 = trackMat(
      new THREE.MeshStandardMaterial({
        map: bTex1,
        color: 0xffffff,
        roughness: 0.44,
        metalness: 0.04,
      }),
    );
    addBox(1.52, 0.05, beltD, beltMat1, -1.48, stage1BeltY, 0);

    // Stage 1 Optical Camera Gantry Box (Satin White + Hopphat P-LQL5 Red Stripe + Andon Light #1 + Embedded HMI)
    addBox(0.84, 0.72, beltD + 0.24, whitePowderMat, -0.58, stage1BeltY + 0.42, 0, true);
    addBox(0.86, 0.04, beltD + 0.26, hopphatRedMat, -0.58, stage1BeltY + 0.76, 0);

    const fasciaTex1 = trackTex(
      createHopphatFasciaTexture('P-LQL5', 'STAGE 1 · AI DEEP LEARNING', false, maxAnisotropy),
    );
    const fasciaMat1 = trackMat(
      new THREE.MeshStandardMaterial({
        map: fasciaTex1,
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    addMesh(new THREE.PlaneGeometry(0.82, 0.28), fasciaMat1, -0.58, stage1BeltY + 0.56, beltD / 2 + 0.126);
    addEmbeddedHmiBezel(-0.56, stage1BeltY + 0.24, beltD / 2 + 0.14, 0.28, 0.2, 0, 0);
    addAndonTower(-0.56, stage1BeltY + 0.78, 0);

    // Stage 1 Optical Internals (Cameras, LEDs, Glass, Dust, Wiper, Scan Plane, Ejectors)
    addCameraLensRow(4, beltD * 0.72, 'z', -0.62, stage1BeltY + 0.28, 0, 'down');
    addBox(0.09, 0.05, beltD * 0.9, ledMat, -0.52, stage1BeltY + 0.18, 0);
    const s1Glass = addMesh(new THREE.PlaneGeometry(0.4, beltD * 0.9), glassMat, -0.55, scanLineYStage1 + 0.12, 0);
    s1Glass.rotation.y = Math.PI / 2;
    s1Glass.renderOrder = 3;

    const dustMat1 = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd6c7b2,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    dustOverlayMaterials.push(dustMat1);
    const s1Dust = addMesh(new THREE.PlaneGeometry(0.38, beltD * 0.88), dustMat1, -0.53, scanLineYStage1 + 0.12, 0);
    s1Dust.rotation.y = Math.PI / 2;
    s1Dust.renderOrder = 4;

    const wiper1 = addBox(0.04, 0.04, 0.1, wiperMat, -0.52, scanLineYStage1 + 0.14, 0);
    wiperMeshes.push(wiper1);

    const scan1 = addMesh(new THREE.PlaneGeometry(0.36, beltD * 0.9), laserPlaneMat, -0.44, scanLineYStage1, 0);
    scan1.rotation.x = Math.PI / 2;

    // Stage 1 Ejector Manifold
    addBox(0.2, 0.18, beltD + 0.1, amdBlueMat, -0.68, ejectYStage1, 0);
    const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.02, 0.1, 8));
    nozzleGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const nz = ((i + 0.5) / 12 - 0.5) * beltD * 0.84;
      const tip = new THREE.Mesh(nozzleGeo, brassMat);
      tip.position.set(-0.56, ejectYStage1, nz);
      root.add(tip);
      nozzlePositionsStage1.push(new THREE.Vector3(-0.5, ejectYStage1, nz));
    }

    // Stage 1 Discharge Splitter: Good drops into Stage 1 Thành phẩm chute; Reject slides onto Stage 2 Belt!
    const s1Split = addBox(0.03, 0.58, beltD * 0.92, chutePlateMat, stage1SplitterX, 1.56, 0);
    s1Split.rotation.z = -0.14;
    addBox(0.42, 0.09, beltD * 0.88, goodOutMat, -0.54, 1.0, 0);
    // Stainless inclined transfer chute carrying Stage 1 Reject smoothly to Stage 2 Belt
    const transferChute = addBox(0.54, 0.04, beltD * 0.88, chutePlateMat, -0.08, 1.56, 0);
    transferChute.rotation.z = -0.34;

    // ---------------- STAGE 2 LOWER STEPPED BELT PLATFORM ----------------
    for (const lx of [-0.15, 1.72]) {
      for (const lz of [-beltD / 2 - 0.08, beltD / 2 + 0.08]) {
        addConicalRubberBoot(lx, lz, 0.46);
        addBox(0.075, 0.92, 0.075, inoxMat, lx, 0.92, lz);
      }
    }
    addBox(1.95, 0.16, 0.09, inoxMat, 0.78, stage2BeltY - 0.12, beltD / 2 + 0.08, true);
    addBox(1.95, 0.16, 0.09, inoxMat, 0.78, stage2BeltY - 0.12, -beltD / 2 - 0.08, true);

    const s2Rear = new THREE.Mesh(rollerGeo, inoxMat);
    s2Rear.position.set(-0.04, stage2BeltY - 0.08, 0);
    const s2Front = new THREE.Mesh(rollerGeo, inoxMat);
    s2Front.position.set(1.26, stage2BeltY - 0.08, 0);
    root.add(s2Rear, s2Front);
    rollerMeshes.push(s2Rear, s2Front);

    const bTex2 = trackTex(createConveyorBeltTexture('food_white', maxAnisotropy));
    beltTextures.push(bTex2);
    const beltMat2 = trackMat(
      new THREE.MeshStandardMaterial({
        map: bTex2,
        color: 0xffffff,
        roughness: 0.44,
        metalness: 0.04,
      }),
    );
    addBox(1.34, 0.05, beltD, beltMat2, 0.61, stage2BeltY, 0);

    // Stage 2 Optical Camera Gantry Box (Satin White + Red Stripe + Andon Light #2 + Embedded HMI)
    addBox(0.84, 0.68, beltD + 0.24, whitePowderMat, 1.44, stage2BeltY + 0.4, 0, true);
    addBox(0.86, 0.04, beltD + 0.26, hopphatRedMat, 1.44, stage2BeltY + 0.72, 0);

    const fasciaTex2 = trackTex(
      createHopphatFasciaTexture('P-LQL5', 'STAGE 2 · RESORTING AFI', false, maxAnisotropy),
    );
    const fasciaMat2 = trackMat(
      new THREE.MeshStandardMaterial({
        map: fasciaTex2,
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    addMesh(new THREE.PlaneGeometry(0.82, 0.26), fasciaMat2, 1.44, stage2BeltY + 0.54, beltD / 2 + 0.126);
    addEmbeddedHmiBezel(1.46, stage2BeltY + 0.22, beltD / 2 + 0.14, 0.28, 0.2, 0, 0);
    addAndonTower(1.46, stage2BeltY + 0.74, 0);

    addCameraLensRow(4, beltD * 0.72, 'z', 1.4, stage2BeltY + 0.26, 0, 'down');
    addBox(0.09, 0.05, beltD * 0.9, ledMat, 1.48, stage2BeltY + 0.16, 0);

    const dustMat2 = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd6c7b2,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    dustOverlayMaterials.push(dustMat2);
    const s2Dust = addMesh(new THREE.PlaneGeometry(0.38, beltD * 0.88), dustMat2, 1.48, scanLineYStage2 + 0.12, 0);
    s2Dust.rotation.y = Math.PI / 2;
    s2Dust.renderOrder = 4;

    const wiper2 = addBox(0.04, 0.04, 0.1, wiperMat, 1.49, scanLineYStage2 + 0.14, 0);
    wiperMeshes.push(wiper2);

    const scan2 = addMesh(new THREE.PlaneGeometry(0.36, beltD * 0.9), laserPlaneMat, 1.56, scanLineYStage2, 0);
    scan2.rotation.x = Math.PI / 2;

    // Stage 2 Ejector Manifold
    addBox(0.2, 0.18, beltD + 0.1, amdBlueMat, 1.32, ejectYStage2, 0);
    for (let i = 0; i < 12; i++) {
      const nz = ((i + 0.5) / 12 - 0.5) * beltD * 0.84;
      const tip = new THREE.Mesh(nozzleGeo, brassMat);
      tip.position.set(1.44, ejectYStage2, nz);
      root.add(tip);
      nozzlePositionsStage2.push(new THREE.Vector3(1.5, ejectYStage2, nz));
    }

    // Stage 2 Final Discharge Chamber (Good rescued vs True Reject)
    addBox(0.96, 0.72, beltD + 0.14, inoxMat, 1.78, 0.44, 0, true);
    const s2Split = addBox(0.03, 0.56, beltD * 0.92, chutePlateMat, stage2SplitterX, 0.52, 0);
    s2Split.rotation.z = -0.14;
    addBox(0.42, 0.09, beltD * 0.88, goodOutMat, 1.48, 0.12, 0);
    addBox(0.42, 0.09, beltD * 0.88, rejectOutMat, 2.02, 0.12, 0);

    // Pneumatic FRL unit mounted on Stage 2 flank
    addPneumaticFrlUnit(
      1.72,
      0.86,
      beltD / 2 + 0.22,
      new THREE.Vector3(1.36, ejectYStage2, beltD / 2),
    );
  } else if (preset.id === 'AMD_LM2') {
    /* ========================================================================
     * COMPACT 2-CHUTE / SLOW-BELT CASHEW MACHINE (Matches Hopphat LM2!)
     * Signature 4 tall black conical rubber boots + stainless tubular frame + cantilevered white optical hood
     * ======================================================================== */
    const width = 1.62;
    chuteSpanX = 1.12;
    chuteCentersX.push(-0.28, 0.28);

    // 4 Signature Tall Black Conical Rubber Boots (just like hopphattech.vn/lm2!)
    const bootCoords: [number, number][] = [
      [-width / 2 + 0.08, -0.58],
      [width / 2 - 0.08, -0.58],
      [-width / 2 + 0.08, 0.58],
      [width / 2 - 0.08, 0.58],
    ];
    for (const [bx, bz] of bootCoords) {
      addConicalRubberBoot(bx, bz, 0.62);
      addBox(0.08, 1.42, 0.08, inoxMat, bx, 1.32, bz);
    }
    // Lower stainless base deck
    addBox(width, 0.09, 1.24, inoxMat, 0, 0.66, 0);

    // Elevated Rear Stainless Steel Conical Feed Hopper + Tubular Guard Cage
    addBox(1.18, 0.58, 0.62, inoxMat, 0, 2.66, -0.26, true);
    addBox(1.26, 0.06, 0.68, charcoalFrameMat, 0, 2.96, -0.26);
    // 2 Vibrator Feeder Trays
    for (let c = 0; c < 2; c++) {
      const tray = addBox(0.46, 0.055, 0.5, chutePlateMat, chuteCentersX[c], 2.28, -0.18);
      tray.rotation.x = 0.22;
      vibratorMeshes.push(tray);
    }

    // Inclined Mirror-Stainless 2-Chute Slide Bank
    const chuteBack = addBox(chuteSpanX + 0.06, 0.72, 0.04, chutePlateMat, 0, 1.98, -0.05);
    chuteBack.rotation.x = -0.34;
    for (let i = 0; i <= 2; i++) {
      const dx = -chuteSpanX / 2 + (i / 2) * chuteSpanX;
      const div = addBox(0.025, 0.72, 0.1, inoxMat, dx, 1.98, -0.02);
      div.rotation.x = -0.34;
    }

    // Cantilevered Satin-White & Inox Front Optical Hood (matches hopphattech.vn/lm2!)
    const optY = 1.66;
    addBox(width + 0.06, 0.56, 0.44, whitePowderMat, 0, optY + 0.16, 0.46, true);
    addBox(width, 0.52, 0.34, inoxMat, 0, optY + 0.12, -0.34, true);

    const fasciaTex = trackTex(
      createHopphatFasciaTexture('LM2', 'COMPACT CASHEW & COFFEE SORTER', false, maxAnisotropy),
    );
    const fasciaMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: fasciaTex,
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    addMesh(new THREE.PlaneGeometry(width, 0.34), fasciaMat, 0, optY + 0.24, 0.688);
    // Embedded Flush Black HMI Touchscreen on right side of LM2 white hood
    addEmbeddedHmiBezel(0.44, optY + 0.24, 0.695, 0.32, 0.24, 0, 0);
    addAndonTower(-width / 2 + 0.12, optY + 0.44, 0.44);

    // Internal Optical Cameras, LEDs, Glass, Dust, Wiper, Scan Plane
    addCameraLensRow(2, 0.65, 'x', 0, optY + 0.08, 0.34, 'z_neg');
    addBox(chuteSpanX, 0.055, 0.05, ledMat, 0, optY + 0.18, 0.24);
    addBox(chuteSpanX, 0.055, 0.05, ledMat, 0, optY + 0.18, -0.14);

    const glass = addMesh(new THREE.PlaneGeometry(chuteSpanX + 0.08, 0.36), glassMat, 0, optY, 0.25);
    glass.renderOrder = 3;
    const dustMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd9cbb7,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    dustOverlayMaterials.push(dustMat);
    const dustLayer = addMesh(new THREE.PlaneGeometry(chuteSpanX + 0.06, 0.34), dustMat, 0, optY, 0.26);
    dustLayer.renderOrder = 4;

    const wiperBar = addBox(0.05, 0.36, 0.04, wiperMat, -chuteSpanX / 2, optY, 0.24);
    wiperMeshes.push(wiperBar);

    scanLineYStage1 = optY - 0.06;
    const scanPlane = addMesh(new THREE.PlaneGeometry(chuteSpanX + 0.04, 0.32), laserPlaneMat, 0, scanLineYStage1, 0.08);
    scanPlane.rotation.x = Math.PI / 2;

    // Ejector Manifold & Brass Nozzles
    ejectYStage1 = 1.24;
    addBox(chuteSpanX + 0.16, 0.18, 0.22, amdBlueMat, 0, ejectYStage1, -0.2);
    const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.02, 0.1, 8));
    nozzleGeo.rotateX(Math.PI / 2);
    for (let c = 0; c < 2; c++) {
      const laneW = chuteSpanX / 2;
      const laneLeft = -chuteSpanX / 2 + c * laneW;
      for (let n = 0; n < 4; n++) {
        const nx = laneLeft + ((n + 0.5) / 4) * laneW;
        const tip = new THREE.Mesh(nozzleGeo, brassMat);
        tip.position.set(nx, ejectYStage1, -0.06);
        root.add(tip);
        nozzlePositionsStage1.push(new THREE.Vector3(nx, ejectYStage1, -0.02));
      }
    }

    // Stainless V-Discharge Chutes & Splitter
    addBox(chuteSpanX + 0.12, 0.58, 0.92, inoxMat, 0, 0.92, 0.06, true);
    const splitter = addBox(chuteSpanX + 0.08, 0.48, 0.035, chutePlateMat, 0, 0.95, 0.25);
    splitter.rotation.x = 0.12;
    addBox(chuteSpanX, 0.12, 0.36, goodOutMat, 0, 0.72, -0.06);
    addBox(chuteSpanX, 0.12, 0.36, rejectOutMat, 0, 0.72, 0.42);

    // Pneumatic FRL unit
    addPneumaticFrlUnit(width / 2 + 0.18, 1.05, 0.08, new THREE.Vector3(chuteSpanX / 2, ejectYStage1, -0.18));
  } else {
    /* ========================================================================
     * SIGNATURE SLANTED CHUTE SORTER ARCHITECTURE (Matches Hopphat RC5 & NY3-E!)
     * Direct 1:1 visual match with hopphattech.vn/may-tach-mau-ca-phe-nhan-rc5/
     * - Slanted Satin-White Powder-Coated Side Cheeks & Angled Optical Hood
     * - Matte Charcoal Heavy Steel Frame & Dark Chute Housing
     * - Top White Overhanging Dust Canopy + Exposed Vibrator Feeder Modules
     * - Row of Mirror-Stainless Faceted V-Discharge Hoppers with Dark Triangular Cutouts
     * - Signature Hopphat Blue Swoosh + Crimson-Red Dashed Stripe + Red/Green Vertical Bars
     * - Embedded Flush Black Touchscreen HMI + E-Stop + Side Pneumatic FRL Filter Bowls
     * ======================================================================== */
    const chutes = preset.chuteCount; // 5 for RC5, 3 for NY3-E
    const width = Math.max(1.65, chutes * 0.46 + 0.56);
    chuteSpanX = width - 0.52;

    for (let c = 0; c < chutes; c++) {
      const frac = chutes === 1 ? 0 : c / (chutes - 1) - 0.5;
      chuteCentersX.push(frac * (chuteSpanX - 0.22));
    }

    // 1. Matte Charcoal Heavy Base Skid Frame + 4 Adjustable Stainless Leveling Feet (grounded at y=0)
    addBox(width + 0.36, 0.12, 1.72, charcoalFrameMat, 0, 0.14, 0.02);
    addBox(width + 0.24, 0.08, 0.1, inoxMat, 0, 0.22, 0.78);
    const footPadGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.08, 0.05, 12));
    const footBoltGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.09, 10));
    for (const fx of [-width / 2 - 0.08, width / 2 + 0.08]) {
      for (const fz of [-0.74, 0.76]) {
        const pad = new THREE.Mesh(footPadGeo, rubberBootMat);
        pad.position.set(fx, 0.025, fz);
        const bolt = new THREE.Mesh(footBoltGeo, inoxMat);
        bolt.position.set(fx, 0.075, fz);
        root.add(pad, bolt);
      }
    }

    // 2. Signature Slanted Architectural Side Cheeks (ExtrudeGeometry matching real RC5 silhouette!)
    const cheekShape = new THREE.Shape();
    cheekShape.moveTo(-0.78, 0.18);
    cheekShape.lineTo(0.76, 0.18);
    cheekShape.lineTo(0.84, 1.56); // Front lower angled knee
    cheekShape.lineTo(0.28, 2.74); // Slanted optical hood crest
    cheekShape.lineTo(-0.54, 2.74); // Rear upper crown
    cheekShape.lineTo(-0.78, 1.98);
    cheekShape.closePath();

    const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.016,
      bevelSegments: 2,
    });
    cheekGeo.rotateY(-Math.PI / 2); // Align profile along Z-Y plane, extruded along X

    const leftCheek = addMesh(cheekGeo, whitePowderMat, -width / 2 - 0.03, 0, 0, true);
    const rightCheek = addMesh(cheekGeo.clone(), whitePowderMat, width / 2 + 0.14, 0, 0, true);
    void leftCheek;
    void rightCheek;

    // Charcoal Structural Side Truss Struts (signature RC5 dark mechanical legs visible along flanks)
    for (const sx of [-width / 2 - 0.1, width / 2 + 0.1]) {
      const diag = addBox(0.08, 1.68, 0.14, charcoalFrameMat, sx, 1.02, 0.22);
      diag.rotation.x = 0.28;
      const rearPost = addBox(0.09, 2.55, 0.12, charcoalFrameMat, sx, 1.46, -0.62);
      void rearPost;
    }
    // Rear enclosed charcoal steel panel
    addBox(width + 0.08, 2.38, 0.08, charcoalFrameMat, 0, 1.44, -0.72, true);

    // 3. Top White Overhanging Dust Canopy + Feed Hopper + Individual Electromagnetic Vibrators
    const canopyY = 3.06;
    addBox(width - 0.04, 0.34, 0.88, whitePowderMat, 0, canopyY, -0.26, true);
    addBox(width + 0.02, 0.05, 0.92, charcoalFrameMat, 0, canopyY + 0.19, -0.26);
    // Top stainless feed hopper peeking behind canopy
    addBox(chuteSpanX + 0.1, 0.42, 0.62, inoxMat, 0, canopyY + 0.34, -0.34, true);

    // Individual Electromagnetic Vibrator Feeder Units (visible right under top canopy just like RC5 photo!)
    for (let c = 0; c < chutes; c++) {
      const cx = chuteCentersX[c];
      const laneW = chuteSpanX / chutes;
      // Dark vibrator coil box
      addBox(laneW * 0.68, 0.22, 0.26, charcoalFrameMat, cx, 2.74, -0.38);
      // Animated stainless vibrating feed tray
      const tray = addBox(laneW * 0.78, 0.055, 0.48, chutePlateMat, cx, 2.66, -0.22);
      tray.rotation.x = 0.2;
      vibratorMeshes.push(tray);
    }

    // 4. Exposed Dark Grooved Inclined Chute Bank (plunge angle ~62° into optical hood)
    const chuteCenterY = 2.18;
    const chuteBack = addBox(chuteSpanX + 0.1, 1.02, 0.05, charcoalFrameMat, 0, chuteCenterY, -0.14);
    chuteBack.rotation.x = -0.34;
    // Polished mirror-stainless sliding surface on front of chute
    const chuteFace = addBox(chuteSpanX + 0.06, 1.0, 0.025, chutePlateMat, 0, chuteCenterY, -0.105);
    chuteFace.rotation.x = -0.34;
    for (let i = 0; i <= chutes; i++) {
      const dx = -chuteSpanX / 2 + (i / chutes) * chuteSpanX;
      const div = addBox(0.028, 1.02, 0.11, charcoalFrameMat, dx, chuteCenterY, -0.08);
      div.rotation.x = -0.34;
    }

    // 5. Signature Angled Satin-White Optical Hood (Iconic RC5 / NY3-E Front Face!)
    const optY = 1.72;
    const frontHood = addBox(width + 0.12, 0.56, 0.48, whitePowderMat, 0, optY + 0.04, 0.54, true);
    frontHood.rotation.x = -0.26;
    // Dark charcoal recessed lower lip under optical hood
    const hoodLip = addBox(width + 0.08, 0.14, 0.44, charcoalFrameMat, 0, optY - 0.26, 0.46);
    hoodLip.rotation.x = -0.26;

    // Rear optical camera housing
    addBox(width - 0.04, 0.54, 0.38, charcoalFrameMat, 0, optY, -0.36, true);

    // Authentic Hopphat Front Fascia Texture Decal (Blue Swoosh + Model + Red Dashed Stripe + Red/Green Vertical Stripes)
    const fasciaTex = trackTex(
      createHopphatFasciaTexture(
        preset.shortName,
        preset.id === 'AMD_NY3E' ? 'AI COLOR SORTER · HSV-A' : 'COLOR SORTER · 11-CH AI',
        true,
        maxAnisotropy,
      ),
    );
    const fasciaMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: fasciaTex,
        color: 0xffffff,
        roughness: 0.28,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const fasciaPlane = addMesh(
      new THREE.PlaneGeometry(width + 0.04, 0.48),
      fasciaMat,
      0,
      optY + 0.06,
      0.79,
    );
    fasciaPlane.rotation.x = -0.26;

    // Flush Embedded Black Glass Touchscreen HMI on Right Side of Angled White Hood (exact RC5 placement!)
    addEmbeddedHmiBezel(
      width / 2 - 0.28,
      optY + 0.05,
      0.8,
      0.34,
      0.26,
      -0.26,
      0,
    );

    // 3-Tier Andon Signal Tower Light on upper right shoulder
    addAndonTower(width / 2 - 0.14, canopyY + 0.18, -0.18);

    // 6. Internal Optical Chamber Details (HD Camera Barrels, Dual LED Bars, Tempered Glass, Dust, Wiper)
    addCameraLensRow(Math.min(5, chutes), chuteSpanX * 0.78, 'x', 0, optY + 0.04, 0.34, 'z_neg');
    addBox(chuteSpanX + 0.06, 0.065, 0.055, ledMat, 0, optY + 0.16, 0.24);
    addBox(chuteSpanX + 0.06, 0.065, 0.055, ledMat, 0, optY + 0.16, -0.12);

    const glass = addMesh(new THREE.PlaneGeometry(chuteSpanX + 0.08, 0.4), glassMat, 0, optY, 0.26);
    glass.renderOrder = 3;

    const dustMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd9cbb7,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    dustOverlayMaterials.push(dustMat);
    const dustLayer = addMesh(new THREE.PlaneGeometry(chuteSpanX + 0.06, 0.38), dustMat, 0, optY, 0.27);
    dustLayer.renderOrder = 4;

    const wiperBar = addBox(0.055, 0.4, 0.04, wiperMat, -chuteSpanX / 2, optY, 0.25);
    wiperMeshes.push(wiperBar);

    scanLineYStage1 = optY - 0.05;
    const scanPlane = addMesh(new THREE.PlaneGeometry(chuteSpanX + 0.04, 0.34), laserPlaneMat, 0, scanLineYStage1, 0.08);
    scanPlane.rotation.x = Math.PI / 2;

    // 7. High-Frequency Pneumatic Ejector Manifold & Brass Nozzles
    ejectYStage1 = 1.32;
    addBox(chuteSpanX + 0.2, 0.2, 0.24, amdBlueMat, 0, ejectYStage1, -0.22);
    const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.021, 0.11, 8));
    nozzleGeo.rotateX(Math.PI / 2);
    const nozzlesPerChute = 4;
    for (let c = 0; c < chutes; c++) {
      const laneW = chuteSpanX / chutes;
      const laneLeft = -chuteSpanX / 2 + c * laneW;
      for (let n = 0; n < nozzlesPerChute; n++) {
        const nx = laneLeft + ((n + 0.5) / nozzlesPerChute) * laneW;
        const tip = new THREE.Mesh(nozzleGeo, brassMat);
        tip.position.set(nx, ejectYStage1, -0.07);
        root.add(tip);
        nozzlePositionsStage1.push(new THREE.Vector3(nx, ejectYStage1, -0.02));
      }
    }

    // 8. Iconic Hopphat Row of Mirror-Stainless V-Shaped Discharge Hoppers with Dark Triangular Cutouts!
    const vHopperY = 0.72;
    const laneW = chuteSpanX / chutes;
    // Lower white stainless front apron panel with dark recessed V-bay behind
    addBox(chuteSpanX + 0.14, 0.78, 0.92, charcoalFrameMat, 0, vHopperY, 0.04, true);

    for (let c = 0; c < chutes; c++) {
      const cx = chuteCentersX[c];
      // Faceted inverted trapezoidal stainless V-chute front shield (exactly matching RC5 & RG12 photos!)
      const chuteConeGeo = new THREE.CylinderGeometry(laneW * 0.48, laneW * 0.22, 0.76, 4);
      chuteConeGeo.rotateY(Math.PI / 4);
      addMesh(chuteConeGeo, chutePlateMat, cx, vHopperY, 0.34, true);

      // Dark crisp triangular gap accent between adjacent hoppers
      if (c < chutes - 1) {
        const midX = (cx + chuteCentersX[c + 1]) / 2;
        const triGeo = new THREE.ConeGeometry(laneW * 0.18, 0.44, 3);
        addMesh(triGeo, charcoalFrameMat, midX, vHopperY - 0.16, 0.49);
      }
    }

    // Internal Splitter Blade separating Thành phẩm (rear/center) vs Phế phẩm (front +Z)
    const splitterBlade = addBox(chuteSpanX + 0.12, 0.56, 0.035, chutePlateMat, 0, 0.74, 0.26);
    splitterBlade.rotation.x = 0.12;
    addBox(chuteSpanX + 0.04, 0.12, 0.42, goodOutMat, 0, 0.26, -0.08);
    addBox(chuteSpanX + 0.04, 0.12, 0.42, rejectOutMat, 0, 0.26, 0.48);

    // 9. Right-Side External Twin Pneumatic FRL Air Filter Unit + Pressure Gauge + Blue PU Hoses
    addPneumaticFrlUnit(
      width / 2 + 0.26,
      0.86,
      0.42,
      new THREE.Vector3(chuteSpanX / 2 + 0.04, ejectYStage1, -0.2),
    );
  }

  // Grounded Soft Contact Shadow Disc beneath the entire machine
  const shadowTex = trackTex(createContactShadowTexture());
  const shadowPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(preset.architecture === 'dual_stage' ? 6.8 : 5.6, 4.4)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      }),
    ),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.012;
  root.add(shadowPlane);

  return {
    root,
    shroudMeshes,
    vibratorMeshes,
    wiperMeshes,
    dustOverlayMaterials,
    beltTextures,
    rollerMeshes,
    andonLights,
    nozzlePositionsStage1,
    nozzlePositionsStage2,
    scanLineYStage1,
    scanLineYStage2,
    ejectYStage1,
    ejectYStage2,
    chuteSpanX,
    chuteCentersX,
    stage1BeltStartX,
    stage1BeltEndX,
    stage1BeltY,
    stage1SplitterX,
    stage2BeltStartX,
    stage2BeltEndX,
    stage2BeltY,
    stage2SplitterX,
    disposables: {
      geometries,
      materials,
      textures,
    },
  };
}
