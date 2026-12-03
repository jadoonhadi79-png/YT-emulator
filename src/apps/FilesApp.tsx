import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { VirtualFileItem } from '../types/android';
import { deleteRecord, getAllRecords, putRecord } from '../core/indexedDb';
import { ConfirmActionModal } from '../components/ConfirmActionModal';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FilesApp: React.FC = () => {
  const { prefs, showToast } = useDevice();
  const [items, setItems] = useState<VirtualFileItem[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewItem, setPreviewItem] = useState<VirtualFileItem | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingItem, setRenamingItem] = useState<VirtualFileItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDelete, setPendingDelete] = useState<VirtualFileItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFiles = async () => {
    const rows = await getAllRecords<VirtualFileItem>('files');
    setItems(rows);
  };

  useEffect(() => {
    loadFiles().catch(() => {});
  }, []);

  const getBreadcrumbs = (): VirtualFileItem[] => {
    const trail: VirtualFileItem[] = [];
    let cursor = currentFolderId;
    while (cursor) {
      const folder = items.find((i) => i.id === cursor);
      if (!folder) break;
      trail.unshift(folder);
      cursor = folder.parentId;
    }
    return trail;
  };

  const visibleItems = items
    .filter((item) => {
      if (searchQuery.trim()) {
        return item.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }
      return item.parentId === currentFolderId;
    })
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    const folder: VirtualFileItem = {
      id: `folder-${Date.now()}`,
      name,
      parentId: currentFolderId,
      type: 'folder',
      size: 0,
      updatedAt: new Date().toISOString(),
    };
    await putRecord('files', folder);
    setItems((prev) => [...prev, folder]);
    setNewFolderName('');
    setNewFolderOpen(false);
    showToast(`Created folder "${name}"`);
  };

  const handleUploadFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      const isText = file.type.startsWith('text/') || /\.(txt|md|json|csv|log)$/i.test(file.name);
      reader.onload = async () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const record: VirtualFileItem = {
          id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          parentId: currentFolderId,
          type: 'file',
          mimeType: file.type || (isText ? 'text/plain' : 'application/octet-stream'),
          size: file.size,
          textContent: isText ? result : undefined,
          contentDataUrl: isText ? undefined : result,
          updatedAt: new Date().toISOString(),
        };
        await putRecord('files', record);
        setItems((prev) => [...prev, record]);
        showToast(`Uploaded ${file.name}`);
      };
      if (isText) {
        reader.readAsText(file);
      } else {
        reader.readAsDataURL(file);
      }
    });
    e.target.value = '';
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingItem || !renameValue.trim()) return;
    const updated: VirtualFileItem = {
      ...renamingItem,
      name: renameValue.trim(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('files', updated);
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setRenamingItem(null);
    showToast('Renamed item');
  };

  const handleDeleteConfirmed = async () => {
    if (!pendingDelete) return;
    const toDeleteIds = new Set<string>();
    const collect = (id: string) => {
      toDeleteIds.add(id);
      items.filter((i) => i.parentId === id).forEach((child) => collect(child.id));
    };
    collect(pendingDelete.id);

    for (const id of toDeleteIds) {
      await deleteRecord('files', id);
    }
    setItems((prev) => prev.filter((i) => !toDeleteIds.has(i.id)));
    if (previewItem && toDeleteIds.has(previewItem.id)) setPreviewItem(null);
    setPendingDelete(null);
    showToast('Deleted from virtual storage');
  };

  const handleDownload = (item: VirtualFileItem) => {
    if (item.type !== 'file') return;
    const href =
      item.contentDataUrl ||
      `data:${item.mimeType || 'text/plain'};charset=utf-8,${encodeURIComponent(item.textContent || '')}`;
    const a = document.createElement('a');
    a.href = href;
    a.download = item.name;
    a.click();
  };

  const isDark = prefs.darkMode;
  const breadcrumbs = getBreadcrumbs();

  return (
    <div className={`h-full flex flex-col relative ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      <ConfirmActionModal
        open={Boolean(pendingDelete)}
        title={`Delete ${pendingDelete?.type === 'folder' ? 'Folder' : 'File'}?`}
        description={`"${pendingDelete?.name}" will be permanently removed from local IndexedDB storage.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setPendingDelete(null)}
      />

      {/* Toolbar */}
      <div className={`p-3 border-b space-y-2.5 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-display font-bold">Files (IndexedDB)</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNewFolderOpen((o) => !o)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer ${
                isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5 text-teal-500" />
              Folder
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload
            </button>
            <input ref={fileInputRef} type="file" multiple onChange={handleUploadFiles} className="hidden" />
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files & folders..."
            className={`w-full pl-8 pr-3 py-1.5 rounded-xl text-xs focus:outline-none ${
              isDark ? 'bg-slate-800 text-white placeholder:text-slate-400' : 'bg-slate-100 text-slate-900'
            }`}
          />
        </div>

        {/* Breadcrumbs */}
        {!searchQuery.trim() && (
          <div className="flex items-center gap-1 text-[11px] overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setCurrentFolderId(null)}
              className={`font-medium hover:underline cursor-pointer ${
                currentFolderId === null ? 'text-teal-500' : 'text-slate-400'
              }`}
            >
              Internal Storage
            </button>
            {breadcrumbs.map((b) => (
              <React.Fragment key={b.id}>
                <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                <button
                  type="button"
                  onClick={() => setCurrentFolderId(b.id)}
                  className={`font-medium hover:underline truncate max-w-[110px] cursor-pointer ${
                    currentFolderId === b.id ? 'text-teal-500' : 'text-slate-400'
                  }`}
                >
                  {b.name}
                </button>
              </React.Fragment>
            ))}
          </div>
        )}

        {newFolderOpen && (
          <form onSubmit={handleCreateFolder} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="New folder name..."
              className={`flex-1 px-3 py-1.5 rounded-xl text-xs border focus:outline-none ${
                isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300'
              }`}
            />
            <button type="submit" className="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer">
              Create
            </button>
          </form>
        )}
      </div>

      {/* Item List */}
      <div className="flex-1 overflow-y-auto android-scroll p-3 space-y-2">
        {visibleItems.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-12">This folder is empty.</p>
        ) : (
          visibleItems.map((item) => (
            <div
              key={item.id}
              className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (item.type === 'folder') {
                    setSearchQuery('');
                    setCurrentFolderId(item.id);
                  } else {
                    setPreviewItem(item);
                  }
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                {item.type === 'folder' ? (
                  <Folder className="w-5 h-5 text-amber-400 shrink-0" />
                ) : item.mimeType?.startsWith('image/') ? (
                  <ImageIcon className="w-5 h-5 text-sky-400 shrink-0" />
                ) : (
                  <FileText className="w-5 h-5 text-teal-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{item.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {item.type === 'folder' ? 'Folder' : formatBytes(item.size)} ·{' '}
                    {new Date(item.updatedAt).toLocaleDateString(prefs.region.locale)}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {item.type === 'file' && (
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRenamingItem(item);
                    setRenameValue(item.name);
                  }}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  title="Rename"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(item)}
                  className="p-1.5 rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Rename Modal */}
      {renamingItem && (
        <div className="absolute inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameSubmit}
            className="w-full max-w-xs rounded-2xl bg-slate-900 border border-slate-700 p-4 space-y-3 text-white"
          >
            <div className="text-sm font-semibold">Rename {renamingItem.type}</div>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-xl bg-teal-600 text-xs font-semibold cursor-pointer">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* File Preview Modal */}
      {previewItem && (
        <div className="absolute inset-0 z-40 bg-black/85 flex flex-col p-3 text-white">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <span className="text-xs font-semibold truncate">{previewItem.name}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownload(previewItem)}
                className="px-2.5 py-1 rounded-lg bg-teal-600 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" /> Save
              </button>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1 rounded-lg bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto android-scroll pt-3">
            {previewItem.contentDataUrl && previewItem.mimeType?.startsWith('image/') ? (
              <img src={previewItem.contentDataUrl} alt={previewItem.name} className="max-w-full rounded-xl mx-auto" />
            ) : previewItem.textContent !== undefined ? (
              <pre className="text-xs font-mono whitespace-pre-wrap text-slate-200 bg-slate-900 p-3 rounded-xl border border-slate-800">
                {previewItem.textContent}
              </pre>
            ) : (
              <div className="text-center py-12 text-xs text-slate-400 space-y-2">
                <p>Binary file ({previewItem.mimeType || 'unknown type'}) · {formatBytes(previewItem.size)}</p>
                <button
                  type="button"
                  onClick={() => handleDownload(previewItem)}
                  className="px-3.5 py-2 rounded-xl bg-teal-600 text-white font-semibold cursor-pointer"
                >
                  Download to inspect
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
