import React, { useState } from 'react';
import { X, Key, Trash2, Database } from 'lucide-react';
import { AIConfig, LlmProvider } from '../types/npc';

interface SettingsModalProps {
  config: AIConfig;
  onSave: (next: AIConfig) => void;
  onClearMemory: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  config,
  onSave,
  onClearMemory,
  onClose,
}) => {
  const [provider, setProvider] = useState<LlmProvider>(config.provider);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [qdrantUrl, setQdrantUrl] = useState(config.qdrantUrl || '');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...config,
      provider,
      apiKey: apiKey.trim(),
      qdrantUrl: qdrantUrl.trim(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-100">
            <Key className="w-4 h-4 text-cyan-400" />
            <span>AI & Memory Settings</span>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">LLM Provider (Free Tier Supported)</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setProvider('gemini')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold transition ${
                  provider === 'gemini'
                    ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                Google Gemini 2.5 Flash
              </button>
              <button
                type="button"
                onClick={() => setProvider('groq')}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold transition ${
                  provider === 'groq'
                    ? 'bg-purple-600/20 border-purple-500 text-purple-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                Groq (Llama 3.3 70B)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">
              {provider === 'gemini' ? 'Gemini API Key' : 'Groq API Key'}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={provider === 'gemini' ? 'AIza...' : 'gsk_...'}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-1">
              <Database className="w-3.5 h-3.5 text-amber-400" />
              <span>Qdrant Vector DB URL (Optional)</span>
            </label>
            <input
              type="text"
              value={qdrantUrl}
              onChange={(e) => setQdrantUrl(e.target.value)}
              placeholder="http://localhost:6333"
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                onClearMemory();
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset Memories</span>
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
