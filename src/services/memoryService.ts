import {
  ChatMessage,
  MemoryEntry,
  MoodType,
  NpcId,
  NpcState,
  SharedWorldEvent,
} from '../types/npc';

const STORAGE_KEYS = {
  MEMORIES: 'hackcity_npc_memories_v1',
  STATES: 'hackcity_npc_states_v1',
  CHATS: 'hackcity_npc_chats_v1',
  SHARED_EVENTS: 'hackcity_shared_events_v1',
  SESSION_ID: 'hackcity_current_session_v1',
};

const DEFAULT_NPC_STATE: NpcState = {
  mood: 'Neutral',
  trust: 10,
  sessionCount: 1,
  lastInteraction: Date.now(),
};

export function getOrCreateSessionId(): string {
  let sid = sessionStorage.getItem(STORAGE_KEYS.SESSION_ID);
  if (!sid) {
    sid = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    sessionStorage.setItem(STORAGE_KEYS.SESSION_ID, sid);
  }
  return sid;
}

export function loadAllMemories(): MemoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MEMORIES);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveMemory(entry: Omit<MemoryEntry, 'id' | 'timestamp'>, qdrantUrl?: string): MemoryEntry {
  const memories = loadAllMemories();
  const full: MemoryEntry = {
    ...entry,
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };
  memories.push(full);
  // Keep latest 200 memories in localStorage
  const trimmed = memories.slice(-200);
  localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(trimmed));

  // Optional Qdrant vector DB sync if configured
  if (qdrantUrl && qdrantUrl.trim()) {
    syncToQdrant(qdrantUrl.trim(), full).catch(() => {});
  }
  return full;
}

async function syncToQdrant(qdrantUrl: string, memory: MemoryEntry) {
  // Lightweight REST upsert to Qdrant collection 'hackcity_memories'
  const base = qdrantUrl.replace(/\/$/, '');
  const numericId = Math.abs(
    memory.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 0)
  );
  // Simple deterministic 8-dim embedding from text char codes for demo compatibility
  const vector = Array.from({ length: 8 }, (_, i) => {
    const code = memory.fact.charCodeAt(i % memory.fact.length) || 65;
    return Number(((code % 100) / 100).toFixed(4));
  });
  await fetch(`${base}/collections/hackcity_memories/points`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      points: [{ id: numericId, vector, payload: memory }],
    }),
  });
}

export function getRelevantMemories(npcId: NpcId, query: string, limit = 6): MemoryEntry[] {
  const all = loadAllMemories().filter((m) => m.npcId === npcId);
  if (all.length === 0) return [];

  const words = query
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);

  const scored = all.map((m) => {
    const lower = m.fact.toLowerCase();
    let overlap = 0;
    for (const w of words) {
      if (lower.includes(w)) overlap += 2;
    }
    const recencyBoost = (m.timestamp / Date.now()) * 1.5;
    return { m, score: overlap + m.importance * 0.4 + recencyBoost };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.m);
}

export function getNpcSessionCount(npcId: NpcId): number {
  const memories = loadAllMemories().filter((m) => m.npcId === npcId);
  const sessions = new Set(memories.map((m) => m.sessionId));
  return Math.max(1, sessions.size);
}

export function loadNpcStates(): Record<NpcId, NpcState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STATES);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    alex: { ...DEFAULT_NPC_STATE },
    sophia: { ...DEFAULT_NPC_STATE },
    marcus: { ...DEFAULT_NPC_STATE, mood: 'Suspicious', trust: 0 },
  };
}

export function updateNpcState(
  npcId: NpcId,
  mood: MoodType,
  trustDelta: number
): Record<NpcId, NpcState> {
  const states = loadNpcStates();
  const prev = states[npcId] || { ...DEFAULT_NPC_STATE };
  const nextTrust = Math.max(-100, Math.min(100, prev.trust + trustDelta));
  states[npcId] = {
    mood,
    trust: nextTrust,
    sessionCount: getNpcSessionCount(npcId),
    lastInteraction: Date.now(),
  };
  localStorage.setItem(STORAGE_KEYS.STATES, JSON.stringify(states));
  return states;
}

export function loadChatHistory(npcId: NpcId): ChatMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
    const all: Record<string, ChatMessage[]> = raw ? JSON.parse(raw) : {};
    return all[npcId] || [];
  } catch {
    return [];
  }
}

export function saveChatMessage(npcId: NpcId, msg: ChatMessage): ChatMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
    const all: Record<string, ChatMessage[]> = raw ? JSON.parse(raw) : {};
    const list = all[npcId] || [];
    list.push(msg);
    all[npcId] = list.slice(-40);
    localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(all));
    return all[npcId];
  } catch {
    return [msg];
  }
}

export function loadSharedEvents(): SharedWorldEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SHARED_EVENTS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function addSharedWorldEvent(
  sourceNpcId: NpcId,
  summary: string
): SharedWorldEvent {
  const events = loadSharedEvents();
  const allNpcs: NpcId[] = ['alex', 'sophia', 'marcus'];
  const affectedNpcs = allNpcs.filter((id) => id !== sourceNpcId);
  const evt: SharedWorldEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sourceNpcId,
    timestamp: Date.now(),
    summary,
    affectedNpcs,
  };
  events.push(evt);
  localStorage.setItem(STORAGE_KEYS.SHARED_EVENTS, JSON.stringify(events.slice(-30)));
  return evt;
}

export function propagateReputationToAll(
  sourceNpcId: NpcId,
  trustDelta: number,
  sourceMood: MoodType
): Record<NpcId, NpcState> {
  const states = loadNpcStates();
  const allNpcs: NpcId[] = ['alex', 'sophia', 'marcus'];
  const rippleDelta = trustDelta < 0 ? Math.min(-3, Math.round(trustDelta * 0.6)) : 0;

  if (rippleDelta < 0 || sourceMood === 'Angry') {
    const penalty = rippleDelta < 0 ? rippleDelta : -5;
    for (const id of allNpcs) {
      if (id === sourceNpcId) continue;
      const prev = states[id] || { ...DEFAULT_NPC_STATE };
      states[id] = {
        ...prev,
        trust: Math.max(-100, Math.min(100, prev.trust + penalty)),
        mood: prev.mood === 'Angry' ? 'Angry' : 'Suspicious',
        lastInteraction: Date.now(),
      };
    }
    localStorage.setItem(STORAGE_KEYS.STATES, JSON.stringify(states));
  }
  return states;
}

export function clearAllMemoryData() {
  localStorage.removeItem(STORAGE_KEYS.MEMORIES);
  localStorage.removeItem(STORAGE_KEYS.STATES);
  localStorage.removeItem(STORAGE_KEYS.CHATS);
  localStorage.removeItem(STORAGE_KEYS.SHARED_EVENTS);
}
