import * as THREE from "three";

export function detectSoftwareGl(): boolean {
  const probe = document.createElement("canvas").getContext("webgl2");
  if (!probe) return true;
  const ext = probe.getExtension("WEBGL_debug_renderer_info");
  const param = ext ? probe.getParameter(ext.UNMASKED_RENDERER_WEBGL) : probe.getParameter(probe.RENDERER);
  const gpu = String(param || "");
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export function createBrushedSteelTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, "#b4bec8");
  grad.addColorStop(0.22, "#d4dce4");
  grad.addColorStop(0.45, "#a3aeb9");
  grad.addColorStop(0.68, "#e2e9f0");
  grad.addColorStop(1, "#b4bec8");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    const alpha = (Math.sin(y * 0.72) * 0.5 + 0.5) * 0.09;
    ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(28,42,56,${alpha})`;
    ctx.fillRect(0, y, 512, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createBrushedBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 112 + Math.round((Math.sin(y * 1.9) * 0.5 + Math.cos(y * 0.65) * 0.5) * 26);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGalvanizedTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#a7b1bc";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 79) % 256;
    const y = (i * 157) % 256;
    const w = 6 + (i % 12);
    const h = 5 + ((i * 3) % 10);
    const tone = 148 + ((i * 23) % 44);
    ctx.fillStyle = `rgba(${tone},${tone + 4},${tone + 9},0.42)`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + ((i % 5) - 2));
    ctx.lineTo(x + w - 2, y + h);
    ctx.lineTo(x - 2, y + h - 1);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createPowderCoatBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4800; i++) {
    const x = (i * 61) % 256;
    const y = (i * 139) % 256;
    const v = 104 + ((i * 37) % 48);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createConcreteFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#8d98a4";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    const v = 124 + ((i * 29) % 48);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.22)`;
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.strokeStyle = "rgba(48, 58, 68, 0.48)";
  ctx.lineWidth = 3.5;
  ctx.strokeRect(1.75, 1.75, 508.5, 508.5);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  ctx.strokeStyle = "rgba(195, 206, 218, 0.25)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(259, 0);
  ctx.lineTo(259, 512);
  ctx.moveTo(0, 259);
  ctx.lineTo(512, 259);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 10);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createConcretePadTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#a2acb6";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 53) % 256;
    const y = (i * 113) % 256;
    const v = 142 + ((i * 19) % 42);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.24)`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 126);
  grad.addColorStop(0, "rgba(10, 18, 28, 0.72)");
  grad.addColorStop(0.55, "rgba(12, 22, 32, 0.34)");
  grad.addColorStop(1, "rgba(12, 22, 32, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGaugeScaleTexture(
  maxAniso: number,
  maxLevelM = 4.0,
  maxCapacityL = 4000
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 272;
  c.height = 1024;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 272, 1024);

  ctx.fillStyle = "rgba(14, 42, 70, 0.30)";
  ctx.fillRect(14, 14, 240, 996);

  const topPad = 56;
  const botPad = 972;
  const span = botPad - topPad;

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(40, topPad);
  ctx.lineTo(40, botPad);
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(5, 16, 28, 0.88)";
  ctx.shadowBlur = 6;

  const steps = 40;
  for (let step = 0; step <= steps; step++) {
    const frac = step / steps;
    const y = botPad - frac * span;
    const isMajor = step % 10 === 0;
    const isMid = step % 5 === 0;
    const tickLen = isMajor ? 38 : isMid ? 26 : 15;
    ctx.strokeStyle = isMajor ? "#ffffff" : "rgba(240, 248, 255, 0.88)";
    ctx.lineWidth = isMajor ? 4 : 2.2;
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(40 + tickLen, y);
    ctx.stroke();

    if (isMajor) {
      const valM = (frac * maxLevelM).toFixed(1);
      const valL = Math.round(frac * maxCapacityL).toLocaleString("en-US");
      ctx.font = '600 28px "JetBrains Mono", monospace';
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${valM} m`, 88, y - 13);
      ctx.font = '600 22px "JetBrains Mono", monospace';
      ctx.fillStyle = "#7ce4ff";
      ctx.fillText(`${valL} L`, 88, y + 16);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createPourStreamTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, 256, 0);
  bg.addColorStop(0, "rgba(41, 182, 246, 0.55)");
  bg.addColorStop(0.5, "rgba(212, 246, 255, 0.96)");
  bg.addColorStop(1, "rgba(41, 182, 246, 0.55)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 60; i++) {
    const x = (i * 37) % 256;
    const y = (i * 89) % 512;
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.fillRect(x, y, 5, 65);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

export function createPressureDialTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f4f7fa";
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#2b3847";
  ctx.lineWidth = 8;
  ctx.stroke();

  const startA = Math.PI * 0.75;
  const endA = Math.PI * 2.25;
  for (let i = 0; i <= 20; i++) {
    const frac = i / 20;
    const a = startA + frac * (endA - startA);
    const isMaj = i % 5 === 0;
    const r1 = isMaj ? 82 : 94;
    const r2 = 108;
    ctx.strokeStyle = i >= 16 ? "#d32f2f" : "#1f2b38";
    ctx.lineWidth = isMaj ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
    ctx.lineTo(128 + Math.cos(a) * r2, 128 + Math.sin(a) * r2);
    ctx.stroke();
    if (isMaj) {
      ctx.fillStyle = "#1f2b38";
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i / 5), 128 + Math.cos(a) * 60, 128 + Math.sin(a) * 60);
    }
  }
  ctx.fillStyle = "#485b6e";
  ctx.font = '700 20px "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("BAR", 128, 176);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createVfdScreenTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#081c2e";
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = "#29b6f6";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 152);
  ctx.fillStyle = "#7ce4ff";
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText("SINAMICS G120", 18, 34);
  ctx.fillStyle = "#ffffff";
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText("S7-1500 MCC", 18, 78);
  ctx.fillStyle = "#16c749";
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText("50.0 Hz · 1450 RPM", 18, 118);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createMotorNameplateTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#18222e";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(10, 10, 236, 26);
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText("P-101 / M-101 IE3", 18, 29);
  ctx.fillStyle = "#93c5fd";
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText("1.5 kW  400V 50Hz", 16, 62);
  ctx.fillStyle = "#f8fafc";
  ctx.fillText("1450 RPM  Q 120 L/m", 16, 86);
  ctx.fillStyle = "#fbbf24";
  ctx.fillText("H 19.8m  EFF 78%", 16, 110);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export interface MaterialRegistry {
  maxAniso: number;
  floorTex: THREE.CanvasTexture;
  pourTex: THREE.CanvasTexture;
  dialTex: THREE.CanvasTexture;
  vfdScreenTex: THREE.CanvasTexture;
  motorPlateTex: THREE.CanvasTexture;
  matBrushedSteel: THREE.MeshPhysicalMaterial;
  matCutawayTrim: THREE.MeshStandardMaterial;
  matGalvanized: THREE.MeshStandardMaterial;
  matPaintedSteel: THREE.MeshPhysicalMaterial;
  matDarkSteel: THREE.MeshPhysicalMaterial;
  matTankInterior: THREE.MeshStandardMaterial;
  matSkidConcreteSteel: THREE.MeshStandardMaterial;
  matPadConcrete: THREE.MeshStandardMaterial;
  matSafetyYellow: THREE.MeshPhysicalMaterial;
  matValveRed: THREE.MeshPhysicalMaterial;
  matPowderCoat: THREE.MeshPhysicalMaterial;
  matCabinetGrey: THREE.MeshPhysicalMaterial;
  matMotorBlue: THREE.MeshPhysicalMaterial;
  matCastIron: THREE.MeshStandardMaterial;
  matVoluteInterior: THREE.MeshStandardMaterial;
  matBronzeImpeller: THREE.MeshStandardMaterial;
  matBrass: THREE.MeshStandardMaterial;
  matElastomerOrange: THREE.MeshStandardMaterial;
  matIndustrialGlass: THREE.MeshPhysicalMaterial;
  matPumpSightGlass: THREE.MeshPhysicalMaterial;
  matValveActuatorBlue: THREE.MeshPhysicalMaterial;
  matRubberSeal: THREE.MeshStandardMaterial;
  matGasketEPDM: THREE.MeshStandardMaterial;
  matPipeClamp: THREE.MeshStandardMaterial;
  matContactShadow: THREE.MeshBasicMaterial;
  matWaterCore: THREE.MeshBasicMaterial;
  matWaterBody: THREE.MeshPhysicalMaterial;
  matWaterSurface: THREE.MeshPhysicalMaterial;
  matMeniscus: THREE.MeshPhysicalMaterial;
  matPourStream: THREE.MeshBasicMaterial;
  matChevron: THREE.MeshBasicMaterial;
}

export function createMaterialRegistry(
  maxAniso: number,
  isSoftwareGl: boolean
): MaterialRegistry {
  const brushedTex = createBrushedSteelTexture(maxAniso);
  const brushedBumpTex = createBrushedBumpTexture(maxAniso);
  const galvanizedTex = createGalvanizedTexture(maxAniso);
  const powderCoatBumpTex = createPowderCoatBumpTexture(maxAniso);
  const floorTex = createConcreteFloorTexture(maxAniso);
  const padConcreteTex = createConcretePadTexture(maxAniso);
  const contactShadowTex = createContactShadowTexture();
  const pourTex = createPourStreamTexture();
  const dialTex = createPressureDialTexture(maxAniso);
  const vfdScreenTex = createVfdScreenTexture(maxAniso);
  const motorPlateTex = createMotorNameplateTexture(maxAniso);

  const matBrushedSteel = new THREE.MeshPhysicalMaterial({
    color: 0xdbe3ec,
    map: brushedTex,
    bumpMap: brushedBumpTex,
    bumpScale: 0.003,
    metalness: 0.91,
    roughness: 0.21,
    anisotropy: 0.82,
    clearcoat: 0.18,
    clearcoatRoughness: 0.22,
  });

  const matCutawayTrim = new THREE.MeshStandardMaterial({
    color: 0xe6eef6,
    metalness: 0.92,
    roughness: 0.18,
  });

  const matGalvanized = new THREE.MeshStandardMaterial({
    color: 0xb7c2cc,
    map: galvanizedTex,
    bumpMap: galvanizedTex,
    bumpScale: 0.005,
    metalness: 0.82,
    roughness: 0.34,
  });

  const matPaintedSteel = new THREE.MeshPhysicalMaterial({
    color: 0x3b4958,
    metalness: 0.42,
    roughness: 0.36,
    clearcoat: 0.48,
    clearcoatRoughness: 0.24,
  });

  const matDarkSteel = new THREE.MeshPhysicalMaterial({
    color: 0x45515e,
    metalness: 0.68,
    roughness: 0.4,
    clearcoat: 0.22,
    clearcoatRoughness: 0.35,
  });

  const matTankInterior = new THREE.MeshStandardMaterial({
    color: 0x738494,
    metalness: 0.84,
    roughness: 0.28,
  });

  const matSkidConcreteSteel = new THREE.MeshStandardMaterial({
    color: 0x727e8a,
    map: brushedTex,
    metalness: 0.64,
    roughness: 0.38,
  });

  const matPadConcrete = new THREE.MeshStandardMaterial({
    color: 0x9aa4ae,
    map: padConcreteTex,
    bumpMap: padConcreteTex,
    bumpScale: 0.008,
    metalness: 0.04,
    roughness: 0.84,
  });

  const matSafetyYellow = new THREE.MeshPhysicalMaterial({
    color: 0xdfa61c,
    metalness: 0.24,
    roughness: 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  });

  const matValveRed = new THREE.MeshPhysicalMaterial({
    color: 0xc9302c,
    metalness: 0.28,
    roughness: 0.3,
    clearcoat: 0.5,
    clearcoatRoughness: 0.22,
  });

  const matPowderCoat = new THREE.MeshPhysicalMaterial({
    color: 0xc8d1da,
    bumpMap: powderCoatBumpTex,
    bumpScale: 0.004,
    metalness: 0.22,
    roughness: 0.52,
    clearcoat: 0.14,
    clearcoatRoughness: 0.55,
  });

  const matMotorBlue = new THREE.MeshPhysicalMaterial({
    color: 0x1565c0,
    metalness: 0.32,
    roughness: 0.26,
    clearcoat: 0.68,
    clearcoatRoughness: 0.18,
  });

  const matCastIron = new THREE.MeshStandardMaterial({
    color: 0x2c3642,
    bumpMap: powderCoatBumpTex,
    bumpScale: 0.006,
    metalness: 0.58,
    roughness: 0.56,
  });

  const matVoluteInterior = new THREE.MeshStandardMaterial({
    color: 0x10283d,
    metalness: 0.45,
    roughness: 0.32,
  });

  const matBronzeImpeller = new THREE.MeshStandardMaterial({
    color: 0xd9a13b,
    metalness: 0.86,
    roughness: 0.24,
  });

  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xc99635,
    metalness: 0.82,
    roughness: 0.28,
  });

  const matElastomerOrange = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    metalness: 0.05,
    roughness: 0.74,
  });

  const matIndustrialGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdcf4ff,
    ior: 1.47,
    metalness: 0.0,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transmission: isSoftwareGl ? 0 : 0.28,
    thickness: 0.06,
    transparent: true,
    opacity: isSoftwareGl ? 0.32 : 0.42,
    depthWrite: false,
  });

  const matValveActuatorBlue = new THREE.MeshPhysicalMaterial({
    color: 0x1976d2,
    metalness: 0.28,
    roughness: 0.26,
    clearcoat: 0.68,
  });

  const matRubberSeal = new THREE.MeshStandardMaterial({
    color: 0x1a222b,
    bumpMap: powderCoatBumpTex,
    bumpScale: 0.004,
    metalness: 0.04,
    roughness: 0.9,
  });

  const matContactShadow = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const matWaterCore = new THREE.MeshBasicMaterial({
    color: 0x0574c4,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const matWaterBody = new THREE.MeshPhysicalMaterial({
    color: 0x22aef2,
    emissive: 0x06488a,
    emissiveIntensity: 0.38,
    ior: 1.333,
    reflectivity: 0.9,
    metalness: 0.02,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.45,
    transmission: isSoftwareGl ? 0 : 0.48,
    thickness: 1.8,
    attenuationColor: new THREE.Color(0x0973bf),
    attenuationDistance: 2.8,
    transparent: true,
    opacity: isSoftwareGl ? 0.68 : 0.72,
    depthWrite: false,
  });

  const matWaterSurface = new THREE.MeshPhysicalMaterial({
    color: 0x82e4ff,
    emissive: 0x1680d4,
    emissiveIntensity: 0.45,
    ior: 1.333,
    reflectivity: 0.94,
    metalness: 0.04,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.65,
    transmission: isSoftwareGl ? 0 : 0.35,
    thickness: 0.45,
    attenuationColor: new THREE.Color(0x1b96e8),
    attenuationDistance: 1.6,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  const matMeniscus = new THREE.MeshPhysicalMaterial({
    color: 0xbef4ff,
    emissive: 0x3ec8ff,
    emissiveIntensity: 0.6,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  const matPourStream = new THREE.MeshBasicMaterial({
    map: pourTex,
    color: 0xc8f3ff,
    transparent: true,
    opacity: 0.88,
  });

  const matChevron = new THREE.MeshBasicMaterial({
    color: 0x3ad0ff,
  });

  return {
    maxAniso,
    floorTex,
    pourTex,
    dialTex,
    vfdScreenTex,
    motorPlateTex,
    matBrushedSteel,
    matCutawayTrim,
    matGalvanized,
    matPaintedSteel,
    matDarkSteel,
    matTankInterior,
    matSkidConcreteSteel,
    matPadConcrete,
    matSafetyYellow,
    matValveRed,
    matPowderCoat,
    matCabinetGrey: matPowderCoat,
    matMotorBlue,
    matCastIron,
    matVoluteInterior,
    matBronzeImpeller,
    matBrass,
    matElastomerOrange,
    matIndustrialGlass,
    matPumpSightGlass: matIndustrialGlass,
    matValveActuatorBlue,
    matRubberSeal,
    matGasketEPDM: matRubberSeal,
    matPipeClamp: matGalvanized,
    matContactShadow,
    matWaterCore,
    matWaterBody,
    matWaterSurface,
    matMeniscus,
    matPourStream,
    matChevron,
  };
}

export function addContactShadow(
  parent: THREE.Object3D,
  matContactShadow: THREE.MeshBasicMaterial,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  opacity = 0.42
): THREE.Mesh {
  const mat = opacity === 0.42 ? matContactShadow : matContactShadow.clone();
  if (opacity !== 0.42) mat.opacity = opacity;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.renderOrder = 0;
  parent.add(m);
  return m;
}
