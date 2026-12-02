import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX, X, Sparkles, AlertTriangle, Minus, Maximize2 } from 'lucide-react';
import { ChatMessage, NpcProfile, NpcState } from '../types/npc';
import { isSpeechRecognitionSupported, startVoiceRecognition, stopSpeaking } from '../services/audioService';

interface NpcChatPanelProps {
  npc: NpcProfile;
  state: NpcState;
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onSendMessage: (text: string) => void;
  onClose: () => void;
  onOpenSettings: () => void;
}

const MOOD_BADGE: Record<string, string> = {
  Friendly: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  Neutral: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  Suspicious: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  Excited: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  Angry: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export const NpcChatPanel: React.FC<NpcChatPanelProps> = ({
  npc,
  state,
  messages,
  isLoading,
  error,
  voiceEnabled,
  onToggleVoice,
  onSendMessage,
  onClose,
  onOpenSettings,
}) => {
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const stopRecRef = useRef<(() => void) | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const handleMic = () => {
    setMicError(null);
    if (isListening) {
      stopRecRef.current?.();
      setIsListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setMicError('Voice input requires Chrome or Edge on laptop (with mic permission allowed).');
      return;
    }
    setIsListening(true);
    stopRecRef.current = startVoiceRecognition(
      (transcript) => {
        setIsListening(false);
        onSendMessage(transcript);
      },
      (err) => {
        setIsListening(false);
        setMicError(`Mic error: ${err}. Check browser microphone permission.`);
      },
      () => setIsListening(false)
    );
  };

  return (
    <div
      className={`w-full max-w-md bg-slate-900/90 backdrop-blur-xl border border-slate-700/70 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-200 ${
        isMinimized ? 'h-auto' : 'h-[340px] sm:h-[380px]'
      }`}
    >
      {/* Header */}
      <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: npc.accentColor }}
            />
            <h3 className="font-bold text-slate-100 text-base">{npc.name}</h3>
            <span className={`text-[11px] px-2 py-0.5 rounded-full border ${MOOD_BADGE[state.mood]}`}>
              {state.mood}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{npc.role} • {npc.district}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              if (voiceEnabled) stopSpeaking();
              onToggleVoice();
            }}
            title={voiceEnabled ? 'Mute NPC Voice' : 'Enable NPC Voice'}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setIsMinimized((v) => !v)}
            title={isMinimized ? 'Expand Chat' : 'Minimize Chat'}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          >
            {isMinimized ? <Maximize2 className="w-4 h-4 text-cyan-400" /> : <Minus className="w-4 h-4" />}
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          {/* Trust Bar */}
      <div className="px-3.5 py-2 bg-slate-950/40 border-b border-slate-800/80 flex items-center justify-between text-xs">
        <span className="text-slate-400">Trust: <strong className="text-slate-200">{state.trust}</strong></span>
        <div className="w-36 h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-rose-500 via-sky-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${Math.max(0, Math.min(100, (state.trust + 100) / 2))}%` }}
          />
        </div>
        <span className="text-slate-400">Sessions: <strong className="text-cyan-300">{state.sessionCount}</strong></span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-sm">
        {messages.length === 0 && (
          <div className="bg-slate-800/70 border border-slate-700/60 rounded-xl p-3 text-slate-200">
            {npc.initialGreeting}
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.sender === 'player' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-3 py-2 leading-relaxed ${
                m.sender === 'player'
                  ? 'bg-cyan-600 text-white rounded-br-sm'
                  : 'bg-slate-800/90 border border-slate-700/70 text-slate-100 rounded-bl-sm'
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-cyan-400 animate-pulse">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{npc.name} is thinking...</span>
          </div>
        )}
        {(error || micError) && (
          <div className="bg-rose-950/60 border border-rose-500/40 rounded-xl p-2.5 text-xs text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              {error === 'MISSING_API_KEY' ? (
                <>
                  <span>No LLM API Key configured. </span>
                  <button
                    onClick={onOpenSettings}
                    className="underline font-semibold text-cyan-300 hover:text-cyan-200"
                  >
                    Add free Gemini or Groq Key
                  </button>
                </>
              ) : (
                <span>{micError || error}</span>
              )}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-slate-800 bg-slate-950/60 flex items-center gap-2">
        <button
          type="button"
          onClick={handleMic}
          title="Voice Input"
          className={`p-2.5 rounded-xl border transition ${
            isListening
              ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Talk to ${npc.name}...`}
          className="flex-1 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-500"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="p-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white transition"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
        </>
      )}
    </div>
  );
};
