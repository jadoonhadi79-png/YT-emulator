import React, { useState, useEffect, useCallback } from 'react';
import { Upload, Trash2, X, Image as ImageIcon, Camera } from 'lucide-react';
import { PhotoItem } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';
import { useDevice } from '../core/DeviceContext';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

export const PhotosApp: React.FC = () => {
  const { launchApp, showToast } = useDevice();
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'camera' | 'upload'>('all');
  const [fullscreen, setFullscreen] = useState<PhotoItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PhotoItem | null>(null);

  const loadPhotos = useCallback(async () => {
    const rows = await getAllRecords<PhotoItem>('photos');
    setPhotos(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, []);

  useEffect(() => {
    loadPhotos().catch(() => {});
  }, [loadPhotos]);

  const handleUpload = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const item: PhotoItem = {
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          dataUrl: String(reader.result),
          createdAt: new Date().toISOString(),
          source: 'upload',
        };
        await putRecord('photos', item);
        await loadPhotos();
        showToast(`Saved ${file.name} to Gallery`);
      };
      reader.readAsDataURL(file);
    });
  };

  const visible = photos.filter((p) => (filter === 'all' ? true : p.source === filter));

  return (
    <div className="relative flex flex-col h-full bg-slate-950 text-slate-100">
      <div className="p-3 border-b border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Photos & Gallery ({photos.length})</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => launchApp('camera')}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              title="Open Camera"
            >
              <Camera className="w-4 h-4" />
            </button>
            <label className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleUpload(e.target.files)}
              />
            </label>
          </div>
        </div>

        <div className="flex gap-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'camera', label: 'Camera' },
              { id: 'upload', label: 'Uploaded' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                filter === f.id ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto android-scroll p-3">
        {visible.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 space-y-2">
            <ImageIcon className="w-10 h-10 opacity-50" />
            <p className="text-xs">No images yet. Upload photos or take a picture with Camera.</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {visible.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setFullscreen(p)}
                className="aspect-square rounded-xl overflow-hidden bg-slate-900 border border-slate-800 cursor-pointer"
              >
                <img
                  src={p.dataUrl}
                  alt={p.name}
                  className="w-full h-full object-cover hover:scale-105 transition-transform"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {fullscreen && (
        <div className="absolute inset-0 z-40 bg-black flex flex-col">
          <div className="p-3 flex items-center justify-between bg-black/80">
            <span className="text-xs font-medium truncate">{fullscreen.name}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(fullscreen)}
                className="p-1.5 rounded-lg bg-rose-600/20 text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center p-2 overflow-hidden">
            <img src={fullscreen.dataUrl} alt={fullscreen.name} className="max-w-full max-h-full object-contain" />
          </div>
          <div className="p-2.5 text-center text-[11px] text-slate-400 bg-black/80">
            {fullscreen.source === 'camera' ? 'Captured by Camera' : 'Uploaded'} ·{' '}
            {new Date(fullscreen.createdAt).toLocaleString()}
          </div>
        </div>
      )}

      {confirmDelete && (
        <ConfirmActionModal
          open={true}
          title="Delete Photo?"
          description={`Permanently delete "${confirmDelete.name}" from device storage?`}
          destructive={true}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={async () => {
            await deleteRecord('photos', confirmDelete.id);
            setConfirmDelete(null);
            setFullscreen(null);
            loadPhotos();
            showToast('Photo deleted');
          }}
        />
      )}
    </div>
  );
};
