import { useState } from 'react';
import {
  AudioLines,
  Diamond,
  Gauge,
  Loader2,
  Rewind,
  Scissors,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type {
  ClipKeyframe,
  MediaAsset,
  SpeedCurvePreset,
  TimelineClip,
  VoiceoverCue,
} from '../../types/studio';
import { SPEED_CURVE_PRESETS } from '../../utils/jianyingProEngine';
import { useUiText } from '../../utils/i18n';
import { extractAudioSliceAsWavBase64 } from '../../utils/audioExtractor';

interface JianyingClipProToolsProps {
  clip: TimelineClip;
  clipStartTime: number;
  asset: MediaAsset | null;
  currentTime: number;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onDetachAudioToVoiceover?: (cue: VoiceoverCue) => void;
  onSeek: (timeSec: number) => void;
}

const CHROMA_PRESET_COLORS = [
  { labelZh: '绿幕', labelEn: 'Green', hex: '#00b140' },
  { labelZh: '蓝幕', labelEn: 'Blue', hex: '#0047bb' },
  { labelZh: '亮绿', labelEn: 'Bright green', hex: '#22c55e' },
];

const SPEED_CURVE_EN: Record<string, string> = {
  none: 'Steady',
  montage: 'Montage',
  hero: 'Hero moment',
  bullet: 'Bullet time',
  'jump-cut': 'Jump pulse',
  'flash-in': 'Flash in',
  'flash-out': 'Flash out',
};

export function JianyingClipProTools({
  clip,
  clipStartTime,
  asset,
  currentTime,
  onUpdateClip,
  onDetachAudioToVoiceover,
  onSeek,
}: JianyingClipProToolsProps) {
  const { tx } = useUiText();
  const [detachingAudio, setDetachingAudio] = useState(false);
  const [detachNote, setDetachNote] = useState<string | null>(null);
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);

  const activeCurve = clip.speedCurve ?? 'none';
  const activeCurveDef =
    SPEED_CURVE_PRESETS.find((p) => p.id === activeCurve) ?? SPEED_CURVE_PRESETS[0];

  const localRatio = Math.max(
    0,
    Math.min(1, clip.duration > 0 ? (currentTime - clipStartTime) / clip.duration : 0)
  );
  const keyframes = clip.keyframes ?? [];
  const selectedKf =
    keyframes.find((k) => k.id === selectedKfId) ?? keyframes[keyframes.length - 1] ?? null;

  const chroma = clip.chromaKey ?? {
    enabled: false,
    color: '#00b140',
    similarity: 0.28,
    smoothness: 0.12,
    replaceBgMode: 'gradient' as const,
    replaceBgColor: '#131926',
  };

  const beauty = clip.beauty ?? {
    enabled: false,
    smooth: 0.5,
    brighten: 0.35,
    rosy: 0.25,
  };

  const handleAddKeyframeAtPlayhead = () => {
    const ratio = Number(localRatio.toFixed(2));
    const existing = keyframes.find((k) => Math.abs(k.timeRatio - ratio) < 0.04);
    const nextKf: ClipKeyframe = existing
      ? {
          ...existing,
          scale: clip.scale ?? 1,
          opacity: clip.opacity ?? 1,
          rotation: clip.rotation ?? 0,
        }
      : {
          id: `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timeRatio: ratio,
          scale: clip.scale ?? 1,
          offsetX: 0,
          offsetY: 0,
          opacity: clip.opacity ?? 1,
          rotation: clip.rotation ?? 0,
        };
    const nextList = existing
      ? keyframes.map((k) => (k.id === existing.id ? nextKf : k))
      : [...keyframes, nextKf].sort((a, b) => a.timeRatio - b.timeRatio);
    onUpdateClip(clip.id, { keyframes: nextList });
    setSelectedKfId(nextKf.id);
  };

  const handleApplyKeyframePreset = (preset: 'zoom-in' | 'zoom-out' | 'pan') => {
    const stamp = Date.now();
    const list: ClipKeyframe[] =
      preset === 'zoom-in'
        ? [
            { id: `kf-${stamp}-a`, timeRatio: 0, scale: 1.0, offsetX: 0, offsetY: 0, opacity: 1, rotation: 0 },
            { id: `kf-${stamp}-b`, timeRatio: 1, scale: 1.28, offsetX: 0, offsetY: -3, opacity: 1, rotation: 0 },
          ]
        : preset === 'zoom-out'
          ? [
              { id: `kf-${stamp}-a`, timeRatio: 0, scale: 1.3, offsetX: 0, offsetY: 0, opacity: 1, rotation: 0 },
              { id: `kf-${stamp}-b`, timeRatio: 1, scale: 1.0, offsetX: 0, offsetY: 0, opacity: 1, rotation: 0 },
            ]
          : [
              { id: `kf-${stamp}-a`, timeRatio: 0, scale: 1.18, offsetX: -6, offsetY: 0, opacity: 1, rotation: 0 },
              { id: `kf-${stamp}-b`, timeRatio: 1, scale: 1.18, offsetX: 6, offsetY: 0, opacity: 1, rotation: 0 },
            ];
    onUpdateClip(clip.id, { keyframes: list });
    setSelectedKfId(list[0].id);
  };

  const handleUpdateKeyframe = (kfId: string, patch: Partial<ClipKeyframe>) => {
    onUpdateClip(clip.id, {
      keyframes: keyframes.map((k) => (k.id === kfId ? { ...k, ...patch } : k)),
    });
  };

  const handleRemoveKeyframe = (kfId: string) => {
    onUpdateClip(clip.id, {
      keyframes: keyframes.filter((k) => k.id !== kfId),
    });
    if (selectedKfId === kfId) setSelectedKfId(null);
  };

  const handleDetachOriginalAudio = async () => {
    if (!asset || asset.type !== 'video' || !onDetachAudioToVoiceover) return;
    setDetachingAudio(true);
    setDetachNote(null);
    try {
      const extracted = await extractAudioSliceAsWavBase64(
        asset.url,
        clip.trimStart,
        clip.duration
      );
      if (!extracted?.hasAudio || !extracted.base64) {
        setDetachNote('该视频片段未检测到可分离音轨');
        return;
      }
      const detachedDur = Number(Math.max(0.5, clip.duration).toFixed(2));
      const cue: VoiceoverCue = {
        id: `detached-${clip.id}-${Date.now()}`,
        startTime: Number(clipStartTime.toFixed(2)),
        duration: detachedDur,
        audioDurationSec: detachedDur,
        text: `原声 · ${clip.label}`,
        audioBase64: extracted.base64,
        mimeType: extracted.mimeType || 'audio/wav',
        voiceName: 'Kore',
        source: 'upload',
        clonedVoiceName: '视频原声',
      };
      onUpdateClip(clip.id, { audioMuted: true, audioDetached: true });
      onDetachAudioToVoiceover(cue);
      setDetachNote('已将原声分离到配音轨并静音原画面');
    } catch {
      setDetachNote('原声分离失败（视频无音轨或跨域受限）');
    } finally {
      setDetachingAudio(false);
    }
  };

  // Build SVG path for speed curve mini-preview
  const curveSvgPoints = activeCurveDef.points
    .map(([t, spd]) => {
      const x = 6 + t * 148;
      const y = 34 - ((Math.min(3, Math.max(0.2, spd)) - 0.2) / 2.8) * 28;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-3 pt-1">
      {/* 1. Reverse & Original Audio Detach / Mute */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-zinc-300 flex items-center gap-1.5">
            <Rewind className="w-3.5 h-3.5 text-rose-400" />
            <span>{tx('倒放与原声控制', 'Reverse and original audio')}</span>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={asset?.type !== 'video'}
            onClick={() => onUpdateClip(clip.id, { reversed: !clip.reversed })}
            className={`px-2 py-1.5 rounded-md border text-[10px] font-medium flex items-center justify-center gap-1 transition-colors disabled:opacity-40 ${
              clip.reversed
                ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            <Rewind className="w-3 h-3" />
            <span>{clip.reversed ? tx('已开启倒放', 'Reversed') : tx('画面倒放', 'Reverse')}</span>
          </button>
          <button
            type="button"
            disabled={asset?.type !== 'video'}
            onClick={() => onUpdateClip(clip.id, { audioMuted: !clip.audioMuted })}
            className={`px-2 py-1.5 rounded-md border text-[10px] font-medium flex items-center justify-center gap-1 transition-colors disabled:opacity-40 ${
              clip.audioMuted
                ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            {clip.audioMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            <span>{clip.audioMuted ? tx('原声已静音', 'Original muted') : tx('静音原声', 'Mute original')}</span>
          </button>
        </div>

        {asset?.type === 'video' && onDetachAudioToVoiceover && (
          <button
            type="button"
            disabled={detachingAudio}
            onClick={() => void handleDetachOriginalAudio()}
            className="w-full py-1.5 rounded-md border border-cyan-500/35 bg-cyan-950/35 hover:bg-cyan-900/45 text-[10px] font-medium text-cyan-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {detachingAudio ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <AudioLines className="w-3 h-3" />
            )}
            <span>{clip.audioDetached ? '重新分离原声到音轨' : '一键分离原声到音轨'}</span>
          </button>
        )}
        {detachNote && <p className="text-[10px] text-cyan-300/90">{detachNote}</p>}
      </div>

      {/* 2. Curve Speed Ramping */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-zinc-300 flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            <span>{tx('曲线变速', 'Speed curve')}</span>
          </span>
          <span className="text-[10px] text-amber-300">{tx(activeCurveDef.label, SPEED_CURVE_EN[activeCurveDef.id] ?? activeCurveDef.label)}</span>
        </div>

        <svg
          viewBox="0 0 160 40"
          className="w-full h-9 rounded bg-zinc-950/90 border border-zinc-800/80"
          aria-hidden="true"
        >
          <line x1="6" y1="26" x2="154" y2="26" stroke="#27272a" strokeDasharray="3 3" strokeWidth="1" />
          <polyline
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={curveSvgPoints}
          />
        </svg>

        <div className="grid grid-cols-4 gap-1">
          {SPEED_CURVE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.desc}
              onClick={() =>
                onUpdateClip(clip.id, { speedCurve: preset.id as SpeedCurvePreset })
              }
              className={`py-1 px-1 rounded text-[10px] font-medium border transition-colors truncate ${
                activeCurve === preset.id
                  ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tx(preset.label, SPEED_CURVE_EN[preset.id] ?? preset.label)}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Keyframe Animation */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-zinc-300 flex items-center gap-1.5">
            <Diamond className="w-3.5 h-3.5 text-cyan-400" />
            <span>{tx('关键帧动画', 'Keyframes')} ({keyframes.length})</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddKeyframeAtPlayhead}
              className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-medium transition-colors"
            >
              {tx('+ 打点', '+ Mark')}
            </button>
            {keyframes.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateClip(clip.id, { keyframes: [] })}
                className="text-[10px] text-zinc-500 hover:text-red-400"
              >
                清空
              </button>
            )}
          </div>
        </div>

        {/* Mini Keyframe Rail */}
        <div className="relative h-5 rounded bg-zinc-950 border border-zinc-800/80 flex items-center px-2">
          <div className="w-full h-px bg-zinc-700" />
          <div
            className="absolute top-0.5 bottom-0.5 w-0.5 bg-rose-500 pointer-events-none"
            style={{ left: `${Math.min(98, Math.max(2, localRatio * 100))}%` }}
          />
          {keyframes.map((kf) => (
            <button
              key={kf.id}
              type="button"
              title={`关键帧 ${Math.round(kf.timeRatio * 100)}% · 缩放 ${Math.round(kf.scale * 100)}%`}
              onClick={() => {
                setSelectedKfId(kf.id);
                onSeek(clipStartTime + kf.timeRatio * clip.duration);
              }}
              style={{ left: `${Math.min(96, Math.max(4, kf.timeRatio * 100))}%` }}
              className={`absolute -translate-x-1/2 w-2.5 h-2.5 rotate-45 border transition-transform hover:scale-125 ${
                selectedKf?.id === kf.id
                  ? 'bg-cyan-300 border-white scale-110'
                  : 'bg-cyan-600 border-cyan-200'
              }`}
            />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => handleApplyKeyframePreset('zoom-in')}
            className="py-1 rounded border border-zinc-800 bg-zinc-900 hover:border-cyan-500/50 text-[10px] text-zinc-300"
          >
            平滑推进
          </button>
          <button
            type="button"
            onClick={() => handleApplyKeyframePreset('zoom-out')}
            className="py-1 rounded border border-zinc-800 bg-zinc-900 hover:border-cyan-500/50 text-[10px] text-zinc-300"
          >
            平滑拉远
          </button>
          <button
            type="button"
            onClick={() => handleApplyKeyframePreset('pan')}
            className="py-1 rounded border border-zinc-800 bg-zinc-900 hover:border-cyan-500/50 text-[10px] text-zinc-300"
          >
            横向推镜
          </button>
        </div>

        {selectedKf && (
          <div className="pt-1.5 border-t border-zinc-800/80 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-zinc-400">
              <span>选中关键帧 ({Math.round(selectedKf.timeRatio * 100)}%)</span>
              <button
                type="button"
                onClick={() => handleRemoveKeyframe(selectedKf.id)}
                className="text-red-400 hover:text-red-300 flex items-center gap-0.5"
              >
                <Trash2 className="w-2.5 h-2.5" />
                <span>删除此点</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>缩放</span>
                  <span className="font-mono-nums">{Math.round(selectedKf.scale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.0}
                  step={0.04}
                  value={selectedKf.scale}
                  onChange={(e) =>
                    handleUpdateKeyframe(selectedKf.id, { scale: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>透明度</span>
                  <span className="font-mono-nums">{Math.round(selectedKf.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={selectedKf.opacity}
                  onChange={(e) =>
                    handleUpdateKeyframe(selectedKf.id, { opacity: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>水平位移</span>
                  <span className="font-mono-nums">{selectedKf.offsetX}%</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={1}
                  value={selectedKf.offsetX}
                  onChange={(e) =>
                    handleUpdateKeyframe(selectedKf.id, { offsetX: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>垂直位移</span>
                  <span className="font-mono-nums">{selectedKf.offsetY}%</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={1}
                  value={selectedKf.offsetY}
                  onChange={(e) =>
                    handleUpdateKeyframe(selectedKf.id, { offsetY: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Chroma Key (Green/Blue Screen) & Portrait Beauty */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-emerald-400" />
            <span>{tx('智能色度抠像（绿幕去背）', 'Chroma key')}</span>
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateClip(clip.id, {
                chromaKey: { ...chroma, enabled: !chroma.enabled },
              })
            }
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
              chroma.enabled
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {chroma.enabled ? tx('已开启', 'On') : tx('开启', 'Off')}
          </button>
        </div>

        {chroma.enabled && (
          <div className="space-y-2 pt-1 border-t border-zinc-800/80">
            <div className="flex items-center gap-1.5">
              {CHROMA_PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() =>
                    onUpdateClip(clip.id, { chromaKey: { ...chroma, color: c.hex } })
                  }
                  className={`px-2 py-1 rounded border text-[10px] flex items-center gap-1 ${
                    chroma.color === c.hex
                      ? 'border-emerald-400 bg-emerald-950/60 text-emerald-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/30"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{tx(c.labelZh, c.labelEn)}</span>
                </button>
              ))}
              <input
                type="color"
                aria-label="自定义抠像颜色"
                value={chroma.color}
                onChange={(e) =>
                  onUpdateClip(clip.id, { chromaKey: { ...chroma, color: e.target.value } })
                }
                className="w-6 h-6 rounded bg-transparent border border-zinc-700 cursor-pointer ml-auto"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>抠像容差</span>
                  <span className="font-mono-nums">{Math.round(chroma.similarity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.08}
                  max={0.55}
                  step={0.02}
                  value={chroma.similarity}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      chromaKey: { ...chroma, similarity: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-emerald-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>边缘羽化</span>
                  <span className="font-mono-nums">{Math.round(chroma.smoothness * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.02}
                  max={0.3}
                  step={0.02}
                  value={chroma.smoothness}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      chromaKey: { ...chroma, smoothness: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-emerald-400"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-zinc-400">替换背景色</span>
              <div className="flex items-center gap-1.5">
                {(['gradient', 'solid'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onUpdateClip(clip.id, {
                        chromaKey: { ...chroma, replaceBgMode: mode },
                      })
                    }
                    className={`px-2 py-0.5 rounded border ${
                      (chroma.replaceBgMode ?? 'gradient') === mode
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                        : 'border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {mode === 'gradient' ? '演播室渐变' : '纯色'}
                  </button>
                ))}
                <input
                  type="color"
                  aria-label="替换背景颜色"
                  value={chroma.replaceBgColor || '#131926'}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      chromaKey: { ...chroma, replaceBgColor: e.target.value },
                    })
                  }
                  className="w-5 h-5 rounded bg-transparent border border-zinc-700 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-zinc-800/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5 text-pink-400" />
              <span>{tx('基础人像美颜（磨皮/提亮）', 'Face smooth')}</span>
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(clip.id, {
                  beauty: { ...beauty, enabled: !beauty.enabled },
                })
              }
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                beauty.enabled
                  ? 'bg-pink-600 text-white'
                  : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {beauty.enabled ? tx('已开启', 'On') : tx('开启', 'Off')}
            </button>
          </div>
          {beauty.enabled && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>磨皮</span>
                  <span className="font-mono-nums">{Math.round(beauty.smooth * 100)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={beauty.smooth}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      beauty: { ...beauty, smooth: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-pink-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>提亮</span>
                  <span className="font-mono-nums">{Math.round(beauty.brighten * 100)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={beauty.brighten}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      beauty: { ...beauty, brighten: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-pink-400"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>红润</span>
                  <span className="font-mono-nums">{Math.round(beauty.rosy * 100)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={beauty.rosy}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      beauty: { ...beauty, rosy: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-pink-400"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
