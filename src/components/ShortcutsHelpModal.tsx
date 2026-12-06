import { Keyboard, X } from 'lucide-react';

interface ShortcutsHelpModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; desc: string }>;
}> = [
  {
    title: '播放与穿梭控制',
    items: [
      { keys: ['Space', 'K'], desc: '播放 / 暂停预览' },
      { keys: ['←', '→'], desc: '后退 / 前进 0.1 秒' },
      { keys: ['Shift', '← / →'], desc: '后退 / 前进 0.5 秒' },
      { keys: ['J', 'L'], desc: '快速后退 / 前进 1.0 秒' },
      { keys: ['M'], desc: '全局静音 / 取消静音' },
    ],
  },
  {
    title: '时间轴快速剪辑',
    items: [
      { keys: ['B'], desc: '在当前播放头位置分割镜头' },
      { keys: ['[', ']'], desc: '裁剪当前镜头左边界 / 右边界到播放头' },
      { keys: ['D'], desc: '复制当前选中镜头' },
      { keys: ['Delete', 'Backspace'], desc: '删除当前选中镜头或字幕' },
    ],
  },
  {
    title: '项目与历史记录',
    items: [
      { keys: ['Ctrl / ⌘', 'Z'], desc: '撤销上一步剪辑操作' },
      { keys: ['Ctrl / ⌘', 'Shift', 'Z'], desc: '重做已撤销的操作' },
      { keys: ['Ctrl / ⌘', 'S'], desc: '保存当前项目到草稿箱（已登录同步云端）' },
      { keys: ['?'], desc: '打开 / 关闭快捷键速查面板' },
    ],
  },
];

export function ShortcutsHelpModal({ onClose }: ShortcutsHelpModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#11141B] border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-200">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">剪辑快捷键速查</h2>
              <p className="text-[11px] text-zinc-400">在时间轴工作区直接按键即可触发</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭快捷键面板"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                {group.title}
              </h3>
              <div className="divide-y divide-zinc-800/70 border border-zinc-800/80 rounded-xl bg-[#0D1016] overflow-hidden">
                {group.items.map((item) => (
                  <div
                    key={item.desc}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="text-zinc-200">{item.desc}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((key) => (
                        <kbd
                          key={key}
                          className="px-2 py-0.5 text-[11px] font-mono-nums bg-zinc-800 border border-zinc-700 rounded text-zinc-100"
                        >
                          {key}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
