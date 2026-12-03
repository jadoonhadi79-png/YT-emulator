import React, { useState } from 'react';
import { ArrowLeftRight, Volume2, Copy, Loader2, Languages } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { monitoredFetch } from '../core/logger';

const LANGS = [
  { code: 'en', name: 'English (US)' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'zh-CN', name: 'Chinese (Simplified)' },
  { code: 'ar', name: 'Arabic' },
  { code: 'hi', name: 'Hindi' },
];

export const TranslateApp: React.FC = () => {
  const { showToast } = useDevice();
  const [sourceLang, setSourceLang] = useState('en');
  const [targetLang, setTargetLang] = useState('es');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runTranslate = async () => {
    const txt = input.trim();
    if (!txt) return;
    setLoading(true);
    setError(null);
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
        txt
      )}&langpair=${encodeURIComponent(sourceLang)}|${encodeURIComponent(targetLang)}`;
      const res = await monitoredFetch(url);
      const data = await res.json();
      if (!res.ok || data.responseStatus !== 200) {
        throw new Error(data.responseDetails || 'Translation API error');
      }
      setOutput(data.responseData?.translatedText || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed');
    } finally {
      setLoading(false);
    }
  };

  const speak = (text: string, lang: string) => {
    if (!text || typeof speechSynthesis === 'undefined') return;
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = lang;
    speechSynthesis.speak(utt);
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 p-3.5 space-y-3">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
        <Languages className="w-4 h-4 text-sky-400" />
        <h3 className="text-sm font-semibold">Translate</h3>
      </div>

      <div className="flex items-center gap-2">
        <select
          value={sourceLang}
          onChange={(e) => setSourceLang(e.target.value)}
          className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs"
        >
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setSourceLang(targetLang);
            setTargetLang(sourceLang);
            setInput(output);
            setOutput(input);
          }}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 cursor-pointer"
        >
          <ArrowLeftRight className="w-4 h-4 text-sky-400" />
        </button>

        <select
          value={targetLang}
          onChange={(e) => setTargetLang(e.target.value)}
          className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs"
        >
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Enter text to translate..."
        rows={4}
        className="p-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs focus:outline-none resize-none"
      />

      <button
        type="button"
        onClick={runTranslate}
        disabled={loading || !input.trim()}
        className="py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        Translate
      </button>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      {output && (
        <div className="p-3.5 rounded-2xl bg-sky-950/50 border border-sky-700/40 space-y-2">
          <p className="text-sm text-white leading-relaxed">{output}</p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => speak(output, targetLang)}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              title="Listen"
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(output);
                showToast('Translation copied');
              }}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              title="Copy"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
