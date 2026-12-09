import { useEffect, useState } from 'react';
import type { ShelfItem } from './types';

interface FileShelfPanelProps {
  items: ShelfItem[];
  onItemsChange: (items: ShelfItem[]) => void;
  onShowToast?: (title: string, subtitle?: string) => void;
}

function formatFileSize(bytes: number, isDir: boolean): string {
  if (isDir) return 'Folder';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

export async function processDroppedDataTransfer(
  dt: DataTransfer | null
): Promise<{ items: ShelfItem[]; addedCount: number } | null> {
  if (!dt) return null;
  const localPaths: string[] = [];
  const virtualFiles: File[] = [];

  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i++) {
      const f = dt.files.item(i);
      if (!f) continue;
      const p = window.islandAPI?.getPathForDroppedFile?.(f) || '';
      if (p) localPaths.push(p);
      else virtualFiles.push(f);
    }
  }

  let latestItems: ShelfItem[] | null = null;
  let addedCount = 0;

  if (localPaths.length > 0) {
    const next = await window.islandAPI?.addShelfFiles?.(localPaths);
    if (next) {
      latestItems = next;
      addedCount += localPaths.length;
    }
  }

  for (const vf of virtualFiles) {
    const dataUrl = await readFileAsDataUrl(vf);
    if (dataUrl) {
      const next = await window.islandAPI?.saveDroppedBrowserImage?.({
        dataUrl,
        name: vf.name,
      });
      if (next) {
        latestItems = next;
        addedCount += 1;
      }
    }
  }

  if (addedCount === 0) {
    const html = dt.getData('text/html') || '';
    const uriList = dt.getData('text/uri-list') || '';
    const plain = dt.getData('text/plain') || '';
    const imgSrcMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    const firstUri = uriList
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    const candidateUrl = imgSrcMatch?.[1] || firstUri || (/^https?:\/\/|^data:image\//i.test(plain.trim()) ? plain.trim() : '');
    if (candidateUrl && (/^https?:\/\//i.test(candidateUrl) || /^data:image\//i.test(candidateUrl))) {
      const next = await window.islandAPI?.saveDroppedBrowserImage?.({ url: candidateUrl });
      if (next) {
        latestItems = next;
        addedCount += 1;
      }
    }
  }

  return latestItems ? { items: latestItems, addedCount } : null;
}

export default function FileShelfPanel({
  items,
  onItemsChange,
  onShowToast,
}: FileShelfPanelProps) {
  const [icons, setIcons] = useState<Record<string, string | null>>({});
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    const missing = items
      .filter((item) => !item.thumbDataUrl && !(item.path in icons))
      .map((item) => item.path);
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(
      missing.map(async (p) => {
        const iconUrl = await window.islandAPI?.getAppIcon?.(p);
        return [p, iconUrl ?? null] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      setIcons((prev) => {
        const next = { ...prev };
        for (const [k, v] of pairs) next[k] = v;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [items, icons]);

  const handleDropTransfer = async (dt: DataTransfer | null) => {
    const res = await processDroppedDataTransfer(dt);
    if (res) {
      onItemsChange(res.items);
      onShowToast?.('Added to Shelf', `${res.addedCount} item${res.addedCount > 1 ? 's' : ''}`);
    }
  };

  return (
    <div
      className={`shelf-panel ${isDragOver ? 'is-drag-over' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).some((t) => t === 'Files' || t === 'text/uri-list' || t === 'text/html')) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'copy';
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        e.stopPropagation();
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
        void handleDropTransfer(e.dataTransfer ?? null);
      }}
    >
      <div className="shelf-header">
        <div className="shelf-title-wrap">
          <span className="shelf-title">File Shelf</span>
          <span className="shelf-count">{items.length}</span>
        </div>
        <div className="shelf-header-actions">
          <button
            type="button"
            className="shelf-add-btn"
            onClick={async () => {
              const next = await window.islandAPI?.pickShelfFiles?.();
              if (next) onItemsChange(next);
            }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>Add</span>
          </button>
          <button
            type="button"
            className="clipboard-clear-btn"
            disabled={items.length === 0}
            title="Clear File Shelf"
            aria-label="Clear File Shelf"
            onClick={async () => {
              const next = await window.islandAPI?.clearShelfFiles?.();
              if (next) onItemsChange(next);
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18" />
              <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
            </svg>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <button
          type="button"
          className="shelf-empty-drop"
          onClick={async () => {
            const next = await window.islandAPI?.pickShelfFiles?.();
            if (next) onItemsChange(next);
          }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span className="shelf-empty-title">Drop files or folders here</span>
          <span className="shelf-empty-sub">
            You can also drop files onto the closed Island pill at the top, then drag them out anywhere
          </span>
        </button>
      ) : (
        <div className="shelf-list">
          {items.map((item) => {
            const iconUrl = item.thumbDataUrl || icons[item.path];
            return (
              <div
                key={item.id}
                draggable
                className="shelf-item"
                title={`${item.path}\nDrag out to any app · Double-click to open`}
                onDragStart={(e) => {
                  e.preventDefault();
                  window.islandAPI?.startDragShelfFiles?.([item.path]);
                }}
                onDoubleClick={() => {
                  void window.islandAPI?.openTarget?.(item.path);
                }}
              >
                <div className="shelf-item-main">
                  {item.thumbDataUrl ? (
                    <img
                      src={item.thumbDataUrl}
                      alt=""
                      className="clipboard-thumb"
                      draggable={false}
                    />
                  ) : iconUrl ? (
                    <span className="shelf-icon-slot">
                      <img src={iconUrl} alt="" className="command-app-img" draggable={false} />
                    </span>
                  ) : (
                    <span className="shelf-icon-slot">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                    </span>
                  )}
                  <div className="clipboard-meta">
                    <span className="clipboard-preview">{item.name}</span>
                    <span className="clipboard-time">
                      {formatFileSize(item.sizeBytes, item.isDir)}
                    </span>
                  </div>
                </div>

                <div className="clipboard-actions">
                  <button
                    type="button"
                    className="clip-action-btn"
                    title="Show in Explorer"
                    onClick={(e) => {
                      e.stopPropagation();
                      window.islandAPI?.revealInFolder?.(item.path);
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="clip-action-btn delete"
                    title="Remove from Shelf"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const next = await window.islandAPI?.removeShelfFile?.(item.path);
                      if (next) onItemsChange(next);
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="clipboard-footer">
        <span>Drag out to any app · Drop here to add</span>
        {items.length > 1 && (
          <button
            type="button"
            draggable
            className="shelf-drag-all-btn"
            onDragStart={(e) => {
              e.preventDefault();
              window.islandAPI?.startDragShelfFiles?.(items.map((i) => i.path));
            }}
            title="Drag all shelf files at once"
          >
            Drag All ({items.length})
          </button>
        )}
      </div>
    </div>
  );
}
