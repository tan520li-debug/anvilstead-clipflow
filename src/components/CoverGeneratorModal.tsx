import { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { MediaAsset, PlatformProjectState } from '../types/studio';
import { editionLabel, formatTimecode, getTotalDuration } from '../utils/autoEditEngine';
import type { LoadedMediaElement } from '../utils/canvasRenderer';
import {
  getCoverDimensions,
  renderCoverFrame,
  renderCoverToPngBytes,
  type CoverAspectRatio,
  type CoverDesignConfig,
  type CoverLayoutPreset,
} from '../client/export/coverRenderer';

interface CoverGeneratorModalProps {
  project: PlatformProjectState;
  assetsMap: Map<string, MediaAsset>;
  mediaCache: Map<string, LoadedMediaElement>;
  initialTimeSec?: number;
  onClose: () => void;
}

const LAYOUT_OPTIONS: Array<{ id: CoverLayoutPreset; label: string }> = [
  { id: 'viral-top', label: '顶部爆款大字' },
  { id: 'magazine-center', label: '居中杂志标题' },
  { id: 'bottom-banner', label: '底部电影条' },
  { id: 'sticker-pop', label: '双色高对比贴纸' },
];

const ACCENT_SWATCHES = ['#F43F5E', '#FACC15', '#34D399', '#38BDF8', '#FFFFFF'];

export function CoverGeneratorModal({
  project,
  assetsMap,
  mediaCache,
  initialTimeSec = 0.4,
  onClose,
}: CoverGeneratorModalProps) {
  const totalDuration = Math.max(0.5, getTotalDuration(project.clips));
  const [config, setConfig] = useState<CoverDesignConfig>({
    aspectRatio: project.aspectRatio === '4:5' ? '4:5' : '9:16',
    layout: 'viral-top',
    headline: project.copy.title || '3分钟搞定爆款短视频',
    badgeText: project.copy.hookOpening?.slice(0, 16) || '干货必看',
    subline: project.copy.hashtags.slice(0, 2).map((h) => `#${h}`).join(' '),
    accentColor: '#FACC15',
    scrimOpacity: 0.35,
    frameTimeSec: Math.min(totalDuration, Math.max(0, initialTimeSec)),
  });
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const previewDim = getCoverDimensions(config.aspectRatio, 'preview');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderCoverFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      project,
      assetsMap,
      mediaCache,
      config,
    });
  }, [project, assetsMap, mediaCache, config]);

  const handleDownloadPng = async () => {
    setExporting(true);
    try {
      const bytes = await renderCoverToPngBytes({
        project,
        assetsMap,
        mediaCache,
        config,
      });
      if (bytes.length === 0) return;
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clipflow_cover_${project.platform}_${config.aspectRatio.replace(':', 'x')}.png`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#11141B] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                一键封面制作 · {editionLabel(project.platform)}
              </h2>
              <p className="text-[11px] text-zinc-400">
                从时间轴任意帧抽帧并叠加爆款标题排版，导出 1080p 高清 PNG 封面
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭封面制作"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
          {/* Live Cover Preview */}
          <div className="flex flex-col items-center justify-center bg-[#0B0D10] border border-zinc-800/90 rounded-xl p-4">
            <div
              className="relative rounded-lg overflow-hidden border border-zinc-700/80 shadow-xl bg-black"
              style={{
                aspectRatio: config.aspectRatio.replace(':', ' / '),
                height: 'min(58vh, 460px)',
              }}
            >
              <canvas
                ref={canvasRef}
                width={previewDim.width}
                height={previewDim.height}
                className="w-full h-full object-contain block"
              />
            </div>

            <div className="mt-4 w-full max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono-nums">
                <span>抽帧时间点</span>
                <span>
                  {formatTimecode(config.frameTimeSec)} / {formatTimecode(totalDuration)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.05}
                value={config.frameTimeSec}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, frameTimeSec: Number(e.target.value) }))
                }
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Controls */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">封面比例</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['9:16', '3:4', '4:5'] as CoverAspectRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, aspectRatio: ratio }))}
                    className={`py-1.5 text-xs font-mono-nums rounded-lg border transition-colors ${
                      config.aspectRatio === ratio
                        ? 'border-rose-500 bg-rose-500/15 text-rose-200 font-semibold'
                        : 'border-zinc-800 bg-[#0D1016] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {ratio === '3:4' ? '3:4 小红书' : ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">排版风格</span>
              <div className="grid grid-cols-2 gap-1.5">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, layout: opt.id }))}
                    className={`py-1.5 px-2 text-xs rounded-lg border transition-colors ${
                      config.layout === opt.id
                        ? 'border-rose-500 bg-rose-500/15 text-rose-200 font-semibold'
                        : 'border-zinc-800 bg-[#0D1016] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-xs text-zinc-400">主标题</span>
                <textarea
                  rows={2}
                  value={config.headline}
                  onChange={(e) => setConfig((prev) => ({ ...prev, headline: e.target.value }))}
                  className="w-full px-3 py-2 text-xs bg-[#0D1016] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-rose-500 resize-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-zinc-400">吸睛角标 / 钩子词</span>
                <input
                  type="text"
                  value={config.badgeText}
                  onChange={(e) => setConfig((prev) => ({ ...prev, badgeText: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs bg-[#0D1016] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-rose-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-zinc-400">副标题 / 话题标签</span>
                <input
                  type="text"
                  value={config.subline}
                  onChange={(e) => setConfig((prev) => ({ ...prev, subline: e.target.value }))}
                  className="w-full px-3 py-1.5 text-xs bg-[#0D1016] border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-rose-500"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-zinc-400">强调色</span>
              <div className="flex items-center gap-2">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`选择颜色 ${hex}`}
                    onClick={() => setConfig((prev) => ({ ...prev, accentColor: hex }))}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      config.accentColor === hex ? 'border-white scale-110' : 'border-zinc-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>文字背景压暗</span>
                <span className="font-mono-nums">{Math.round(config.scrimOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.05}
                value={config.scrimOpacity}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, scrimOpacity: Number(e.target.value) }))
                }
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleDownloadPng()}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{exporting ? '正在渲染高清封面...' : '下载 1080p 高清 PNG 封面'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
