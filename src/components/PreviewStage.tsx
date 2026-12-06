import { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Keyboard,
  LayoutTemplate,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { AspectRatio, AudioConfig, PlatformId, PlatformProjectState } from '../types/studio';
import { editionLabel, EDITION_IDS, formatTimecode, getTotalDuration } from '../utils/autoEditEngine';
import { computeTransitionBlurPx } from '../utils/canvasRenderer';
import { ALL_ASPECT_RATIOS, getAspectRatioSpec } from '../utils/jianyingProEngine';
import { MasterAudioPopover } from './MasterAudioPopover';
import { useUiText } from '../utils/i18n';

type SafeZonePreset = 'douyin' | 'xiaohongshu' | 'tiktok' | 'reels';

const SAFE_ZONE_PRESETS: Record<
  SafeZonePreset,
  { label: string; labelEn: string; topLabel: string; rightHeightClass: string; bottomPadClass: string }
> = {
  douyin: {
    label: '抖音',
    labelEn: 'Douyin',
    topLabel: '抖音安全顶栏',
    rightHeightClass: 'h-40 bottom-5',
    bottomPadClass: 'pb-1 pt-2 pr-12',
  },
  xiaohongshu: {
    label: '小红书',
    labelEn: 'Xiaohongshu',
    topLabel: '小红书顶栏',
    rightHeightClass: 'h-32 bottom-8',
    bottomPadClass: 'pb-2 pt-2 pr-11',
  },
  tiktok: {
    label: 'TikTok',
    labelEn: 'TikTok',
    topLabel: 'TikTok Top Bar',
    rightHeightClass: 'h-44 bottom-6',
    bottomPadClass: 'pb-2 pt-2 pr-12',
  },
  reels: {
    label: 'Reels',
    labelEn: 'Reels',
    topLabel: 'IG Reels UI',
    rightHeightClass: 'h-36 bottom-4',
    bottomPadClass: 'pb-1.5 pt-2 pr-12',
  },
};

interface PreviewStageProps {
  activePlatform: PlatformId;
  onChangePlatform: (pid: PlatformId) => void;
  project: PlatformProjectState;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeekStart: () => void;
  onStepTime?: (deltaSec: number) => void;
  onSplitAtPlayhead: () => void;
  currentTime: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onSetMuted: (muted: boolean) => void;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  inspectorCollapsed?: boolean;
  onToggleInspector?: () => void;
  onOpenVisualMenu?: (clientX: number, clientY: number) => void;
  onOpenCoverGenerator?: () => void;
  onOpenShortcuts?: () => void;
}

export function PreviewStage({
  activePlatform,
  onChangePlatform,
  project,
  onChangeAspectRatio,
  canvasRef,
  isPlaying,
  onTogglePlay,
  onSeekStart,
  onStepTime,
  onSplitAtPlayhead,
  currentTime,
  isMuted,
  onToggleMute,
  onSetMuted,
  onUpdateAudio,
  inspectorCollapsed = false,
  onToggleInspector,
  onOpenVisualMenu,
  onOpenCoverGenerator,
  onOpenShortcuts,
}: PreviewStageProps) {
  const { uiLang, tx } = useUiText();
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [safeZonePreset, setSafeZonePreset] = useState<SafeZonePreset>('douyin');
  const [copied, setCopied] = useState(false);

  const totalDuration = getTotalDuration(project.clips);
  const aspectSpec = getAspectRatioSpec(project.aspectRatio);
  const isLandscape = project.aspectRatio === '16:9';
  const activeTransitionBlurPx = computeTransitionBlurPx(project.clips, currentTime);
  const activeZone = SAFE_ZONE_PRESETS[safeZonePreset];

  const handleCopyMetadata = async () => {
    const tags = project.copy.hashtags.map((t) => `#${t}`).join(' ');
    const payload = `${project.copy.title}\n\n${project.copy.caption}\n\n${tags}`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <section className="flex-1 min-w-[420px] bg-[#0B0D10] flex flex-col min-h-0">
      {/* Stage Top Toolbar */}
      <div className="px-5 py-2.5 border-b border-zinc-800/80 bg-[#0E1015]/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0B0D10] rounded-lg border border-zinc-800/90">
          {EDITION_IDS.map((id) => {
            const active = activePlatform === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangePlatform(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-rose-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {editionLabel(id, uiLang)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-[#0B0D10] rounded-lg border border-zinc-800/90">
            {ALL_ASPECT_RATIOS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                title={getAspectRatioSpec(ratio).label}
                onClick={() => onChangeAspectRatio(ratio)}
                className={`px-2 py-1 text-[11px] font-mono-nums font-medium rounded transition-colors whitespace-nowrap ${
                  project.aspectRatio === ratio
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-lg border border-zinc-800 bg-[#0B0D10] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSafeZones((prev) => !prev)}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                showSafeZones
                  ? 'bg-zinc-800/90 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {showSafeZones ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{tx('安全区', 'Safe area')}</span>
            </button>
            {showSafeZones && (
              <select
                aria-label={tx('选择平台安全区模板', 'Safe area preset')}
                value={safeZonePreset}
                onChange={(e) => setSafeZonePreset(e.target.value as SafeZonePreset)}
                className="bg-[#0B0D10] text-[11px] text-zinc-300 px-1.5 py-1.5 border-l border-zinc-800 focus:outline-none cursor-pointer"
              >
                {(Object.keys(SAFE_ZONE_PRESETS) as SafeZonePreset[]).map((key) => (
                  <option key={key} value={key}>
                    {uiLang === 'en' ? SAFE_ZONE_PRESETS[key].labelEn : SAFE_ZONE_PRESETS[key].label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {onOpenCoverGenerator && (
            <button
              type="button"
              disabled={project.clips.length === 0}
              onClick={onOpenCoverGenerator}
              title={tx('从当前帧制作 1080p 高清封面图', 'Make a 1080p cover from the current frame')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-800 bg-[#0B0D10] hover:border-zinc-700 disabled:opacity-40 text-zinc-300 hover:text-zinc-100 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-amber-400" />
              <span>{tx('制作封面', 'Cover')}</span>
            </button>
          )}

          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              title={tx('快捷键速查 (?)', 'Keyboard shortcuts (?)')}
              className="p-1.5 rounded-lg border border-zinc-800 bg-[#0B0D10] hover:border-zinc-700 text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
          )}

          {onToggleInspector && (
            <button
              type="button"
              onClick={onToggleInspector}
              title={
                inspectorCollapsed
                  ? tx('展开右侧剪辑与音频精修栏', 'Open the edit panel')
                  : tx('收起右侧精修栏，获得更大预览空间', 'Hide the edit panel')
              }
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-800 bg-[#0B0D10] hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {inspectorCollapsed ? (
                <PanelRightOpen className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <PanelRightClose className="w-3.5 h-3.5" />
              )}
              <span>{inspectorCollapsed ? tx('展开精修栏', 'Show panel') : tx('收起精修栏', 'Hide panel')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center gap-6 px-5 py-4 overflow-hidden">
        <div className="flex flex-col items-center justify-center h-full max-h-full min-w-0">
          <div
            onContextMenu={(e) => {
              if (!onOpenVisualMenu || project.clips.length === 0) return;
              e.preventDefault();
              onOpenVisualMenu(e.clientX, e.clientY);
            }}
            title={tx('点击播放/暂停 · 右键快速换图', 'Click to play or pause. Right-click to swap the image.')}
            className="relative bg-black rounded-xl overflow-hidden border border-zinc-800 shadow-2xl flex items-center justify-center"
            style={{
              aspectRatio: aspectSpec.cssRatio,
              height: isLandscape ? undefined : 'min(100%, 440px)',
              width: isLandscape ? 'min(100%, 620px)' : undefined,
              maxHeight: '100%',
              maxWidth: '100%',
            }}
          >
            <canvas
              ref={canvasRef}
              width={aspectSpec.previewWidth}
              height={aspectSpec.previewHeight}
              onClick={onTogglePlay}
              style={{
                filter:
                  activeTransitionBlurPx > 0.1
                    ? `blur(${activeTransitionBlurPx.toFixed(1)}px)`
                    : undefined,
                transition: 'filter 45ms linear',
              }}
              className="w-full h-full object-contain cursor-pointer block"
            />

            {/* Platform Safe Zone Guides */}
            {showSafeZones && (
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 text-[10px] text-white/75">
                <div className="flex items-center justify-between border-b border-dashed border-white/25 pb-1.5">
                  <span className="font-mono-nums">{activeZone.topLabel}</span>
                  <span className="font-mono-nums">{project.aspectRatio}</span>
                </div>

                {/* Right interactive rail safe zone */}
                <div className="flex-1 relative">
                  <div
                    className={`absolute right-0 w-10 border border-dashed border-rose-400/50 rounded flex flex-col items-center justify-end pb-1.5 gap-2 bg-black/15 ${activeZone.rightHeightClass}`}
                  >
                    <div className="w-4 h-4 rounded-full border border-white/40" />
                    <div className="w-4 h-4 rounded-full border border-white/40" />
                    <div className="w-4 h-4 rounded-full border border-white/40" />
                  </div>
                </div>

                <div className={`border-t border-dashed border-amber-300/45 ${activeZone.bottomPadClass}`}>
                  <p className="truncate font-medium text-white/80">
                    {activePlatform === 'douyin'
                      ? `@创作者 · ${project.copy.title}`
                      : project.copy.title}
                  </p>
                  <p className="truncate text-[9px] text-white/55">
                    {project.copy.hashtags.slice(0, 3).map((h) => `#${h}`).join(' ')}
                  </p>
                </div>
              </div>
            )}

            {!isPlaying && (
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label="播放预览"
                className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/10 transition-colors group"
              >
                <span className="w-12 h-12 rounded-full bg-black/70 border border-white/20 flex items-center justify-center text-white group-hover:scale-105 transition-transform">
                  <Play className="w-5 h-5 translate-x-0.5" />
                </span>
              </button>
            )}
          </div>

          {/* Transport Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 max-w-full bg-[#12151C] border border-zinc-800/90 rounded-lg px-2.5 py-1.5">
            <button
              type="button"
              onClick={onSeekStart}
              title={tx('回到开头', 'Back to start')}
              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {onStepTime && (
              <button
                type="button"
                onClick={() => onStepTime(-0.1)}
                title={tx('后退 0.1 秒 (←)', 'Back 0.1s (←)')}
                className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onTogglePlay}
              className="px-3 py-1 rounded bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? tx('暂停', 'Pause') : tx('播放', 'Play')}</span>
            </button>

            {onStepTime && (
              <button
                type="button"
                onClick={() => onStepTime(0.1)}
                title={tx('前进 0.1 秒 (→)', 'Forward 0.1s (→)')}
                className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onSplitAtPlayhead}
              title={tx('在当前播放头位置分割片段', 'Split the clip at the playhead')}
              className="px-2.5 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>{tx('分割', 'Split')}</span>
            </button>

            {onOpenVisualMenu && (
              <button
                type="button"
                disabled={project.clips.length === 0}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onOpenVisualMenu(rect.left, rect.top);
                }}
                title={tx('更换当前画面配图', 'Swap the current image')}
                className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 disabled:opacity-40 text-emerald-200 text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tx('换图', 'Swap')}</span>
              </button>
            )}

            <MasterAudioPopover
              audio={project.audio}
              isMuted={isMuted}
              onToggleMute={onToggleMute}
              onSetMuted={onSetMuted}
              onUpdateAudio={onUpdateAudio}
            />

            <div className="pl-2 border-l border-zinc-800 text-xs font-mono-nums text-zinc-300 whitespace-nowrap">
              {formatTimecode(currentTime)}{' '}
              <span className="text-zinc-500">/ {formatTimecode(totalDuration)}</span>
            </div>
          </div>
        </div>

        {/* Platform Publishing Copy Card (Right of monitor on wide desktop) */}
        <div className="hidden xl:flex flex-col w-[260px] shrink-0 border border-zinc-800/80 bg-[#11141B] rounded-xl p-4 space-y-3 self-center">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200">
              {editionLabel(activePlatform, uiLang)} {tx('发布文案', 'caption')}
            </span>
            <button
              type="button"
              onClick={handleCopyMetadata}
              className="text-[11px] font-medium text-zinc-300 hover:text-white flex items-center gap-1 px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 transition-colors"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? tx('已复制', 'Copied') : tx('复制', 'Copy')}</span>
            </button>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] text-zinc-500">{tx('开场黄金钩子', 'Opening hook')}</span>
            <p className="text-xs font-medium text-rose-300 leading-snug">
              {project.copy.hookOpening}
            </p>
          </div>

          <div className="border-t border-zinc-800/80 pt-2.5 space-y-1">
            <span className="text-[11px] text-zinc-500">{tx('推荐标题', 'Title')}</span>
            <p className="text-xs font-semibold text-zinc-100 leading-snug">{project.copy.title}</p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] text-zinc-500">{tx('正文引导与标签', 'Caption and tags')}</span>
            <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-4">
              {project.copy.caption}
            </p>
            <p className="text-[11px] text-zinc-300 leading-relaxed pt-1">
              {project.copy.hashtags.map((h) => `#${h}`).join(' ')}
            </p>
          </div>

          <div className="border-t border-zinc-800/80 pt-2.5 text-[11px] text-zinc-500 font-mono-nums flex items-center gap-1.5">
            <span>
              {project.clips.length} {tx('镜头', 'clips')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {project.subtitles.length} {tx('字幕', 'captions')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{project.audio.bpm} BPM</span>
          </div>
        </div>
      </div>
    </section>
  );
}
