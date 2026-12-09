"use client";

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  IconEye as Eye,
  IconGauge as Gauge,
  IconRotateCw as RotateCw,
  IconVideo as Video,
} from "@/components/ui/NativeIcons";
import type {
  AiChannelCode,
  BatchQualityId,
  CameraPresetId,
  HmiState,
  SlowMoRate,
  SorterKpiCounters,
  SorterKpiSnapshot,
} from '@/types/sorter3d';
import {
  AI_CHANNEL_CATALOG,
  BATCH_IMPURITY_RATES,
  COMMODITY_PROFILES,
  computeDynamicPressureMpa,
  computeKpiSnapshot,
  computeThroughputTph,
  evaluateAirJetTiming,
  evaluateParticleDetection,
  SORTER_MACHINE_PRESETS,
} from '@/lib/sorter3d-model';
import type { SorterAudioEngine } from '@/lib/sorter3d-audio';
import {
  buildSorterMachine3D,
  createFactoryFloorTexture,
  createKernelGeometry,
  getCameraPresetForMachine,
  type MachineRigRefs,
} from './sorter3dBuilder';

const PARTICLE_COUNT = 380;
const AIR_JET_POOL = 44;
const DETECT_RING_POOL = 44;

interface KernelParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  chuteIdx: number;
  isDefect: boolean;
  defectCode: AiChannelCode | null;
  defectIntensity: number;
  baseColor: THREE.Color;
  stage: 1 | 2;
  scannedStage1: boolean;
  ejectedStage1: boolean;
  scannedStage2: boolean;
  ejectedStage2: boolean;
  markedReject: boolean;
  flashTimer: number;
  phase: 'chute' | 'belt1' | 'freefall1' | 'belt2' | 'freefall2' | 'done';
}

interface AirJetBurst {
  active: boolean;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  life: number;
  maxLife: number;
  scaleLen: number;
  scaleRad: number;
}

interface DetectMarker {
  active: boolean;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

export interface Sorter3DViewportProps {
  hmi: HmiState;
  batchQuality: BatchQualityId;
  xrayMode: boolean;
  slowMo: SlowMoRate;
  cameraPreset: CameraPresetId;
  glassDustPct: number;
  resetCounterToken: number;
  audioEngine: SorterAudioEngine;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onToggleXray: () => void;
  onSelectSlowMo: (rate: SlowMoRate) => void;
  onKpiUpdate: (snapshot: SorterKpiSnapshot) => void;
  onGlassDustChange: (nextDust: number) => void;
}

// Reusable scratch math objects (Zero GC allocation in render loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _flashColor = new THREE.Color(0xff2a2a);
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

const CAMERA_PRESET_BUTTONS: {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'overview', label: 'Toàn cảnh', shortLabel: 'Toàn cảnh' },
  { id: 'optical', label: 'Buồng quang học', shortLabel: 'Quang học' },
  { id: 'ejector', label: 'Dàn súng hơi', shortLabel: 'Súng hơi' },
  { id: 'chute_out', label: 'Cửa Thành / Phế', shortLabel: 'Cửa xả' },
];

const SLOW_MO_OPTIONS: { rate: SlowMoRate; label: string }[] = [
  { rate: 1, label: '1.0x' },
  { rate: 0.25, label: '0.25x' },
  { rate: 0.1, label: '0.1x' },
];

export function Sorter3DViewport({
  hmi,
  batchQuality,
  xrayMode,
  slowMo,
  cameraPreset,
  glassDustPct,
  resetCounterToken,
  audioEngine,
  onSelectCameraPreset,
  onToggleXray,
  onSelectSlowMo,
  onKpiUpdate,
  onGlassDustChange,
}: Sorter3DViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const hmiRef = useRef(hmi);
  const batchRef = useRef(batchQuality);
  const xrayRef = useRef(xrayMode);
  const slowMoRef = useRef(slowMo);
  const dustRef = useRef(glassDustPct);
  const cameraPresetRef = useRef(cameraPreset);
  const cameraAnimatingRef = useRef(false);
  const audioRef = useRef(audioEngine);
  const onKpiRef = useRef(onKpiUpdate);
  const onDustRef = useRef(onGlassDustChange);

  const countersRef = useRef<SorterKpiCounters>({
    goodToGood: 0,
    defectToGood: 0,
    goodToReject: 0,
    defectToReject: 0,
    stage2RecoveredGood: 0,
  });

  const lastDustTriggerRef = useRef(hmi.dustCleanTriggerId);
  const lastValveNumRef = useRef(hmi.valveTestNumber);
  const manualValvePulseRef = useRef<number | null>(null);
  const wiperAnimRef = useRef({ active: false, progress: 0 });
  const rebuildModelRef = useRef<((modelId: HmiState['modelId']) => void) | null>(null);
  const rebuildKernelGeoRef = useRef<((curved: boolean) => void) | null>(null);
  const lastModelIdRef = useRef(hmi.modelId);
  const lastCommodityRef = useRef(hmi.commodityId);

  useEffect(() => {
    hmiRef.current = hmi;
    if (hmi.dustCleanTriggerId !== lastDustTriggerRef.current) {
      lastDustTriggerRef.current = hmi.dustCleanTriggerId;
      wiperAnimRef.current = { active: true, progress: 0 };
      audioRef.current.playDustCleanSweep(hmi.wiperMode === 'two_way' ? 1.35 : 0.85);
    }
    if (
      hmi.activeScreen === 'valve_test' &&
      hmi.valveTestNumber !== lastValveNumRef.current
    ) {
      lastValveNumRef.current = hmi.valveTestNumber;
      manualValvePulseRef.current = hmi.valveTestNumber;
    }
    if (hmi.modelId !== lastModelIdRef.current) {
      lastModelIdRef.current = hmi.modelId;
      rebuildModelRef.current?.(hmi.modelId);
      cameraAnimatingRef.current = true;
    }
    if (hmi.commodityId !== lastCommodityRef.current) {
      lastCommodityRef.current = hmi.commodityId;
      const profile = COMMODITY_PROFILES[hmi.commodityId];
      rebuildKernelGeoRef.current?.(profile.isCurvedCashew);
    }
  }, [hmi]);

  useEffect(() => {
    batchRef.current = batchQuality;
  }, [batchQuality]);

  useEffect(() => {
    xrayRef.current = xrayMode;
  }, [xrayMode]);

  useEffect(() => {
    slowMoRef.current = slowMo;
  }, [slowMo]);

  useEffect(() => {
    dustRef.current = glassDustPct;
  }, [glassDustPct]);

  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
    cameraAnimatingRef.current = true;
  }, [cameraPreset]);

  useEffect(() => {
    countersRef.current = {
      goodToGood: 0,
      defectToGood: 0,
      goodToReject: 0,
      defectToReject: 0,
      stage2RecoveredGood: 0,
    };
  }, [resetCounterToken, hmi.modelId]);

  useEffect(() => {
    onKpiRef.current = onKpiUpdate;
    onDustRef.current = onGlassDustChange;
    audioRef.current = audioEngine;
  }, [onKpiUpdate, onGlassDustChange, audioEngine]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(280, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111a28);
    scene.fog = new THREE.FogExp2(0x111a28, 0.036);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 65);
    const initPreset = SORTER_MACHINE_PRESETS[hmiRef.current.modelId];
    const initCam = getCameraPresetForMachine(initPreset, cameraPresetRef.current);
    camera.position.set(...initCam.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // Studio PBR environment reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Balanced Industrial Showroom 3-Point Warm/Cool Lighting (calibrated so satin white hoods & 304 inox look authentic!)
    const hemiLight = new THREE.HemisphereLight(0xe0ecff, 0x1e293b, 0.88);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.65);
    keyLight.position.set(5.5, 8.8, 6.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -5.0;
      keyLight.shadow.camera.right = 5.0;
      keyLight.shadow.camera.top = 5.5;
      keyLight.shadow.camera.bottom = -1.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    rimLight.position.set(-5.6, 4.8, -4.8);
    scene.add(rimLight);

    // Industrial Epoxy Factory Floor (textured concrete tile + subtle safety perimeter)
    const floorTex = createFactoryFloorTexture(maxAnisotropy);
    const floorGeo = new THREE.PlaneGeometry(42, 42);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.14,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    // OrbitControls (damping disabled on Software WebGL per threejs skill)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initCam.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 1.6;
    controls.maxDistance = 12.0;
    controls.update();

    const onControlStart = () => {
      cameraAnimatingRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // Dynamic Machine Assembly
    let currentRig: MachineRigRefs | null = null;
    const disposeRig = (rig: MachineRigRefs) => {
      scene.remove(rig.root);
      rig.disposables.geometries.forEach((g) => g.dispose());
      rig.disposables.materials.forEach((m) => m.dispose());
      rig.disposables.textures.forEach((t) => t.dispose());
    };

    const mountMachine = (modelId: HmiState['modelId']) => {
      if (currentRig) disposeRig(currentRig);
      const preset = SORTER_MACHINE_PRESETS[modelId];
      currentRig = buildSorterMachine3D(preset, isSoftwareGl, maxAnisotropy);
      scene.add(currentRig.root);
    };
    mountMachine(hmiRef.current.modelId);

    // InstancedMesh for 380 3D Kernels
    const kernelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.04,
    });
    const initCommodity = COMMODITY_PROFILES[hmiRef.current.commodityId];
    const kernelGeo = createKernelGeometry(initCommodity.isCurvedCashew);
    const kernelInst = new THREE.InstancedMesh(kernelGeo, kernelMat, PARTICLE_COUNT);
    kernelInst.frustumCulled = false;
    kernelInst.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(PARTICLE_COUNT * 3),
      3,
    );
    scene.add(kernelInst);

    rebuildKernelGeoRef.current = (curved: boolean) => {
      const nextGeo = createKernelGeometry(curved);
      kernelInst.geometry.dispose();
      kernelInst.geometry = nextGeo;
    };

    // InstancedMesh for 3D Pneumatic Air-Jet Cones
    const airJetGeo = new THREE.ConeGeometry(0.065, 0.5, 10, 1, true);
    airJetGeo.translate(0, 0.25, 0);
    airJetGeo.rotateX(Math.PI / 2);
    const airJetMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const airJetInst = new THREE.InstancedMesh(airJetGeo, airJetMat, AIR_JET_POOL);
    airJetInst.frustumCulled = false;
    airJetInst.renderOrder = 5;
    scene.add(airJetInst);

    // InstancedMesh for Compressed Air Mist Puffs
    const mistGeo = new THREE.SphereGeometry(0.045, 8, 6);
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, AIR_JET_POOL);
    mistInst.frustumCulled = false;
    mistInst.renderOrder = 6;
    scene.add(mistInst);

    // InstancedMesh for Optical AI Red Detection Bounding Rings
    const detectGeo = new THREE.TorusGeometry(0.072, 0.011, 6, 14);
    const detectMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const detectInst = new THREE.InstancedMesh(detectGeo, detectMat, DETECT_RING_POOL);
    detectInst.frustumCulled = false;
    detectInst.renderOrder = 7;
    scene.add(detectInst);

    // Particle & FX Pools
    const particles: KernelParticle[] = Array.from({ length: PARTICLE_COUNT }, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      scale: 1,
      chuteIdx: 0,
      isDefect: false,
      defectCode: null,
      defectIntensity: 0.7,
      baseColor: new THREE.Color(0xf4e8cf),
      stage: 1,
      scannedStage1: false,
      ejectedStage1: false,
      scannedStage2: false,
      ejectedStage2: false,
      markedReject: false,
      flashTimer: 0,
      phase: 'done',
    }));

    const airJets: AirJetBurst[] = Array.from({ length: AIR_JET_POOL }, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      dirX: 0,
      dirZ: 1,
      life: 0,
      maxLife: 0.14,
      scaleLen: 1,
      scaleRad: 1,
    }));

    const detectMarkers: DetectMarker[] = Array.from({ length: DETECT_RING_POOL }, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      life: 0,
      maxLife: 0.18,
    }));

    let airJetCursor = 0;
    let detectCursor = 0;

    const spawnAirJet = (
      x: number,
      y: number,
      z: number,
      dirX: number,
      dirZ: number,
      blowTimeMs: number,
      contamination: number,
      heavyMode: boolean,
    ) => {
      const slot = airJets[airJetCursor];
      airJetCursor = (airJetCursor + 1) % AIR_JET_POOL;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.dirX = dirX;
      slot.dirZ = dirZ;
      slot.maxLife = Math.max(0.08, Math.min(0.28, (blowTimeMs / 1.8) * 0.12));
      slot.life = slot.maxLife;
      slot.scaleLen = 0.88 + (blowTimeMs / 3.5) * 0.6 + (heavyMode ? 0.25 : 0);
      slot.scaleRad = 0.85 + contamination * 0.045 + (heavyMode ? 0.22 : 0);
    };

    const spawnDetectMarker = (x: number, y: number, z: number) => {
      const slot = detectMarkers[detectCursor];
      detectCursor = (detectCursor + 1) % DETECT_RING_POOL;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.maxLife = 0.22;
      slot.life = slot.maxLife;
    };

    const spawnParticle = (p: KernelParticle) => {
      if (!currentRig) return;
      const curHmi = hmiRef.current;
      const preset = SORTER_MACHINE_PRESETS[curHmi.modelId];
      const commodity = COMMODITY_PROFILES[curHmi.commodityId];
      const impurityRate = BATCH_IMPURITY_RATES[batchRef.current].rate;

      p.active = true;
      p.stage = 1;
      p.scannedStage1 = false;
      p.ejectedStage1 = false;
      p.scannedStage2 = false;
      p.ejectedStage2 = false;
      p.markedReject = false;
      p.flashTimer = 0;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.scale = 0.88 + Math.random() * 0.26;

      p.isDefect = Math.random() < impurityRate;
      if (p.isDefect) {
        const randChan =
          AI_CHANNEL_CATALOG[Math.floor(Math.random() * AI_CHANNEL_CATALOG.length)];
        p.defectCode = randChan.code;
        p.defectIntensity = 0.35 + Math.random() * 0.65;
        p.baseColor.setHex(commodity.defectPalette[randChan.code]);
      } else {
        p.defectCode = null;
        p.defectIntensity = 0;
        p.baseColor.setHex(commodity.goodColorHex);
        p.baseColor.lerp(_color.setHex(commodity.goodVariationHex), Math.random() * 0.65);
      }

      if (preset.architecture === 'belt' || preset.architecture === 'dual_stage') {
        p.phase = 'belt1';
        p.x = currentRig.stage1BeltStartX + (Math.random() - 0.5) * 0.12;
        p.y = currentRig.stage1BeltY + 0.06;
        p.z = (Math.random() - 0.5) * currentRig.chuteSpanX;
        const speedFactor = preset.hasBeltInverter
          ? curHmi.beltFrequencyHz / 50
          : 0.92;
        p.vx = 0.85 + speedFactor * 1.05;
        p.vy = 0;
        p.vz = 0;
      } else {
        const chutes = preset.chuteCount;
        const activeChutes: number[] = [];
        for (let i = 0; i < chutes; i++) {
          if ((curHmi.chuteVibrations[i] ?? 60) > 4) activeChutes.push(i);
        }
        if (activeChutes.length === 0) {
          p.active = false;
          return;
        }
        const cIdx = activeChutes[Math.floor(Math.random() * activeChutes.length)];
        p.chuteIdx = cIdx;
        const laneW = currentRig.chuteSpanX / chutes;
        const laneCenter = currentRig.chuteCentersX[cIdx] ?? 0;
        p.phase = 'chute';
        p.x = laneCenter + (Math.random() - 0.5) * (laneW * 0.72);
        const startTopY = preset.id === 'AMD_LM2' ? 2.25 : 2.62;
        p.y = startTopY + Math.random() * 0.1;
        p.z = -0.24 + (Math.random() - 0.5) * 0.04;
        p.vx = (Math.random() - 0.5) * 0.04;
        p.vy = -1.45;
        p.vz = 0.48;
      }
    };

    const resetParticles = () => {
      if (!currentRig) return;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        particles[i].active = false;
        particles[i].y = -10;
      }
      const preset = SORTER_MACHINE_PRESETS[hmiRef.current.modelId];
      for (let i = 0; i < 82; i++) {
        spawnParticle(particles[i]);
        if (particles[i].active) {
          if (preset.architecture === 'belt') {
            particles[i].x =
              currentRig.stage1BeltStartX +
              Math.random() * (currentRig.stage1BeltEndX - currentRig.stage1BeltStartX);
          } else if (preset.architecture === 'dual_stage') {
            if (i % 3 === 0) {
              // Seed some particles already riding Stage 2 resorting belt!
              particles[i].stage = 2;
              particles[i].phase = 'belt2';
              particles[i].x =
                currentRig.stage2BeltStartX +
                Math.random() * (currentRig.stage2BeltEndX - currentRig.stage2BeltStartX);
              particles[i].y = currentRig.stage2BeltY + 0.06;
            } else {
              particles[i].x =
                currentRig.stage1BeltStartX +
                Math.random() * (currentRig.stage1BeltEndX - currentRig.stage1BeltStartX);
            }
          } else {
            const frac = Math.random() * 0.6;
            particles[i].y -= frac * 1.4;
            particles[i].z += frac * 0.3;
          }
        }
      }
    };
    resetParticles();

    rebuildModelRef.current = (modelId: HmiState['modelId']) => {
      mountMachine(modelId);
      resetParticles();
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(280, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    let disposed = false;
    let pausedByVisibility = false;
    let frameId = 0;
    let lastTimeMs = performance.now();
    let spawnAccumulator = 0;
    let kpiEmitAccumulator = 0;
    let shotsWindowCount = 0;
    let shotsWindowTimer = 0;
    let measuredFireRateHz = 0;
    let valveScanTimer = 0;
    let valveScanIndex = 0;
    let simElapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed || (typeof document !== 'undefined' && document.hidden)) {
          if (sync) gl.deleteSync(sync);
          if (!disposed) pausedByVisibility = true;
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) {
        pausedByVisibility = true;
        return;
      }

      const nowMs = performance.now();
      const rawDt = Math.min(0.06, Math.max(0.008, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;

      const curHmi = hmiRef.current;
      const preset = SORTER_MACHINE_PRESETS[curHmi.modelId];
      const commodity = COMMODITY_PROFILES[curHmi.commodityId];
      const dt = rawDt * slowMoRef.current;
      simElapsed += dt;

      // 1. Smooth Camera Preset Damping
      if (cameraAnimatingRef.current) {
        const camCfg = getCameraPresetForMachine(preset, cameraPresetRef.current);
        _camTargetPos.set(...camCfg.pos);
        _camTargetLook.set(...camCfg.target);
        const alpha = 1 - Math.exp(-6.5 * rawDt);
        camera.position.lerp(_camTargetPos, alpha);
        controls.target.lerp(_camTargetLook, alpha);
        if (
          camera.position.distanceTo(_camTargetPos) < 0.03 &&
          controls.target.distanceTo(_camTargetLook) < 0.03
        ) {
          cameraAnimatingRef.current = false;
        }
      }
      controls.update();

      const jetTiming = evaluateAirJetTiming({
        delayMs: curHmi.delayMs,
        blowTimeMs: curHmi.blowTimeMs,
        contamination: curHmi.contamination,
        heavyMode: curHmi.heavyMode,
      });

      if (currentRig) {
        // 2. X-Ray Shroud Transparency
        const targetOpacity = xrayRef.current ? 0.14 : 1.0;
        for (const m of currentRig.shroudMeshes) {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (Math.abs(mat.opacity - targetOpacity) > 0.01) {
            mat.transparent = xrayRef.current;
            mat.opacity = targetOpacity;
            mat.depthWrite = !xrayRef.current;
            mat.needsUpdate = true;
          }
        }

        // 3. Live 3-Tier Andon Signal Tower Lights (Green = Run OK, Amber = Warning/Dust/Delay, Red = Stopped)
        const hasWarning = dustRef.current >= 30 || !jetTiming.willHit;
        for (const tower of currentRig.andonLights) {
          tower.red.emissiveIntensity = !curHmi.running ? 2.2 : 0.08;
          tower.amber.emissiveIntensity = curHmi.running && hasWarning ? 2.0 : 0.08;
          tower.green.emissiveIntensity = curHmi.running && !hasWarning ? 1.9 : 0.1;
        }

        // 4. Vibrators, Scrolling Belt Textures & Rotating Rollers
        const isFeeding = curHmi.running && curHmi.feederOn;
        const isBeltBased =
          preset.architecture === 'belt' || preset.architecture === 'dual_stage';

        if (isBeltBased) {
          const speedRatio = isFeeding
            ? preset.hasBeltInverter
              ? curHmi.beltFrequencyHz / 45
              : 0.95
            : 0;
          for (const bTex of currentRig.beltTextures) {
            bTex.offset.y -= dt * speedRatio * 1.65;
          }
          for (const roller of currentRig.rollerMeshes) {
            roller.rotation.z -= dt * speedRatio * 6.5;
          }
          for (let i = 0; i < currentRig.vibratorMeshes.length; i++) {
            if (isFeeding) {
              const baseY =
                preset.architecture === 'dual_stage'
                  ? currentRig.stage1BeltY + 0.28
                  : 2.3;
              currentRig.vibratorMeshes[i].position.y =
                baseY + Math.sin(simElapsed * 56 + i * 1.1) * 0.01;
            }
          }
          audioRef.current.updateMachineHum(isFeeding, true, speedRatio * 0.72);
        } else {
          let totalVib = 0;
          const baseZ = preset.id === 'AMD_LM2' ? -0.18 : -0.22;
          for (let i = 0; i < currentRig.vibratorMeshes.length; i++) {
            const vibPct = isFeeding ? (curHmi.chuteVibrations[i] ?? 60) / 100 : 0;
            totalVib += vibPct;
            currentRig.vibratorMeshes[i].position.z =
              baseZ + Math.sin(simElapsed * 62 + i * 1.4) * 0.016 * vibPct;
          }
          const avgVib =
            currentRig.vibratorMeshes.length > 0
              ? totalVib / currentRig.vibratorMeshes.length
              : 0;
          audioRef.current.updateMachineHum(isFeeding, false, avgVib);
        }

        // 5. Optical Glass Dust Accumulation & 3D Wiper Bar Sweep
        let dustVal = dustRef.current;
        if (isFeeding && !wiperAnimRef.current.active) {
          dustVal = Math.min(100, dustVal + dt * 0.16);
          dustRef.current = dustVal;
        }
        if (wiperAnimRef.current.active) {
          const sweepSpeed = curHmi.wiperMode === 'two_way' ? 0.75 : 1.15;
          wiperAnimRef.current.progress += rawDt * sweepSpeed;
          const p = wiperAnimRef.current.progress;
          const span = currentRig.chuteSpanX;
          const sweepOffset =
            curHmi.wiperMode === 'two_way'
              ? p <= 0.5
                ? -0.5 + p * 2
                : 0.5 - (p - 0.5) * 2
              : -0.5 + Math.min(1, p);

          for (const wiper of currentRig.wiperMeshes) {
            if (isBeltBased) {
              wiper.position.z = sweepOffset * span;
            } else {
              wiper.position.x = sweepOffset * span;
            }
          }
          dustVal = Math.max(0, dustVal * (1 - Math.min(1, p * 1.4)));
          dustRef.current = dustVal;

          if (p >= 1) {
            wiperAnimRef.current.active = false;
            dustRef.current = 0;
            onDustRef.current(0);
          }
        }
        for (const dMat of currentRig.dustOverlayMaterials) {
          dMat.opacity = (dustRef.current / 100) * 0.54;
        }

        // 6. HMI Valve Test (1–64) Direct Single Pulse & Continuous Sweep on 3D Nozzles
        if (manualValvePulseRef.current !== null && currentRig.nozzlePositionsStage1.length > 0) {
          const nozzles = currentRig.nozzlePositionsStage1;
          const idx =
            Math.floor(((manualValvePulseRef.current - 1) / 64) * nozzles.length) %
            nozzles.length;
          const pos = nozzles[idx];
          spawnAirJet(
            pos.x,
            pos.y,
            pos.z,
            isBeltBased ? 1 : 0,
            isBeltBased ? 0 : 1,
            Math.max(2.2, curHmi.blowTimeMs),
            curHmi.contamination,
            curHmi.heavyMode,
          );
          shotsWindowCount++;
          audioRef.current.playValveTestPulse();
          manualValvePulseRef.current = null;
        }

        if (curHmi.valveTestActive && currentRig.nozzlePositionsStage1.length > 0) {
          valveScanTimer += rawDt;
          const interval = curHmi.valveTestMode === 'sweep' ? 0.12 : 0.26;
          if (valveScanTimer >= interval) {
            valveScanTimer = 0;
            const nozzles = currentRig.nozzlePositionsStage1;
            let idx = 0;
            if (curHmi.valveTestMode === 'sweep') {
              valveScanIndex = (valveScanIndex + 1) % nozzles.length;
              idx = valveScanIndex;
            } else {
              idx =
                Math.floor(((curHmi.valveTestNumber - 1) / 64) * nozzles.length) %
                nozzles.length;
            }
            const pos = nozzles[idx];
            spawnAirJet(
              pos.x,
              pos.y,
              pos.z,
              isBeltBased ? 1 : 0,
              isBeltBased ? 0 : 1,
              Math.max(2.0, curHmi.blowTimeMs),
              curHmi.contamination,
              curHmi.heavyMode,
            );
            shotsWindowCount++;
            audioRef.current.playValveTestPulse();
          }
        }

        // 7. Particle Spawning
        if (isFeeding) {
          const loadFactor = preset.hasBeltInverter
            ? Math.max(0.2, curHmi.beltFrequencyHz / 45)
            : Math.max(
                0,
                curHmi.chuteVibrations.reduce((s, v) => s + v, 0) /
                  (curHmi.chuteVibrations.length * 60),
              );
          const spawnPerSec = 52 * loadFactor * (preset.chuteCount >= 5 ? 1.2 : 0.92);
          spawnAccumulator += dt * spawnPerSec;
          while (spawnAccumulator >= 1) {
            spawnAccumulator -= 1;
            const free = particles.find((p) => !p.active);
            if (!free) break;
            spawnParticle(free);
          }
        }

        // 8. Particle Physics (Belt, Stepped 2-Stage Belt P-LQL5, and Slanted Chute)
        const gravity = -7.8;
        const [kx, ky, kz] = commodity.kernelScale;

        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const p = particles[i];
          if (!p.active) {
            _dummy.position.set(0, -20, 0);
            _dummy.scale.set(0.001, 0.001, 0.001);
            _dummy.updateMatrix();
            kernelInst.setMatrixAt(i, _dummy.matrix);
            continue;
          }

          if (p.flashTimer > 0) p.flashTimer -= dt;

          if (preset.architecture === 'belt') {
            if (p.phase === 'belt1') {
              const beltSpeed = 0.85 + (curHmi.beltFrequencyHz / 50) * 1.1;
              p.x += beltSpeed * dt;
              p.y = currentRig.stage1BeltY + 0.04;
              if (p.x >= currentRig.stage1BeltEndX) {
                p.phase = 'freefall1';
                p.vx = beltSpeed * 0.56;
                p.vy = -0.35;
              }
            } else {
              p.vy += gravity * dt;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.z += p.vz * dt;
              p.rx += dt * 4.5;
              p.rz += dt * 3.2;

              if (!p.scannedStage1 && p.y <= currentRig.scanLineYStage1) {
                p.scannedStage1 = true;
                const evalRes = evaluateParticleDetection({
                  isDefect: p.isDefect,
                  defectCode: p.defectCode,
                  defectIntensity: p.defectIntensity,
                  randomSample: Math.random(),
                  hmi: curHmi,
                  glassDustPct: dustRef.current,
                  stage: 1,
                });
                if (evalRes.shouldFire) {
                  p.markedReject = true;
                  p.flashTimer = 0.24;
                  spawnDetectMarker(p.x, p.y, p.z);
                }
              }

              if (!p.ejectedStage1 && p.y <= currentRig.ejectYStage1) {
                p.ejectedStage1 = true;
                if (p.markedReject && curHmi.ejectorOn) {
                  spawnAirJet(
                    1.08,
                    currentRig.ejectYStage1 + jetTiming.verticalOffset,
                    p.z,
                    1,
                    0,
                    curHmi.blowTimeMs,
                    curHmi.contamination,
                    curHmi.heavyMode,
                  );
                  shotsWindowCount++;
                  audioRef.current.playAirJetShot(curHmi.blowTimeMs, curHmi.heavyMode);
                  if (jetTiming.willHit) {
                    p.vx += 2.35 * jetTiming.impulseStrength;
                    p.vy += 0.35;
                  }
                } else if (
                  !p.markedReject &&
                  curHmi.ejectorOn &&
                  shotsWindowCount > 0 &&
                  Math.random() < jetTiming.adjacentCarryoverProb * 0.35
                ) {
                  p.vx += 1.95;
                }
              }

              if (p.y <= 0.26) {
                const wentReject = p.x >= currentRig.stage1SplitterX;
                if (p.isDefect) {
                  if (wentReject) countersRef.current.defectToReject++;
                  else countersRef.current.defectToGood++;
                } else {
                  if (wentReject) countersRef.current.goodToReject++;
                  else countersRef.current.goodToGood++;
                }
                p.active = false;
              }
            }
          } else if (preset.architecture === 'dual_stage') {
            // Stepped 2-Stage Horizontal Belt Physics (P-LQL5!)
            if (p.phase === 'belt1') {
              p.x += 1.55 * dt;
              p.y = currentRig.stage1BeltY + 0.05;
              if (p.x >= currentRig.stage1BeltEndX) {
                p.phase = 'freefall1';
                p.vx = 0.72;
                p.vy = -0.35;
              }
            } else if (p.phase === 'freefall1') {
              p.vy += gravity * dt;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.rx += dt * 4.5;

              if (!p.scannedStage1 && p.y <= currentRig.scanLineYStage1) {
                p.scannedStage1 = true;
                const eval1 = evaluateParticleDetection({
                  isDefect: p.isDefect,
                  defectCode: p.defectCode,
                  defectIntensity: p.defectIntensity,
                  randomSample: Math.random(),
                  hmi: curHmi,
                  glassDustPct: dustRef.current,
                  stage: 1,
                });
                if (eval1.shouldFire) {
                  p.markedReject = true;
                  p.flashTimer = 0.24;
                  spawnDetectMarker(p.x, p.y, p.z);
                }
              }

              if (!p.ejectedStage1 && p.y <= currentRig.ejectYStage1) {
                p.ejectedStage1 = true;
                if (p.markedReject && curHmi.ejectorOn) {
                  spawnAirJet(
                    -0.5,
                    currentRig.ejectYStage1 + jetTiming.verticalOffset,
                    p.z,
                    1,
                    0,
                    curHmi.blowTimeMs,
                    curHmi.contamination,
                    curHmi.heavyMode,
                  );
                  shotsWindowCount++;
                  audioRef.current.playAirJetShot(curHmi.blowTimeMs, curHmi.heavyMode);
                  if (jetTiming.willHit) {
                    p.vx += 2.05 * jetTiming.impulseStrength;
                    p.vy += 0.3;
                  }
                } else if (
                  !p.markedReject &&
                  curHmi.ejectorOn &&
                  shotsWindowCount > 0 &&
                  Math.random() < jetTiming.adjacentCarryoverProb * 0.28
                ) {
                  p.vx += 1.8;
                }
              }

              // Land on Stage 2 Belt if ejected past Stage 1 splitter, otherwise drop cleanly to Stage 1 Thành phẩm!
              if (p.y <= currentRig.stage2BeltY + 0.08 && p.x >= currentRig.stage1SplitterX) {
                p.stage = 2;
                p.phase = 'belt2';
                p.x = Math.max(currentRig.stage2BeltStartX, Math.min(0.28, p.x));
                p.y = currentRig.stage2BeltY + 0.05;
                p.vy = 0;
                p.vx = 1.45;
                p.markedReject = false;
              } else if (p.y <= 1.05 && p.x < currentRig.stage1SplitterX) {
                if (p.isDefect) countersRef.current.defectToGood++;
                else countersRef.current.goodToGood++;
                p.active = false;
              }
            } else if (p.phase === 'belt2') {
              p.x += 1.45 * dt;
              p.y = currentRig.stage2BeltY + 0.05;
              if (p.x >= currentRig.stage2BeltEndX) {
                p.phase = 'freefall2';
                p.vx = 0.68;
                p.vy = -0.3;
              }
            } else if (p.phase === 'freefall2') {
              p.vy += gravity * dt;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.rx += dt * 4.5;

              if (!p.scannedStage2 && p.y <= currentRig.scanLineYStage2) {
                p.scannedStage2 = true;
                const eval2 = evaluateParticleDetection({
                  isDefect: p.isDefect,
                  defectCode: p.defectCode,
                  defectIntensity: p.defectIntensity,
                  randomSample: Math.random(),
                  hmi: curHmi,
                  glassDustPct: dustRef.current,
                  stage: 2,
                });
                if (eval2.shouldFire) {
                  p.markedReject = true;
                  p.flashTimer = 0.24;
                  spawnDetectMarker(p.x, p.y, p.z);
                }
              }

              if (!p.ejectedStage2 && p.y <= currentRig.ejectYStage2) {
                p.ejectedStage2 = true;
                if (p.markedReject && curHmi.ejectorOn) {
                  spawnAirJet(
                    1.5,
                    currentRig.ejectYStage2 + jetTiming.verticalOffset,
                    p.z,
                    1,
                    0,
                    curHmi.blowTimeMs,
                    curHmi.contamination,
                    curHmi.heavyMode,
                  );
                  shotsWindowCount++;
                  audioRef.current.playAirJetShot(curHmi.blowTimeMs, curHmi.heavyMode);
                  if (jetTiming.willHit) {
                    p.vx += 2.15 * jetTiming.impulseStrength;
                    p.vy += 0.25;
                  }
                }
              }

              if (p.y <= 0.18) {
                const wentReject = p.x >= currentRig.stage2SplitterX;
                if (p.isDefect) {
                  if (wentReject) countersRef.current.defectToReject++;
                  else countersRef.current.defectToGood++;
                } else {
                  if (wentReject) {
                    countersRef.current.goodToReject++;
                  } else {
                    countersRef.current.goodToGood++;
                    countersRef.current.stage2RecoveredGood++;
                  }
                }
                p.active = false;
              }
            }
          } else {
            // Slanted Chute Sorters (RC5, NY3-E, LM2)
            if (p.phase === 'chute') {
              p.vy = -1.65;
              p.vz = 0.56;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.z += p.vz * dt;
              p.rx += dt * 3.6;

              const chuteBottomY = currentRig.scanLineYStage1 + 0.12;
              if (p.y <= chuteBottomY) {
                p.phase = 'freefall1';
              }
            } else {
              p.vy += gravity * dt;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.z += p.vz * dt;
              p.rx += dt * 5.0;
              p.ry += dt * 3.2;

              if (!p.scannedStage1 && p.y <= currentRig.scanLineYStage1) {
                p.scannedStage1 = true;
                const evalRes = evaluateParticleDetection({
                  isDefect: p.isDefect,
                  defectCode: p.defectCode,
                  defectIntensity: p.defectIntensity,
                  randomSample: Math.random(),
                  hmi: curHmi,
                  glassDustPct: dustRef.current,
                  stage: 1,
                });
                if (evalRes.shouldFire) {
                  p.markedReject = true;
                  p.flashTimer = 0.24;
                  spawnDetectMarker(p.x, p.y, p.z);
                }
              }

              if (!p.ejectedStage1 && p.y <= currentRig.ejectYStage1) {
                p.ejectedStage1 = true;
                if (p.markedReject && curHmi.ejectorOn) {
                  spawnAirJet(
                    p.x,
                    currentRig.ejectYStage1 + jetTiming.verticalOffset,
                    -0.02,
                    0,
                    1,
                    curHmi.blowTimeMs,
                    curHmi.contamination,
                    curHmi.heavyMode,
                  );
                  shotsWindowCount++;
                  audioRef.current.playAirJetShot(curHmi.blowTimeMs, curHmi.heavyMode);
                  if (jetTiming.willHit) {
                    p.vz += 2.15 * jetTiming.impulseStrength;
                    p.vy += 0.26;
                  }
                } else if (
                  !p.markedReject &&
                  curHmi.ejectorOn &&
                  shotsWindowCount > 0 &&
                  Math.random() < jetTiming.adjacentCarryoverProb * 0.32
                ) {
                  p.vz += 1.85;
                }
              }

              const floorStopY = preset.id === 'AMD_LM2' ? 0.72 : 0.28;
              if (p.y <= floorStopY) {
                const wentReject = p.z >= 0.26;
                if (p.isDefect) {
                  if (wentReject) countersRef.current.defectToReject++;
                  else countersRef.current.defectToGood++;
                } else {
                  if (wentReject) countersRef.current.goodToReject++;
                  else countersRef.current.goodToGood++;
                }
                p.active = false;
              }
            }
          }

          _dummy.position.set(p.x, p.y, p.z);
          _dummy.rotation.set(p.rx, p.ry, p.rz);
          _dummy.scale.set(p.scale * kx, p.scale * ky, p.scale * kz);
          _dummy.updateMatrix();
          kernelInst.setMatrixAt(i, _dummy.matrix);

          if (p.flashTimer > 0) {
            _color.copy(p.baseColor).lerp(_flashColor, 0.72);
            kernelInst.setColorAt(i, _color);
          } else {
            kernelInst.setColorAt(i, p.baseColor);
          }
        }

        kernelInst.instanceMatrix.needsUpdate = true;
        if (kernelInst.instanceColor) kernelInst.instanceColor.needsUpdate = true;

        // 9. Update 3D Air-Jet Cones & Mist Puffs
        for (let j = 0; j < AIR_JET_POOL; j++) {
          const jet = airJets[j];
          if (!jet.active) {
            _dummy.position.set(0, -20, 0);
            _dummy.scale.set(0.001, 0.001, 0.001);
            _dummy.updateMatrix();
            airJetInst.setMatrixAt(j, _dummy.matrix);
            mistInst.setMatrixAt(j, _dummy.matrix);
            continue;
          }
          jet.life -= rawDt * Math.max(0.25, slowMoRef.current);
          if (jet.life <= 0) {
            jet.active = false;
            continue;
          }
          const t = jet.life / jet.maxLife;
          _dummy.position.set(jet.x, jet.y, jet.z);
          _dummy.rotation.set(0, jet.dirX > 0.5 ? Math.PI / 2 : 0, 0);
          _dummy.scale.set(
            jet.scaleRad * t,
            jet.scaleRad * t,
            jet.scaleLen * (1.2 - t * 0.25),
          );
          _dummy.updateMatrix();
          airJetInst.setMatrixAt(j, _dummy.matrix);

          const dist = 0.34 * jet.scaleLen * (1.25 - t * 0.5);
          _dummy.position.set(jet.x + jet.dirX * dist, jet.y, jet.z + jet.dirZ * dist);
          _dummy.rotation.set(0, 0, 0);
          const mScale = (1.35 - t * 0.4) * jet.scaleRad;
          _dummy.scale.set(mScale, mScale, mScale);
          _dummy.updateMatrix();
          mistInst.setMatrixAt(j, _dummy.matrix);
        }
        airJetInst.instanceMatrix.needsUpdate = true;
        mistInst.instanceMatrix.needsUpdate = true;

        // 10. Update Optical AI Detection Rings
        for (let m = 0; m < DETECT_RING_POOL; m++) {
          const mk = detectMarkers[m];
          if (!mk.active) {
            _dummy.position.set(0, -20, 0);
            _dummy.scale.set(0.001, 0.001, 0.001);
            _dummy.updateMatrix();
            detectInst.setMatrixAt(m, _dummy.matrix);
            continue;
          }
          mk.life -= rawDt * Math.max(0.3, slowMoRef.current);
          if (mk.life <= 0) {
            mk.active = false;
            continue;
          }
          const t = mk.life / mk.maxLife;
          _dummy.position.set(mk.x, mk.y, mk.z);
          _dummy.rotation.set(0, isBeltBased ? Math.PI / 2 : 0, 0);
          const s = 0.9 + (1 - t) * 0.5;
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          detectInst.setMatrixAt(m, _dummy.matrix);
        }
        detectInst.instanceMatrix.needsUpdate = true;
      }

      // 11. Throttled React KPI Emission (~4 Hz)
      shotsWindowTimer += rawDt;
      if (shotsWindowTimer >= 0.5) {
        measuredFireRateHz = shotsWindowCount / shotsWindowTimer;
        shotsWindowCount = 0;
        shotsWindowTimer = 0;
      }

      kpiEmitAccumulator += rawDt;
      if (kpiEmitAccumulator >= 0.25) {
        kpiEmitAccumulator = 0;
        const pressureMpa = computeDynamicPressureMpa({
          fireRateHz: measuredFireRateHz,
          blowTimeMs: curHmi.blowTimeMs,
          heavyMode: curHmi.heavyMode,
          isDustCleaning: wiperAnimRef.current.active,
          running: curHmi.running,
        });
        const throughputTph = computeThroughputTph(preset, curHmi);
        const snap = computeKpiSnapshot(countersRef.current, {
          fireRateHz: measuredFireRateHz,
          pressureMpa,
          glassDustPct: dustRef.current,
          throughputTph,
        });
        onKpiRef.current(snap);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        pausedByVisibility = true;
        cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        audioRef.current.updateMachineHum(false, false, 0);
      } else if (pausedByVisibility) {
        pausedByVisibility = false;
        lastTimeMs = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    tick();

    return () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      if (currentRig) disposeRig(currentRig);
      kernelInst.geometry.dispose();
      kernelMat.dispose();
      airJetGeo.dispose();
      airJetMat.dispose();
      mistGeo.dispose();
      mistMat.dispose();
      detectGeo.dispose();
      detectMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const activePreset = SORTER_MACHINE_PRESETS[hmi.modelId];

  return (
    <div
      data-testid="sorter-3d-viewport"
      data-model={hmi.modelId}
      data-running={hmi.running ? 'true' : 'false'}
      className="relative w-full h-[410px] sm:h-[475px] lg:h-[535px] rounded-2xl overflow-hidden bg-[#111a28] border border-[#1e2d45]"
    >
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Hardware Spec Tag */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-xl bg-[#0c1424]/90 border border-white/12 px-3 py-2 text-white max-w-[85%]">
        <p className="text-[12.5px] sm:text-[13px] font-bold tracking-tight leading-tight">
          Hopphat · {activePreset.code} · {COMMODITY_PROFILES[hmi.commodityId].name}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-300 leading-tight">
          {activePreset.cameraSpec}
        </p>
      </div>

      {/* Unified Compact Bottom Control Dock (Zero Center Occlusion, Solid Translucent) */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-[#0c1424]/92 border border-white/12 px-2 py-1.5">
        <div
          role="group"
          aria-label="Góc camera 3D"
          className="flex items-center gap-1 flex-wrap"
        >
          <Video
            size={14}
            strokeWidth={1.75}
            className="text-slate-400 shrink-0 mr-0.5 hidden sm:block"
            aria-hidden="true"
          />
          {CAMERA_PRESET_BUTTONS.map((btn) => {
            const active = cameraPreset === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSelectCameraPreset(btn.id)}
                className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#0056b3] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="sm:hidden">{btn.shortLabel}</span>
                <span className="hidden sm:inline">{btn.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleXray}
            aria-pressed={xrayMode}
            className={`min-h-[30px] sm:min-h-[32px] px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors ${
              xrayMode
                ? 'bg-[#0284c7] text-white'
                : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Eye size={13} strokeWidth={1.75} />
            <span>X-Ray</span>
          </button>

          <div
            role="group"
            aria-label="Tốc độ quay chậm"
            className="flex items-center rounded-lg bg-white/5 p-0.5 border border-white/10"
          >
            <Gauge
              size={13}
              strokeWidth={1.75}
              className="text-slate-400 mx-1.5 hidden sm:block"
              aria-hidden="true"
            />
            {SLOW_MO_OPTIONS.map((opt) => {
              const active = slowMo === opt.rate;
              return (
                <button
                  key={opt.rate}
                  type="button"
                  onClick={() => onSelectSlowMo(opt.rate)}
                  className={`min-h-[26px] sm:min-h-[28px] px-1.5 sm:px-2 rounded text-[11px] hp-mono font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-[#0f172a]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onSelectCameraPreset('overview')}
            aria-label="Đặt lại góc nhìn 3D"
            title="Đặt lại góc nhìn"
            className="min-h-[30px] min-w-[30px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white flex items-center justify-center"
          >
            <RotateCw size={13} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </div>
  );
}
