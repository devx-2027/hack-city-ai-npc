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

  // Skin background
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(0, 0, 256, 256);

  // Rosy cheeks for Friendly/Excited
  if (mood === 'Friendly' || mood === 'Excited') {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
    ctx.beginPath();
    ctx.arc(58, 152, 22, 0, Math.PI * 2);
    ctx.arc(198, 152, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes
  ctx.fillStyle = '#0f172a';
  if (mood === 'Suspicious') {
    // Narrowed eyes
    ctx.fillRect(58, 98, 38, 14);
    ctx.fillRect(160, 98, 38, 14);
  } else if (mood === 'Excited') {
    // Wide bright eyes
    ctx.beginPath();
    ctx.arc(78, 102, 18, 0, Math.PI * 2);
    ctx.arc(178, 102, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(84, 96, 6, 0, Math.PI * 2);
    ctx.arc(184, 96, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(78, 104, 14, 0, Math.PI * 2);
    ctx.arc(178, 104, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(82, 99, 4, 0, Math.PI * 2);
    ctx.arc(182, 99, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  if (mood === 'Angry') {
    ctx.moveTo(52, 70);
    ctx.lineTo(104, 88);
    ctx.moveTo(204, 70);
    ctx.lineTo(152, 88);
  } else if (mood === 'Suspicious') {
    ctx.moveTo(52, 80);
    ctx.lineTo(102, 80);
    ctx.moveTo(154, 72);
    ctx.lineTo(204, 82);
  } else {
    ctx.moveTo(56, 74);
    ctx.lineTo(100, 70);
    ctx.moveTo(156, 70);
    ctx.lineTo(200, 74);
  }
  ctx.stroke();

  // Mouth
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 10;
  ctx.beginPath();
  if (mood === 'Friendly') {
    ctx.arc(128, 152, 36, 0.15 * Math.PI, 0.85 * Math.PI);
  } else if (mood === 'Excited') {
    ctx.fillStyle = '#be123c';
    ctx.arc(128, 155, 36, 0, Math.PI);
    ctx.fill();
  } else if (mood === 'Angry') {
    ctx.arc(128, 198, 34, 1.15 * Math.PI, 1.85 * Math.PI);
  } else if (mood === 'Suspicious') {
    ctx.moveTo(92, 174);
    ctx.lineTo(164, 166);
  } else {
    ctx.moveTo(96, 170);
    ctx.lineTo(160, 170);
  }
  ctx.stroke();

  if (hasGlasses) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8;
    ctx.strokeRect(44, 78, 68, 48);
    ctx.strokeRect(144, 78, 68, 48);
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

  // Torso
  const torso = MeshBuilder.CreateBox(`${id}_torso`, { width: 0.72, height: 0.88, depth: 0.4 }, scene);
  torso.parent = root;
  torso.position.y = 1.26;
  torso.material = shirtMat;
  torso.isPickable = pickable;

  // Head
  const head = MeshBuilder.CreateBox(`${id}_head`, { width: 0.56, height: 0.56, depth: 0.56 }, scene);
  head.parent = root;
  head.position.y = 2.02;
  head.material = skinMat;
  head.isPickable = pickable;

  // Face Plate on Front (+Z) of Head
  const faceTex = new DynamicTexture(`faceTex_${id}`, { width: 256, height: 256 }, scene, true);
  drawFacialExpression(faceTex, 'Neutral', hasGlasses);
  const faceMat = new StandardMaterial(`faceMat_${id}`, scene);
  faceMat.diffuseTexture = faceTex;
  faceMat.emissiveTexture = faceTex;
  faceMat.emissiveColor = new Color3(0.3, 0.3, 0.3);

  const facePlane = MeshBuilder.CreatePlane(`${id}_face`, { width: 0.54, height: 0.54 }, scene);
  facePlane.parent = head;
  facePlane.position.z = 0.285;
  facePlane.rotation.y = Math.PI;
  facePlane.material = faceMat;
  facePlane.isPickable = pickable;

  // Hair / Hat (plus back hair for long-hair style when glasses/player)
  const hair = MeshBuilder.CreateBox(`${id}_hair`, { width: 0.62, height: 0.22, depth: 0.62 }, scene);
  hair.parent = root;
  hair.position.y = 2.34;
  hair.material = hairMat;
  hair.isPickable = pickable;

  if (hasGlasses) {
    const backHair = MeshBuilder.CreateBox(`${id}_backHair`, { width: 0.62, height: 0.56, depth: 0.22 }, scene);
    backHair.parent = root;
    backHair.position.set(0, 2.0, -0.24);
    backHair.material = hairMat;
    backHair.isPickable = pickable;
  }

  // Legs (pivoted at hip y = 0.8 for walking swing)
  const legL = MeshBuilder.CreateBox(`${id}_legL`, { width: 0.26, height: 0.8, depth: 0.28 }, scene);
  legL.parent = root;
  legL.setPivotPoint(new Vector3(0, 0.4, 0));
  legL.position.set(-0.19, 0.4, 0);
  legL.material = pantsMat;
  legL.isPickable = pickable;

  const legR = MeshBuilder.CreateBox(`${id}_legR`, { width: 0.26, height: 0.8, depth: 0.28 }, scene);
  legR.parent = root;
  legR.setPivotPoint(new Vector3(0, 0.4, 0));
  legR.position.set(0.19, 0.4, 0);
  legR.material = pantsMat;
  legR.isPickable = pickable;

  // Arms (pivoted at shoulder y = 1.62 for walking swing)
  const armL = MeshBuilder.CreateBox(`${id}_armL`, { width: 0.2, height: 0.74, depth: 0.22 }, scene);
  armL.parent = root;
  armL.setPivotPoint(new Vector3(0, 0.37, 0));
  armL.position.set(-0.48, 1.28, 0);
  armL.material = shirtMat;
  armL.isPickable = pickable;

  const armR = MeshBuilder.CreateBox(`${id}_armR`, { width: 0.2, height: 0.74, depth: 0.22 }, scene);
  armR.parent = root;
  armR.setPivotPoint(new Vector3(0, 0.37, 0));
  armR.position.set(0.48, 1.28, 0);
  armR.material = shirtMat;
  armR.isPickable = pickable;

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
    const onCanvasPointerDown = () => { isDraggingCam = true; };
    const onCanvasPointerUp = () => { isDraggingCam = false; };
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
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.key.toLowerCase()] = false;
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

      // Camera-relative movement ONLY via Analog Controller or WASD/Arrows
      const speed = 10;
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
        // Smooth walking animation for legs and arms
        const swing = Math.sin(t * 10) * 0.55;
        playerChar.legL.rotation.x = swing;
        playerChar.legR.rotation.x = -swing;
        playerChar.armL.rotation.x = -swing * 0.8;
        playerChar.armR.rotation.x = swing * 0.8;

        // Gently auto-align camera behind player when not manually dragging
        if (!isDraggingCam) {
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
