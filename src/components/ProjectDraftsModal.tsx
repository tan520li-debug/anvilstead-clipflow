import { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  FilePlus2,
  FolderOpen,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProjectDraftRecord } from '../client/storage/projectDrafts';
import { formatTimecode } from '../utils/autoEditEngine';

interface ProjectDraftsModalProps {
  drafts: ProjectDraftRecord[];
  activeDraftId: string | null;
  activeProjectName: string;
  isAuthenticated: boolean;
  isSyncingCloud: boolean;
  cloudMessage: string | null;
  onClose: () => void;
  onSaveCurrentProject: (customName?: string) => Promise<void>;
  onCreateNewProject: () => void;
  onOpenDraft: (draft: ProjectDraftRecord) => void;
  onRenameDraft: (draftId: string, nextName: string) => void;
  onDuplicateDraft: (draft: ProjectDraftRecord) => void;
  onDeleteDraft: (draftId: string) => void;
  onExportDraftJson: (draft: ProjectDraftRecord) => void;
  onImportDraftJson: (file: File) => Promise<void>;
  onSyncAllWithCloud: () => Promise<void>;
  onSyncOneToCloud: (draft: ProjectDraftRecord) => Promise<void>;
  onOpenAuth: () => void;
}

function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function ProjectDraftsModal({
  drafts,
  activeDraftId,
  activeProjectName,
  isAuthenticated,
  isSyncingCloud,
  cloudMessage,
  onClose,
  onSaveCurrentProject,
  onCreateNewProject,
  onOpenDraft,
  onRenameDraft,
  onDuplicateDraft,
  onDeleteDraft,
  onExportDraftJson,
  onImportDraftJson,
  onSyncAllWithCloud,
  onSyncOneToCloud,
  onOpenAuth,
}: ProjectDraftsModalProps) {
  const [currentNameInput, setCurrentNameInput] = useState(activeProjectName);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savingCurrent, setSavingCurrent] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveNow = async () => {
    setSavingCurrent(true);
    try {
      await onSaveCurrentProject(currentNameInput.trim() || undefined);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1800);
    } finally {
      setSavingCurrent(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] bg-[#11141B] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">项目草稿箱与云端同步</h2>
              <p className="text-[11px] text-zinc-400">
                本地支持最多 40 个独立项目，登录后自动同步至云端并支持工程文件备份
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭草稿箱"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Project Quick Save Bar */}
        <div className="px-5 py-3.5 bg-[#0D1016] border-b border-zinc-800/80 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={currentNameInput}
            onChange={(e) => setCurrentNameInput(e.target.value)}
            maxLength={120}
            placeholder="输入当前项目名称..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#151923] border border-zinc-700/90 rounded-lg text-zinc-100 focus:outline-none focus:border-rose-500"
          />
          <button
            type="button"
            disabled={savingCurrent}
            onClick={() => void handleSaveNow()}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {savingCurrent ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : justSaved ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{justSaved ? '已保存' : '保存当前项目'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateNewProject();
              onClose();
            }}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>新建空白项目</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-zinc-700/90 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入工程 (.json)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void onImportDraftJson(file);
            }}
          />
        </div>

        {/* Cloud Sync Status Strip */}
        <div className="px-5 py-2.5 bg-[#0F131B] border-b border-zinc-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-zinc-300">
            {isAuthenticated ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            )}
            <span>
              {cloudMessage ||
                (isAuthenticated
                  ? '已连接云端草稿库，可跨设备拉取与同步时间轴工程。'
                  : '当前仅保存在本地浏览器；登录后即可开启云端草稿同步。')}
            </span>
          </div>
          {isAuthenticated ? (
            <button
              type="button"
              disabled={isSyncingCloud}
              onClick={() => void onSyncAllWithCloud()}
              className="px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-medium text-emerald-300 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncingCloud ? 'animate-spin' : ''}`} />
              <span>{isSyncingCloud ? '同步中...' : '同步云端草稿'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-2.5 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-[11px] font-medium text-rose-300 transition-colors"
            >
              登录开启云同步
            </button>
          )}
        </div>

        {/* Drafts List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {drafts.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-zinc-800 rounded-xl">
              <p className="text-sm font-medium text-zinc-300">草稿箱还是空的</p>
              <p className="mt-1 text-xs text-zinc-500">
                点击上方「保存当前项目」，即可将当前时间轴保存为独立项目方便随时切换。
              </p>
            </div>
          ) : (
            drafts.map((draft) => {
              const isActive = draft.id === activeDraftId;
              const isEditing = editingId === draft.id;
              const isConfirmingDelete = confirmDeleteId === draft.id;

              return (
                <div
                  key={draft.id}
                  className={`p-3.5 rounded-xl border transition-colors ${
                    isActive
                      ? 'border-rose-500/60 bg-rose-950/15'
                      : 'border-zinc-800/90 bg-[#151923]/75 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {isEditing ? (
                          <form
                            className="flex items-center gap-1.5 flex-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const trimmed = editingName.trim();
                              if (trimmed) onRenameDraft(draft.id, trimmed);
                              setEditingId(null);
                            }}
                          >
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              maxLength={120}
                              autoFocus
                              className="flex-1 px-2 py-0.5 text-xs bg-[#0B0D10] border border-rose-500 rounded text-zinc-100 focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="px-2 py-0.5 text-[11px] rounded bg-rose-600 text-white"
                            >
                              确定
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2 py-0.5 text-[11px] rounded bg-zinc-800 text-zinc-300"
                            >
                              取消
                            </button>
                          </form>
                        ) : (
                          <>
                            <h3 className="text-sm font-semibold text-zinc-100 truncate">
                              {draft.name}
                            </h3>
                            {isActive && (
                              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-rose-500/20 text-rose-300 shrink-0">
                                当前打开
                              </span>
                            )}
                            {draft.cloudSyncedAtMs && (
                              <span
                                title="已同步至云端"
                                className="inline-flex items-center gap-1 text-[10px] text-emerald-400 shrink-0"
                              >
                                <Cloud className="w-3 h-3" />
                                云端
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-400 font-mono-nums">
                        <span>{draft.aspectRatio}</span>
                        <span>·</span>
                        <span>{draft.clipCount} 镜头</span>
                        <span>·</span>
                        <span>{formatTimecode(draft.totalDurationSec)}</span>
                        <span>·</span>
                        <span>更新于 {formatRelativeTime(draft.updatedAtMs)}</span>
                      </div>

                      {draft.briefPreview && (
                        <p className="mt-1.5 text-[11px] text-zinc-500 line-clamp-1">
                          {draft.briefPreview}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenDraft(draft);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors"
                        >
                          打开
                        </button>
                      )}
                      <button
                        type="button"
                        title="重命名"
                        onClick={() => {
                          setEditingId(draft.id);
                          setEditingName(draft.name);
                        }}
                        className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="复制一份"
                        onClick={() => onDuplicateDraft(draft)}
                        className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {isAuthenticated && (
                        <button
                          type="button"
                          title="推送到云端"
                          disabled={isSyncingCloud}
                          onClick={() => void onSyncOneToCloud(draft)}
                          className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-emerald-600/30 text-zinc-300 hover:text-emerald-300 transition-colors disabled:opacity-50"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="导出本地工程备份 (.json)"
                        onClick={() => onExportDraftJson(draft)}
                        className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteDraft(draft.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-[11px] font-semibold text-white transition-colors"
                        >
                          确认删除
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="删除项目"
                          onClick={() => setConfirmDeleteId(draft.id)}
                          className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-red-600/30 text-zinc-400 hover:text-red-300 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
