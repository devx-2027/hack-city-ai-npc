import React, { useEffect, useRef } from 'react';
import { NPC_LIST } from '../data/npcs';
import { MoodType, NpcId, NpcState, SceneStats } from '../types/npc';

interface CityScene2DProps {
  selectedNpcId: NpcId | null;
  npcStates: Record<NpcId, NpcState>;
  onSelectNpc: (id: NpcId) => void;
  onStatsUpdate: (stats: SceneStats) => void;
  touchMoveRef?: React.MutableRefObject<{ x: number; z: number }>;
}

const MOOD_HEX: Record<MoodType, string> = {
  Friendly: '#16a34a',
  Neutral: '#0284c7',
  Suspicious: '#d97706',
  Excited: '#9333ea',
  Angry: '#dc2626',
};

const WORLD_SCALE = 18;

export const CityScene2D: React.FC<CityScene2DProps> = ({
  selectedNpcId,
  npcStates,
  onSelectNpc,
  onStatsUpdate,
  touchMoveRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const npcStatesRef = useRef(npcStates);
  const selectedRef = useRef(selectedNpcId);

  useEffect(() => {
    npcStatesRef.current = npcStates;
  }, [npcStates]);

  useEffect(() => {
    selectedRef.current = selectedNpcId;
  }, [selectedNpcId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const player = { x: 0, targetX: null as number | null };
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

    // Side-scrolling street: NPCs placed along X axis
    const npcStreetX: Record<NpcId, number> = {
      alex: -14,
      sophia: 0,
      marcus: 15,
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const wx = (cx - canvas.width / 2) / WORLD_SCALE + player.x;

      for (const npc of NPC_LIST) {
        const nx = npcStreetX[npc.id];
        if (Math.abs(wx - nx) < 2.2) {
          onSelectNpc(npc.id);
          return;
        }
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);

    const buildings = [
      { x: -22, w: 10, h: 11, wall: '#b45309', roof: '#334155', awning: '#ef4444', label: 'Neon Garage' },
      { x: -11, w: 9, h: 13, wall: '#991b1b', roof: '#1e293b', awning: '#f59e0b', label: 'Hardware & Tech' },
      { x: -1, w: 10, h: 12, wall: '#d97706', roof: '#475569', awning: '#0ea5e9', label: 'Central Cafe' },
      { x: 10, w: 9, h: 14, wall: '#7c2d12', roof: '#1e293b', awning: '#10b981', label: 'Daily Byte News' },
      { x: 20, w: 10, h: 11, wall: '#1e3a8a', roof: '#0f172a', awning: '#3b82f6', label: 'East Transit HQ' },
    ];

    const clouds = [
      { x: -25, y: 70, w: 110 },
      { x: -5, y: 110, w: 140 },
      { x: 16, y: 60, w: 100 },
      { x: 35, y: 95, w: 130 },
    ];

    let animId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    let fps = 60;

    const drawPixelTree = (tx: number, groundY: number) => {
      // Trunk
      ctx.fillStyle = '#78350f';
      ctx.fillRect(tx - 6, groundY - 48, 12, 48);
      // Leafy pixel canopy
      ctx.fillStyle = '#15803d';
      ctx.fillRect(tx - 28, groundY - 92, 56, 48);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(tx - 22, groundY - 102, 44, 36);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(tx - 14, groundY - 96, 18, 14);
    };

    const drawStreetLamp = (lx: number, groundY: number) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(lx - 3, groundY - 85, 6, 85);
      ctx.fillRect(lx - 9, groundY - 95, 18, 12);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(lx - 6, groundY - 92, 12, 8);
    };

    const drawCharacter = (
      cx: number,
      groundY: number,
      color: string,
      shirt: string,
      label: string,
      auraColor?: string,
      isSelected?: boolean
    ) => {
      if (auraColor) {
        ctx.strokeStyle = auraColor;
        ctx.lineWidth = isSelected ? 3.5 : 2;
        ctx.beginPath();
        ctx.ellipse(cx, groundY - 2, 22, 7, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Legs
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx - 7, groundY - 18, 6, 18);
      ctx.fillRect(cx + 1, groundY - 18, 6, 18);
      // Torso
      ctx.fillStyle = shirt;
      ctx.fillRect(cx - 10, groundY - 38, 20, 22);
      // Head
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(cx - 8, groundY - 54, 16, 16);
      // Hair / Hat
      ctx.fillStyle = color;
      ctx.fillRect(cx - 9, groundY - 58, 18, 7);

      // Nameplate
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(cx - 48, groundY - 82, 96, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, groundY - 69);
    };

    const render = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      frameCount++;
      if (dt > 0 && frameCount % 15 === 0) fps = Math.round(1 / dt);

      const speed = 11;
      let vx = (touchMoveRef?.current.x || 0) * speed;
      if (keys['a'] || keys['arrowleft']) vx -= speed;
      if (keys['d'] || keys['arrowright']) vx += speed;

      if (vx !== 0) {
        player.targetX = null;
        player.x += vx * dt;
      } else if (player.targetX !== null) {
        const dx = player.targetX - player.x;
        if (Math.abs(dx) < 0.25) {
          player.targetX = null;
        } else {
          player.x += Math.sign(dx) * speed * dt;
        }
      }
      player.x = Math.max(-24, Math.min(24, player.x));

      // Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      skyGrad.addColorStop(0, '#38bdf8');
      skyGrad.addColorStop(0.65, '#bae6fd');
      skyGrad.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const groundY = Math.round(canvas.height * 0.68);
      const camOffsetX = canvas.width / 2 - player.x * WORLD_SCALE;

      // Pixel Clouds (parallax)
      ctx.fillStyle = '#ffffff';
      clouds.forEach((c) => {
        const cx = ((c.x * WORLD_SCALE + camOffsetX * 0.35 + now * 0.01) % (canvas.width + 300)) - 150;
        ctx.fillRect(cx, c.y, c.w, 26);
        ctx.fillRect(cx + 18, c.y - 16, c.w - 36, 18);
      });

      ctx.save();
      ctx.translate(camOffsetX, 0);

      // Pixel-Art Brick Buildings
      buildings.forEach((b) => {
        const bx = b.x * WORLD_SCALE;
        const bw = b.w * WORLD_SCALE;
        const bh = b.h * WORLD_SCALE;
        const by = groundY - bh;

        // Main brick wall
        ctx.fillStyle = b.wall;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);

        // Pitched Roof
        ctx.fillStyle = b.roof;
        ctx.fillRect(bx - 6, by - 18, bw + 12, 18);

        // Windows
        ctx.fillStyle = '#bae6fd';
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < 3; col++) {
            const wx = bx + 18 + col * (bw / 3.3);
            const wy = by + 22 + row * 48;
            ctx.fillRect(wx, wy, 24, 30);
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 2;
            ctx.strokeRect(wx, wy, 24, 30);
          }
        }

        // Shop Awning
        ctx.fillStyle = b.awning;
        ctx.fillRect(bx + 8, groundY - 52, bw - 16, 16);
        // Shop Door
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(bx + bw / 2 - 14, groundY - 36, 28, 36);
      });

      // Trees & Street Lamps
      [-16, -5, 6, 18].forEach((tx) => drawPixelTree(tx * WORLD_SCALE, groundY));
      [-12, 0, 12].forEach((lx) => drawStreetLamp(lx * WORLD_SCALE, groundY));

      // Sidewalk
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-40 * WORLD_SCALE, groundY, 80 * WORLD_SCALE, 22);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-40 * WORLD_SCALE, groundY + 20, 80 * WORLD_SCALE, 6);

      // Asphalt Street
      ctx.fillStyle = '#334155';
      ctx.fillRect(-40 * WORLD_SCALE, groundY + 26, 80 * WORLD_SCALE, canvas.height - groundY);

      // Road Dashed Lines
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.setLineDash([22, 18]);
      ctx.beginPath();
      ctx.moveTo(-40 * WORLD_SCALE, groundY + 75);
      ctx.lineTo(40 * WORLD_SCALE, groundY + 75);
      ctx.stroke();
      ctx.setLineDash([]);

      // NPCs on Sidewalk
      NPC_LIST.forEach((npc) => {
        const nx = npcStreetX[npc.id] * WORLD_SCALE;
        const mood = npcStatesRef.current[npc.id]?.mood || 'Neutral';
        drawCharacter(
          nx,
          groundY + 12,
          npc.accentColor,
          npc.accentColor,
          `${npc.name} (${mood})`,
          MOOD_HEX[mood],
          selectedRef.current === npc.id
        );
      });

      // Player on Sidewalk
      drawCharacter(player.x * WORLD_SCALE, groundY + 16, '#06b6d4', '#0284c7', 'YOU');

      ctx.restore();

      if (frameCount % 20 === 0) {
        onStatsUpdate({
          fps,
          activeMeshes: buildings.length + NPC_LIST.length + 1,
          lodLevel: '2D Pixel Street',
          playerPos: { x: Number(player.x.toFixed(1)), z: 0 },
        });
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onSelectNpc, onStatsUpdate, touchMoveRef]);

  return <canvas ref={canvasRef} className="w-full h-full block cursor-pointer" />;
};
