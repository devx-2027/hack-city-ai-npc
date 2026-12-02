import React from 'react';
import { Brain, Globe, Activity, Users } from 'lucide-react';
import { MemoryEntry, NpcId, NpcState, SceneStats, SharedWorldEvent } from '../types/npc';
import { NPC_LIST } from '../data/npcs';

interface IntelligenceInspectorProps {
  memories: MemoryEntry[];
  sharedEvents: SharedWorldEvent[];
  npcStates: Record<NpcId, NpcState>;
  stats: SceneStats;
}

export const IntelligenceInspector: React.FC<IntelligenceInspectorProps> = ({
  memories,
  sharedEvents,
  npcStates,
  stats,
}) => {
  return (
    <div className="w-80 bg-slate-900/90 backdrop-blur-xl border border-slate-700/70 rounded-2xl shadow-2xl p-3.5 space-y-3.5 max-h-[78vh] overflow-y-auto text-xs">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2 font-bold text-cyan-300 text-sm">
          <Brain className="w-4 h-4" />
          <span>Intelligence Inspector</span>
        </div>
        <span className="text-[11px] text-emerald-400 font-mono">{stats.fps} FPS</span>
      </div>

      {/* 3D Engine & LOD Stats */}
      <div className="bg-slate-950/60 rounded-xl p-2.5 border border-slate-800 space-y-1">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
          <span>Babylon.js Engine & LOD</span>
        </div>
        <div className="grid grid-cols-2 gap-1 text-slate-400">
          <span>Active Meshes: <strong className="text-slate-200">{stats.activeMeshes}</strong></span>
          <span>LOD: <strong className="text-cyan-300">{stats.lodLevel}</strong></span>
          <span>Player X: <strong className="text-slate-200">{stats.playerPos.x}</strong></span>
          <span>Player Z: <strong className="text-slate-200">{stats.playerPos.z}</strong></span>
        </div>
      </div>

      {/* NPC Relationships */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <Users className="w-3.5 h-3.5 text-purple-400" />
          <span>NPC Emotional States</span>
        </div>
        {NPC_LIST.map((npc) => {
          const st = npcStates[npc.id];
          return (
            <div key={npc.id} className="bg-slate-950/50 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="font-medium text-slate-200">{npc.name}</span>
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Trust: <strong className="text-slate-200">{st?.trust ?? 0}</strong></span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">{st?.mood ?? 'Neutral'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Shared World Intelligence */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <Globe className="w-3.5 h-3.5 text-amber-400" />
          <span>Shared World Events ({sharedEvents.length})</span>
        </div>
        {sharedEvents.length === 0 ? (
          <p className="text-slate-500 italic">No city-wide events propagated yet.</p>
        ) : (
          <div className="space-y-1.5">
            {sharedEvents.slice(-4).reverse().map((evt) => (
              <div key={evt.id} className="bg-amber-950/30 border border-amber-500/30 rounded-lg p-2 text-amber-200">
                <span className="font-semibold uppercase text-[10px] text-amber-400">{evt.sourceNpcId}: </span>
                {evt.summary}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Long-Term Memories */}
      <div className="space-y-1.5">
        <div className="text-slate-300 font-semibold">
          Long-Term Memories ({memories.length})
        </div>
        {memories.length === 0 ? (
          <p className="text-slate-500 italic">Talk to NPCs to form persistent memories.</p>
        ) : (
          <div className="space-y-1.5">
            {memories.slice(-6).reverse().map((m) => (
              <div key={m.id} className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 text-slate-300">
                <div className="flex justify-between text-[10px] text-slate-500 mb-0.5">
                  <span className="uppercase font-semibold text-cyan-400">{m.npcId}</span>
                  <span>{m.moodAtTime}</span>
                </div>
                <p>{m.fact}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
