export type NpcId = 'alex' | 'sophia' | 'marcus';

export type MoodType = 'Friendly' | 'Neutral' | 'Suspicious' | 'Excited' | 'Angry';

export interface NpcProfile {
  id: NpcId;
  name: string;
  role: string;
  district: string;
  personality: string;
  background: string;
  systemPrompt: string;
  position: { x: number; y: number; z: number };
  accentColor: string;
  voicePitch: number;
  voiceRate: number;
  initialGreeting: string;
}

export interface MemoryEntry {
  id: string;
  npcId: NpcId;
  sessionId: string;
  timestamp: number;
  fact: string;
  importance: number; // 1-10
  moodAtTime: MoodType;
}

export interface SharedWorldEvent {
  id: string;
  sourceNpcId: NpcId;
  timestamp: number;
  summary: string;
  affectedNpcs: NpcId[];
}

export interface ChatMessage {
  id: string;
  sender: 'player' | 'npc';
  text: string;
  timestamp: number;
  mood?: MoodType;
}

export interface NpcState {
  mood: MoodType;
  trust: number; // -100 to 100
  sessionCount: number;
  lastInteraction: number;
}

export type LlmProvider = 'gemini' | 'groq';

export interface AIConfig {
  provider: LlmProvider;
  apiKey: string;
  qdrantUrl?: string;
  voiceEnabled: boolean;
}

export interface SceneStats {
  fps: number;
  activeMeshes: number;
  lodLevel: string;
  playerPos: { x: number; z: number };
}
