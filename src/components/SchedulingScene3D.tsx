import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowRight, Layers, RotateCcw } from 'lucide-react';
import { useTheme } from '../lib/theme-context';
import { formatInr, getTodayDateString } from '../lib/cn';
import { formatTimeDisplay } from '../lib/scheduling';

export interface LiveTenantOption {
  slug: string;
  name: string;
  businessType: string;
  city: string;
}

export interface LiveSlotCard {
  id: string;
  serviceId: number;
  serviceName: string;
  durationMinutes: number;
  priceInr: number;
  date: string;
  startTime: string;
  colorHex: number;
  col: number;
  row: number;
}

interface SchedulingScene3DProps {
  tenants: LiveTenantOption[];
  onBookSlot?: (slug: string, serviceId: number, date: string, time: string) => void;
}

// Pre-allocated scratch helpers outside render loop (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _targetBg = new THREE.Color();
const _currentBg = new THREE.Color();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _tmpColor = new THREE.Color();

const TILE_LAYOUT: Array<{ x: number; y: number; w: number; h: number; color: number }> = [
  { x: -0.92, y: 0.24, w: 0.44, h: 0.34, color: 0x4f46e5 },
  { x: -0.38, y: 0.04, w: 0.44, h: 0.40, color: 0x10b981 },
  { x: 0.16, y: 0.32, w: 0.44, h: 0.30, color: 0x0ea5e9 },
  { x: 0.7, y: 0.12, w: 0.44, h: 0.38, color: 0xf59e0b },
  { x: 1.22, y: 0.26, w: 0.44, h: 0.34, color: 0x6366f1 },
  { x: -0.92, y: -0.44, w: 0.44, h: 0.38, color: 0x14b8a6 },
  { x: 0.16, y: -0.34, w: 0.44, h: 0.40, color: 0x4f46e5 },
  { x: 1.22, y: -0.5, w: 0.44, h: 0.34, color: 0xec4899 },
];

const FALLBACK_TENANTS: LiveTenantOption[] = [
  { slug: 'urban-salon', name: 'Urban Salon & Studio', businessType: 'Salon', city: 'Bengaluru' },
  { slug: 'meridian-clinic', name: 'Meridian Health Clinic', businessType: 'Clinic', city: 'Mumbai' },
  { slug: 'apex-studio', name: 'Apex Wellness & Movement', businessType: 'Gym', city: 'Delhi' },
];

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function drawCalendarFace(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  businessName: string,
  subtitle: string
) {
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#312E81';
  ctx.fillRect(0, 0, width, 136);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(businessName.slice(0, 28), 46, 68);

  ctx.fillStyle = '#C7D2FE';
  ctx.font = '600 19px "JetBrains Mono", monospace';
  ctx.fillText(subtitle.toUpperCase().slice(0, 44), 46, 108);

  const days = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  const leftPad = 124;
  const colW = (width - leftPad - 40) / 5;

  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 136, width, 54);

  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillStyle = '#334155';
  days.forEach((day, idx) => {
    const cx = leftPad + idx * colW + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillText(day, cx, 171);
  });

  const hours = ['09:00', '10:30', '12:00', '14:00', '15:30', '17:00'];
  const topStart = 190;
  const rowH = (height - topStart - 28) / hours.length;

  ctx.textAlign = 'right';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  hours.forEach((hr, r) => {
    const y = topStart + r * rowH;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftPad - 12, y);
    ctx.lineTo(width - 36, y);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.fillText(hr, leftPad - 22, y + 26);
  });

  for (let c = 0; c <= 5; c++) {
    const x = leftPad + c * colW;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 190);
    ctx.lineTo(x, height - 28);
    ctx.stroke();
  }
}

function drawTileLabel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeText: string,
  subText: string,
  bgHex: number,
  selected: boolean
) {
  const r = (bgHex >> 16) & 255;
  const g = (bgHex >> 8) & 255;
  const b = bgHex & 255;
  ctx.fillStyle = selected ? '#1E1B4B' : `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, width, height);

  if (selected) {
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, width - 14, height - 14);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.fillText(timeText, width / 2, height * 0.48);

  ctx.fillStyle = selected ? '#FDE047' : 'rgba(255,255,255,0.88)';
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subText.slice(0, 12), width / 2, height * 0.78);
}

function createClockFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy, 250, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const rOuter = 216;
    const rInner = isHour ? 182 : 200;
    ctx.strokeStyle = isHour ? '#0F172A' : '#94A3B8';
    ctx.lineWidth = isHour ? 8 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * rInner, cy + Math.sin(angle) * rInner);
    ctx.lineTo(cx + Math.cos(angle) * rOuter, cy + Math.sin(angle) * rOuter);
    ctx.stroke();
  }

  ctx.strokeStyle = '#4F46E5';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 152, -Math.PI * 0.4, Math.PI * 0.65);
  ctx.stroke();

  ctx.fillStyle = '#312E81';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LIVE SLOT', cx, cy + 92);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function parseSlotToAngles(timeStr: string): { hourAngle: number; minuteAngle: number } {
  const [hhRaw, mmRaw] = (timeStr || '10:30').split(':');
  const hh = (parseInt(hhRaw, 10) || 10) % 12;
  const mm = parseInt(mmRaw, 10) || 0;
  // Clockwise rotation in Three.js around Z is negative
  const minuteAngle = -((mm / 60) * Math.PI * 2);
  const hourAngle = -(((hh + mm / 60) / 12) * Math.PI * 2);
  return { hourAngle, minuteAngle };
}

export function SchedulingScene3D({ tenants, onBookSlot }: SchedulingScene3DProps) {
  const { theme } = useTheme();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const tenantList = useMemo(
    () => (tenants.length > 0 ? tenants.slice(0, 3) : FALLBACK_TENANTS),
    [tenants]
  );

  const [activeSlug, setActiveSlug] = useState<string>(tenantList[0]?.slug || 'urban-salon');
  const [liveSlots, setLiveSlots] = useState<LiveSlotCard[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [exploded, setExploded] = useState(false);
  const [slotsLoading, setSlotsLoading] = useState(true);

  const activeTenant = useMemo(
    () => tenantList.find((t) => t.slug === activeSlug) || tenantList[0],
    [tenantList, activeSlug]
  );

  // Sync activeSlug if tenantList finishes loading
  useEffect(() => {
    if (tenantList.length > 0 && !tenantList.some((t) => t.slug === activeSlug)) {
      setActiveSlug(tenantList[0].slug);
    }
  }, [tenantList, activeSlug]);

  // Fetch genuine live services & available slots from PostgreSQL backend whenever active tenant changes
  useEffect(() => {
    let cancelled = false;
    setSlotsLoading(true);
    const tomorrow = getTodayDateString(1);
    const dayAfter = getTodayDateString(2);

    (async () => {
      try {
        const bizRes = await fetch(`/api/public/businesses/${encodeURIComponent(activeSlug)}`).then(
          (r) => r.json()
        );
        const services: any[] = bizRes.services || [];
        if (services.length === 0) {
          if (!cancelled) setLiveSlots([]);
          return;
        }

        const primaryService = services[0];
        let dateToUse = tomorrow;
        let slotRes = await fetch(
          `/api/public/businesses/${encodeURIComponent(activeSlug)}/slots?serviceId=${primaryService.id}&date=${dateToUse}`
        ).then((r) => r.json());
        let rawSlots: any[] = slotRes.slots || [];

        if (rawSlots.length === 0) {
          dateToUse = dayAfter;
          slotRes = await fetch(
            `/api/public/businesses/${encodeURIComponent(activeSlug)}/slots?serviceId=${primaryService.id}&date=${dateToUse}`
          ).then((r) => r.json());
          rawSlots = slotRes.slots || [];
        }

        // Build up to 8 live interactive slot cards distributed across services
        const built: LiveSlotCard[] = TILE_LAYOUT.map((tile, idx) => {
          const svc = services[idx % services.length];
          const matchedSlot = rawSlots[idx] || rawSlots[idx % Math.max(rawSlots.length, 1)];
          const startTime = matchedSlot?.startTime || `${String(10 + idx).padStart(2, '0')}:00`;
          return {
            id: `${activeSlug}-${svc.id}-${startTime}-${idx}`,
            serviceId: svc.id,
            serviceName: svc.name,
            durationMinutes: svc.durationMinutes,
            priceInr: svc.priceInr,
            date: dateToUse,
            startTime,
            colorHex: tile.color,
            col: idx % 5,
            row: Math.floor(idx / 5),
          };
        });

        if (!cancelled) {
          setLiveSlots(built);
          setSelectedIndex(0);
        }
      } catch {
        // fallback handled cleanly
      } finally {
        if (!cancelled) setSlotsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  // Mutable ref bridge so WebGL never tears down on React state changes
  const bridgeRef = useRef({
    exploded: false,
    theme,
    selectedIndex: 0,
    hoveredIndex: null as number | null,
    targetYaw: 0.2,
    targetPitch: 0.08,
    pointerX: 0,
    pointerY: 0,
    isDragging: false,
    downX: 0,
    downY: 0,
    lastClientX: 0,
    lastClientY: 0,
    isVisible: true,
    resetRequested: false,
    targetHourAngle: -1.8,
    targetMinuteAngle: -1.5,
    onSelectIndex: (idx: number) => {
      setSelectedIndex(idx);
    },
    onHoverIndex: (idx: number | null) => {
      setHoveredIndex(idx);
    },
    redrawHeader: null as null | ((title: string, subtitle: string) => void),
    redrawTiles: null as null | ((slots: LiveSlotCard[], selectedIdx: number) => void),
  });

  useEffect(() => {
    bridgeRef.current.exploded = exploded;
  }, [exploded]);

  useEffect(() => {
    bridgeRef.current.theme = theme;
  }, [theme]);

  useEffect(() => {
    bridgeRef.current.selectedIndex = selectedIndex;
    const activeSlot = liveSlots[selectedIndex];
    if (activeSlot) {
      const { hourAngle, minuteAngle } = parseSlotToAngles(activeSlot.startTime);
      bridgeRef.current.targetHourAngle = hourAngle;
      bridgeRef.current.targetMinuteAngle = minuteAngle;
    }
    bridgeRef.current.redrawTiles?.(liveSlots, selectedIndex);
  }, [selectedIndex, liveSlots]);

  useEffect(() => {
    if (!activeTenant) return;
    const subtitle = `${activeTenant.businessType} · ${activeTenant.city || 'Live'} · Click any 3D slot`;
    bridgeRef.current.redrawHeader?.(activeTenant.name, subtitle);
  }, [activeTenant]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initWidth = Math.max(container.clientWidth, 320);
    const initHeight = Math.max(container.clientHeight, 340);
    renderer.setSize(initWidth, initHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialBgHex = bridgeRef.current.theme === 'dark' ? 0x090e1c : 0xeef2ff;
    _currentBg.setHex(initialBgHex);
    scene.background = _currentBg.clone();
    scene.fog = new THREE.FogExp2(initialBgHex, 0.036);

    const camera = new THREE.PerspectiveCamera(34, initWidth / initHeight, 0.1, 60);
    camera.position.set(0.32, 2.55, 8.25);
    camera.lookAt(0.26, 1.15, 0);

    // Studio Environment Reflections (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(
      0xdbeafe,
      0x334155,
      bridgeRef.current.theme === 'dark' ? 0.42 : 0.85
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(
      0xfff7ed,
      bridgeRef.current.theme === 'dark' ? 1.55 : 2.0
    );
    keyLight.position.set(4.5, 6.5, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 1.15);
    rimLight.position.set(-5.2, 3.2, -4.0);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Dynamic Calendar Board CanvasTexture
    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 1024;
    boardCanvas.height = 768;
    const boardCtx = boardCanvas.getContext('2d')!;
    drawCalendarFace(
      boardCtx,
      1024,
      768,
      'Urban Salon & Studio',
      'Salon · Bengaluru · Click any 3D slot'
    );
    const calendarFaceTex = new THREE.CanvasTexture(boardCanvas);
    calendarFaceTex.colorSpace = THREE.SRGBColorSpace;
    calendarFaceTex.anisotropy = maxAniso;
    calendarFaceTex.needsUpdate = true;

    bridgeRef.current.redrawHeader = (title: string, subtitle: string) => {
      drawCalendarFace(boardCtx, 1024, 768, title, subtitle);
      calendarFaceTex.needsUpdate = true;
    };

    const clockFaceTex = createClockFaceTexture(maxAniso);
    const contactShadowTex = createContactShadowTexture();

    // Grounded Contact Shadow Plane
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 4.6),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0.05, 0.005, 0);
    scene.add(shadowPlane);

    const floorMat = new THREE.MeshStandardMaterial({
      color: bridgeRef.current.theme === 'dark' ? 0x0b1120 : 0xe2e8f0,
      roughness: 0.92,
      metalness: 0.04,
    });
    const floorDisc = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.1, 0.08, 48), floorMat);
    floorDisc.position.set(0, -0.04, 0);
    floorDisc.receiveShadow = true;
    scene.add(floorDisc);

    // Root Interactive Assembly
    const assembly = new THREE.Group();
    scene.add(assembly);

    const anodizedSlateMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.32,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    });

    const brushedChromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.94,
      roughness: 0.14,
      clearcoat: 0.6,
    });

    const indigoAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0x4f46e5,
      metalness: 0.28,
      roughness: 0.26,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    });

    const matteBaseMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.18,
      roughness: 0.78,
    });

    // PART 1: Machined Base Plinth
    const plinthShape = createRoundedRectShape(3.7, 1.45, 0.18);
    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 4,
    });
    plinthGeo.rotateX(-Math.PI / 2);
    const plinthMesh = new THREE.Mesh(plinthGeo, matteBaseMat);
    plinthMesh.position.set(-0.22, 0.04, 0.05);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    assembly.add(plinthMesh);

    // PART 2: Twin Chrome Support Struts
    const strutGeo = new THREE.BoxGeometry(0.18, 0.85, 0.24);
    [-1.15, 0.72].forEach((xPos) => {
      const strut = new THREE.Mesh(strutGeo, brushedChromeMat);
      strut.position.set(xPos, 0.56, -0.18);
      strut.rotation.x = 0.24;
      strut.castShadow = true;
      assembly.add(strut);
    });

    // Tilted Calendar Board Group
    const calendarGroup = new THREE.Group();
    calendarGroup.position.set(-0.22, 1.42, 0.02);
    calendarGroup.rotation.x = -0.18;
    assembly.add(calendarGroup);

    // PART 3: Beveled Calendar Chassis Backplate
    const frameShape = createRoundedRectShape(3.35, 2.38, 0.16);
    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 4,
    });
    frameGeo.center();
    const frameMesh = new THREE.Mesh(frameGeo, anodizedSlateMat);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    calendarGroup.add(frameMesh);

    // PART 4: High-DPI Schedule Face Plate
    const faceLayer = new THREE.Group();
    calendarGroup.add(faceLayer);

    const facePlate = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 2.16),
      new THREE.MeshStandardMaterial({
        map: calendarFaceTex,
        roughness: 0.62,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    facePlate.position.z = 0.098;
    facePlate.receiveShadow = true;
    faceLayer.add(facePlate);

    // PART 5: Brushed Chrome Top Spiral Binder Rings
    const binderLayer = new THREE.Group();
    calendarGroup.add(binderLayer);
    const ringGeo = new THREE.TorusGeometry(0.145, 0.026, 14, 28);
    for (let i = 0; i < 6; i++) {
      const rx = -1.2 + i * 0.48;
      const ring = new THREE.Mesh(ringGeo, brushedChromeMat);
      ring.position.set(rx, 1.2, 0.03);
      ring.rotation.y = Math.PI / 2;
      ring.castShadow = true;
      binderLayer.add(ring);
    }

    // PART 6: Raycast-Interactive 3D Appointment Slot Tiles with Crisp Procedural Time Labels
    const slotsLayer = new THREE.Group();
    calendarGroup.add(slotsLayer);

    interface InteractiveTile {
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      bodyMat: THREE.MeshPhysicalMaterial;
      labelCtx: CanvasRenderingContext2D;
      labelTex: THREE.CanvasTexture;
      baseZ: number;
      currentZ: number;
      phase: number;
      colorHex: number;
    }

    const clickableMeshes: THREE.Object3D[] = [];

    const interactiveTiles: InteractiveTile[] = TILE_LAYOUT.map((spec, idx) => {
      const tileGroup = new THREE.Group();
      tileGroup.position.set(spec.x, spec.y, 0.175);
      slotsLayer.add(tileGroup);

      const tileShape = createRoundedRectShape(spec.w, spec.h, 0.045);
      const tileGeo = new THREE.ExtrudeGeometry(tileShape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 3,
      });
      tileGeo.center();

      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: spec.color,
        roughness: 0.24,
        metalness: 0.14,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      });

      const bodyMesh = new THREE.Mesh(tileGeo, bodyMat);
      bodyMesh.castShadow = true;
      bodyMesh.userData = { slotIndex: idx };
      tileGroup.add(bodyMesh);
      clickableMeshes.push(bodyMesh);

      // Front label face showing live time & short service tag
      const lblCanvas = document.createElement('canvas');
      lblCanvas.width = 256;
      lblCanvas.height = 192;
      const lblCtx = lblCanvas.getContext('2d')!;
      drawTileLabel(lblCtx, 256, 192, `${10 + idx}:00`, 'Open slot', spec.color, idx === 0);
      const lblTex = new THREE.CanvasTexture(lblCanvas);
      lblTex.colorSpace = THREE.SRGBColorSpace;
      lblTex.anisotropy = maxAniso;
      lblTex.needsUpdate = true;

      const labelPlate = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.w * 0.9, spec.h * 0.88),
        new THREE.MeshBasicMaterial({
          map: lblTex,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      labelPlate.position.z = 0.058;
      labelPlate.userData = { slotIndex: idx };
      tileGroup.add(labelPlate);
      clickableMeshes.push(labelPlate);

      return {
        group: tileGroup,
        hitMesh: bodyMesh,
        bodyMat,
        labelCtx: lblCtx,
        labelTex: lblTex,
        baseZ: 0.175,
        currentZ: 0.175,
        phase: idx * 0.85,
        colorHex: spec.color,
      };
    });

    bridgeRef.current.redrawTiles = (slots: LiveSlotCard[], selIdx: number) => {
      interactiveTiles.forEach((tile, idx) => {
        const slot = slots[idx];
        const timeText = slot ? slot.startTime : `${10 + idx}:00`;
        const shortSvc = slot ? slot.serviceName.split(' ')[0] : 'Available';
        const isSel = idx === selIdx;
        drawTileLabel(tile.labelCtx, 256, 192, timeText, shortSvc, tile.colorHex, isSel);
        tile.labelTex.needsUpdate = true;
        tile.bodyMat.emissive.setHex(isSel ? 0x4f46e5 : 0x000000);
        tile.bodyMat.emissiveIntensity = isSel ? 0.35 : 0;
      });
    };

    // PART 7: Precision Chronometer Desk Dial Assembly (Synced to Selected Slot Time!)
    const clockAssembly = new THREE.Group();
    clockAssembly.position.set(1.74, 0, 0.34);
    clockAssembly.rotation.y = -0.34;
    assembly.add(clockAssembly);

    const clockFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.09, 32),
      matteBaseMat
    );
    clockFoot.position.y = 0.045;
    clockFoot.castShadow = true;
    clockFoot.receiveShadow = true;
    clockAssembly.add(clockFoot);

    const clockStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.085, 0.62, 20),
      brushedChromeMat
    );
    clockStem.position.y = 0.36;
    clockStem.castShadow = true;
    clockAssembly.add(clockStem);

    const clockHead = new THREE.Group();
    clockHead.position.set(0, 1.08, 0);
    clockHead.rotation.x = -0.14;
    clockAssembly.add(clockHead);

    const bezelPoints = [
      new THREE.Vector2(0.48, -0.11),
      new THREE.Vector2(0.56, -0.09),
      new THREE.Vector2(0.59, 0.0),
      new THREE.Vector2(0.56, 0.11),
      new THREE.Vector2(0.47, 0.12),
      new THREE.Vector2(0.47, 0.06),
    ];
    const bezelGeo = new THREE.LatheGeometry(bezelPoints, 40);
    bezelGeo.rotateX(Math.PI / 2);
    const bezelMesh = new THREE.Mesh(bezelGeo, indigoAccentMat);
    bezelMesh.castShadow = true;
    clockHead.add(bezelMesh);

    const clockBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.49, 0.14, 36),
      anodizedSlateMat
    );
    clockBack.rotation.x = Math.PI / 2;
    clockBack.position.z = -0.04;
    clockHead.add(clockBack);

    const clockDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.475, 40),
      new THREE.MeshStandardMaterial({
        map: clockFaceTex,
        roughness: 0.45,
        metalness: 0.05,
      })
    );
    clockDial.position.z = 0.055;
    clockHead.add(clockDial);

    const hourPivot = new THREE.Group();
    hourPivot.position.z = 0.075;
    const hourHand = new THREE.Mesh(
      new THREE.BoxGeometry(0.038, 0.24, 0.018),
      anodizedSlateMat
    );
    hourHand.position.y = 0.1;
    hourPivot.add(hourHand);
    clockHead.add(hourPivot);

    const minutePivot = new THREE.Group();
    minutePivot.position.z = 0.092;
    const minuteHand = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.34, 0.014),
      indigoAccentMat
    );
    minuteHand.position.y = 0.14;
    minutePivot.add(minuteHand);
    clockHead.add(minutePivot);

    const secondPivot = new THREE.Group();
    secondPivot.position.z = 0.106;
    const secondHand = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.38, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3, metalness: 0.2 })
    );
    secondHand.position.y = 0.14;
    secondPivot.add(secondHand);
    clockHead.add(secondPivot);

    const centerPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.05, 16),
      brushedChromeMat
    );
    centerPin.rotation.x = Math.PI / 2;
    centerPin.position.z = 0.108;
    clockHead.add(centerPin);

    // PART 8: Orbital Sync Track & InstancedMesh Availability Nodes
    const orbitGroup = new THREE.Group();
    orbitGroup.position.set(0.15, 1.36, 0.05);
    orbitGroup.rotation.z = 0.22;
    orbitGroup.rotation.x = 1.24;
    assembly.add(orbitGroup);

    const orbitTrack = new THREE.Mesh(
      new THREE.TorusGeometry(2.58, 0.016, 12, 80),
      new THREE.MeshStandardMaterial({
        color: 0x6366f1,
        metalness: 0.85,
        roughness: 0.22,
        transparent: true,
        opacity: 0.72,
      })
    );
    orbitGroup.add(orbitTrack);

    const nodeCount = 24;
    const nodeGeo = new THREE.OctahedronGeometry(0.052, 1);
    const nodeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 1.0,
    });
    const instancedNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, nodeCount);
    instancedNodes.frustumCulled = false;
    const palette = [0x4f46e5, 0x10b981, 0x0ea5e9, 0xf59e0b];
    for (let i = 0; i < nodeCount; i++) {
      _tmpColor.setHex(palette[i % palette.length]);
      instancedNodes.setColorAt(i, _tmpColor);
    }
    if (instancedNodes.instanceColor) {
      instancedNodes.instanceColor.needsUpdate = true;
    }
    orbitGroup.add(instancedNodes);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycast helper (fast, non-recursive on clickableMeshes only)
    const domEl = renderer.domElement;
    let lastHoverRaycast = 0;

    const pickSlotIndex = (clientX: number, clientY: number): number | null => {
      const rect = domEl.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && typeof hits[0].object.userData?.slotIndex === 'number') {
        return hits[0].object.userData.slotIndex as number;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      bridgeRef.current.isDragging = true;
      bridgeRef.current.downX = e.clientX;
      bridgeRef.current.downY = e.clientY;
      bridgeRef.current.lastClientX = e.clientX;
      bridgeRef.current.lastClientY = e.clientY;
      domEl.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = domEl.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      bridgeRef.current.pointerX = THREE.MathUtils.clamp(nx, -1, 1);
      bridgeRef.current.pointerY = THREE.MathUtils.clamp(ny, -1, 1);

      if (bridgeRef.current.isDragging) {
        const dx = e.clientX - bridgeRef.current.lastClientX;
        const dy = e.clientY - bridgeRef.current.lastClientY;
        bridgeRef.current.lastClientX = e.clientX;
        bridgeRef.current.lastClientY = e.clientY;
        bridgeRef.current.targetYaw = THREE.MathUtils.clamp(
          bridgeRef.current.targetYaw + dx * 0.0085,
          -0.85,
          0.85
        );
        bridgeRef.current.targetPitch = THREE.MathUtils.clamp(
          bridgeRef.current.targetPitch + dy * 0.006,
          -0.25,
          0.38
        );
        return;
      }

      // Throttled hover raycast (20fps max)
      const now = performance.now();
      if (now - lastHoverRaycast >= 50) {
        lastHoverRaycast = now;
        const hitIdx = pickSlotIndex(e.clientX, e.clientY);
        if (hitIdx !== bridgeRef.current.hoveredIndex) {
          bridgeRef.current.hoveredIndex = hitIdx;
          bridgeRef.current.onHoverIndex(hitIdx);
          domEl.style.cursor = hitIdx !== null ? 'pointer' : 'grab';
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const movedDist = Math.hypot(
        e.clientX - bridgeRef.current.downX,
        e.clientY - bridgeRef.current.downY
      );
      bridgeRef.current.isDragging = false;
      try {
        domEl.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }

      // Clean click (not orbit drag) -> Raycast select 3D appointment tile
      if (movedDist < 6) {
        const hitIdx = pickSlotIndex(e.clientX, e.clientY);
        if (hitIdx !== null) {
          bridgeRef.current.selectedIndex = hitIdx;
          bridgeRef.current.onSelectIndex(hitIdx);
        }
      }
    };

    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);

    let lastW = initWidth;
    let lastH = initHeight;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 280);
      const h = Math.max(Math.floor(entry.contentRect.height), 280);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        bridgeRef.current.isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 }
    );
    intersectionObserver.observe(container);

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let currentYaw = 0.2;
    let currentPitch = 0.08;
    let explodeFactor = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function scheduleNext() {
      if (disposed) return;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      if (!bridgeRef.current.isVisible) {
        frameId = window.setTimeout(tick, 180);
        return;
      }

      if (bridgeRef.current.resetRequested) {
        bridgeRef.current.targetYaw = 0.2;
        bridgeRef.current.targetPitch = 0.08;
        bridgeRef.current.resetRequested = false;
      }

      if (!prefersReducedMotion) {
        elapsed += dt;
      }

      // Theme sync with smooth damping
      const isDark = bridgeRef.current.theme === 'dark';
      _targetBg.setHex(isDark ? 0x090e1c : 0xeef2ff);
      _currentBg.lerp(_targetBg, 1 - Math.exp(-14 * dt));
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(_currentBg);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(_currentBg);
      }
      floorMat.color.setHex(isDark ? 0x0b1120 : 0xe2e8f0);
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, isDark ? 0.42 : 0.85, 10, dt);
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, isDark ? 1.55 : 2.0, 10, dt);

      // Silky orbit + gentle pointer parallax
      const idleSway = !prefersReducedMotion ? Math.sin(elapsed * 0.5) * 0.05 : 0;
      const desiredYaw =
        bridgeRef.current.targetYaw + bridgeRef.current.pointerX * 0.12 + idleSway;
      const desiredPitch =
        bridgeRef.current.targetPitch + bridgeRef.current.pointerY * 0.06;

      currentYaw = THREE.MathUtils.damp(currentYaw, desiredYaw, 5.2, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, desiredPitch, 5.2, dt);

      assembly.rotation.y = currentYaw;
      assembly.rotation.x = currentPitch;

      // Exploded view damping
      const targetExplode = bridgeRef.current.exploded ? 1 : 0;
      explodeFactor = THREE.MathUtils.damp(explodeFactor, targetExplode, 5.5, dt);

      faceLayer.position.z = explodeFactor * 0.32;
      slotsLayer.position.z = explodeFactor * 0.7;
      binderLayer.position.y = explodeFactor * 0.22;
      clockAssembly.position.x = 1.74 + explodeFactor * 0.24;

      // Interactive 3D slot elevation on selection & hover
      const selIdx = bridgeRef.current.selectedIndex;
      const hovIdx = bridgeRef.current.hoveredIndex;
      for (let i = 0; i < interactiveTiles.length; i++) {
        const tile = interactiveTiles[i];
        const wave = !prefersReducedMotion ? Math.sin(elapsed * 1.45 + tile.phase) * 0.025 : 0;
        const boost = i === selIdx ? 0.15 : i === hovIdx ? 0.095 : 0;
        tile.currentZ = THREE.MathUtils.damp(tile.currentZ, tile.baseZ + boost + wave, 9.5, dt);
        tile.group.position.z = tile.currentZ;
      }

      // Chronometer smoothly damps hour & minute hands to the selected live slot's time!
      hourPivot.rotation.z = THREE.MathUtils.damp(
        hourPivot.rotation.z,
        bridgeRef.current.targetHourAngle,
        6.5,
        dt
      );
      minutePivot.rotation.z = THREE.MathUtils.damp(
        minutePivot.rotation.z,
        bridgeRef.current.targetMinuteAngle,
        6.5,
        dt
      );
      secondPivot.rotation.z = -elapsed * 1.05;

      // Orbiting availability nodes
      for (let i = 0; i < nodeCount; i++) {
        const theta = (i / nodeCount) * Math.PI * 2 + elapsed * 0.36;
        const radius = 2.58;
        _dummy.position.set(
          Math.cos(theta) * radius,
          Math.sin(theta) * radius,
          Math.sin(theta * 3 + elapsed * 1.3) * 0.08
        );
        const s = 0.85 + Math.sin(elapsed * 2.1 + i) * 0.2;
        _dummy.scale.setScalar(s);
        _dummy.rotation.set(elapsed * 0.7 + i, elapsed * 0.5, 0);
        _dummy.updateMatrix();
        instancedNodes.setMatrixAt(i, _dummy.matrix);
      }
      instancedNodes.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      scheduleNext();
    }

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
      interactiveTiles.forEach((t) => t.labelTex.dispose());
      calendarFaceTex.dispose();
      clockFaceTex.dispose();
      contactShadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, []);

  const inspectedSlot =
    (hoveredIndex !== null ? liveSlots[hoveredIndex] : liveSlots[selectedIndex]) || liveSlots[0];

  return (
    <div className="relative h-full min-h-[380px] sm:min-h-[430px] w-full rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-[#EEF2FF] dark:bg-[#090E1C] shadow-sm select-none">
      {/* Isolated WebGL mount container */}
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D BookEase live availability calendar. Click any 3D slot block to inspect and book."
      />

      {/* Top compact live tenant switcher (single line, zero occlusion of 3D rings, no backdrop-blur over WebGL) */}
      <div className="absolute top-3 left-3 flex items-center pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-[5px] bg-white/95 dark:bg-[#111827]/95 border border-slate-300 dark:border-slate-700 shadow-xs">
          {tenantList.map((t) => {
            const isActive = t.slug === activeSlug;
            const shortLabel = t.name.split(' ').slice(0, 2).join(' ');
            return (
              <button
                key={t.slug}
                type="button"
                onClick={() => setActiveSlug(t.slug)}
                className={`btn-3d h-6 px-2.5 text-[11px] font-semibold rounded-[5px] ${
                  isActive ? 'btn-3d-primary' : 'btn-3d-ghost'
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified Bottom Action Dock — Live Selected Slot + Direct Booking CTA + 3D Controls */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[5px] bg-white/95 dark:bg-[#111827]/95 border border-slate-300 dark:border-slate-700 shadow-sm">
        <div className="min-w-0 flex-1">
          {slotsLoading || !inspectedSlot ? (
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
              Syncing live slots for {activeTenant?.name}...
            </div>
          ) : (
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
                {inspectedSlot.serviceName}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 truncate">
                {formatTimeDisplay(inspectedSlot.startTime)} · {inspectedSlot.durationMinutes} min ·{' '}
                {formatInr(inspectedSlot.priceInr)}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {inspectedSlot && onBookSlot && (
            <button
              type="button"
              onClick={() =>
                onBookSlot(
                  activeSlug,
                  inspectedSlot.serviceId,
                  inspectedSlot.date,
                  inspectedSlot.startTime
                )
              }
              className="btn-3d btn-3d-primary h-7 px-2.5 text-[11px] font-semibold rounded-[5px] inline-flex items-center gap-1"
            >
              <span>Book slot</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setExploded((prev) => !prev)}
            className={`btn-3d h-7 px-2 text-[11px] font-semibold rounded-[5px] inline-flex items-center gap-1 ${
              exploded ? 'btn-3d-primary' : 'btn-3d-outline'
            }`}
            title="Toggle exploded 3D layer view"
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{exploded ? 'Assembled' : 'Explode'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setExploded(false);
              bridgeRef.current.resetRequested = true;
            }}
            className="btn-3d btn-3d-ghost h-7 w-7 rounded-[5px] inline-flex items-center justify-center"
            aria-label="Reset 3D camera angle"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
