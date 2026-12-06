import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, Sliders, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import type { AudioConfig, MasterEqBandId, MasterEqPresetId } from '../types/studio';
import {
  computeEqFrequencyResponse,
  formatEqDb,
  formatMasterVolumePercent,
  MASTER_EQ_BAND_DEFS,
  MASTER_EQ_MAX_DB,
  MASTER_EQ_MIN_DB,
  MASTER_EQ_PRESETS,
  MASTER_VOLUME_DEFAULT,
  MASTER_VOLUME_MAX,
  MASTER_VOLUME_MIN,
  matchMasterEqPresetId,
  OPTIMAL_DEFAULT_EQ_BANDS,
  resolveMasterAudioSettings,
} from '../utils/masterAudioEq';

interface MasterAudioPopoverProps {
  audio: AudioConfig;
  isMuted: boolean;
  onToggleMute: () => void;
  onSetMuted: (muted: boolean) => void;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
}

const QUICK_VOLUME_STOPS = [
  { label: '50%', value: 0.5 },
  { label: '100%', value: 1.0 },
  { label: '125%', value: 1.25 },
  { label: '150%', value: 1.5 },
] as const;

const POPOVER_WIDTH = 348;

export function MasterAudioPopover({
  audio,
  isMuted,
  onToggleMute,
  onSetMuted,
  onUpdateAudio,
}: MasterAudioPopoverProps) {
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ left: number; bottom: number }>({
    left: 16,
    bottom: 80,
  });
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const resolved = useMemo(() => resolveMasterAudioSettings(audio), [audio]);

  const effectiveMuted = isMuted || resolved.masterVolume <= 0.001;

  const updatePopoverPosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const preferredLeft = rect.left + rect.width / 2 - POPOVER_WIDTH / 2;
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - POPOVER_WIDTH - 12, preferredLeft)
    );
    const bottomOffset = Math.max(12, window.innerHeight - rect.top + 10);
    setPopoverPos({ left: clampedLeft, bottom: bottomOffset });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const handleResizeOrScroll = () => updatePopoverPosition();
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        (popoverRef.current?.contains(target) || triggerRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const responseSamples = useMemo(
    () => computeEqFrequencyResponse(resolved.bands, resolved.masterEqEnabled, 56),
    [resolved.bands, resolved.masterEqEnabled]
  );

  // SVG plot geometry (viewBox 316 x 76)
  const svgW = 316;
  const svgH = 76;
  const padX = 8;
  const padY = 8;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;
  const dbSpan = 14; // +/- 14 dB full vertical range

  const dbToY = (db: number) => {
    const clamped = Math.max(-dbSpan, Math.min(dbSpan, db));
    return padY + ((dbSpan - clamped) / (dbSpan * 2)) * plotH;
  };

  const zeroY = dbToY(0);

  const curvePath = useMemo(() => {
    if (responseSamples.length === 0) return '';
    return responseSamples
      .map((pt, idx) => {
        const x = padX + pt.xNorm * plotW;
        const y = dbToY(pt.gainDb);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [responseSamples]);

  const areaPath = useMemo(() => {
    if (!curvePath || responseSamples.length === 0) return '';
    const firstX = padX + responseSamples[0].xNorm * plotW;
    const lastX = padX + responseSamples[responseSamples.length - 1].xNorm * plotW;
    return `${curvePath} L ${lastX.toFixed(1)} ${zeroY.toFixed(1)} L ${firstX.toFixed(1)} ${zeroY.toFixed(1)} Z`;
  }, [curvePath, responseSamples, zeroY]);

  const bandDots = useMemo(() => {
    const logMin = Math.log(30);
    const logMax = Math.log(16000);
    return MASTER_EQ_BAND_DEFS.map((def) => {
      const xNorm = (Math.log(def.frequencyHz) - logMin) / (logMax - logMin);
      const gain = resolved.masterEqEnabled ? resolved.bands[def.id] : 0;
      return {
        id: def.id,
        x: padX + xNorm * plotW,
        y: dbToY(gain),
      };
    });
  }, [resolved.bands, resolved.masterEqEnabled]);

  const activePresetInfo = useMemo(
    () => MASTER_EQ_PRESETS.find((p) => p.id === resolved.masterEqPresetId),
    [resolved.masterEqPresetId]
  );

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Number(
      Math.max(MASTER_VOLUME_MIN, Math.min(MASTER_VOLUME_MAX, nextVol)).toFixed(2)
    );
    if (clamped > 0 && isMuted) {
      onSetMuted(false);
    }
    onUpdateAudio({ masterVolume: clamped });
  };

  const handleToggleMuteClick = () => {
    if (effectiveMuted) {
      onSetMuted(false);
      if (resolved.masterVolume <= 0.001) {
        onUpdateAudio({ masterVolume: MASTER_VOLUME_DEFAULT });
      }
      return;
    }
    onToggleMute();
  };

  const handleSelectPreset = (presetId: Exclude<MasterEqPresetId, 'custom'>) => {
    const preset = MASTER_EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateAudio({
      masterEqEnabled: true,
      masterEqPresetId: preset.id,
      masterEqBands: { ...preset.bands },
    });
  };

  const handleBandChange = (bandId: MasterEqBandId, nextDb: number) => {
    const clamped = Number(
      Math.max(MASTER_EQ_MIN_DB, Math.min(MASTER_EQ_MAX_DB, nextDb)).toFixed(1)
    );
    const nextBands = {
      ...resolved.bands,
      [bandId]: clamped,
    };
    const matchedPreset = matchMasterEqPresetId(nextBands);
    onUpdateAudio({
      masterEqEnabled: true,
      masterEqPresetId: matchedPreset,
      masterEqBands: nextBands,
    });
  };

  const handleResetOptimalDefault = () => {
    onSetMuted(false);
    onUpdateAudio({
      masterVolume: MASTER_VOLUME_DEFAULT,
      masterEqEnabled: true,
      masterEqPresetId: 'optimal-default',
      masterEqBands: { ...OPTIMAL_DEFAULT_EQ_BANDS },
    });
  };

  const TriggerIcon = effectiveMuted
    ? VolumeX
    : resolved.masterVolume < 0.65
      ? Volume1
      : Volume2;

  return (
    <>
      <div
        ref={triggerRef}
        className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 border transition-colors ${
          open
            ? 'bg-zinc-800/90 border-rose-500/60'
            : 'bg-zinc-900/70 border-zinc-800/80 hover:border-zinc-700/90'
        }`}
      >
        <button
          type="button"
          onClick={handleToggleMuteClick}
          aria-label={effectiveMuted ? '取消静音' : '静音'}
          title={effectiveMuted ? '点击取消静音' : '点击静音'}
          className={`p-0.5 rounded transition-colors ${
            effectiveMuted
              ? 'text-rose-400 hover:bg-zinc-800'
              : 'text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800'
          }`}
        >
          <TriggerIcon className="w-3.5 h-3.5 shrink-0" />
        </button>

        <input
          type="range"
          aria-label="全局音量滑块"
          title={`全局音量 ${effectiveMuted ? '静音' : formatMasterVolumePercent(resolved.masterVolume)}（双击恢复 100%）`}
          min={MASTER_VOLUME_MIN}
          max={MASTER_VOLUME_MAX}
          step={0.05}
          value={isMuted ? 0 : resolved.masterVolume}
          onChange={(e) => handleVolumeChange(Number(e.target.value))}
          onDoubleClick={() => handleVolumeChange(MASTER_VOLUME_DEFAULT)}
          className="w-16 sm:w-[72px] h-1 accent-rose-500 cursor-pointer"
        />

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="总音量与内置均衡器"
          title="点击展开总音量与内置五段均衡器"
          className={`px-1 py-0.5 rounded text-xs flex items-center gap-1 transition-colors whitespace-nowrap ${
            open
              ? 'text-zinc-100'
              : effectiveMuted
                ? 'text-rose-400 hover:bg-zinc-800'
                : resolved.masterVolume > 1.05
                  ? 'text-amber-300 hover:bg-zinc-800'
                  : 'text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800'
          }`}
        >
          <span className="font-mono-nums text-[11px] min-w-[30px] text-right">
            {effectiveMuted ? '静音' : formatMasterVolumePercent(resolved.masterVolume)}
          </span>
          {resolved.masterEqEnabled && !effectiveMuted && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
              title="内置均衡器已启用"
            />
          )}
        </button>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="整片总音量与内置均衡器"
            style={{
              position: 'fixed',
              left: `${popoverPos.left}px`,
              bottom: `${popoverPos.bottom}px`,
              width: `${POPOVER_WIDTH}px`,
            }}
            className="z-50 rounded-xl border border-zinc-700/90 bg-[#11141B]/98 backdrop-blur-md shadow-2xl p-3.5 text-zinc-100 space-y-3"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sliders className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 leading-tight">
                    总音量与内置均衡器
                  </div>
                  <div className="text-[10px] text-zinc-400 leading-tight mt-0.5">
                    作用于整片配音、BGM 与音效，实时预览并同步导出
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭音量与均衡器面板"
                className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Master Volume Control */}
            <div className="rounded-lg border border-zinc-800 bg-[#0B0D10] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMuteClick}
                    title={effectiveMuted ? '取消静音' : '一键静音'}
                    className={`p-1 rounded transition-colors ${
                      effectiveMuted
                        ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                        : 'bg-zinc-800/80 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {effectiveMuted ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <span className="text-[11px] font-medium text-zinc-200">整片总音量</span>
                </div>
                <span
                  className={`text-xs font-mono-nums font-semibold ${
                    effectiveMuted
                      ? 'text-rose-400'
                      : resolved.masterVolume > 1.05
                        ? 'text-amber-300'
                        : 'text-zinc-100'
                  }`}
                >
                  {effectiveMuted ? '已静音' : formatMasterVolumePercent(resolved.masterVolume)}
                </span>
              </div>

              <input
                type="range"
                aria-label="整片总音量"
                min={MASTER_VOLUME_MIN}
                max={MASTER_VOLUME_MAX}
                step={0.05}
                value={isMuted ? 0 : resolved.masterVolume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                onDoubleClick={() => handleVolumeChange(MASTER_VOLUME_DEFAULT)}
                className="w-full accent-rose-500 cursor-pointer h-1.5"
              />

              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={handleToggleMuteClick}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                    effectiveMuted
                      ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  静音
                </button>
                <div className="flex items-center gap-1">
                  {QUICK_VOLUME_STOPS.map((stop) => {
                    const active =
                      !effectiveMuted && Math.abs(resolved.masterVolume - stop.value) < 0.025;
                    return (
                      <button
                        key={stop.label}
                        type="button"
                        onClick={() => handleVolumeChange(stop.value)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono-nums border transition-colors ${
                          active
                            ? 'border-rose-500/70 bg-rose-500/15 text-rose-200 font-semibold'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {stop.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Built-in 5-Band Master Equalizer */}
            <div className="rounded-lg border border-zinc-800 bg-[#0B0D10] p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    内置五段均衡器 (EQ)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={resolved.masterEqEnabled}
                    aria-label="开启或关闭内置均衡器"
                    onClick={() =>
                      onUpdateAudio({ masterEqEnabled: !resolved.masterEqEnabled })
                    }
                    className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors ${
                      resolved.masterEqEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        resolved.masterEqEnabled ? 'translate-x-3' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleResetOptimalDefault}
                  title="恢复默认音量(100%)与黄金均衡函数比例"
                  className="text-[10px] text-zinc-400 hover:text-zinc-100 flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-zinc-800 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>恢复默认</span>
                </button>
              </div>

              {/* Preset Buttons */}
              <div className="grid grid-cols-5 gap-1">
                {MASTER_EQ_PRESETS.map((preset) => {
                  const isActive =
                    resolved.masterEqEnabled && resolved.masterEqPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`py-1 px-1 rounded text-[10px] font-medium border transition-colors truncate ${
                        isActive
                          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-[#12151C] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      {preset.labelZh}
                    </button>
                  );
                })}
              </div>

              <p className="text-[10px] text-zinc-400 leading-snug">
                {!resolved.masterEqEnabled
                  ? '均衡器已旁路（当前为原始直出）'
                  : resolved.masterEqPresetId === 'custom'
                    ? '自定义均衡曲线：已根据你的手动调节实时处理频响'
                    : activePresetInfo?.descriptionZh}
              </p>

              {/* Live Mathematical Biquad Frequency Response Curve */}
              <div className="rounded-md border border-zinc-800/90 bg-[#080A0E] px-1.5 py-1">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-[68px] block"
                  aria-label="均衡器频响曲线"
                >
                  <defs>
                    <linearGradient id="masterEqCurveFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={resolved.masterEqEnabled ? '#10b981' : '#71717a'}
                        stopOpacity="0.32"
                      />
                      <stop
                        offset="100%"
                        stopColor={resolved.masterEqEnabled ? '#10b981' : '#71717a'}
                        stopOpacity="0.02"
                      />
                    </linearGradient>
                  </defs>

                  {/* +6 dB, 0 dB, -6 dB reference lines */}
                  <line
                    x1={padX}
                    y1={dbToY(6)}
                    x2={svgW - padX}
                    y2={dbToY(6)}
                    stroke="#27272a"
                    strokeDasharray="2 3"
                    strokeWidth="0.8"
                  />
                  <line
                    x1={padX}
                    y1={zeroY}
                    x2={svgW - padX}
                    y2={zeroY}
                    stroke="#3f3f46"
                    strokeWidth="1"
                  />
                  <line
                    x1={padX}
                    y1={dbToY(-6)}
                    x2={svgW - padX}
                    y2={dbToY(-6)}
                    stroke="#27272a"
                    strokeDasharray="2 3"
                    strokeWidth="0.8"
                  />

                  {/* Filled response region */}
                  <path d={areaPath} fill="url(#masterEqCurveFill)" />

                  {/* Main response stroke */}
                  <path
                    d={curvePath}
                    fill="none"
                    stroke={resolved.masterEqEnabled ? '#34d399' : '#71717a'}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />

                  {/* 5 band control points */}
                  {bandDots.map((dot) => (
                    <circle
                      key={dot.id}
                      cx={dot.x}
                      cy={dot.y}
                      r="2.8"
                      fill={resolved.masterEqEnabled ? '#10b981' : '#52525b'}
                      stroke="#090b10"
                      strokeWidth="1.2"
                    />
                  ))}
                </svg>
              </div>

              {/* 5-Band Sliders */}
              <div className={`space-y-1.5 ${resolved.masterEqEnabled ? '' : 'opacity-55'}`}>
                {MASTER_EQ_BAND_DEFS.map((def) => {
                  const val = resolved.bands[def.id];
                  return (
                    <div
                      key={def.id}
                      className="grid grid-cols-[74px_1fr_48px] items-center gap-2"
                      title={`${def.freqLabel} ${def.labelZh}：${def.roleHintZh}`}
                    >
                      <div className="flex items-baseline justify-between gap-1 text-[10px]">
                        <span className="text-zinc-300 font-medium">{def.labelZh}</span>
                        <span className="font-mono-nums text-zinc-500">{def.freqLabel}</span>
                      </div>
                      <input
                        type="range"
                        aria-label={`${def.freqLabel} ${def.labelZh}`}
                        min={MASTER_EQ_MIN_DB}
                        max={MASTER_EQ_MAX_DB}
                        step={0.1}
                        value={val}
                        onChange={(e) => handleBandChange(def.id, Number(e.target.value))}
                        className="w-full accent-emerald-400 cursor-pointer h-1"
                      />
                      <span
                        className={`text-right text-[10px] font-mono-nums ${
                          Math.abs(val) < 0.05
                            ? 'text-zinc-500'
                            : val > 0
                              ? 'text-emerald-300'
                              : 'text-sky-300'
                        }`}
                      >
                        {formatEqDb(val)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="text-[10px] text-zinc-500 flex items-center justify-between">
              <span>内置防爆音软限幅保护（-1.2 dB）</span>
              <span className="font-mono-nums">
                {resolved.masterEqEnabled ? 'EQ ON' : 'EQ OFF'}
              </span>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
