import { Cpu, FilePlus2, FolderOpen, Palette } from 'lucide-react';
import type { WorkspaceView } from '../types/studio';
import type { AuthAccountUser } from '../utils/apiAuth';
import { useUiText } from '../utils/i18n';

interface TopBarProps {
  activeView: WorkspaceView;
  onChangeView: (view: WorkspaceView) => void;
  activeProjectName?: string;
  draftCount?: number;
  onOpenDrafts: () => void;
  onOpenTemplates: () => void;
  onOpenAiModel: () => void;
  onNewProject: () => void;
  onOpenExport: () => void;
  isAuthenticated: boolean;
  authUser: AuthAccountUser | null;
  onOpenAuth: () => void;
}

export function TopBar({
  activeView,
  onChangeView,
  activeProjectName,
  draftCount = 0,
  onOpenDrafts,
  onOpenTemplates,
  onOpenAiModel,
  onNewProject,
  onOpenExport,
}: TopBarProps) {
  const { uiLang, setUiLang, tx } = useUiText();
  const navItems: Array<{ id: WorkspaceView; label: string }> = [
    { id: 'editor', label: tx('自动剪辑台', 'Auto Editor') },
    { id: 'matrix', label: tx('中英文成片', 'CN & EN Cuts') },
    { id: 'media', label: tx('媒体素材库', 'Media Library') },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-zinc-800/90 bg-[#0E1015] px-5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onChangeView('editor')}
          className="text-lg font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 font-display hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
        >
          ClipFlow
        </button>

        <button
          type="button"
          onClick={onOpenDrafts}
          title={tx('打开项目草稿箱', 'Open project drafts')}
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-zinc-800 bg-[#141821] hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 transition-colors max-w-[200px]"
        >
          <FolderOpen className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate">{activeProjectName || tx('草稿箱', 'Drafts')}</span>
          {draftCount > 0 && (
            <span className="text-[10px] font-mono-nums text-zinc-400 shrink-0">({draftCount})</span>
          )}
        </button>
      </div>

      <nav className="flex items-center gap-6" aria-label={tx('主工作区导航', 'Main workspace')}>
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-sm ${
                isActive ? 'text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-rose-500" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="shrink-0 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenDrafts}
          title={tx('项目草稿箱', 'Project drafts')}
          className="md:hidden p-2 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 text-zinc-200 transition-colors"
        >
          <FolderOpen className="w-3.5 h-3.5 text-rose-400" />
        </button>

        <button
          type="button"
          onClick={onOpenTemplates}
          title={tx('账号风格模板库', 'Style template library')}
          className="px-2.5 py-2 text-xs font-medium text-zinc-200 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <Palette className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden lg:inline">{tx('风格模板', 'Styles')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenAiModel}
          title={tx('设置 AI 服务商与调用模型名称', 'Choose the AI provider and model')}
          className="px-2.5 py-2 text-xs font-medium text-zinc-200 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <Cpu className="w-3.5 h-3.5 text-rose-400" />
          <span className="hidden lg:inline">{tx('AI 模型', 'AI Model')}</span>
        </button>

        <button
          type="button"
          onClick={onNewProject}
          title={tx('自动保存当前草稿后新建空白项目', 'Save the current draft and start a blank project')}
          className="px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-zinc-300" />
          <span>{tx('新建项目', 'New')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 active:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          {tx('导出成片', 'Export')}
        </button>

        <div
          role="group"
          aria-label={tx('界面语言', 'Interface language')}
          className="flex items-center p-0.5 rounded-lg border border-zinc-700/80 bg-zinc-800/90"
        >
          <button
            type="button"
            aria-pressed={uiLang === 'zh-CN'}
            onClick={() => setUiLang('zh-CN')}
            className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
              uiLang === 'zh-CN' ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            中文
          </button>
          <button
            type="button"
            aria-pressed={uiLang === 'en'}
            onClick={() => setUiLang('en')}
            className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
              uiLang === 'en' ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            EN
          </button>
        </div>
      </div>
    </header>
  );
}
