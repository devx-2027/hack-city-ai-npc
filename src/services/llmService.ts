import {
  AIConfig,
  ChatMessage,
  MoodType,
  NpcProfile,
  NpcState,
} from '../types/npc';
import {
  getRelevantMemories,
  loadSharedEvents,
} from './memoryService';

export interface LlmNpcResponse {
  reply: string;
  spokenReply: string;
  mood: MoodType;
  trustDelta: number;
  memoryFact: string | null;
  sharedEvent: string | null;
}

const VALID_MOODS: MoodType[] = ['Friendly', 'Neutral', 'Suspicious', 'Excited', 'Angry'];

function buildPrompt(
  npc: NpcProfile,
  state: NpcState,
  recentChat: ChatMessage[],
  playerMessage: string
): string {
  const memories = getRelevantMemories(npc.id, playerMessage, 6);
  const sharedEvents = loadSharedEvents().slice(-5);

  const memoryBlock =
    memories.length > 0
      ? memories.map((m) => `- [${new Date(m.timestamp).toLocaleDateString()}] ${m.fact}`).join('\n')
      : 'No prior memories with this player yet.';

  const sharedBlock =
    sharedEvents.length > 0
      ? sharedEvents.map((e) => `- (${e.sourceNpcId} reported): ${e.summary}`).join('\n')
      : 'No recent city-wide rumors or events.';

  const historyBlock = recentChat
    .slice(-8)
    .map((m) => `${m.sender === 'player' ? 'Player' : npc.name}: ${m.text}`)
    .join('\n');

  return `${npc.systemPrompt}

CHARACTER PROFILE:
- Name: ${npc.name}
- Role: ${npc.role}
- District: ${npc.district}
- Personality: ${npc.personality}
- Background: ${npc.background}

CURRENT RELATIONSHIP & EMOTIONAL STATE:
- Current Mood: ${state.mood}
- Trust Score (-100 to 100): ${state.trust}
- Conversation Sessions: ${state.sessionCount}

LONG-TERM MEMORIES OF THIS PLAYER:
${memoryBlock}

SHARED CITY EVENTS (Heard from other NPCs):
${sharedBlock}

RECENT CONVERSATION:
${historyBlock || '(Start of conversation)'}

PLAYER JUST SAID:
"${playerMessage}"

INSTRUCTIONS:
Respond in character as ${npc.name}. Keep your reply concise (1-3 sentences), natural, and context-aware.
LANGUAGE RULE: Automatically detect the language/style of the player's message (English, Hindi, or Hinglish) and reply in the EXACT SAME language and script/style. If they write in Hinglish, reply in natural Hinglish; if in Hindi (Devanagari), reply in Hindi; if in English, reply in English.
Return ONLY a valid JSON object (no markdown fences) with this exact schema:
{
  "reply": "your in-character response matching the player's language/script (English, Hindi, or Hinglish)",
  "spokenReply": "same response optimized for natural human speech: if Hinglish/Hindi, write in natural Devanagari Hindi so TTS pronounces it like a native speaker; if English, write natural conversational English",
  "mood": "Friendly" | "Neutral" | "Suspicious" | "Excited" | "Angry",
  "trustDelta": integer between -15 and 15,
  "memoryFact": "short 1-sentence fact worth remembering long-term about the player, or null",
  "sharedEvent": "if the player revealed something important other NPCs in Hack City should hear about, write a 1-sentence summary, otherwise null"
}`;
}

function parseLlmJson(raw: string): LlmNpcResponse {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    const match = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : cleaned);
    const mood: MoodType = VALID_MOODS.includes(parsed.mood) ? parsed.mood : 'Neutral';
    const trustDelta =
      typeof parsed.trustDelta === 'number'
        ? Math.max(-15, Math.min(15, Math.round(parsed.trustDelta)))
        : 0;

    return {
      reply: String(parsed.reply || '...'),
      spokenReply: String(parsed.spokenReply || parsed.reply || '...'),
      mood,
      trustDelta,
      memoryFact: parsed.memoryFact ? String(parsed.memoryFact) : null,
      sharedEvent: parsed.sharedEvent ? String(parsed.sharedEvent) : null,
    };
  } catch {
    const fallback = cleaned.slice(0, 300) || 'I hear you.';
    return {
      reply: fallback,
      spokenReply: fallback,
      mood: 'Neutral',
      trustDelta: 1,
      memoryFact: null,
      sharedEvent: null,
    };
  }
}

let cachedGeminiModels: string[] | null = null;

async function getAvailableGeminiModels(apiKey: string): Promise<string[]> {
  if (cachedGeminiModels && cachedGeminiModels.length > 0) return cachedGeminiModels;
  const fallback = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3-flash'];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey.trim())}`
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    const list: string[] = (data.models || [])
      .filter(
        (m: { name?: string; supportedGenerationMethods?: string[] }) =>
          m.name &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          /flash/i.test(m.name)
      )
      .map((m: { name: string }) => m.name.replace(/^models\//, ''));
    if (list.length > 0) {
      // Prefer newer lite/flash models first
      list.sort((a, b) => {
        const score = (n: string) =>
          (n.includes('3.5') ? 40 : n.includes('3') ? 30 : n.includes('2.5') ? 20 : 10) +
          (n.includes('lite') ? 5 : 0);
        return score(b) - score(a);
      });
      cachedGeminiModels = list;
      return list;
    }
  } catch {
    // ignore and use fallback
  }
  return fallback;
}

export async function generateNpcReply(
  npc: NpcProfile,
  state: NpcState,
  recentChat: ChatMessage[],
  playerMessage: string,
  config: AIConfig
): Promise<LlmNpcResponse> {
  if (!config.apiKey || !config.apiKey.trim()) {
    throw new Error('MISSING_API_KEY');
  }

  const prompt = buildPrompt(npc, state, recentChat, playerMessage);

  if (config.provider === 'gemini') {
    const models = await getAvailableGeminiModels(config.apiKey);
    let lastError = 'Gemini API request failed';

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        config.apiKey.trim()
      )}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.8,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return parseLlmJson(text);
      } else {
        const errText = await res.text();
        lastError = `Gemini (${model}, ${res.status}): ${errText.slice(0, 140)}`;
        if (res.status === 401 || res.status === 403) {
          throw new Error(lastError);
        }
        if (res.status === 429) {
          // Brief pause on rate limit before trying next model
          await new Promise((r) => setTimeout(r, 900));
        }
      }
    }
    throw new Error(lastError);
  }

  // Groq provider
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: 'You are an AI NPC engine. Output valid JSON only.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.8,
      response_format: { type: 'json_object' },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Groq API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty response from Groq API');
  return parseLlmJson(text);
}
