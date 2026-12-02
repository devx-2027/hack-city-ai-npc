import React, { useCallback, useRef, useState } from 'react';
import { Brain, Settings, MessageSquare, Compass } from 'lucide-react';
import { CityScene3D } from './components/CityScene3D';
import { NpcChatPanel } from './components/NpcChatPanel';
import { IntelligenceInspector } from './components/IntelligenceInspector';
import { SettingsModal } from './components/SettingsModal';
import { NPC_LIST, NPCS } from './data/npcs';
import {
  AIConfig,
  ChatMessage,
  MemoryEntry,
  NpcId,
  NpcState,
  SceneStats,
  SharedWorldEvent,
} from './types/npc';
import {
  addSharedWorldEvent,
  clearAllMemoryData,
  getOrCreateSessionId,
  loadAllMemories,
  loadChatHistory,
  loadNpcStates,
  loadSharedEvents,
  propagateReputationToAll,
  saveChatMessage,
  saveMemory,
  updateNpcState,
} from './services/memoryService';
import { generateNpcReply } from './services/llmService';
import { playSfx, speakNpcText } from './services/audioService';

const CONFIG_KEY = 'hackcity_ai_config_v1';

function loadConfig(): AIConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { provider: 'gemini', apiKey: '', qdrantUrl: '', voiceEnabled: true };
}

export function App() {
  const [config, setConfig] = useState<AIConfig>(loadConfig);
  const [selectedNpcId, setSelectedNpcId] = useState<NpcId | null>('sophia');
  const [npcStates, setNpcStates] = useState<Record<NpcId, NpcState>>(loadNpcStates);
  const [memories, setMemories] = useState<MemoryEntry[]>(loadAllMemories);
  const [sharedEvents, setSharedEvents] = useState<SharedWorldEvent[]>(loadSharedEvents);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>(() =>
    loadChatHistory('sophia')
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInspector, setShowInspector] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const touchMoveRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stats, setStats] = useState<SceneStats>({
    fps: 60,
    activeMeshes: 0,
    lodLevel: 'Full-Detail LOD',
    playerPos: { x: 0, z: 12 },
  });

  const handleSelectNpc = useCallback((id: NpcId) => {
    playSfx('interact');
    setSelectedNpcId(id);
    setChatHistory(loadChatHistory(id));
    setError(null);
  }, []);

  const handleSaveConfig = (next: AIConfig) => {
    setConfig(next);
    localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  };

  const handleClearMemory = () => {
    clearAllMemoryData();
    setNpcStates(loadNpcStates());
    setMemories([]);
    setSharedEvents([]);
    if (selectedNpcId) setChatHistory([]);
  };

  const handleSendMessage = async (text: string) => {
    if (!selectedNpcId) return;
    const npc = NPCS[selectedNpcId];
    const playerMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      sender: 'player',
      text,
      timestamp: Date.now(),
    };

    const updatedChat = saveChatMessage(selectedNpcId, playerMsg);
    setChatHistory(updatedChat);
    setIsLoading(true);
    setError(null);

    try {
      const result = await generateNpcReply(
        npc,
        npcStates[selectedNpcId],
        updatedChat,
        text,
        config
      );

      const npcMsg: ChatMessage = {
        id: `msg_${Date.now() + 1}`,
        sender: 'npc',
        text: result.reply,
        timestamp: Date.now(),
        mood: result.mood,
      };
      const finalChat = saveChatMessage(selectedNpcId, npcMsg);
      setChatHistory(finalChat);

      let nextStates = updateNpcState(selectedNpcId, result.mood, result.trustDelta);
      if (result.trustDelta < 0 || result.mood === 'Angry') {
        nextStates = propagateReputationToAll(selectedNpcId, result.trustDelta, result.mood);
        addSharedWorldEvent(
          selectedNpcId,
          `Player misbehaved with ${npc.name} (${result.mood}). Word spread across Hack City!`
        );
        setSharedEvents(loadSharedEvents());
      }
      setNpcStates(nextStates);

      if (result.memoryFact) {
        saveMemory(
          {
            npcId: selectedNpcId,
            sessionId: getOrCreateSessionId(),
            fact: result.memoryFact,
            importance: 7,
            moodAtTime: result.mood,
          },
          config.qdrantUrl
        );
        setMemories(loadAllMemories());
      }

      if (result.sharedEvent) {
        addSharedWorldEvent(selectedNpcId, result.sharedEvent);
        setSharedEvents(loadSharedEvents());
      }

      playSfx('message');
      const gender = selectedNpcId === 'sophia' ? 'female' : 'male';
      speakNpcText(result.spokenReply || result.reply, npc.voicePitch, npc.voiceRate, config.voiceEnabled, gender);
    } catch (err) {
      playSfx('alert');
      setError(err instanceof Error ? err.message : 'Failed to reach AI');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative w-screen h-dvh bg-slate-950 overflow-hidden">
      {/* 3D Walkable Town World */}
      <CityScene3D
        selectedNpcId={selectedNpcId}
        npcStates={npcStates}
        onSelectNpc={handleSelectNpc}
        onStatsUpdate={setStats}
        touchMoveRef={touchMoveRef}
      />

      {/* Top HUD Bar */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto bg-slate-900/85 backdrop-blur-md border border-slate-700/70 rounded-2xl px-4 py-2 flex items-center gap-3 shadow-lg">
          <Compass className="w-5 h-5 text-cyan-400" />
          <div>
            <h1 className="text-sm font-bold tracking-wide text-slate-100">HACK CITY</h1>
            <p className="text-[11px] text-slate-400">WASD to Move • Drag to Orbit • Click NPC to Talk</p>
          </div>
        </div>

        {/* Quick NPC Selector */}
        <div className="pointer-events-auto hidden md:flex items-center gap-2 bg-slate-900/85 backdrop-blur-md border border-slate-700/70 rounded-2xl p-1.5 shadow-lg">
          {NPC_LIST.map((npc) => (
            <button
              key={npc.id}
              onClick={() => handleSelectNpc(npc.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                selectedNpcId === npc.id
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: npc.accentColor }}
              />
              {npc.name}
            </button>
          ))}
        </div>

        {/* Right Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => setShowInspector((v) => !v)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md transition ${
              showInspector
                ? 'bg-cyan-600/30 border-cyan-500 text-cyan-200'
                : 'bg-slate-900/85 border-slate-700/70 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Brain className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Inspector</span>
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="p-2 rounded-xl bg-slate-900/85 border border-slate-700/70 text-slate-200 hover:bg-slate-800 backdrop-blur-md transition"
            title="AI & Memory Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Left: Intelligence Inspector */}
      {showInspector && (
        <div className="absolute top-20 left-3 z-20">
          <IntelligenceInspector
            memories={memories}
            sharedEvents={sharedEvents}
            npcStates={npcStates}
            stats={stats}
          />
        </div>
      )}

      {/* Always-visible Analog Joystick Controller */}
      <div
        className="absolute bottom-5 left-4 z-30 w-28 h-28 rounded-full bg-slate-900/80 border-2 border-cyan-400/70 backdrop-blur-md flex items-center justify-center touch-none select-none shadow-2xl"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = e.currentTarget.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const maxR = rect.width / 2 - 16;
          let dx = e.clientX - cx;
          let dy = e.clientY - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > maxR) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
          }
          setJoyKnob({ x: dx, y: dy });
          touchMoveRef.current = { x: dx / maxR, z: -dy / maxR };
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const maxR = rect.width / 2 - 16;
          let dx = e.clientX - cx;
          let dy = e.clientY - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > maxR) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
          }
          setJoyKnob({ x: dx, y: dy });
          touchMoveRef.current = { x: dx / maxR, z: -dy / maxR };
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setJoyKnob({ x: 0, y: 0 });
          touchMoveRef.current = { x: 0, z: 0 };
        }}
        onPointerCancel={() => {
          setJoyKnob({ x: 0, y: 0 });
          touchMoveRef.current = { x: 0, z: 0 };
        }}
      >
        <div
          className="w-11 h-11 rounded-full bg-cyan-400 border-2 border-white shadow-lg pointer-events-none"
          style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
        />
      </div>

      {/* Right: NPC Chat & Voice Panel */}
      {selectedNpcId ? (
        <div className="absolute bottom-3 right-3 left-36 sm:left-auto z-20 flex justify-end">
          <NpcChatPanel
            npc={NPCS[selectedNpcId]}
            state={npcStates[selectedNpcId]}
            messages={chatHistory}
            isLoading={isLoading}
            error={error}
            voiceEnabled={config.voiceEnabled}
            onToggleVoice={() =>
              handleSaveConfig({ ...config, voiceEnabled: !config.voiceEnabled })
            }
            onSendMessage={handleSendMessage}
            onClose={() => setSelectedNpcId(null)}
            onOpenSettings={() => setShowSettings(true)}
          />
        </div>
      ) : (
        <button
          onClick={() => handleSelectNpc('sophia')}
          className="absolute bottom-4 right-4 z-20 px-4 py-2.5 rounded-2xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shadow-xl flex items-center gap-2"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Talk to NPCs</span>
        </button>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          config={config}
          onSave={handleSaveConfig}
          onClearMemory={handleClearMemory}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

export default App;
