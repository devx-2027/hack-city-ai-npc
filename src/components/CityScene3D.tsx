import React, { useEffect, useRef } from 'react';
import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Engine,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Ray,
  Scene,
  SceneLoader,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import * as CANNON from 'cannon-es';
import { NPC_LIST } from '../data/npcs';
import { MoodType, NpcId, NpcState, SceneStats } from '../types/npc';

interface CityScene3DProps {
  selectedNpcId: NpcId | null;
  npcStates: Record<NpcId, NpcState>;
  onSelectNpc: (id: NpcId) => void;
  onStatsUpdate: (stats: SceneStats) => void;
  touchMoveRef?: React.MutableRefObject<{ x: number; z: number }>;
}

const MOOD_COLORS: Record<MoodType, Color3> = {
  Friendly: Color3.FromHexString('#16a34a'),
  Neutral: Color3.FromHexString('#0284c7'),
  Suspicious: Color3.FromHexString('#d97706'),
  Excited: Color3.FromHexString('#9333ea'),
  Angry: Color3.FromHexString('#dc2626'),
};

function drawFacialExpression(tex: DynamicTexture, mood: MoodType, hasGlasses = false) {
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 256, 256);

  // Circular face background so it fits the spherical head cleanly
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Subtle circular border
  ctx.strokeStyle = 'rgba(180, 130, 70, 0.35)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Rosy cheeks for Friendly/Excited
  if (mood === 'Friendly' || mood === 'Excited') {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.beginPath();
    ctx.arc(58, 152, 22, 0, Math.PI * 2);
    ctx.arc(198, 152, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes (bold & expressive)
  ctx.fillStyle = '#0f172a';
  if (mood === 'Suspicious') {
    ctx.fillRect(54, 96, 44, 16);
    ctx.fillRect(158, 96, 44, 16);
  } else if (mood === 'Excited') {
    ctx.beginPath();
    ctx.arc(78, 102, 20, 0, Math.PI * 2);
    ctx.arc(178, 102, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(84, 95, 7, 0, Math.PI * 2);
    ctx.arc(184, 95, 7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(78, 104, 17, 0, Math.PI * 2);
    ctx.arc(178, 104, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(83, 98, 6, 0, Math.PI * 2);
    ctx.arc(183, 98, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows (bold)
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 12;
  ctx.beginPath();
  if (mood === 'Angry') {
    ctx.moveTo(48, 66);
    ctx.lineTo(106, 88);
    ctx.moveTo(208, 66);
    ctx.lineTo(150, 88);
  } else if (mood === 'Suspicious') {
    ctx.moveTo(48, 80);
    ctx.lineTo(104, 80);
    ctx.moveTo(152, 70);
    ctx.lineTo(208, 82);
  } else {
    ctx.moveTo(52, 72);
    ctx.lineTo(102, 66);
    ctx.moveTo(154, 66);
    ctx.lineTo(204, 72);
  }
  ctx.stroke();

  // Mouth (bold & clear)
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 12;
  ctx.beginPath();
  if (mood === 'Friendly') {
    ctx.arc(128, 148, 40, 0.15 * Math.PI, 0.85 * Math.PI);
  } else if (mood === 'Excited') {
    ctx.fillStyle = '#be123c';
    ctx.arc(128, 152, 40, 0, Math.PI);
    ctx.fill();
  } else if (mood === 'Angry') {
    ctx.arc(128, 204, 38, 1.15 * Math.PI, 1.85 * Math.PI);
  } else if (mood === 'Suspicious') {
    ctx.moveTo(88, 176);
    ctx.lineTo(168, 166);
  } else {
    ctx.moveTo(92, 172);
    ctx.lineTo(164, 172);
  }
  ctx.stroke();

  if (hasGlasses) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8;
    ctx.strokeRect(42, 76, 70, 50);
    ctx.strokeRect(144, 76, 70, 50);
    ctx.beginPath();
    ctx.moveTo(112, 100);
    ctx.lineTo(144, 100);
    ctx.stroke();
  }

  tex.update();
}

function createNameplate(scene: Scene, text: string, colorHex: string, parent: Mesh, yOffset: number) {
  const plane = MeshBuilder.CreatePlane(`label_${text}`, { width: 3.2, height: 0.75 }, scene);
  plane.parent = parent;
  plane.position.y = yOffset;
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;

  const tex = new DynamicTexture(`tex_${text}`, { width: 512, height: 128 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(16, 16, 480, 96);
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 16, 480, 96);
  tex.update();
  tex.drawText(text, null, 82, 'bold 46px sans-serif', '#f8fafc', 'transparent', true);

  const mat = new StandardMaterial(`labelMat_${text}`, scene);
  mat.diffuseTexture = tex;
  mat.emissiveTexture = tex;
  mat.opacityTexture = tex;
  mat.backFaceCulling = false;
  mat.disableLighting = true;
  plane.material = mat;
}

function createHumanoid(
  scene: Scene,
  id: string,
  shirtHex: string,
  hairHex: string,
  pos: Vector3,
  pickable: boolean,
  pantsHex = '#1e293b',
  hasGlasses = false
): {
  root: Mesh;
  faceTex: DynamicTexture;
  legL: Mesh;
  legR: Mesh;
  armL: Mesh;
  armR: Mesh;
} {
  const root = new Mesh(`char_${id}`, scene);
  root.position = pos.clone();

  const shirtMat = new StandardMaterial(`shirt_${id}`, scene);
  shirtMat.diffuseColor = Color3.FromHexString(shirtHex);

  const skinMat = new StandardMaterial(`skin_${id}`, scene);
  skinMat.diffuseColor = Color3.FromHexString('#fde68a');

  const pantsMat = new StandardMaterial(`pants_${id}`, scene);
  pantsMat.diffuseColor = Color3.FromHexString(pantsHex);

  const hairMat = new StandardMaterial(`hair_${id}`, scene);
  hairMat.diffuseColor = Color3.FromHexString(hairHex);

  const shoeMat = new StandardMaterial(`shoe_${id}`, scene);
  shoeMat.diffuseColor = Color3.FromHexString('#0f172a');

  const beltMat = new StandardMaterial(`belt_${id}`, scene);
  beltMat.diffuseColor = Color3.FromHexString('#451a03');

  // Torso (rounded cylinder-like capsule) + Belt
  const torso = MeshBuilder.CreateCylinder(
    `${id}_torso`,
    { height: 0.88, diameterTop: 0.68, diameterBottom: 0.56, tessellation: 16 },
    scene
  );
  torso.parent = root;
  torso.position.y = 1.28;
  torso.material = shirtMat;
  torso.isPickable = pickable;

  const belt = MeshBuilder.CreateCylinder(
    `${id}_belt`,
    { height: 0.1, diameter: 0.58, tessellation: 16 },
    scene
  );
  belt.parent = root;
  belt.position.y = 0.86;
  belt.material = beltMat;
  belt.isPickable = pickable;

  // Neck
  const neck = MeshBuilder.CreateCylinder(`${id}_neck`, { height: 0.18, diameter: 0.22, tessellation: 12 }, scene);
  neck.parent = root;
  neck.position.y = 1.76;
  neck.material = skinMat;

  // Rounded Head
  const head = MeshBuilder.CreateSphere(`${id}_head`, { diameter: 0.58, segments: 16 }, scene);
  head.parent = root;
  head.position.y = 2.06;
  head.material = skinMat;
  head.isPickable = pickable;

  // Circular Face on Front (+Z) of Spherical Head (CreatePlane with circular alpha mask keeps UVs right-side up)
  const faceTex = new DynamicTexture(`faceTex_${id}`, { width: 256, height: 256 }, scene, true);
  faceTex.hasAlpha = true;
  drawFacialExpression(faceTex, 'Neutral', hasGlasses);
  const faceMat = new StandardMaterial(`faceMat_${id}`, scene);
  faceMat.diffuseTexture = faceTex;
  faceMat.emissiveTexture = faceTex;
  faceMat.opacityTexture = faceTex;
  faceMat.emissiveColor = new Color3(0.4, 0.4, 0.4);

  const facePlane = MeshBuilder.CreatePlane(`${id}_face`, { width: 0.48, height: 0.48 }, scene);
  facePlane.parent = head;
  facePlane.position.z = 0.285;
  facePlane.rotation.y = Math.PI;
  facePlane.material = faceMat;
  facePlane.isPickable = pickable;

  // Hair / Hat (rounded dome)
  const hair = MeshBuilder.CreateSphere(`${id}_hair`, { diameter: 0.62, segments: 14 }, scene);
  hair.parent = root;
  hair.scaling.set(1.02, 0.52, 1.04);
  hair.position.set(0, 2.24, -0.02);
  hair.material = hairMat;
  hair.isPickable = pickable;

  if (hasGlasses) {
    const backHair = MeshBuilder.CreateCylinder(
      `${id}_backHair`,
      { height: 0.52, diameterTop: 0.54, diameterBottom: 0.44, tessellation: 14 },
      scene
    );
    backHair.parent = root;
    backHair.position.set(0, 1.98, -0.18);
    backHair.material = hairMat;
    backHair.isPickable = pickable;
  }

  // Rounded Legs + Sneakers (pivoted at hip)
  const legL = MeshBuilder.CreateCylinder(`${id}_legL`, { height: 0.76, diameter: 0.24, tessellation: 12 }, scene);
  legL.parent = root;
  legL.setPivotPoint(new Vector3(0, 0.38, 0));
  legL.position.set(-0.17, 0.44, 0);
  legL.material = pantsMat;
  legL.isPickable = pickable;

  const shoeL = MeshBuilder.CreateBox(`${id}_shoeL`, { width: 0.24, height: 0.14, depth: 0.36 }, scene);
  shoeL.parent = legL;
  shoeL.position.set(0, -0.38, 0.05);
  shoeL.material = shoeMat;

  const legR = MeshBuilder.CreateCylinder(`${id}_legR`, { height: 0.76, diameter: 0.24, tessellation: 12 }, scene);
  legR.parent = root;
  legR.setPivotPoint(new Vector3(0, 0.38, 0));
  legR.position.set(0.17, 0.44, 0);
  legR.material = pantsMat;
  legR.isPickable = pickable;

  const shoeR = MeshBuilder.CreateBox(`${id}_shoeR`, { width: 0.24, height: 0.14, depth: 0.36 }, scene);
  shoeR.parent = legR;
  shoeR.position.set(0, -0.38, 0.05);
  shoeR.material = shoeMat;

  // Rounded Arms + Hands (pivoted at shoulder)
  const armL = MeshBuilder.CreateCylinder(`${id}_armL`, { height: 0.7, diameter: 0.19, tessellation: 12 }, scene);
  armL.parent = root;
  armL.setPivotPoint(new Vector3(0, 0.35, 0));
  armL.position.set(-0.44, 1.3, 0);
  armL.material = shirtMat;
  armL.isPickable = pickable;

  const handL = MeshBuilder.CreateSphere(`${id}_handL`, { diameter: 0.18, segments: 10 }, scene);
  handL.parent = armL;
  handL.position.y = -0.36;
  handL.material = skinMat;

  const armR = MeshBuilder.CreateCylinder(`${id}_armR`, { height: 0.7, diameter: 0.19, tessellation: 12 }, scene);
  armR.parent = root;
  armR.setPivotPoint(new Vector3(0, 0.35, 0));
  armR.position.set(0.44, 1.3, 0);
  armR.material = shirtMat;
  armR.isPickable = pickable;

  const handR = MeshBuilder.CreateSphere(`${id}_handR`, { diameter: 0.18, segments: 10 }, scene);
  handR.parent = armR;
  handR.position.y = -0.36;
  handR.material = skinMat;

  return { root, faceTex, legL, legR, armL, armR };
}

export const CityScene3D: React.FC<CityScene3DProps> = ({
  selectedNpcId,
  npcStates,
  onSelectNpc,
  onStatsUpdate,
  touchMoveRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const npcStatesRef = useRef(npcStates);
  const selectedNpcRef = useRef(selectedNpcId);

  useEffect(() => {
    npcStatesRef.current = npcStates;
  }, [npcStates]);

  useEffect(() => {
    selectedNpcRef.current = selectedNpcId;
  }, [selectedNpcId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    const scene = new Scene(engine);
    scene.collisionsEnabled = true;

    scene.clearColor = new Color4(0.53, 0.81, 0.98, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.004;
    scene.fogColor = new Color3(0.72, 0.88, 0.98);

    // Camera with collision lock so it NEVER clips inside buildings or underground
    const camera = new ArcRotateCamera(
      'MainCam',
      -Math.PI / 2,
      Math.PI / 3.2,
      13,
      new Vector3(0, 1.8, 10),
      scene
    );
    camera.attachControl(canvas, true);
    camera.lowerAlphaLimit = null;
    camera.upperAlphaLimit = null;
    camera.lowerRadiusLimit = 5;
    camera.upperRadiusLimit = 26;
    camera.lowerBetaLimit = 0.25;
    camera.upperBetaLimit = Math.PI / 2.25;
    camera.checkCollisions = true;
    camera.collisionRadius = new Vector3(0.7, 0.7, 0.7);

    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.95;
    hemi.groundColor = new Color3(0.35, 0.42, 0.35);

    const dirLight = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), scene);
    dirLight.intensity = 1.05;
    dirLight.position = new Vector3(25, 45, 25);

    // Ground + Roads + Plaza
    const ground = MeshBuilder.CreateGround('ground', { width: 120, height: 120 }, scene);
    const groundMat = new StandardMaterial('groundMat', scene);
    groundMat.diffuseColor = Color3.FromHexString('#4d7c0f');
    groundMat.specularColor = new Color3(0.05, 0.05, 0.05);
    ground.material = groundMat;
    ground.checkCollisions = true;

    const roadMat = new StandardMaterial('roadMat', scene);
    roadMat.diffuseColor = Color3.FromHexString('#334155');
    const roadX = MeshBuilder.CreateBox('roadX', { width: 90, height: 0.04, depth: 7 }, scene);
    roadX.position.y = 0.02;
    roadX.material = roadMat;

    const roadZ = MeshBuilder.CreateBox('roadZ', { width: 7, height: 0.04, depth: 90 }, scene);
    roadZ.position.y = 0.02;
    roadZ.material = roadMat;

    const plaza = MeshBuilder.CreateDisc('plaza', { radius: 9.5, tessellation: 48 }, scene);
    plaza.rotation.x = Math.PI / 2;
    plaza.position.y = 0.05;
    const plazaMat = new StandardMaterial('plazaMat', scene);
    plazaMat.diffuseColor = Color3.FromHexString('#cbd5e1');
    plaza.material = plazaMat;

    // 🌿 Wind-swaying 3D Grass Tufts across all green land (avoiding roads, plaza, and houses)
    const grassMat = new StandardMaterial('grassMat', scene);
    grassMat.diffuseColor = Color3.FromHexString('#65a30d');
    grassMat.emissiveColor = Color3.FromHexString('#365314').scale(0.35);
    grassMat.backFaceCulling = false;

    const grassMaster = MeshBuilder.CreateBox('grassMaster', { width: 0.14, height: 0.55, depth: 0.04 }, scene);
    grassMaster.setPivotPoint(new Vector3(0, -0.275, 0));
    grassMaster.material = grassMat;
    grassMaster.isVisible = false;

    const grassBlades: Array<{ mesh: ReturnType<typeof grassMaster.createInstance>; phase: number; baseRotY: number }> = [];
    for (let gx = -36; gx <= 36; gx += 3.2) {
      for (let gz = -36; gz <= 36; gz += 3.2) {
        const px = gx + (Math.random() - 0.5) * 2.0;
        const pz = gz + (Math.random() - 0.5) * 2.0;
        // Skip main roads, central plaza, and house connecting roads
        if (Math.abs(px) < 4.5 || Math.abs(pz) < 4.5) continue;
        if (Math.hypot(px, pz) < 10.8) continue;
        if (Math.abs(Math.abs(px) - 23) < 4.5) continue;

        const blade = grassMaster.createInstance(`grass_${grassBlades.length}`);
        const baseRotY = Math.random() * Math.PI;
        blade.position.set(px, 0.25, pz);
        blade.rotation.y = baseRotY;
        blade.scaling.set(0.9 + Math.random() * 0.6, 0.7 + Math.random() * 0.7, 1);
        grassBlades.push({ mesh: blade, phase: px * 0.25 + pz * 0.25, baseRotY });
      }
    }

    // 🗿 Moai-style City Statue in the center of the white plaza circle
    const stoneMat = new StandardMaterial('statueStoneMat', scene);
    stoneMat.diffuseColor = Color3.FromHexString('#64748b');
    const darkStoneMat = new StandardMaterial('statueDarkStoneMat', scene);
    darkStoneMat.diffuseColor = Color3.FromHexString('#334155');

    const pedestal = MeshBuilder.CreateBox('statuePedestal', { width: 3.2, height: 0.7, depth: 3.2 }, scene);
    pedestal.position.set(0, 0.35, 0);
    pedestal.material = darkStoneMat;

    const statueHead = MeshBuilder.CreateBox('statueHead', { width: 1.5, height: 2.8, depth: 1.3 }, scene);
    statueHead.position.set(0, 2.1, 0);
    statueHead.material = stoneMat;

    const statueBrow = MeshBuilder.CreateBox('statueBrow', { width: 1.55, height: 0.28, depth: 0.45 }, scene);
    statueBrow.position.set(0, 2.85, 0.58);
    statueBrow.material = stoneMat;

    const statueNose = MeshBuilder.CreateBox('statueNose', { width: 0.38, height: 1.1, depth: 0.5 }, scene);
    statueNose.position.set(0, 2.15, 0.72);
    statueNose.material = stoneMat;

    const statueMouth = MeshBuilder.CreateBox('statueMouth', { width: 0.7, height: 0.14, depth: 0.2 }, scene);
    statueMouth.position.set(0, 1.35, 0.62);
    statueMouth.material = darkStoneMat;

    // Cannon-es Physics World
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    const groundBody = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(groundBody);

    const addSolidBoxCollider = (x: number, y: number, z: number, halfW: number, halfH: number, halfD: number) => {
      const body = new CANNON.Body({
        type: CANNON.Body.STATIC,
        position: new CANNON.Vec3(x, y, z),
        shape: new CANNON.Box(new CANNON.Vec3(Math.max(0.3, halfW), Math.max(0.5, halfH), Math.max(0.3, halfD))),
      });
      world.addBody(body);

      const blocker = MeshBuilder.CreateBox(`camBlocker_${x}_${z}`, {
        width: Math.max(0.6, halfW * 2),
        height: Math.max(1.0, halfH * 2),
        depth: Math.max(0.6, halfD * 2),
      }, scene);
      blocker.position.set(x, y, z);
      blocker.isVisible = false;
      blocker.isPickable = true;
      blocker.checkCollisions = true;
      return blocker;
    };

    const cameraBlockers: Mesh[] = [];
    cameraBlockers.push(addSolidBoxCollider(0, 1.8, 0, 1.65, 1.8, 1.65));

    // ☁️ Moving 3D Clouds in the Sky
    const cloudMat = new StandardMaterial('cloudMat', scene);
    cloudMat.diffuseColor = Color3.FromHexString('#ffffff');
    cloudMat.emissiveColor = new Color3(0.4, 0.4, 0.4);
    const clouds: Array<{ root: Mesh; speed: number }> = [];
    [
      { x: -24, y: 11, z: -18, s: 1.0, speed: 0.9 },
      { x: 8, y: 12.5, z: -24, s: 1.25, speed: 0.65 },
      { x: -10, y: 10.5, z: 18, s: 0.95, speed: 1.1 },
      { x: 22, y: 12, z: 12, s: 1.15, speed: 0.8 },
    ].forEach((c, idx) => {
      const cRoot = new Mesh(`cloud_${idx}`, scene);
      cRoot.position.set(c.x, c.y, c.z);
      [
        [0, 0, 0, 4.2],
        [-2.2, -0.3, 0.3, 3.0],
        [2.2, -0.3, -0.2, 3.2],
        [0.6, 0.7, 0.2, 2.8],
      ].forEach(([ox, oy, oz, d], pIdx) => {
        const puff = MeshBuilder.CreateSphere(`cloud_${idx}_${pIdx}`, { diameter: d * c.s, segments: 8 }, scene);
        puff.parent = cRoot;
        puff.position.set(ox * c.s, oy * c.s, oz * c.s);
        puff.scaling.y = 0.6;
        puff.material = cloudMat;
      });
      clouds.push({ root: cRoot, speed: c.speed });
    });

    // 🏠 4 Small Houses & Huts + Connecting Roads
    const houseSpots = [
      { x: -24, z: -18, wall: '#f59e0b', roof: '#b91c1c', isHut: false, rotY: 0 },
      { x: 22, z: -20, wall: '#e2e8f0', roof: '#1d4ed8', isHut: false, rotY: Math.PI },
      { x: -24, z: 20, wall: '#a16207', roof: '#78350f', isHut: true, rotY: Math.PI / 2 },
      { x: 24, z: 18, wall: '#fb923c', roof: '#7c2d12', isHut: true, rotY: -Math.PI / 2 },
    ];
    houseSpots.forEach((h, idx) => {
      const wallMat = new StandardMaterial(`hWall_${idx}`, scene);
      wallMat.diffuseColor = Color3.FromHexString(h.wall);
      const roofMat = new StandardMaterial(`hRoof_${idx}`, scene);
      roofMat.diffuseColor = Color3.FromHexString(h.roof);
      const winMat = new StandardMaterial(`hWin_${idx}`, scene);
      winMat.diffuseColor = Color3.FromHexString('#bae6fd');
      winMat.emissiveColor = new Color3(0.25, 0.35, 0.45);

      const hRoot = new Mesh(`house_${idx}`, scene);
      hRoot.position.set(h.x, 0, h.z);
      hRoot.rotation.y = h.rotY;

      const w = h.isHut ? 4.4 : 5.4;
      const ht = h.isHut ? 2.6 : 3.4;
      const d = h.isHut ? 4.4 : 5.0;

      const body = MeshBuilder.CreateBox(`houseBody_${idx}`, { width: w, height: ht, depth: d }, scene);
      body.parent = hRoot;
      body.position.y = ht / 2;
      body.material = wallMat;

      const roof = MeshBuilder.CreateCylinder(
        `houseRoof_${idx}`,
        { diameterTop: 0, diameterBottom: w * 1.45, height: 2.0, tessellation: 4 },
        scene
      );
      roof.parent = hRoot;
      roof.position.y = ht + 1.0;
      roof.rotation.y = Math.PI / 4;
      roof.material = roofMat;

      const door = MeshBuilder.CreateBox(`houseDoor_${idx}`, { width: 1.0, height: 1.7, depth: 0.15 }, scene);
      door.parent = hRoot;
      door.position.set(0, 0.85, d / 2 + 0.05);
      door.material = roofMat;

      const win = MeshBuilder.CreateBox(`houseWin_${idx}`, { width: 1.0, height: 0.9, depth: 0.15 }, scene);
      win.parent = hRoot;
      win.position.set(1.4, 1.6, d / 2 + 0.05);
      win.material = winMat;

      cameraBlockers.push(addSolidBoxCollider(h.x, ht / 2, h.z, w / 2 + 0.3, ht, d / 2 + 0.3));

      // Connecting paved road from main roadX (z=0) to each house
      const connLen = Math.abs(h.z);
      const connRoad = MeshBuilder.CreateBox(`connRoad_${idx}`, { width: 3.2, height: 0.035, depth: connLen }, scene);
      connRoad.position.set(h.x, 0.018, h.z / 2);
      connRoad.material = roadMat;
    });

    // 🏍️ 3D Motorcycles / Bikes parked around the town
    [
      { x: -5.5, z: 6.5, rotY: 0.5, color: '#ef4444' },
      { x: 6.5, z: -5.5, rotY: -1.2, color: '#22c55e' },
      { x: -20, z: -13, rotY: 0.2, color: '#3b82f6' },
    ].forEach((b, idx) => {
      const bRoot = new Mesh(`bike_${idx}`, scene);
      bRoot.position.set(b.x, 0, b.z);
      bRoot.rotation.y = b.rotY;

      const tireMat = new StandardMaterial(`tireMat_${idx}`, scene);
      tireMat.diffuseColor = Color3.FromHexString('#0f172a');
      const frameMat = new StandardMaterial(`bikeFrameMat_${idx}`, scene);
      frameMat.diffuseColor = Color3.FromHexString(b.color);

      const wheelF = MeshBuilder.CreateTorus(`wheelF_${idx}`, { diameter: 0.72, thickness: 0.16, tessellation: 16 }, scene);
      wheelF.parent = bRoot;
      wheelF.position.set(0, 0.36, 0.75);
      wheelF.rotation.z = Math.PI / 2;
      wheelF.material = tireMat;

      const wheelB = MeshBuilder.CreateTorus(`wheelB_${idx}`, { diameter: 0.72, thickness: 0.16, tessellation: 16 }, scene);
      wheelB.parent = bRoot;
      wheelB.position.set(0, 0.36, -0.75);
      wheelB.rotation.z = Math.PI / 2;
      wheelB.material = tireMat;

      const chassis = MeshBuilder.CreateBox(`bikeBody_${idx}`, { width: 0.35, height: 0.42, depth: 1.4 }, scene);
      chassis.parent = bRoot;
      chassis.position.set(0, 0.65, 0);
      chassis.material = frameMat;

      const handlebar = MeshBuilder.CreateBox(`bikeBar_${idx}`, { width: 0.85, height: 0.08, depth: 0.1 }, scene);
      handlebar.parent = bRoot;
      handlebar.position.set(0, 1.05, 0.55);
      handlebar.material = tireMat;

      cameraBlockers.push(addSolidBoxCollider(b.x, 0.6, b.z, 0.6, 0.8, 1.1));
    });

    // 🐕 2 Autonomous Wandering 3D Dogs
    const dogNodes: Array<{
      root: Mesh;
      legs: Mesh[];
      tail: Mesh;
      targetX: number;
      targetZ: number;
      pauseTimer: number;
    }> = [];

    [
      { x: -4, z: 3, fur: '#d97706', ear: '#78350f' },
      { x: 5, z: -4, fur: '#f8fafc', ear: '#334155' },
    ].forEach((d, idx) => {
      const dRoot = new Mesh(`dog_${idx}`, scene);
      dRoot.position.set(d.x, 0, d.z);

      const furMat = new StandardMaterial(`dogFur_${idx}`, scene);
      furMat.diffuseColor = Color3.FromHexString(d.fur);
      const earMat = new StandardMaterial(`dogEar_${idx}`, scene);
      earMat.diffuseColor = Color3.FromHexString(d.ear);

      const body = MeshBuilder.CreateBox(`dogBody_${idx}`, { width: 0.42, height: 0.36, depth: 0.85 }, scene);
      body.parent = dRoot;
      body.position.set(0, 0.44, 0);
      body.material = furMat;

      const head = MeshBuilder.CreateBox(`dogHead_${idx}`, { width: 0.34, height: 0.32, depth: 0.34 }, scene);
      head.parent = dRoot;
      head.position.set(0, 0.68, 0.42);
      head.material = furMat;

      const snout = MeshBuilder.CreateBox(`dogSnout_${idx}`, { width: 0.18, height: 0.14, depth: 0.18 }, scene);
      snout.parent = head;
      snout.position.set(0, -0.05, 0.22);
      snout.material = earMat;

      const earL = MeshBuilder.CreateBox(`dogEarL_${idx}`, { width: 0.08, height: 0.2, depth: 0.12 }, scene);
      earL.parent = head;
      earL.position.set(-0.18, 0.05, -0.02);
      earL.material = earMat;

      const earR = MeshBuilder.CreateBox(`dogEarR_${idx}`, { width: 0.08, height: 0.2, depth: 0.12 }, scene);
      earR.parent = head;
      earR.position.set(0.18, 0.05, -0.02);
      earR.material = earMat;

      const tail = MeshBuilder.CreateBox(`dogTail_${idx}`, { width: 0.08, height: 0.08, depth: 0.34 }, scene);
      tail.parent = dRoot;
      tail.setPivotPoint(new Vector3(0, 0, -0.15));
      tail.position.set(0, 0.6, -0.5);
      tail.rotation.x = 0.5;
      tail.material = furMat;

      const legs: Mesh[] = [];
      [
        [-0.14, 0.28],
        [0.14, 0.28],
        [-0.14, -0.28],
        [0.14, -0.28],
      ].forEach(([lx, lz], lIdx) => {
        const leg = MeshBuilder.CreateCylinder(`dogLeg_${idx}_${lIdx}`, { height: 0.32, diameter: 0.11, tessellation: 8 }, scene);
        leg.parent = dRoot;
        leg.setPivotPoint(new Vector3(0, 0.16, 0));
        leg.position.set(lx, 0.16, lz);
        leg.material = furMat;
        legs.push(leg);
      });

      dogNodes.push({
        root: dRoot,
        legs,
        tail,
        targetX: d.x + (Math.random() - 0.5) * 14,
        targetZ: d.z + (Math.random() - 0.5) * 14,
        pauseTimer: Math.random(),
      });
    });

    // Player 3D Humanoid (Styled after Meshy character: blue shirt, dark jeans, brown hair, glasses)
    const playerChar = createHumanoid(
      scene,
      'player',
      '#60a5fa',
      '#5c2d16',
      new Vector3(0, 0, 10),
      false,
      '#1e3a8a',
      true
    );

    const playerBody = new CANNON.Body({
      mass: 1,
      position: new CANNON.Vec3(0, 0.8, 10),
      shape: new CANNON.Sphere(0.65),
      linearDamping: 0.85,
      fixedRotation: true,
    });
    world.addBody(playerBody);

    // Load ONLY Cars & Trees (Buildings removed as requested)
    const cityPlacements: Array<{
      file: string;
      pos: [number, number, number];
      rotY?: number;
      scale?: number;
    }> = [
      { file: 'Futuristic_Car_1.glb', pos: [-10, 0, 10], rotY: Math.PI / 4, scale: 1.0 },
      { file: 'Car_06.glb', pos: [12, 0, -9], rotY: -Math.PI / 3, scale: 1.0 },
      { file: 'Futuristic_Car_1.glb', pos: [14, 0, 11], rotY: -Math.PI / 2, scale: 1.0 },
      { file: 'Car_06.glb', pos: [-14, 0, -10], rotY: Math.PI / 6, scale: 1.0 },
      { file: 'Palm_03.glb', pos: [-8, 0, -8], scale: 0.45 },
      { file: 'Palm_03.glb', pos: [8, 0, -8], scale: 0.45 },
      { file: 'Palm_03.glb', pos: [-8, 0, 8], scale: 0.45 },
      { file: 'Palm_03.glb', pos: [8, 0, 8], scale: 0.45 },
      { file: 'Bush_06.glb', pos: [-5, 0, -6], scale: 0.6 },
      { file: 'Bush_06.glb', pos: [5, 0, -6], scale: 0.6 },
    ];

    cityPlacements.forEach((item) => {
      SceneLoader.ImportMeshAsync('', '/models/', item.file, scene)
        .then((result) => {
          const root = result.meshes[0];
          if (!root) return;
          root.position = new Vector3(item.pos[0], item.pos[1], item.pos[2]);
          if (item.rotY) root.rotation = new Vector3(0, item.rotY, 0);
          if (item.scale) root.scaling = new Vector3(item.scale, item.scale, item.scale);

          root.computeWorldMatrix(true);
          result.meshes.forEach((m) => {
            m.computeWorldMatrix(true);
            if (m instanceof Mesh && m.getTotalVertices() > 0) {
              m.checkCollisions = true;
              m.addLODLevel(60, null);
            }
          });

          const bounds = root.getHierarchyBoundingVectors(true);
          const center = bounds.min.add(bounds.max).scale(0.5);
          const half = bounds.max.subtract(bounds.min).scale(0.5);
          const blocker = addSolidBoxCollider(
            center.x,
            center.y,
            center.z,
            half.x + 0.15,
            half.y + 0.5,
            half.z + 0.15
          );
          cameraBlockers.push(blocker);
        })
        .catch(() => {});
    });

    // 3 Distinctive 3D NPCs with Live Facial Expressions & Solid Colliders
    const npcAuras: Record<NpcId, StandardMaterial> = {} as Record<NpcId, StandardMaterial>;
    const npcMoodCache: Record<NpcId, MoodType> = {
      alex: 'Neutral',
      sophia: 'Neutral',
      marcus: 'Suspicious',
    };
    const npcNodes: Array<{
      id: NpcId;
      root: Mesh;
      faceTex: DynamicTexture;
      legL: Mesh;
      legR: Mesh;
      armL: Mesh;
      armR: Mesh;
      ring: Mesh;
      targetX: number;
      targetZ: number;
      pauseTimer: number;
    }> = [];

    const hairColors: Record<NpcId, string> = {
      alex: '#78350f',
      sophia: '#581c87',
      marcus: '#0f172a',
    };

    NPC_LIST.forEach((npc) => {
      const pos = new Vector3(npc.position.x, 0, npc.position.z);
      const { root, faceTex, legL, legR, armL, armR } = createHumanoid(
        scene,
        npc.id,
        npc.accentColor,
        hairColors[npc.id],
        pos,
        true
      );
      createNameplate(scene, npc.name, npc.accentColor, root, 2.95);

      const initialMood = npcStatesRef.current[npc.id]?.mood || 'Neutral';
      npcMoodCache[npc.id] = initialMood;
      drawFacialExpression(faceTex, initialMood);

      const ring = MeshBuilder.CreateTorus(
        `npcRing_${npc.id}`,
        { diameter: 2.2, thickness: 0.09, tessellation: 32 },
        scene
      );
      ring.position = new Vector3(npc.position.x, 0.08, npc.position.z);
      const ringMat = new StandardMaterial(`npcRingMat_${npc.id}`, scene);
      ringMat.emissiveColor = MOOD_COLORS[initialMood];
      ring.material = ringMat;

      npcAuras[npc.id] = ringMat;
      npcNodes.push({
        id: npc.id,
        root,
        faceTex,
        legL,
        legR,
        armL,
        armR,
        ring,
        targetX: npc.position.x + (Math.random() - 0.5) * 10,
        targetZ: npc.position.z + (Math.random() - 0.5) * 10,
        pauseTimer: Math.random() * 1.5,
      });
    });

    let isDraggingCam = false;
    let lastManualCamTime = 0;
    const onCanvasPointerDown = () => {
      isDraggingCam = true;
      lastManualCamTime = performance.now();
    };
    const onCanvasPointerUp = () => {
      isDraggingCam = false;
      lastManualCamTime = performance.now();
    };
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointerup', onCanvasPointerUp);

    // Select NPC on click; NEVER move player on screen tap
    scene.onPointerDown = (_evt, pickResult) => {
      if (pickResult?.hit && pickResult.pickedMesh) {
        const name = pickResult.pickedMesh.name;
        const found = NPC_LIST.find((n) => name.includes(n.id));
        if (found) onSelectNpc(found.id);
      }
    };

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      keys[e.key.toLowerCase()] = true;
      keys['shift'] = e.shiftKey;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.key.toLowerCase()] = false;
      keys['shift'] = e.shiftKey;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let frameCount = 0;
    let t = 0;
    let lastAutoNpc: NpcId | null = null;

    engine.runRenderLoop(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
      t += dt;
      frameCount++;

      // Drift clouds across the sky
      clouds.forEach((c) => {
        c.root.position.x += c.speed * dt;
        if (c.root.position.x > 55) c.root.position.x = -55;
      });

      // Sway grass tufts gently with the wind
      for (let i = 0; i < grassBlades.length; i++) {
        const g = grassBlades[i];
        g.mesh.rotation.z = Math.sin(t * 2.4 + g.phase) * 0.22;
        g.mesh.rotation.x = Math.cos(t * 1.8 + g.phase) * 0.1;
      }

      // Autonomous wandering & tail-wagging for the 2 dogs
      dogNodes.forEach((dog, idx) => {
        dog.tail.rotation.y = Math.sin(t * 10 + idx) * 0.45;
        if (dog.pauseTimer > 0) {
          dog.pauseTimer -= dt;
          dog.legs.forEach((l) => (l.rotation.x *= 0.8));
        } else {
          const dx = dog.targetX - dog.root.position.x;
          const dz = dog.targetZ - dog.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.5) {
            dog.targetX = (Math.random() - 0.5) * 32;
            dog.targetZ = (Math.random() - 0.5) * 24;
            dog.pauseTimer = 0.8 + Math.random() * 1.8;
          } else {
            const dogSpeed = 3.2;
            dog.root.position.x += (dx / dist) * dogSpeed * dt;
            dog.root.position.z += (dz / dist) * dogSpeed * dt;
            dog.root.rotation.y = Math.atan2(dx, dz);
            const swing = Math.sin(t * 12 + idx) * 0.5;
            dog.legs[0].rotation.x = swing;
            dog.legs[1].rotation.x = -swing;
            dog.legs[2].rotation.x = -swing;
            dog.legs[3].rotation.x = swing;
          }
        }
      });

      // Camera-relative movement ONLY via Analog Controller or WASD/Arrows (Hold Shift to Sprint)
      const isSprinting = Boolean(keys['shift']);
      const speed = isSprinting ? 18 : 10;
      let inputRight = touchMoveRef?.current.x || 0;
      let inputForward = touchMoveRef?.current.z || 0;
      if (keys['w'] || keys['arrowup']) inputForward += 1;
      if (keys['s'] || keys['arrowdown']) inputForward -= 1;
      if (keys['a'] || keys['arrowleft']) inputRight -= 1;
      if (keys['d'] || keys['arrowright']) inputRight += 1;

      const camForward = camera.getTarget().subtract(camera.position);
      camForward.y = 0;
      if (camForward.lengthSquared() > 0.0001) {
        camForward.normalize();
      } else {
        camForward.set(0, 0, 1);
      }
      const camRight = new Vector3(camForward.z, 0, -camForward.x);

      const moveDir = camForward.scale(inputForward).add(camRight.scale(inputRight));
      if (moveDir.length() > 1) moveDir.normalize();

      const vx = moveDir.x * speed;
      const vz = moveDir.z * speed;

      playerBody.velocity.x = vx;
      playerBody.velocity.z = vz;
      world.step(1 / 60, dt, 3);

      playerBody.position.x = Math.max(-40, Math.min(40, playerBody.position.x));
      playerBody.position.z = Math.max(-40, Math.min(40, playerBody.position.z));

      playerChar.root.position.set(playerBody.position.x, 0, playerBody.position.z);
      const moveSpeed = Math.hypot(vx, vz);
      if (moveSpeed > 0.5) {
        playerChar.root.rotation.y = Math.atan2(vx, vz);
        // Smooth walking / sprinting animation for legs and arms
        const animFreq = isSprinting ? 16 : 10;
        const animAmp = isSprinting ? 0.8 : 0.55;
        const swing = Math.sin(t * animFreq) * animAmp;
        playerChar.legL.rotation.x = swing;
        playerChar.legR.rotation.x = -swing;
        playerChar.armL.rotation.x = -swing * 0.85;
        playerChar.armR.rotation.x = swing * 0.85;

        // Gently auto-align camera behind player when walking and not recently rotated manually
        if (!isDraggingCam && performance.now() - lastManualCamTime > 1500) {
          const desiredAlpha = -playerChar.root.rotation.y - Math.PI / 2;
          let diff = desiredAlpha - camera.alpha;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          camera.alpha += diff * Math.min(1, dt * 1.4);
        }
      } else {
        playerChar.legL.rotation.x *= 0.8;
        playerChar.legR.rotation.x *= 0.8;
        playerChar.armL.rotation.x *= 0.8;
        playerChar.armR.rotation.x *= 0.8;
      }
      camera.target.set(playerChar.root.position.x, 1.8, playerChar.root.position.z);

      // Raycast from player head toward camera to prevent camera ever entering a building
      const targetPos = camera.target;
      const camVec = camera.position.subtract(targetPos);
      const camDist = camVec.length();
      if (camDist > 0.5 && cameraBlockers.length > 0) {
        const ray = new Ray(targetPos, camVec.normalize(), camDist);
        const hit = scene.pickWithRay(ray, (m) => cameraBlockers.includes(m as Mesh));
        if (hit && hit.hit && hit.distance < camDist && hit.distance > 2.2) {
          camera.radius = Math.max(2.5, hit.distance - 0.6);
        }
      }

      // Update NPC wandering, walking animation, facial expressions, and proximity auto-select
      let nearNpc: NpcId | null = null;
      npcNodes.forEach((item, idx) => {
        const mood = npcStatesRef.current[item.id]?.mood || 'Neutral';
        npcAuras[item.id].emissiveColor = MOOD_COLORS[mood];

        if (npcMoodCache[item.id] !== mood) {
          npcMoodCache[item.id] = mood;
          drawFacialExpression(item.faceTex, mood);
        }

        const dxP = playerChar.root.position.x - item.root.position.x;
        const dzP = playerChar.root.position.z - item.root.position.z;
        const distP = Math.hypot(dxP, dzP);
        if (distP < 3.6) {
          nearNpc = item.id;
        }

        // Pause wandering if talking or player is close; otherwise wander autonomously
        if (distP < 4.2 || selectedNpcRef.current === item.id) {
          item.root.rotation.y = Math.atan2(dxP, dzP);
          item.legL.rotation.x *= 0.8;
          item.legR.rotation.x *= 0.8;
          item.armL.rotation.x *= 0.8;
          item.armR.rotation.x *= 0.8;
        } else if (item.pauseTimer > 0) {
          item.pauseTimer -= dt;
          item.legL.rotation.x *= 0.8;
          item.legR.rotation.x *= 0.8;
          item.armL.rotation.x *= 0.8;
          item.armR.rotation.x *= 0.8;
        } else {
          const dxT = item.targetX - item.root.position.x;
          const dzT = item.targetZ - item.root.position.z;
          const distT = Math.hypot(dxT, dzT);
          if (distT < 0.6) {
            item.targetX = (Math.random() - 0.5) * 28;
            item.targetZ = (Math.random() - 0.5) * 18;
            item.pauseTimer = 1.2 + Math.random() * 2.0;
          } else {
            const npcSpeed = 2.6;
            item.root.position.x += (dxT / distT) * npcSpeed * dt;
            item.root.position.z += (dzT / distT) * npcSpeed * dt;
            item.root.rotation.y = Math.atan2(dxT, dzT);
            const swing = Math.sin(t * 7 + idx) * 0.45;
            item.legL.rotation.x = swing;
            item.legR.rotation.x = -swing;
            item.armL.rotation.x = -swing * 0.75;
            item.armR.rotation.x = swing * 0.75;
          }
        }

        item.ring.position.set(item.root.position.x, 0.08, item.root.position.z);
      });

      if (nearNpc && nearNpc !== lastAutoNpc) {
        lastAutoNpc = nearNpc;
        if (selectedNpcRef.current !== nearNpc) {
          onSelectNpc(nearNpc);
        }
      } else if (!nearNpc) {
        lastAutoNpc = null;
      }

      if (frameCount % 20 === 0) {
        onStatsUpdate({
          fps: Math.round(engine.getFps()),
          activeMeshes: scene.getActiveMeshes().length,
          lodLevel: camera.radius > 22 ? 'Low-Detail LOD' : 'Full-Detail LOD',
          playerPos: {
            x: Number(playerChar.root.position.x.toFixed(1)),
            z: Number(playerChar.root.position.z.toFixed(1)),
          },
        });
      }

      scene.render();
    });

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      scene.dispose();
      engine.dispose();
    };
  }, [onSelectNpc, onStatsUpdate, touchMoveRef]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block outline-none cursor-grab active:cursor-grabbing"
    />
  );
};
