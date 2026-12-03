import React from 'react';
import { ChevronLeft, Circle, Square } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';

export const NavigationBar: React.FC = () => {
  const { goBack, goHome, setRecentsOpen, recentsOpen, activeApp, prefs } = useDevice();

  const isHome = activeApp === null && !recentsOpen;

  return (
    <nav
      aria-label="Android System Navigation"
      className={`w-full h-11 px-8 flex items-center justify-around shrink-0 z-30 select-none ${
        isHome
          ? 'bg-black/60 backdrop-blur-md text-white/90'
          : prefs.darkMode
          ? 'bg-slate-950 border-t border-slate-800/80 text-slate-300'
          : 'bg-white border-t border-slate-200 text-slate-700'
      }`}
    >
      <button
        type="button"
        onClick={goBack}
        title="Back (Alt + Left)"
        className="w-12 h-9 rounded-full flex items-center justify-center hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={goHome}
        title="Home (Alt + H)"
        className="w-14 h-9 rounded-full flex items-center justify-center hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
      >
        <Circle className="w-4 h-4 fill-current opacity-85" />
      </button>

      <button
        type="button"
        onClick={() => setRecentsOpen(!recentsOpen)}
        title="Recent Apps (Alt + R)"
        className="w-12 h-9 rounded-full flex items-center justify-center hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
      >
        <Square className="w-4 h-4" />
      </button>
    </nav>
  );
};
