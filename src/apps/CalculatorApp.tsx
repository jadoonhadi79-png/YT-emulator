import React, { useEffect, useState, useCallback } from 'react';
import { Delete, History, RotateCcw, FlaskConical, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { AngleMode, evaluateExpression, formatCalculatorNumber } from '../core/calculatorEngine';
import { CalcHistoryEntry } from '../types/android';
import { clearStore, getAllRecords, putRecord } from '../core/indexedDb';

export const CalculatorApp: React.FC = () => {
  const { prefs, showToast } = useDevice();
  const [expression, setExpression] = useState('');
  const [livePreview, setLivePreview] = useState('');
  const [lastAnswer, setLastAnswer] = useState<number>(0);
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [scientificOpen, setScientificOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<CalcHistoryEntry[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    getAllRecords<CalcHistoryEntry>('calc_history')
      .then((rows) => setHistory(rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!expression.trim()) {
      setLivePreview('');
      setErrorText(null);
      return;
    }
    try {
      const val = evaluateExpression(expression, angleMode, lastAnswer);
      setLivePreview(formatCalculatorNumber(val));
      setErrorText(null);
    } catch {
      setLivePreview('');
    }
  }, [expression, angleMode, lastAnswer]);

  const appendToken = useCallback((tok: string) => {
    setErrorText(null);
    setExpression((prev) => prev + tok);
  }, []);

  const handleBackspace = useCallback(() => {
    setErrorText(null);
    setExpression((prev) => {
      const funcs = ['asin(', 'acos(', 'atan(', 'sqrt(', 'log(', 'sin(', 'cos(', 'tan(', 'ln(', 'Ans'];
      for (const fn of funcs) {
        if (prev.endsWith(fn)) return prev.slice(0, -fn.length);
      }
      return prev.slice(0, -1);
    });
  }, []);

  const handleClear = useCallback(() => {
    setExpression('');
    setLivePreview('');
    setErrorText(null);
  }, []);

  const handleEquals = useCallback(async () => {
    const trimmed = expression.trim();
    if (!trimmed) return;
    try {
      const val = evaluateExpression(trimmed, angleMode, lastAnswer);
      const formatted = formatCalculatorNumber(val);
      setLastAnswer(val);
      const entry: CalcHistoryEntry = {
        id: `calc-${Date.now()}`,
        expression: trimmed,
        result: formatted,
        angleMode,
        timestamp: new Date().toISOString(),
      };
      setExpression(formatted);
      setLivePreview('');
      setErrorText(null);
      setHistory((prev) => [entry, ...prev].slice(0, 60));
      await putRecord('calc_history', entry);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Invalid expression');
    }
  }, [expression, angleMode, lastAnswer]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (/^[0-9.()+\-*/^%]$/.test(e.key)) {
        e.preventDefault();
        appendToken(e.key === '*' ? '×' : e.key === '/' ? '÷' : e.key);
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendToken, handleBackspace, handleClear, handleEquals]);

  const handleClearHistory = async () => {
    await clearStore('calc_history');
    setHistory([]);
    showToast('Calculator history cleared');
  };

  const sciButtons: Array<{ label: string; insert: string }> = [
    { label: 'sin', insert: 'sin(' },
    { label: 'cos', insert: 'cos(' },
    { label: 'tan', insert: 'tan(' },
    { label: 'ln', insert: 'ln(' },
    { label: 'log', insert: 'log(' },
    { label: 'asin', insert: 'asin(' },
    { label: 'acos', insert: 'acos(' },
    { label: 'atan', insert: 'atan(' },
    { label: '√', insert: 'sqrt(' },
    { label: 'xʸ', insert: '^' },
    { label: 'x²', insert: '^2' },
    { label: 'n!', insert: '!' },
    { label: 'π', insert: 'π' },
    { label: 'e', insert: 'e' },
    { label: 'Ans', insert: 'Ans' },
  ];

  const isDark = prefs.darkMode;

  return (
    <div
      className={`h-full flex flex-col select-none ${
        isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Top Toolbar */}
      <div
        className={`flex items-center justify-between px-3 py-2 border-b ${
          isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAngleMode((m) => (m === 'DEG' ? 'RAD' : 'DEG'))}
            className="px-2.5 py-1 rounded-lg bg-sky-600/15 text-sky-500 text-xs font-semibold cursor-pointer"
          >
            {angleMode}
          </button>
          <button
            type="button"
            onClick={() => setScientificOpen((o) => !o)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
              scientificOpen
                ? 'bg-sky-600 text-white'
                : isDark
                ? 'bg-slate-800 text-slate-300'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Sci
            {scientificOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setHistoryOpen((o) => !o)}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
            historyOpen
              ? 'bg-indigo-600 text-white'
              : isDark
              ? 'bg-slate-800 text-slate-300'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          History ({history.length})
        </button>
      </div>

      {/* Display Area */}
      <div
        className={`px-4 py-3 flex flex-col justify-end min-h-[116px] border-b ${
          isDark ? 'bg-slate-900/40 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="text-right text-2xl font-mono font-semibold tracking-tight break-all max-h-16 overflow-y-auto tabular-nums">
          {expression || '0'}
        </div>
        <div className="text-right text-sm font-mono mt-1 min-h-[20px] tabular-nums">
          {errorText ? (
            <span className="text-rose-500 text-xs font-sans">{errorText}</span>
          ) : livePreview ? (
            <span className="text-slate-400">= {livePreview}</span>
          ) : (
            <span className="text-slate-500 text-[11px] font-sans">
              Last Ans: {formatCalculatorNumber(lastAnswer)}
            </span>
          )}
        </div>
      </div>

      {/* History Drawer or Keypad */}
      {historyOpen ? (
        <div className="flex-1 flex flex-col overflow-hidden p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400">Saved Calculations</span>
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="text-xs text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto android-scroll space-y-2">
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 text-center mt-10">No calculations recorded yet.</p>
            ) : (
              history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setExpression(item.expression);
                    setHistoryOpen(false);
                  }}
                  className={`w-full text-right p-2.5 rounded-xl border transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-slate-900 border-slate-800 hover:bg-slate-800'
                      : 'bg-white border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs text-slate-400 font-mono truncate">
                    [{item.angleMode}] {item.expression}
                  </div>
                  <div className="text-base font-mono font-bold text-sky-500 tabular-nums">
                    = {item.result}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col p-2.5 gap-2 overflow-y-auto android-scroll">
          {/* Scientific Pad */}
          {scientificOpen && (
            <div className="grid grid-cols-5 gap-1.5 shrink-0">
              {sciButtons.map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => appendToken(btn.insert)}
                  className={`py-2 rounded-xl text-xs font-medium active:scale-95 transition-transform cursor-pointer ${
                    isDark
                      ? 'bg-slate-800/90 hover:bg-slate-700 text-sky-300'
                      : 'bg-slate-200/80 hover:bg-slate-300 text-sky-700'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          )}

          {/* Main Standard Pad */}
          <div className="flex-1 grid grid-cols-4 gap-2 min-h-[230px]">
            <button
              type="button"
              onClick={handleClear}
              className="rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 font-semibold text-sm flex items-center justify-center active:scale-95 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 mr-1" /> AC
            </button>
            <button
              type="button"
              onClick={() => appendToken('(')}
              className={`rounded-2xl font-semibold text-base active:scale-95 cursor-pointer ${
                isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-200 hover:bg-slate-300'
              }`}
            >
              (
            </button>
            <button
              type="button"
              onClick={() => appendToken(')')}
              className={`rounded-2xl font-semibold text-base active:scale-95 cursor-pointer ${
                isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-200 hover:bg-slate-300'
              }`}
            >
              )
            </button>
            <button
              type="button"
              onClick={() => appendToken('÷')}
              className="rounded-2xl bg-sky-600/20 hover:bg-sky-600/30 text-sky-500 font-bold text-lg active:scale-95 cursor-pointer"
            >
              ÷
            </button>

            {['7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendToken(d)}
                className={`rounded-2xl font-semibold text-lg tabular-nums active:scale-95 cursor-pointer ${
                  isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendToken('×')}
              className="rounded-2xl bg-sky-600/20 hover:bg-sky-600/30 text-sky-500 font-bold text-lg active:scale-95 cursor-pointer"
            >
              ×
            </button>

            {['4', '5', '6'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendToken(d)}
                className={`rounded-2xl font-semibold text-lg tabular-nums active:scale-95 cursor-pointer ${
                  isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendToken('-')}
              className="rounded-2xl bg-sky-600/20 hover:bg-sky-600/30 text-sky-500 font-bold text-lg active:scale-95 cursor-pointer"
            >
              −
            </button>

            {['1', '2', '3'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendToken(d)}
                className={`rounded-2xl font-semibold text-lg tabular-nums active:scale-95 cursor-pointer ${
                  isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendToken('+')}
              className="rounded-2xl bg-sky-600/20 hover:bg-sky-600/30 text-sky-500 font-bold text-lg active:scale-95 cursor-pointer"
            >
              +
            </button>

            <button
              type="button"
              onClick={() => appendToken('%')}
              className={`rounded-2xl font-semibold text-base active:scale-95 cursor-pointer ${
                isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200 hover:bg-slate-100'
              }`}
            >
              %
            </button>
            <button
              type="button"
              onClick={() => appendToken('0')}
              className={`rounded-2xl font-semibold text-lg tabular-nums active:scale-95 cursor-pointer ${
                isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200 hover:bg-slate-100'
              }`}
            >
              0
            </button>
            <button
              type="button"
              onClick={() => appendToken('.')}
              className={`rounded-2xl font-semibold text-lg active:scale-95 cursor-pointer ${
                isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200 hover:bg-slate-100'
              }`}
            >
              .
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="Backspace"
                className={`rounded-2xl flex items-center justify-center active:scale-95 cursor-pointer ${
                  isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-200' : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                }`}
              >
                <Delete className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleEquals}
                className="rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-lg active:scale-95 cursor-pointer"
              >
                =
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
