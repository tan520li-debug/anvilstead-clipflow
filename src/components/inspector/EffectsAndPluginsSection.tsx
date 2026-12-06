import {
  Activity,
  Clapperboard,
  Film,
  Flame,
  Hash,
  Heart,
  Layers,
  Sparkles,
  Tv,
  Wand2,
} from 'lucide-react';
import type {
  PlatformCopy,
  TimelineClip,
  ViralPluginBundleId,
  ViralPluginsConfig,
  VisualEffectType,
} from '../../types/studio';
import {
  VISUAL_EFFECT_CATALOG,
  VISUAL_EFFECT_LABELS,
  VIRAL_PLUGIN_BUNDLES,
  countEnabledViralPlugins,
  getViralPluginBundleConfig,
} from '../../utils/effectsCatalog';

interface EffectsAndPluginsSectionProps {
  selectedClip: TimelineClip | null;
  clipsCount: number;
  viralPlugins?: ViralPluginsConfig;
  copy?: PlatformCopy;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onBatchApplyVisualEffect: (effect: VisualEffectType, intensity: number) => void;
  onUpdateViralPlugins: (nextConfig: ViralPluginsConfig) => void;
}

function PluginSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
        checked ? 'bg-rose-600 border-rose-500' : 'bg-zinc-800 border-zinc-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function EffectsAndPluginsSection({
  selectedClip,
  clipsCount,
  viralPlugins,
  copy,
  onUpdateClip,
  onBatchApplyVisualEffect,
  onUpdateViralPlugins,
}: EffectsAndPluginsSectionProps) {
  const cfg: ViralPluginsConfig = viralPlugins ?? {};
  const enabledCount = countEnabledViralPlugins(cfg);
  const currentEffect: VisualEffectType = selectedClip?.visualEffect ?? 'none';
  const currentIntensity = selectedClip?.visualEffectIntensity ?? 0.7;

  const patchConfig = (patch: Partial<ViralPluginsConfig>) => {
    onUpdateViralPlugins({
      ...cfg,
      ...patch,
    });
  };

  const applyBundle = (bundleId: ViralPluginBundleId) => {
    onUpdateViralPlugins(getViralPluginBundleConfig(bundleId));
  };

  return (
    <div className="space-y-5">
      {/* 1. Per-Clip Real-time Visual Effects (画面特效) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <h3 className="text-xs font-semibold text-zinc-100">画面氛围特效</h3>
          </div>
          <span className="text-[11px] text-zinc-400 font-medium truncate">
            {selectedClip ? VISUAL_EFFECT_LABELS[currentEffect] : '未选中片段'}
          </span>
        </div>

        {!selectedClip ? (
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-3 text-[11px] text-zinc-500">
            在下方时间线选中任意片段，即可实时叠加 10 款画面特效。
          </div>
        ) : (
          <>
            <div
              className="grid grid-cols-2 gap-1.5"
              role="radiogroup"
              aria-label="片段画面特效"
            >
              {VISUAL_EFFECT_CATALOG.map((item) => {
                const isActive = currentEffect === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() =>
                      onUpdateClip(selectedClip.id, {
                        visualEffect: item.id,
                        visualEffectIntensity: selectedClip.visualEffectIntensity ?? 0.7,
                      })
                    }
                    className={`rounded-lg border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      isActive
                        ? 'border-rose-500 bg-rose-500/12 text-rose-100'
                        : 'border-zinc-800/90 bg-[#0B0D10] text-zinc-300 hover:border-zinc-700 hover:text-white'
                    }`}
                  >
                    <div
                      className={`h-4 w-full rounded mb-1.5 bg-gradient-to-r ${item.accentGradient} border border-white/10`}
                    />
                    <div className="text-[11px] font-semibold leading-tight">{item.label}</div>
                    <div className="text-[10px] text-zinc-500 leading-tight mt-0.5 truncate">
                      {item.hint}
                    </div>
                  </button>
                );
              })}
            </div>

            {currentEffect !== 'none' && (
              <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="vfx-intensity" className="text-zinc-400">
                    特效强度
                  </label>
                  <span className="font-mono-nums text-rose-300">
                    {Math.round(currentIntensity * 100)}%
                  </span>
                </div>
                <input
                  id="vfx-intensity"
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={currentIntensity}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      visualEffectIntensity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-rose-500"
                />
              </div>
            )}

            {clipsCount > 1 && (
              <button
                type="button"
                onClick={() => onBatchApplyVisualEffect(currentEffect, currentIntensity)}
                className="w-full py-1.5 px-2.5 rounded-lg border border-zinc-800 bg-[#0B0D10] hover:bg-zinc-900 hover:border-zinc-700 text-[11px] font-medium text-zinc-300 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-zinc-400" />
                <span>将「{VISUAL_EFFECT_LABELS[currentEffect]}」应用到全部 {clipsCount} 段</span>
              </button>
            )}
          </>
        )}
      </section>

      {/* 2. Viral Short-Video Plugins (爆款小插件) */}
      <section className="border-t border-zinc-800/80 pt-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wand2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <h3 className="text-xs font-semibold text-zinc-100">爆款包装小插件</h3>
          </div>
          <span className="text-[11px] font-mono-nums text-zinc-400">
            已开启 {enabledCount}/7
          </span>
        </div>

        {/* One-Click Preset Bundles */}
        <div className="space-y-1.5">
          <div className="text-[10px] text-zinc-500">一键套用爆款插件组合（实时渲染并烧录导出）</div>
          <div className="grid grid-cols-2 gap-1.5">
            {VIRAL_PLUGIN_BUNDLES.map((bundle) => (
              <button
                key={bundle.id}
                type="button"
                onClick={() => applyBundle(bundle.id)}
                className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  bundle.id === 'none'
                    ? 'col-span-2 border-zinc-800/90 bg-[#0B0D10] hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    : 'border-zinc-800/90 bg-[#0B0D10] hover:border-amber-500/60 hover:bg-zinc-900/80 text-zinc-200'
                }`}
              >
                <div className="text-[11px] font-semibold leading-tight">{bundle.label}</div>
                <div className="text-[10px] text-zinc-500 leading-tight mt-0.5 truncate">
                  {bundle.desc}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Individual Plugin Switches & Lightweight Controls */}
        <div className="space-y-2">
          {/* 1. Completion Progress Bar */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Film className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">完播进度条</div>
                  <div className="text-[10px] text-zinc-500 truncate">提升观众耐心与完播率</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.progressBar?.enabled)}
                label="完播进度条"
                onToggle={() =>
                  patchConfig({
                    progressBar: {
                      enabled: !cfg.progressBar?.enabled,
                      position: cfg.progressBar?.position ?? 'top',
                      color: cfg.progressBar?.color ?? 'rose',
                    },
                  })
                }
              />
            </div>
            {cfg.progressBar?.enabled && (
              <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(['top', 'bottom'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() =>
                        patchConfig({
                          progressBar: { ...cfg.progressBar!, position: pos },
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                        cfg.progressBar?.position === pos
                          ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                          : 'border-zinc-800 bg-[#11141B] text-zinc-400'
                      }`}
                    >
                      {pos === 'top' ? '顶部' : '底部'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'rose', dot: 'bg-rose-500' },
                      { id: 'amber', dot: 'bg-amber-400' },
                      { id: 'cyan', dot: 'bg-cyan-400' },
                      { id: 'white', dot: 'bg-zinc-100' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`进度条颜色 ${c.id}`}
                      onClick={() =>
                        patchConfig({
                          progressBar: { ...cfg.progressBar!, color: c.id },
                        })
                      }
                      className={`w-4 h-4 rounded-full ${c.dot} transition-transform ${
                        cfg.progressBar?.color === c.id
                          ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0B0D10] scale-110'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2. Viral Hook Banner */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">顶部爆款钩子条</div>
                  <div className="text-[10px] text-zinc-500 truncate">黄金前 3 秒标题吸睛卡</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.hookBanner?.enabled)}
                label="顶部爆款钩子条"
                onToggle={() =>
                  patchConfig({
                    hookBanner: {
                      enabled: !cfg.hookBanner?.enabled,
                      style: cfg.hookBanner?.style ?? 'douyin-hot',
                      durationSec: cfg.hookBanner?.durationSec ?? 3.5,
                      text: cfg.hookBanner?.text,
                    },
                  })
                }
              />
            </div>
            {cfg.hookBanner?.enabled && (
              <div className="pt-2 border-t border-zinc-800/70 space-y-2">
                <input
                  type="text"
                  value={cfg.hookBanner.text ?? ''}
                  placeholder={copy?.hookOpening || copy?.title || '留空自动使用当前视频爆款钩子'}
                  onChange={(e) =>
                    patchConfig({
                      hookBanner: { ...cfg.hookBanner!, text: e.target.value },
                    })
                  }
                  className="w-full rounded bg-[#11141B] border border-zinc-800 px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'douyin-hot', label: '抖音热榜' },
                        { id: 'xhs-card', label: '奶油卡' },
                        { id: 'cinema-minimal', label: '极简' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          patchConfig({
                            hookBanner: { ...cfg.hookBanner!, style: s.id },
                          })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          cfg.hookBanner?.style === s.id
                            ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                            : 'border-zinc-800 bg-[#11141B] text-zinc-400'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      patchConfig({
                        hookBanner: {
                          ...cfg.hookBanner!,
                          durationSec: (cfg.hookBanner?.durationSec ?? 3.5) > 0 ? 0 : 3.5,
                        },
                      })
                    }
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono-nums border border-zinc-800 bg-[#11141B] text-zinc-300 hover:text-white shrink-0"
                  >
                    {(cfg.hookBanner.durationSec ?? 3.5) > 0 ? '仅前3.5s' : '全程常驻'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. REC Viewfinder */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Tv className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">REC 实时取景框</div>
                  <div className="text-[10px] text-zinc-500 truncate">呼吸红点 + 动态时码 + 机位标</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.recViewfinder?.enabled)}
                label="REC 实时取景框"
                onToggle={() =>
                  patchConfig({
                    recViewfinder: {
                      enabled: !cfg.recViewfinder?.enabled,
                      style: cfg.recViewfinder?.style ?? 'dv-rec',
                    },
                  })
                }
              />
            </div>
            {cfg.recViewfinder?.enabled && (
              <div className="pt-2 border-t border-zinc-800/70 flex items-center gap-1.5">
                {(
                  [
                    { id: 'dv-rec', label: '复古 DV 机' },
                    { id: 'cinema-cam', label: '电影摄影机 RAW' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      patchConfig({
                        recViewfinder: { ...cfg.recViewfinder!, style: st.id },
                      })
                    }
                    className={`flex-1 py-1 rounded text-[10px] font-medium border ${
                      cfg.recViewfinder?.style === st.id
                        ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                        : 'border-zinc-800 bg-[#11141B] text-zinc-400'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4. Cinema Letterbox / Film Frame */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Clapperboard className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">电影宽银幕 / 胶片框</div>
                  <div className="text-[10px] text-zinc-500 truncate">2.35:1 电影黑边或滚动胶片齿孔</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.cinemaLetterbox?.enabled)}
                label="电影宽银幕"
                onToggle={() =>
                  patchConfig({
                    cinemaLetterbox: {
                      enabled: !cfg.cinemaLetterbox?.enabled,
                      ratio: cfg.cinemaLetterbox?.ratio ?? '2.35:1',
                    },
                  })
                }
              />
            </div>
            {cfg.cinemaLetterbox?.enabled && (
              <div className="pt-2 border-t border-zinc-800/70 flex items-center gap-1.5">
                {(
                  [
                    { id: '2.35:1', label: '2.35:1 宽银幕' },
                    { id: 'film-frame', label: '动态胶片齿孔框' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      patchConfig({
                        cinemaLetterbox: { ...cfg.cinemaLetterbox!, ratio: r.id },
                      })
                    }
                    className={`flex-1 py-1 rounded text-[10px] font-medium border ${
                      cfg.cinemaLetterbox?.ratio === r.id
                        ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                        : 'border-zinc-800 bg-[#11141B] text-zinc-400'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 5. Audio Spectrum Visualizer */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">BPM 音频律动条</div>
                  <div className="text-[10px] text-zinc-500 truncate">随节拍与口播音量跳动</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.audioVisualizer?.enabled)}
                label="BPM 音频律动条"
                onToggle={() =>
                  patchConfig({
                    audioVisualizer: {
                      enabled: !cfg.audioVisualizer?.enabled,
                      position: cfg.audioVisualizer?.position ?? 'bottom',
                    },
                  })
                }
              />
            </div>
            {cfg.audioVisualizer?.enabled && (
              <div className="pt-2 border-t border-zinc-800/70 flex items-center gap-1.5">
                {(['bottom', 'top'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() =>
                      patchConfig({
                        audioVisualizer: { ...cfg.audioVisualizer!, position: pos },
                      })
                    }
                    className={`flex-1 py-1 rounded text-[10px] font-medium border ${
                      cfg.audioVisualizer?.position === pos
                        ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                        : 'border-zinc-800 bg-[#11141B] text-zinc-400'
                    }`}
                  >
                    {pos === 'bottom' ? '底部居中' : '顶部居中'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 6. Chapter Counter Badge */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Hash className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">动态章节进度角标</div>
                  <div className="text-[10px] text-zinc-500 truncate">左上角自动显示 01/06 · 镜头名</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.chapterBadge?.enabled)}
                label="动态章节进度角标"
                onToggle={() =>
                  patchConfig({
                    chapterBadge: { enabled: !cfg.chapterBadge?.enabled },
                  })
                }
              />
            </div>
          </div>

          {/* 7. CTA End Card */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Heart className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200">结尾关注引导卡</div>
                  <div className="text-[10px] text-zinc-500 truncate">结尾 2.5 秒滑入点赞收藏提示</div>
                </div>
              </div>
              <PluginSwitch
                checked={Boolean(cfg.ctaEndCard?.enabled)}
                label="结尾关注引导卡"
                onToggle={() =>
                  patchConfig({
                    ctaEndCard: {
                      enabled: !cfg.ctaEndCard?.enabled,
                      text: cfg.ctaEndCard?.text,
                    },
                  })
                }
              />
            </div>
            {cfg.ctaEndCard?.enabled && (
              <div className="pt-2 border-t border-zinc-800/70">
                <input
                  type="text"
                  value={cfg.ctaEndCard.text ?? ''}
                  placeholder={copy?.ctaText || '点赞 · 收藏 · 关注不迷路'}
                  onChange={(e) =>
                    patchConfig({
                      ctaEndCard: { ...cfg.ctaEndCard!, text: e.target.value },
                    })
                  }
                  className="w-full rounded bg-[#11141B] border border-zinc-800 px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
