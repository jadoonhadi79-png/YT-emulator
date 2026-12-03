import React from 'react';
import {
  Activity,
  Calculator,
  Camera,
  Clock,
  FolderOpen,
  Languages,
  MapPin,
  MessageSquare,
  Phone,
  Settings,
  ShoppingBag,
  StickyNote,
  UserCheck,
  Users,
  CalendarDays,
  Image as ImageIcon,
  HardDrive,
  Mail,
  Play,
  Compass,
  Search,
} from 'lucide-react';
import { AppId } from '../types/android';

interface AppIconProps {
  appId: AppId;
  size?: 'sm' | 'md' | 'lg';
}

export const AppIcon: React.FC<AppIconProps> = ({ appId, size = 'md' }) => {
  const boxClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
      ? 'w-14 h-14 rounded-2xl'
      : 'w-12 h-12 rounded-[15px]';
  const iconClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-6 h-6';

  switch (appId) {
    case 'search':
      return (
        <div className={`${boxClass} bg-white flex items-center justify-center shadow-sm border border-slate-200/80`}>
          <svg viewBox="0 0 24 24" className={iconClass}>
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
        </div>
      );
    case 'chrome':
      return (
        <div className={`${boxClass} bg-white flex items-center justify-center shadow-sm border border-slate-200/80`}>
          <div className="relative flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-tr from-emerald-500 via-amber-400 to-rose-500">
            <div className="w-3.5 h-3.5 rounded-full bg-sky-500 ring-2 ring-white" />
          </div>
        </div>
      );
    case 'gmail':
      return (
        <div className={`${boxClass} bg-white flex items-center justify-center shadow-sm border border-slate-200/80`}>
          <Mail className={`${iconClass} text-rose-500`} strokeWidth={2.2} />
        </div>
      );
    case 'youtube':
      return (
        <div className={`${boxClass} bg-red-600 flex items-center justify-center shadow-sm`}>
          <Play className={`${iconClass} text-white fill-white ml-0.5`} />
        </div>
      );
    case 'maps':
      return (
        <div className={`${boxClass} bg-emerald-50 flex items-center justify-center shadow-sm border border-emerald-200/80`}>
          <MapPin className={`${iconClass} text-emerald-600`} strokeWidth={2.2} />
        </div>
      );
    case 'drive':
      return (
        <div className={`${boxClass} bg-white flex items-center justify-center shadow-sm border border-slate-200/80`}>
          <HardDrive className={`${iconClass} text-sky-600`} strokeWidth={2.1} />
        </div>
      );
    case 'calendar':
      return (
        <div className={`${boxClass} bg-blue-600 flex items-center justify-center shadow-sm`}>
          <CalendarDays className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'photos':
      return (
        <div className={`${boxClass} bg-white flex items-center justify-center shadow-sm border border-slate-200/80`}>
          <ImageIcon className={`${iconClass} text-amber-500`} strokeWidth={2.1} />
        </div>
      );
    case 'contacts':
      return (
        <div className={`${boxClass} bg-sky-600 flex items-center justify-center shadow-sm`}>
          <Users className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'keep':
      return (
        <div className={`${boxClass} bg-amber-400 flex items-center justify-center shadow-sm`}>
          <StickyNote className={`${iconClass} text-amber-950`} strokeWidth={2.1} />
        </div>
      );
    case 'translate':
      return (
        <div className={`${boxClass} bg-indigo-600 flex items-center justify-center shadow-sm`}>
          <Languages className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'google_account':
      return (
        <div className={`${boxClass} bg-slate-800 flex items-center justify-center shadow-sm border border-slate-700`}>
          <UserCheck className={`${iconClass} text-sky-400`} strokeWidth={2} />
        </div>
      );
    case 'calculator':
      return (
        <div className={`${boxClass} bg-cyan-600 flex items-center justify-center shadow-sm`}>
          <Calculator className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'phone':
      return (
        <div className={`${boxClass} bg-emerald-600 flex items-center justify-center shadow-sm`}>
          <Phone className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'messages':
      return (
        <div className={`${boxClass} bg-blue-600 flex items-center justify-center shadow-sm`}>
          <MessageSquare className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'camera':
      return (
        <div className={`${boxClass} bg-slate-700 flex items-center justify-center shadow-sm`}>
          <Camera className={`${iconClass} text-slate-100`} strokeWidth={2} />
        </div>
      );
    case 'files':
      return (
        <div className={`${boxClass} bg-teal-600 flex items-center justify-center shadow-sm`}>
          <FolderOpen className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'clock':
      return (
        <div className={`${boxClass} bg-indigo-700 flex items-center justify-center shadow-sm`}>
          <Clock className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'settings':
      return (
        <div className={`${boxClass} bg-slate-600 flex items-center justify-center shadow-sm`}>
          <Settings className={`${iconClass} text-white`} strokeWidth={2} />
        </div>
      );
    case 'play_store':
      return (
        <div className={`${boxClass} bg-white flex items-center justify-center shadow-sm border border-slate-200/80`}>
          <ShoppingBag className={`${iconClass} text-emerald-600`} strokeWidth={2.2} />
        </div>
      );
    case 'diagnostics':
      return (
        <div className={`${boxClass} bg-rose-600 flex items-center justify-center shadow-sm`}>
          <Activity className={`${iconClass} text-white`} strokeWidth={2.2} />
        </div>
      );
    default:
      return (
        <div className={`${boxClass} bg-slate-700 flex items-center justify-center`}>
          <Compass className={`${iconClass} text-white`} />
        </div>
      );
  }
};
