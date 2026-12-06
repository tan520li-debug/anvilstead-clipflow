import { useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Layers,
  Plus,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  FancyTextStyle,
  MediaAsset,
  OverlayAnimation,
  OverlayItem,
  PipMaskShape,
} from '../../types/studio';
import {
  BUILTIN_STICKER_PRESETS,
  FANCY_TEXT_STYLE_CATALOG,
} from '../../utils/jianyingProEngine';

interface OverlaysAndPipTabProps {
  overlays: OverlayItem[];
  selectedOverlayId: string | null;
  onSelectOverlay: (id: string | null) => void;
  onAddOverlay: (item: OverlayItem) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayItem>) => void;
  onDeleteOverlay: (id: string) => void;
  assets: MediaAsset[];
  onUploadMediaAsset?: (file: File) => Promise<MediaAsset | null>;
  currentTime: number;
  totalDuration: number;
  onSeek: (timeSec: number) => void;
}

const ANIMATION_OPTIONS: Array<{ id: OverlayAnimation; label: string }> = [
  { id: 'pop', label: '弹出' },
  { id: 'bounce', label: '弹跳' },
  { id: 'slide-up', label: '上滑' },
  { id: 'float', label: '漂浮' },
  { id: 'fade', label: '渐隐' },
  { id: 'none', label: '无动画' },
];

const MASK_OPTIONS: Array<{ id: PipMaskShape; label: string }> = [
  { id: 'rounded', label: '圆角' },
  { id: 'circle', label: '圆形' },
  { id: 'pill', label: '胶囊' },
  { id: 'rect', label: '矩形' },
];

export function OverlaysAndPipTab({
  overlays,
  selectedOverlayId,
  onSelectOverlay,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  assets,
  onUploadMediaAsset,
  currentTime,
  totalDuration,
  onSeek,
}: OverlaysAndPipTabProps) {
  const [fancyDraft, setFancyDraft] = useState('3秒看懂核心卖点');
  const [fancyStyle, setFancyStyle] = useState<FancyTextStyle>('gold-3d');
  const [uploadingPip, setUploadingPip] = useState(false);
  const pipFileInputRef = useRef<HTMLInputElement | null>(null);

  const selected = overlays.find((o) => o.id === selectedOverlayId) ?? overlays[0] ?? null;

  const makeStart = () =>
    Number(Math.max(0, Math.min(Math.max(0, totalDuration - 1.5), currentTime)).toFixed(2));

  const handleAddSticker = (label: string, text: string) => {
    const item: OverlayItem = {
      id: `ov-stk-${Date.now()}`,
      kind: 'sticker',
      label,
      text,
      startTime: makeStart(),
      duration: Math.min(3.5, Math.max(1.5, totalDuration - makeStart())),
      x: 74,
      y: 22,
      scale: 1,
      opacity: 1,
      animation: 'bounce',
    };
    onAddOverlay(item);
    onSelectOverlay(item.id);
  };

  const handleAddFancyText = () => {
    const clean = fancyDraft.trim() || '爆款花字标题';
    const item: OverlayItem = {
      id: `ov-txt-${Date.now()}`,
      kind: 'fancy-text',
      label: clean.slice(0, 12),
      text: clean,
      fancyStyle,
      startTime: makeStart(),
      duration: Math.min(3.5, Math.max(1.8, totalDuration - makeStart())),
      x: 50,
      y: 26,
      scale: 1,
      opacity: 1,
      animation: 'pop',
    };
    onAddOverlay(item);
    onSelectOverlay(item.id);
  };

  const handleAddPipAsset = (asset: MediaAsset) => {
    const item: OverlayItem = {
      id: `ov-pip-${Date.now()}`,
      kind: 'pip',
      label: `画中画 · ${asset.name.slice(0, 14)}`,
      assetId: asset.id,
      maskShape: 'rounded',
      borderWidth: 2,
      startTime: makeStart(),
      duration: Math.min(4.5, Math.max(2, totalDuration - makeStart())),
      x: 76,
      y: 24,
      scale: 1,
      opacity: 1,
      animation: 'pop',
    };
    onAddOverlay(item);
    onSelectOverlay(item.id);
  };

  const handleUploadPipFile = async (file: File | undefined) => {
    if (!file || !onUploadMediaAsset) return;
    setUploadingPip(true);
    try {
      const created = await onUploadMediaAsset(file);
      if (created) {
        handleAddPipAsset(created);
      }
    } finally {
      setUploadingPip(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Fancy Title Creator */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-200">
          <span className="flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5 text-amber-400" />
            <span>爆款花字标题</span>
          </span>
        </div>
        <input
          type="text"
          value={fancyDraft}
          onChange={(e) => setFancyDraft(e.target.value)}
          placeholder="输入花字标题内容..."
          className="w-full rounded-md bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
        />
        <div className="grid grid-cols-3 gap-1">
          {FANCY_TEXT_STYLE_CATALOG.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setFancyStyle(st.id)}
              className={`py-1 px-1.5 rounded border text-[10px] transition-all ${st.previewClass} ${
                fancyStyle === st.id ? 'ring-1 ring-white scale-[1.02]' : 'opacity-75 hover:opacity-100'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleAddFancyText}
          className="w-full py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>在当前时间点添加花字</span>
        </button>
      </div>

      {/* 2. Viral Stickers Grid */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
        <div className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
          <Sticker className="w-3.5 h-3.5 text-rose-400" />
          <span>一键添加贴纸标签</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {BUILTIN_STICKER_PRESETS.map((stk) => (
            <button
              key={stk.label}
              type="button"
              onClick={() => handleAddSticker(stk.label, stk.text)}
              className="px-2 py-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:border-rose-500/60 hover:bg-zinc-800 text-[11px] text-zinc-100 text-left truncate transition-colors"
            >
              {stk.text}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Custom PiP / Watermark Overlay */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>画中画 / Logo 水印叠加</span>
          </span>
          {onUploadMediaAsset && (
            <button
              type="button"
              disabled={uploadingPip}
              onClick={() => pipFileInputRef.current?.click()}
              className="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-medium flex items-center gap-1 disabled:opacity-50"
            >
              <Upload className="w-3 h-3" />
              <span>{uploadingPip ? '导入中...' : '上传贴图/视频'}</span>
            </button>
          )}
        </div>
        <input
          ref={pipFileInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            void handleUploadPipFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {assets.length > 0 ? (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {assets.slice(0, 8).map((a) => (
              <button
                key={a.id}
                type="button"
                title={`将 ${a.name} 设为画中画叠加`}
                onClick={() => handleAddPipAsset(a)}
                className="w-11 h-11 shrink-0 rounded-md overflow-hidden border border-zinc-700 hover:border-cyan-400 bg-black relative group"
              >
                {a.type === 'video' ? (
                  <video src={a.url} muted playsInline className="w-full h-full object-cover" />
                ) : (
                  <img
                    src={a.url}
                    alt={a.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
                <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Plus className="w-4 h-4 text-cyan-300" />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-zinc-500 flex items-center gap-1">
            <ImageIcon className="w-3 h-3" />
            <span>上传 Logo、产品特写图或第二路视频即可叠加</span>
          </p>
        )}
      </div>

      {/* 4. Active Overlays List & Editor */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>轨道贴片列表 ({overlays.length})</span>
          </span>
        </div>

        {overlays.length === 0 ? (
          <p className="text-[11px] text-zinc-500">尚未添加花字、贴纸或画中画贴片</p>
        ) : (
          <>
            <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
              {overlays.map((ov) => (
                <div
                  key={ov.id}
                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border text-[11px] cursor-pointer transition-colors ${
                    selected?.id === ov.id
                      ? 'border-violet-400 bg-violet-950/40 text-violet-100'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                  }`}
                  onClick={() => {
                    onSelectOverlay(ov.id);
                    onSeek(ov.startTime + 0.05);
                  }}
                >
                  <span className="truncate">
                    {ov.kind === 'pip' ? '🖼️' : ov.kind === 'fancy-text' ? '✨' : '🏷️'}{' '}
                    {ov.text || ov.label}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono-nums text-zinc-400">
                      {ov.startTime.toFixed(1)}s
                    </span>
                    <button
                      type="button"
                      aria-label="删除贴片"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOverlay(ov.id);
                      }}
                      className="p-0.5 rounded hover:bg-red-900/60 text-zinc-400 hover:text-red-300"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {selected && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
                {selected.kind !== 'pip' && (
                  <input
                    type="text"
                    value={selected.text ?? ''}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, {
                        text: e.target.value,
                        label: e.target.value.slice(0, 12) || selected.label,
                      })
                    }
                    className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-400"
                  />
                )}

                {selected.kind === 'pip' && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] text-zinc-400">画中画蒙版形状</span>
                    <div className="grid grid-cols-4 gap-1">
                      {MASK_OPTIONS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateOverlay(selected.id, { maskShape: m.id })}
                          className={`py-1 rounded border text-[10px] ${
                            (selected.maskShape ?? 'rounded') === m.id
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>水平位置 X</span>
                      <span className="font-mono-nums">{Math.round(selected.x)}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={selected.x}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { x: Number(e.target.value) })
                      }
                      className="w-full accent-violet-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>垂直位置 Y</span>
                      <span className="font-mono-nums">{Math.round(selected.y)}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={selected.y}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { y: Number(e.target.value) })
                      }
                      className="w-full accent-violet-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>缩放大小</span>
                      <span className="font-mono-nums">{Math.round(selected.scale * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={2.2}
                      step={0.05}
                      value={selected.scale}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { scale: Number(e.target.value) })
                      }
                      className="w-full accent-violet-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>透明度</span>
                      <span className="font-mono-nums">
                        {Math.round((selected.opacity ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={selected.opacity ?? 1}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { opacity: Number(e.target.value) })
                      }
                      className="w-full accent-violet-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>出现时长</span>
                      <span className="font-mono-nums">{selected.duration.toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={Math.max(2, totalDuration)}
                      step={0.1}
                      value={selected.duration}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { duration: Number(e.target.value) })
                      }
                      className="w-full accent-violet-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>旋转角度</span>
                      <span className="font-mono-nums">{selected.rotation ?? 0}°</span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={selected.rotation ?? 0}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { rotation: Number(e.target.value) })
                      }
                      className="w-full accent-violet-400"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-[10px] text-zinc-400 mb-1">入场动效</span>
                  <div className="grid grid-cols-3 gap-1">
                    {ANIMATION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateOverlay(selected.id, { animation: opt.id })}
                        className={`py-1 rounded border text-[10px] ${
                          (selected.animation ?? 'pop') === opt.id
                            ? 'border-violet-400 bg-violet-500/20 text-violet-100'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
