import { useCallback, useEffect, useRef, useState } from 'react';

interface NotepadNote {
  id: string;
  title?: string;
  html: string;
  updatedAt: number;
}

const STORAGE_KEY = 'adyber-notepad-notes-v2';

function createBlankNote(): NotepadNote {
  return {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    html: '',
    updatedAt: Date.now(),
  };
}

function getNoteTitle(note: NotepadNote): string {
  const custom = note.title?.trim();
  if (custom) return custom;
  const tmp = document.createElement('div');
  tmp.innerHTML = note.html;
  const line = (tmp.textContent || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find(Boolean);
  return line ? line.slice(0, 24) : 'Untitled note';
}

function formatShortDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function NotepadPanel() {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const [notes, setNotes] = useState<NotepadNote[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as NotepadNote[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [createBlankNote()];
  });

  const [activeId, setActiveId] = useState<string>(() => notes[0]?.id ?? '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [isEmpty, setIsEmpty] = useState(true);
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    strike: false,
    ul: false,
    ol: false,
  });

  const activeNote = notes.find((n) => n.id === activeId) ?? notes[0];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage errors
    }
  }, [notes]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el || !activeNote) return;
    if (el.innerHTML !== activeNote.html) {
      el.innerHTML = activeNote.html;
    }
    setIsEmpty((el.textContent || '').trim().length === 0 && !activeNote.html.includes('<input'));
  }, [activeNote?.id]);

  const refreshFormatState = useCallback(() => {
    const el = editorRef.current;
    const sel = document.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        strike: document.queryCommandState('strikeThrough'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // Ignore queryCommandState errors
    }
  }, []);

  useEffect(() => {
    const onSel = () => refreshFormatState();
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [refreshFormatState]);

  const persist = () => {
    const el = editorRef.current;
    if (!el || !activeNote) return;
    el.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      const input = cb as HTMLInputElement;
      if (input.checked) input.setAttribute('checked', 'checked');
      else input.removeAttribute('checked');
    });
    const html = el.innerHTML;
    setIsEmpty((el.textContent || '').trim().length === 0 && !html.includes('<input'));
    setNotes((prev) =>
      prev.map((n) => (n.id === activeNote.id ? { ...n, html, updatedAt: Date.now() } : n))
    );
  };

  const runFormat = (cmd: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false);
    persist();
    refreshFormatState();
  };

  const insertChecklist = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(
      'insertHTML',
      false,
      '<div class="np-check-line"><input type="checkbox" /><span>&nbsp;</span></div>'
    );
    persist();
    refreshFormatState();
  };

  useEffect(() => {
    if (!editingId) return;
    window.requestAnimationFrame(() => {
      const input = renameInputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    });
  }, [editingId]);

  const startRename = (note: NotepadNote) => {
    const existing = note.title?.trim() ?? '';
    setEditingId(note.id);
    setDraftTitle(existing);
  };

  const commitRename = (id: string, focusEditor = false) => {
    const trimmed = draftTitle.trim();
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, title: trimmed } : n))
    );
    setEditingId(null);
    if (focusEditor) {
      window.requestAnimationFrame(() => editorRef.current?.focus());
    }
  };

  const handleNewNote = () => {
    const fresh = createBlankNote();
    setNotes((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setDraftTitle('');
    setEditingId(fresh.id);
  };

  const handleDeleteNote = (id: string) => {
    if (editingId === id) setEditingId(null);
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== id);
      if (next.length === 0) {
        const fresh = createBlankNote();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (activeId === id) setActiveId(next[0].id);
      return next;
    });
  };

  const handleCopy = async () => {
    const el = editorRef.current;
    if (!el) return;
    const text = (el.innerText || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlash(true);
      window.setTimeout(() => setCopiedFlash(false), 1400);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleClear = () => {
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = '';
    persist();
    el.focus();
  };

  return (
    <div className="notepad-v2-layout">
      <aside className="notepad-v2-sidebar">
        <div className="notepad-v2-side-head">
          <span>Notes</span>
          <button
            type="button"
            className="notepad-v2-add"
            onClick={handleNewNote}
            title="New note"
            aria-label="New note"
          >
            +
          </button>
        </div>
        <div className="notepad-v2-list">
          {notes.map((n) => {
            const isRenaming = editingId === n.id;
            return (
              <div
                key={n.id}
                className={`notepad-v2-item ${activeNote?.id === n.id ? 'active' : ''}`}
                onClick={() => setActiveId(n.id)}
              >
                <div className="notepad-v2-item-text">
                  {isRenaming ? (
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="notepad-v2-item-input"
                      value={draftTitle}
                      placeholder="Note name..."
                      maxLength={40}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onBlur={() => commitRename(n.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitRename(n.id, true);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingId(null);
                          window.requestAnimationFrame(() => editorRef.current?.focus());
                        }
                      }}
                    />
                  ) : (
                    <span className="notepad-v2-item-title">{getNoteTitle(n)}</span>
                  )}
                  <span className="notepad-v2-item-date">{formatShortDate(n.updatedAt)}</span>
                </div>
                {!isRenaming && (
                  <div className="notepad-v2-item-actions">
                    <button
                      type="button"
                      className="notepad-v2-item-edit"
                      onClick={(e) => {
                        e.stopPropagation();
                        startRename(n);
                      }}
                      title="Rename note"
                      aria-label="Rename note"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="notepad-v2-item-del"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteNote(n.id);
                      }}
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      <div className="notepad-v2-shell">
        <div className="notepad-v2-card">
          {isEmpty && (
            <div className="notepad-v2-placeholder" aria-hidden="true">
              Write anything here: an order number, a to-do list, a code snippet. It saves itself.
            </div>
          )}
          <div
            ref={editorRef}
            className="notepad-v2-editor"
            contentEditable
            suppressContentEditableWarning
            onInput={persist}
            onChange={persist}
            onKeyUp={refreshFormatState}
            onMouseUp={refreshFormatState}
          />
        </div>

        <div className="notepad-v2-toolbar">
          <div className="notepad-v2-tools">
            <button
              type="button"
              className={`np-icon-btn ${activeFormats.bold ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormat('bold')}
              title="Bold"
              aria-label="Bold"
            >
              <span className="np-serif-b">B</span>
            </button>
            <button
              type="button"
              className={`np-icon-btn ${activeFormats.italic ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormat('italic')}
              title="Italic"
              aria-label="Italic"
            >
              <span className="np-serif-i">I</span>
            </button>
            <button
              type="button"
              className={`np-icon-btn ${activeFormats.strike ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormat('strikeThrough')}
              title="Strikethrough"
              aria-label="Strikethrough"
            >
              <span className="np-serif-s">S</span>
            </button>
            <button
              type="button"
              className="np-icon-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormat('removeFormat')}
              title="Clear formatting"
              aria-label="Clear formatting"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
                <path d="M22 21H7" />
                <path d="m5 11 9 9" />
              </svg>
            </button>

            <span className="np-divider" />

            <button
              type="button"
              className={`np-icon-btn ${activeFormats.ul ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormat('insertUnorderedList')}
              title="Bullet list"
              aria-label="Bullet list"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <line x1="3" y1="6" x2="3.01" y2="6" />
                <line x1="3" y1="12" x2="3.01" y2="12" />
                <line x1="3" y1="18" x2="3.01" y2="18" />
              </svg>
            </button>
            <button
              type="button"
              className={`np-icon-btn ${activeFormats.ol ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormat('insertOrderedList')}
              title="Numbered list"
              aria-label="Numbered list"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="10" y1="6" x2="21" y2="6" />
                <line x1="10" y1="12" x2="21" y2="12" />
                <line x1="10" y1="18" x2="21" y2="18" />
                <path d="M4 6h1v4" />
                <path d="M4 10h2" />
                <path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
              </svg>
            </button>
            <button
              type="button"
              className="np-icon-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertChecklist}
              title="Checklist"
              aria-label="Checklist"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 17 2 2 4-4" />
                <path d="m3 7 2 2 4-4" />
                <path d="M13 6h8" />
                <path d="M13 12h8" />
                <path d="M13 18h8" />
              </svg>
            </button>
          </div>

          <div className="notepad-v2-actions">
            <span className="np-saved-tick" title="Auto-saved">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
            <button
              type="button"
              className="np-icon-btn"
              onClick={handleCopy}
              title={copiedFlash ? 'Copied!' : 'Copy note'}
              aria-label="Copy note"
            >
              {copiedFlash ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#86efac" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className="np-icon-btn delete"
              onClick={handleClear}
              title="Clear note"
              aria-label="Clear note"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18" />
                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
