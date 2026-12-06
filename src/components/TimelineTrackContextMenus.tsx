import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  Music,
  Play,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioConfig,
  BgmPreset,
  SfxEvent,
  SfxType,
  SubtitleSegment,
  SubtitleStyle,
} from '../types/studio';
import { BGM_CATALOG, SFX_CATALOG } from '../utils/audioCatalog';
import { useUiText } from '../utils/i18n';

const VIEWPORT_PAD = 12;

function useClampedPopover(
  x: number,
  y: number,
  defaultW: number,
  defaultH: number,
  onClose: () => void
) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    const w = el?.offsetWidth || defaultW;
    const h = el?.offsetHeight || defaultH;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const left = Math.min(Math.max(VIEWPORT_PAD, x), Math.max(VIEWPORT_PAD, vw - w - VIEWPORT_PAD));
    const preferredTop = y + h + VIEWPORT_PAD > vh ? y - h - 8 : y;
    const top = Math.min(Math.max(VIEWPORT_PAD, preferredTop), Math.max(VIEWPORT_PAD, vh - h - VIEWPORT_PAD));
    setPos({ left, top });
  }, [x, y, defaultW, defaultH]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return { ref, pos };
}

const SUBTITLE_STYLE_OPTIONS: Array<{ id: SubtitleStyle; zh: string; en: string }> = [
  { id: 'douyin-yellow', zh: '抖音黄字', en: 'Douyin yellow' },
  { id: 'xiaohongshu-card', zh: '小红书卡', en: 'RED card' },
  { id: 'tiktok-pill', zh: 'TikTok胶囊', en: 'TikTok pill' },
  { id: 'instagram-bold', zh: 'IG粗体', en: 'IG bold' },
  { id: 'facebook-cinema', zh: '电影字幕', en: 'Cinema' },
  { id: 'minimal-clean', zh: '极简白字', en: 'Clean white' },
];

const SUBTITLE_POS_OPTIONS: Array<{ id: SubtitleSegment['position']; zh: string; en: string }> = [
  { id: 'bottom', zh: '底部', en: 'Bottom' },
  { id: 'center', zh: '居中', en: 'Center' },
  { id: 'upper', zh: '顶部', en: 'Top' },
];

interface SubtitleContextMenuProps {
  subtitle: SubtitleSegment;
  x: number;
  y: number;
  onUpdateSubtitle: (id: string, patch: Partial<SubtitleSegment>) => void;
  onDeleteSubtitle: (id: string) => void;
  onClose: () => void;
}

export function SubtitleContextMenu({
  subtitle,
  x,
  y,
  onUpdateSubtitle,
  onDeleteSubtitle,
  onClose,
}: SubtitleContextMenuProps) {
  const { tx } = useUiText();
  const { ref, pos } = useClampedPopover(x, y, 310, 290, onClose);
  const [text, setText] = useState(subtitle.text);

  const handleSaveText = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (trimmed) {
      onUpdateSubtitle(subtitle.id, { text: trimmed });
    }
    onClose();
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={tx('编辑字幕', 'Edit caption')}
      style={{ left: `${pos.left}px`, top: `${pos.top}px`, width: '310px' }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 rounded-xl border border-zinc-700/90 bg-[#121620] shadow-2xl shadow-black/75 p-2.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
        <div className="flex items-center gap-1.5 min-w-0">
          <Type className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-[11px] font-semibold text-zinc-100 truncate">
            {tx('修改字幕', 'Edit caption')} · {subtitle.startTime.toFixed(1)}s ({subtitle.duration.toFixed(1)}s)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form onSubmit={handleSaveText} className="space-y-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSaveText();
            }
          }}
          rows={2}
          autoFocus
          placeholder={tx('输入字幕内容（回车保存）', 'Caption text (Enter to save)')}
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-400 resize-none"
        />

        <div className="space-y-1">
          <div className="text-[10px] text-zinc-400">{tx('字幕样式', 'Style')}</div>
          <div className="grid grid-cols-3 gap-1">
            {SUBTITLE_STYLE_OPTIONS.map((opt) => {
              const active = subtitle.style === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSubtitle(subtitle.id, { style: opt.id })}
                  className={`py-1 px-1.5 rounded border text-[10px] truncate transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100 font-medium'
                      : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {tx(opt.zh, opt.en)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-zinc-400 mr-0.5">{tx('位置', 'Place')}</span>
            {SUBTITLE_POS_OPTIONS.map((opt) => {
              const active = subtitle.position === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSubtitle(subtitle.id, { position: opt.id })}
                  className={`px-2 py-0.5 rounded border text-[10px] transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {tx(opt.zh, opt.en)}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              title={tx('缩短时长 0.3 秒', 'Shorter by 0.3s')}
              onClick={() =>
                onUpdateSubtitle(subtitle.id, {
                  duration: Math.max(0.5, Number((subtitle.duration - 0.3).toFixed(2))),
                })
              }
              className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-zinc-200"
            >
              -0.3s
            </button>
            <button
              type="button"
              title={tx('延长时长 0.3 秒', 'Longer by 0.3s')}
              onClick={() =>
                onUpdateSubtitle(subtitle.id, {
                  duration: Number((subtitle.duration + 0.3).toFixed(2)),
                })
              }
              className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-zinc-200"
            >
              +0.3s
            </button>
          </div>
        </div>

        <div className="pt-1.5 border-t border-zinc-800/80 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => {
              onDeleteSubtitle(subtitle.id);
              onClose();
            }}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-red-950/70 hover:text-red-200 text-[11px] font-medium text-zinc-300 flex items-center gap-1 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>{tx('删除字幕', 'Delete caption')}</span>
          </button>
          <button
            type="submit"
            disabled={!text.trim()}
            className="flex-1 py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[11px] font-semibold text-zinc-950 flex items-center justify-center gap-1 transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{tx('保存字幕修改', 'Save caption')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

interface BgmTrackContextMenuProps {
  audio: AudioConfig;
  bgmMuted: boolean;
  x: number;
  y: number;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onUploadAudio: (file: File) => void;
  onToggleBgmMute: () => void;
  onPreviewBgm?: (preset: BgmPreset, bpm: number, volume?: number) => void;
  onClose: () => void;
}

export function BgmTrackContextMenu({
  audio,
  bgmMuted,
  x,
  y,
  onUpdateAudio,
  onUploadAudio,
  onToggleBgmMute,
  onPreviewBgm,
  onClose,
}: BgmTrackContextMenuProps) {
  const { ref, pos } = useClampedPopover(x, y, 326, 360, onClose);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const currentTrackLabel = audio.customAudioName
    ? `自定义音乐：${audio.customAudioName}`
    : audio.bgmPreset === 'none'
      ? '无背景音乐'
      : BGM_CATALOG.find((b) => b.id === audio.bgmPreset)?.label ?? audio.bgmPreset;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="配乐轨右键菜单"
      style={{ left: `${pos.left}px`, top: `${pos.top}px`, width: '326px' }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 rounded-xl border border-zinc-700/90 bg-[#121620] shadow-2xl shadow-black/75 p-2.5 space-y-2.5"
    >
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onUploadAudio(file);
            onClose();
          }
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
        <div className="flex items-center gap-1.5 min-w-0">
          <Music className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-zinc-100">配乐与自定义音乐</div>
            <div className="text-[10px] text-zinc-400 truncate">{currentTrackLabel}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Upload own music button */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex-1 py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>上传本地音乐（MP3/WAV/M4A）</span>
        </button>
        {audio.customAudioUrl && (
          <button
            type="button"
            title="移除自定义音乐，恢复内置配乐"
            onClick={() =>
              onUpdateAudio({ customAudioUrl: undefined, customAudioName: undefined })
            }
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Volume & Mute */}
      <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[#0B0D10] border border-zinc-800">
        <button
          type="button"
          onClick={onToggleBgmMute}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
          title={bgmMuted ? '取消静音' : '静音配乐'}
        >
          {bgmMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
        </button>
        <span className="text-[10px] text-zinc-400 shrink-0">配乐音量</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round((audio.volume ?? 0.65) * 100)}
          onChange={(e) => onUpdateAudio({ volume: Number(e.target.value) / 100 })}
          className="flex-1 accent-rose-500 h-1.5 cursor-pointer"
        />
        <span className="text-[10px] font-mono-nums text-zinc-300 w-8 text-right">
          {Math.round((audio.volume ?? 0.65) * 100)}%
        </span>
      </div>

      {/* Built-in BGM Catalog */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px] text-zinc-400">
          <span>快速切换无版权内置配乐</span>
          <button
            type="button"
            onClick={() =>
              onUpdateAudio({
                bgmPreset: 'none',
                customAudioUrl: undefined,
                customAudioName: undefined,
              })
            }
            className="text-zinc-400 hover:text-zinc-200"
          >
            关闭配乐
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
          {BGM_CATALOG.map((track) => {
            const active = !audio.customAudioUrl && audio.bgmPreset === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => {
                  onUpdateAudio({
                    bgmPreset: track.id,
                    bpm: track.bpm,
                    customAudioUrl: undefined,
                    customAudioName: undefined,
                  });
                  onPreviewBgm?.(track.id, track.bpm, audio.volume);
                }}
                className={`px-2 py-1.5 rounded-lg border text-left transition-colors ${
                  active
                    ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                    : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <div className="text-[11px] font-medium truncate">{track.label}</div>
                <div className="text-[9px] text-zinc-400 font-mono-nums">{track.bpm} BPM</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface SfxContextMenuProps {
  event: SfxEvent;
  x: number;
  y: number;
  onPreviewSfx?: (type: SfxType, volume?: number) => void;
  onUpdateSfxEvent?: (id: string, patch: Partial<SfxEvent>) => void;
  onRemoveSfxEvent?: (id: string) => void;
  onClose: () => void;
}

export function SfxContextMenu({
  event,
  x,
  y,
  onPreviewSfx,
  onUpdateSfxEvent,
  onRemoveSfxEvent,
  onClose,
}: SfxContextMenuProps) {
  const { ref, pos } = useClampedPopover(x, y, 286, 270, onClose);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="音效节点菜单"
      style={{ left: `${pos.left}px`, top: `${pos.top}px`, width: '286px' }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 rounded-xl border border-zinc-700/90 bg-[#121620] shadow-2xl shadow-black/75 p-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
        <div className="flex items-center gap-1.5 min-w-0">
          <Volume2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="text-[11px] font-semibold text-zinc-100 truncate">
            音效 · {event.name} ({event.time.toFixed(2)}s)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        <div className="text-[10px] text-zinc-400">快速更换音效类型</div>
        <div className="grid grid-cols-3 gap-1 max-h-40 overflow-y-auto pr-0.5">
          {SFX_CATALOG.map((item) => {
            const active = event.type === item.type;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => {
                  onUpdateSfxEvent?.(event.id, {
                    type: item.type,
                    name: item.label,
                    duration: item.duration,
                  });
                  onPreviewSfx?.(item.type, event.volume);
                }}
                className={`px-1.5 py-1 rounded border text-[10px] truncate transition-colors ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 font-medium'
                    : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-1.5 border-t border-zinc-800/80 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPreviewSfx?.(event.type, event.volume)}
          className="flex-1 py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1"
        >
          <Play className="w-3 h-3 text-cyan-300" />
          <span>试听</span>
        </button>
        {onRemoveSfxEvent && (
          <button
            type="button"
            onClick={() => {
              onRemoveSfxEvent(event.id);
              onClose();
            }}
            className="flex-1 py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-red-950/70 hover:text-red-200 text-[11px] font-medium text-zinc-300 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>删除音效</span>
          </button>
        )}
      </div>
    </div>
  );
}
