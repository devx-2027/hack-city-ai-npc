import React, { useEffect, useRef } from 'react';
import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  GlowLayer,
  HemisphericLight,
  Mesh,
  MeshBuilder,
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
  Friendly: Color3.FromHexString('#22c55e'),
  Neutral: Color3.FromHexString('#38bdf8'),
  Suspicious: Color3.FromHexString('#f59e0b'),
  Excited: Color3.FromHexString('#c084fc'),
  Angry: Color3.FromHexString('#ef4444'),
};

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
    scene.clearColor = new Color4(0.03, 0.05, 0.1, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.008;
    scene.fogColor = new Color3(0.04, 0.06, 0.12);

    // Camera
    const camera = new ArcRotateCamera(
      'MainCam',
      -Math.PI / 2,
      Math.PI / 3.1,
      22,
      new Vector3(0, 1.5, 0),
      scene
    );
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 6;
    camera.upperRadiusLimit = 55;
    camera.upperBetaLimit = Math.PI / 2.15;

    // Lighting & Glow
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.75;
    hemi.groundColor = new Color3(0.1, 0.12, 0.2);

    const dirLight = new DirectionalLight('dir', new Vector3(-0.5, -1, -0.4), scene);
    dirLight.intensity = 0.9;
    dirLight.position = new Vector3(20, 40, 20);

    const glow = new GlowLayer('glow', scene);
    glow.intensity = 0.45;

    // Ground & Road Grid
    const ground = MeshBuilder.CreateGround('ground', { width: 110, height: 110 }, scene);
    const groundMat = new StandardMaterial('groundMat', scene);
    groundMat.diffuseColor = new Color3(0.08, 0.1, 0.15);
    groundMat.specularColor = new Color3(0.05, 0.05, 0.08);
    ground.material = groundMat;

    // Central Plaza Pad
    const plaza = MeshBuilder.CreateDisc('plaza', { radius: 10, tessellation: 48 }, scene);
    plaza.rotation.x = Math.PI / 2;
    plaza.position.y = 0.02;
    const plazaMat = new StandardMaterial('plazaMat', scene);
    plazaMat.diffuseColor = new Color3(0.14, 0.18, 0.26);
    plaza.material = plazaMat;

    // Cannon-es Physics World
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    const groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(groundBody);

    // Player Avatar + Physics Body
    const playerMesh = MeshBuilder.CreateCapsule('player', { height: 1.8, radius: 0.4 }, scene);
    playerMesh.position = new Vector3(0, 0.9, 12);
    const playerMat = new StandardMaterial('playerMat', scene);
    playerMat.diffuseColor = Color3.FromHexString('#06b6d4');
    playerMat.emissiveColor = Color3.FromHexString('#0891b2').scale(0.35);
    playerMesh.material = playerMat;

    const playerBody = new CANNON.Body({
      mass: 1,
      position: new CANNON.Vec3(0, 1, 12),
      shape: new CANNON.Sphere(0.5),
      linearDamping: 0.85,
    });
    world.addBody(playerBody);

    // Load Sketchfab/Cartoon City GLB Models with Dynamic LOD
    const cityPlacements: Array<{ file: string; pos: [number, number, number]; rotY?: number; scale?: number }> = [
      { file: 'Fountain_03.glb', pos: [0, 0, 0], scale: 1.0 },
      { file: 'Eco_Building_Grid.glb', pos: [-22, 0, -14], rotY: 0, scale: 1.0 },
      { file: 'Eco_Building_Slope.glb', pos: [22, 0, -14], rotY: Math.PI / 2, scale: 1.0 },
      { file: 'Eco_Building_Terrace.glb', pos: [-22, 0, 16], rotY: -Math.PI / 2, scale: 1.0 },
      { file: 'Regular_Building_TwistedTower_Large.glb', pos: [24, 0, 18], rotY: Math.PI, scale: 0.9 },
      { file: 'Bus_Stop_02.glb', pos: [11, 0, 10], rotY: -Math.PI / 2, scale: 1.0 },
      { file: 'Futuristic_Car_1.glb', pos: [-10, 0, 14], rotY: Math.PI / 4, scale: 1.0 },
      { file: 'Car_06.glb', pos: [12, 0, -9], rotY: -Math.PI / 3, scale: 1.0 },
      { file: 'Palm_03.glb', pos: [-8, 0, -8], scale: 1.0 },
      { file: 'Palm_03.glb', pos: [8, 0, -8], scale: 1.0 },
      { file: 'Palm_03.glb', pos: [-8, 0, 8], scale: 1.0 },
    ];

    cityPlacements.forEach((item) => {
      SceneLoader.ImportMeshAsync('', '/models/', item.file, scene)
        .then((result) => {
          const root = result.meshes[0];
          if (!root) return;
          root.position = new Vector3(item.pos[0], item.pos[1], item.pos[2]);
          if (item.rotY) root.rotation = new Vector3(0, item.rotY, 0);
          if (item.scale) root.scaling = new Vector3(item.scale, item.scale, item.scale);

          // Apply Dynamic LOD: cull/simplify meshes beyond 55 units
          result.meshes.forEach((m) => {
            if (m instanceof Mesh && m.getTotalVertices() > 0) {
              m.addLODLevel(55, null);
            }
          });
        })
        .catch(() => {
          // Graceful fallback if a model fails to load
        });
    });

    // Create 3 Distinctive 3D NPCs (Alex, Sophia, Officer Marcus)
    const npcAuras: Record<NpcId, StandardMaterial> = {} as Record<NpcId, StandardMaterial>;
    const npcBodies: Array<{ id: NpcId; root: Mesh; baseY: number }> = [];

    NPC_LIST.forEach((npc) => {
      const body = MeshBuilder.CreateCapsule(`npc_${npc.id}`, { height: 1.9, radius: 0.42 }, scene);
      body.position = new Vector3(npc.position.x, 0.95, npc.position.z);

      const mat = new StandardMaterial(`npcMat_${npc.id}`, scene);
      mat.diffuseColor = Color3.FromHexString(npc.accentColor);
      mat.emissiveColor = Color3.FromHexString(npc.accentColor).scale(0.25);
      body.material = mat;
      body.isPickable = true;

      // Head
      const head = MeshBuilder.CreateSphere(`npcHead_${npc.id}`, { diameter: 0.55 }, scene);
      head.parent = body;
      head.position = new Vector3(0, 1.15, 0);
      head.material = mat;
      head.isPickable = true;

      // Mood Aura Ring on Ground
      const ring = MeshBuilder.CreateTorus(`npcRing_${npc.id}`, { diameter: 1.9, thickness: 0.08, tessellation: 32 }, scene);
      ring.position = new Vector3(npc.position.x, 0.05, npc.position.z);
      const ringMat = new StandardMaterial(`npcRingMat_${npc.id}`, scene);
      ringMat.emissiveColor = MOOD_COLORS[npcStatesRef.current[npc.id]?.mood || 'Neutral'];
      ring.material = ringMat;

      npcAuras[npc.id] = ringMat;
      npcBodies.push({ id: npc.id, root: body, baseY: 0.95 });
    });

    // Click to select NPC
    scene.onPointerDown = (_evt, pickResult) => {
      if (pickResult?.hit && pickResult.pickedMesh) {
        const name = pickResult.pickedMesh.name;
        const found = NPC_LIST.find((n) => name.includes(n.id));
        if (found) {
          onSelectNpc(found.id);
        }
      }
    };

    // Keyboard WASD / Arrow movement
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

    engine.runRenderLoop(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
      t += dt;
      frameCount++;

      // Player movement (keyboard + mobile touch D-pad)
      const speed = 10;
      let vx = (touchMoveRef?.current.x || 0) * speed;
      let vz = (touchMoveRef?.current.z || 0) * speed;
      if (keys['w'] || keys['arrowup']) vz += speed;
      if (keys['s'] || keys['arrowdown']) vz -= speed;
      if (keys['a'] || keys['arrowleft']) vx -= speed;
      if (keys['d'] || keys['arrowright']) vx += speed;

      playerBody.velocity.x = vx;
      playerBody.velocity.z = vz;
      world.step(1 / 60, dt, 3);

      // Clamp to city bounds
      playerBody.position.x = Math.max(-42, Math.min(42, playerBody.position.x));
      playerBody.position.z = Math.max(-42, Math.min(42, playerBody.position.z));

      playerMesh.position.set(playerBody.position.x, 0.9, playerBody.position.z);
      camera.target.set(playerMesh.position.x, 1.5, playerMesh.position.z);

      // Animate NPCs & update mood aura colors
      npcBodies.forEach((item, idx) => {
        item.root.position.y = item.baseY + Math.sin(t * 2.2 + idx) * 0.06;
        const mood = npcStatesRef.current[item.id]?.mood || 'Neutral';
        npcAuras[item.id].emissiveColor = MOOD_COLORS[mood];
      });

      if (frameCount % 20 === 0) {
        onStatsUpdate({
          fps: Math.round(engine.getFps()),
          activeMeshes: scene.getActiveMeshes().length,
          lodLevel: camera.radius > 35 ? 'Low-Detail LOD' : 'Full-Detail LOD',
          playerPos: {
            x: Number(playerMesh.position.x.toFixed(1)),
            z: Number(playerMesh.position.z.toFixed(1)),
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
      scene.dispose();
      engine.dispose();
    };
  }, [onSelectNpc, onStatsUpdate]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block outline-none cursor-grab active:cursor-grabbing"
    />
  );
};
