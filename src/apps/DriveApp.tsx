import React, { useState, useEffect, useCallback } from 'react';
import {
  HardDrive,
  Search,
  Upload,
  Download,
  Trash2,
  Folder,
  File,
  RefreshCw,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { googleApiFetch } from '../core/authManager';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export const DriveApp: React.FC = () => {
  const { googleUser, googleToken, connectGoogle, authLoading, showToast } = useDevice();
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    destructive?: boolean;
    action: () => Promise<void>;
  } | null>(null);

  const loadFiles = useCallback(async () => {
    if (!googleToken) return;
    setLoading(true);
    setError(null);
    try {
      const q = search.trim()
        ? `trashed=false and name contains '${search.trim().replace(/'/g, "\\'")}'`
        : 'trashed=false';
      const url = `https://www.googleapis.com/drive/v3/files?pageSize=25&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&q=${encodeURIComponent(
        q
      )}`;
      const res = await googleApiFetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Drive API error ${res.status}`);
      setFiles(data.files || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Drive files');
    } finally {
      setLoading(false);
    }
  }, [googleToken, search]);

  useEffect(() => {
    if (googleToken) loadFiles();
  }, [googleToken, loadFiles]);

  const uploadFileToDrive = async (file: File) => {
    const metadata = { name: file.name, mimeType: file.type || 'application/octet-stream' };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', file);

    const res = await googleApiFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
      { method: 'POST', body: form }
    );
    const d = await res.json();
    if (!res.ok) throw new Error(d.error?.message || 'Drive upload failed');
    showToast(`Uploaded ${d.name} to Google Drive`);
    loadFiles();
  };

  const downloadDriveFile = async (f: DriveFile) => {
    try {
      const isGoogleDoc = f.mimeType.startsWith('application/vnd.google-apps.');
      const url = isGoogleDoc
        ? `https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=application/pdf`
        : `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`;
      const res = await googleApiFetch(url);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = isGoogleDoc ? `${f.name}.pdf` : f.name;
      a.click();
      URL.revokeObjectURL(objUrl);
      showToast(`Downloaded ${f.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const deleteDriveFile = async (f: DriveFile) => {
    const res = await googleApiFetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error?.message || 'Delete failed (only app-created files can be deleted with drive.file scope)');
    }
    showToast(`Deleted ${f.name}`);
    loadFiles();
  };

  const [localFiles, setLocalFiles] = useState<Array<{ id: string; name: string; size: number; mimeType?: string; updatedAt: string; textContent?: string; contentDataUrl?: string }>>([]);

  useEffect(() => {
    if (!googleUser || !googleToken) {
      import('../core/indexedDb').then(({ getAllRecords }) =>
        getAllRecords<any>('files').then((rows) =>
          setLocalFiles(rows.filter((r) => r.type === 'file'))
        )
      ).catch(() => {});
    }
  }, [googleUser, googleToken]);

  if (!googleUser || !googleToken) {
    const filteredLocal = localFiles.filter((f) =>
      !search.trim() || f.name.toLowerCase().includes(search.trim().toLowerCase())
    );
    return (
      <div className="h-full flex flex-col bg-slate-950 text-slate-100">
        <div className="p-3 border-b border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              Drive · Local Vault (No API)
            </h3>
            <label className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
              <Upload className="w-3 h-3" />
              Upload
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = async () => {
                    const { putRecord } = await import('../core/indexedDb');
                    const rec = {
                      id: `drive-local-${Date.now()}`,
                      name: file.name,
                      parentId: null,
                      type: 'file' as const,
                      mimeType: file.type || 'application/octet-stream',
                      size: file.size,
                      contentDataUrl: typeof reader.result === 'string' ? reader.result : undefined,
                      updatedAt: new Date().toISOString(),
                    };
                    await putRecord('files', rec);
                    setLocalFiles((prev) => [rec, ...prev]);
                    showToast(`Saved ${file.name} to Local Drive Vault`);
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          </div>
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search local Drive vault..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              Using local IndexedDB vault. Connect Google to sync cloud Drive.
            </span>
            <GoogleSignInButton onClick={() => connectGoogle(true).catch(() => {})} loading={authLoading} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2">
          {filteredLocal.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-10">No files in Local Drive Vault yet.</p>
          ) : (
            filteredLocal.map((f) => (
              <div key={f.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <File className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{f.name}</div>
                    <div className="text-[10px] text-slate-500">{(f.size / 1024).toFixed(1)} KB · Local Vault</div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const href =
                        f.contentDataUrl ||
                        `data:${f.mimeType || 'text/plain'};charset=utf-8,${encodeURIComponent(f.textContent || '')}`;
                      const a = document.createElement('a');
                      a.href = href;
                      a.download = f.name;
                      a.click();
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-sky-400 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const { deleteRecord } = await import('../core/indexedDb');
                      await deleteRecord('files', f.id);
                      setLocalFiles((prev) => prev.filter((x) => x.id !== f.id));
                      showToast(`Removed ${f.name}`);
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full bg-slate-950 text-slate-100">
      <div className="p-3 border-b border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-emerald-400" />
            Google Drive
          </h3>
          <div className="flex items-center gap-1.5">
            <label className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setConfirmState({
                    title: 'Upload to Google Drive?',
                    description: `Upload "${file.name}" (${(file.size / 1024).toFixed(1)} KB) to ${googleUser.email}?`,
                    action: () => uploadFileToDrive(file),
                  });
                }}
              />
            </label>
            <button
              type="button"
              onClick={loadFiles}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadFiles();
          }}
          className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5"
        >
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search in Drive..."
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
        </form>
      </div>

      <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {loading && files.length === 0 ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          </div>
        ) : files.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-10">No files found.</p>
        ) : (
          files.map((f) => {
            const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
            return (
              <div
                key={f.id}
                className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isFolder ? (
                    <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <File className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{f.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {f.size ? `${(Number(f.size) / 1024).toFixed(1)} KB` : isFolder ? 'Folder' : 'Google Doc'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isFolder && (
                    <button
                      type="button"
                      onClick={() => downloadDriveFile(f)}
                      className="p-1.5 rounded-lg hover:bg-slate-800 text-sky-400 cursor-pointer"
                      title="Download"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: 'Delete Google Drive File?',
                        description: `Permanently delete "${f.name}" from Google Drive?`,
                        destructive: true,
                        action: () => deleteDriveFile(f),
                      })
                    }
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-rose-400 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {confirmState && (
        <ConfirmActionModal
          open={true}
          title={confirmState.title}
          description={confirmState.description}
          destructive={confirmState.destructive}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            const fn = confirmState.action;
            setConfirmState(null);
            fn().catch((e) => showToast(e instanceof Error ? e.message : 'Drive action failed'));
          }}
        />
      )}
    </div>
  );
};
