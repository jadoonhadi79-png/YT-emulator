import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, RefreshCw, Image as ImageIcon, Grid, AlertCircle, SwitchCamera } from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { PhotoItem } from '../types/android';
import { getAllRecords, putRecord } from '../core/indexedDb';
import { logger } from '../core/logger';

export const CameraApp: React.FC = () => {
  const { prefs, launchApp, showToast } = useDevice();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [gridEnabled, setGridEnabled] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastPhoto, setLastPhoto] = useState<PhotoItem | null>(null);
  const [flashEffect, setFlashEffect] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setLoading(true);
    setCameraError(null);

    if (prefs.appPermissions.camera && prefs.appPermissions.camera.camera === false) {
      setCameraError('Camera permission is disabled for this app in Settings → Apps & Permissions.');
      setLoading(false);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('WebRTC MediaDevices API is not available in this browser context.');
      setLoading(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Camera access was denied by browser permissions.'
          : err?.name === 'NotFoundError'
          ? 'No physical or virtual webcam device detected.'
          : err?.message || 'Unable to start camera stream.';
      setCameraError(msg);
      logger.log({
        level: 'warn',
        category: 'runtime',
        component: 'CameraApp',
        message: msg,
        cause: err?.name || 'MediaDevicesError',
        recovery: 'Allow camera permission in browser settings or connect a webcam.',
      });
    } finally {
      setLoading(false);
    }
  }, [facingMode, prefs.appPermissions.camera, stopStream]);

  useEffect(() => {
    startCamera();
    getAllRecords<PhotoItem>('photos')
      .then((rows) => {
        if (rows.length > 0) {
          const sorted = rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setLastPhoto(sorted[0]);
        }
      })
      .catch(() => {});
    return () => stopStream();
  }, [startCamera, stopStream]);

  const handleCapture = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

    const item: PhotoItem = {
      id: `photo-${Date.now()}`,
      name: `IMG_${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`,
      dataUrl,
      width,
      height,
      createdAt: new Date().toISOString(),
      source: 'camera',
    };

    await putRecord('photos', item);
    setLastPhoto(item);
    setFlashEffect(true);
    window.setTimeout(() => setFlashEffect(false), 180);
    showToast('Photo saved to Gallery');
  };

  return (
    <div className="h-full bg-black text-white flex flex-col relative select-none">
      {/* Top Camera Controls */}
      <div className="px-4 py-2.5 flex items-center justify-between bg-black/70 z-10">
        <button
          type="button"
          onClick={() => setGridEnabled((g) => !g)}
          className={`p-2 rounded-full cursor-pointer ${
            gridEnabled ? 'bg-amber-500/20 text-amber-400' : 'text-slate-400 hover:text-white'
          }`}
          title="Toggle rule-of-thirds grid"
        >
          <Grid className="w-4 h-4" />
        </button>

        <span className="text-xs font-medium text-slate-300">
          {facingMode === 'environment' ? 'Rear Camera' : 'Front Camera'}
        </span>

        <button
          type="button"
          onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
          className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
          title="Switch Camera"
        >
          <SwitchCamera className="w-4 h-4" />
        </button>
      </div>

      {/* Viewfinder */}
      <div className="relative flex-1 bg-slate-950 flex items-center justify-center overflow-hidden">
        {cameraError ? (
          <div className="p-6 text-center max-w-xs space-y-3">
            <AlertCircle className="w-10 h-10 text-amber-400 mx-auto" />
            <div className="text-sm font-semibold">Camera Unavailable</div>
            <p className="text-xs text-slate-400 leading-relaxed">{cameraError}</p>
            <button
              type="button"
              onClick={startCamera}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Camera
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
            {loading && (
              <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs text-slate-300">
                Initializing camera sensor...
              </div>
            )}
            {gridEnabled && !loading && (
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/15" />
                ))}
              </div>
            )}
            {flashEffect && <div className="absolute inset-0 bg-white/80 pointer-events-none" />}
          </>
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />

      {/* Bottom Shutter Bar */}
      <div className="px-6 py-4 bg-black flex items-center justify-between">
        <button
          type="button"
          onClick={() => launchApp('photos')}
          className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center cursor-pointer"
          title="Open Photos Gallery"
        >
          {lastPhoto ? (
            <img src={lastPhoto.dataUrl} alt={lastPhoto.name} className="w-full h-full object-cover" />
          ) : (
            <ImageIcon className="w-5 h-5 text-slate-400" />
          )}
        </button>

        <button
          type="button"
          disabled={Boolean(cameraError) || loading}
          onClick={handleCapture}
          aria-label="Capture photo"
          className="w-16 h-16 rounded-full border-4 border-white p-1 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-40 cursor-pointer"
        >
          <span className="w-full h-full rounded-full bg-white flex items-center justify-center">
            <Camera className="w-5 h-5 text-slate-900" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
          className="w-11 h-11 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-200 hover:bg-slate-800 cursor-pointer"
          title="Flip Camera"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
