import { AudioLines, Loader2, RotateCcw, ShieldCheck, Volume2 } from 'lucide-react';
import type { AudioConfig, VoiceDenoisePresetId, VoiceoverCue } from '../../types/studio';
import {
  getVoiceDenoisePreset,
  resolveEffectiveDenoiseSettings,
  VOICE_DENOISE_PRESETS,
} from '../../utils/voiceDenoisePresets';

interface VoiceDenoiseSectionProps {
  audio: AudioConfig;
  canAnalyzeNoise: boolean;
  analyzingNoise: boolean;
  noiseError: string | null;
  auditionSampleCue: VoiceoverCue | null;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onAnalyzeAndDenoise: () => void;
  onPreviewVoiceoverCue: (cue: VoiceoverCue) => void;
}

export function VoiceDenoiseSection({
  audio,
  canAnalyzeNoise,
  analyzingNoise,
  noiseError,
  auditionSampleCue,
  onUpdateAudio,
  onAnalyzeAndDenoise,
  onPreviewVoiceoverCue,
}: VoiceDenoiseSectionProps) {
  const effective = resolveEffectiveDenoiseSettings({
    denoisePresetId: audio.voiceDenoisePresetId,
    denoiseStrength: audio.voiceDenoiseStrength,
    denoiseThresholdDb: audio.voiceDenoiseThresholdDb,
    denoiseHighpassHz: audio.voiceDenoiseHighpassHz,
    denoisePresenceBoostDb: audio.voiceDenoisePresenceBoostDb,
    denoiseProfile: audio.voiceDenoiseProfile,
  });

  const activePresetDef =
    effective.presetId !== 'ai-calibrated' && effective.presetId !== 'custom'
      ? getVoiceDenoisePreset(effective.presetId)
      : null;

  const handleSelectProfile = (nextPresetId: VoiceDenoisePresetId) => {
    if (nextPresetId === 'ai-calibrated' && audio.voiceDenoiseProfile) {
      const p = audio.voiceDenoiseProfile;
      onUpdateAudio({
        voiceDenoiseEnabled: true,
        voiceDenoisePresetId: 'ai-calibrated',
        voiceDenoiseStrength: p.recommendedStrength,
        voiceDenoiseThresholdDb: p.noiseGateDb,
        voiceDenoiseHighpassHz: p.highpassHz,
        voiceDenoisePresenceBoostDb: p.presenceBoostDb,
      });
      return;
    }

    if (nextPresetId === 'custom') {
      onUpdateAudio({
        voiceDenoiseEnabled: true,
        voiceDenoisePresetId: 'custom',
        voiceDenoiseStrength: effective.strength,
        voiceDenoiseThresholdDb: effective.noiseGateDb,
        voiceDenoiseHighpassHz: effective.highpassHz,
        voiceDenoisePresenceBoostDb: effective.presenceBoostDb,
      });
      return;
    }

    const preset = getVoiceDenoisePreset(nextPresetId);
    onUpdateAudio({
      voiceDenoiseEnabled: true,
      voiceDenoisePresetId: preset.id,
      voiceDenoiseStrength: preset.strength,
      voiceDenoiseThresholdDb: preset.noiseGateDb,
      voiceDenoiseHighpassHz: preset.highpassHz,
      voiceDenoisePresenceBoostDb: preset.presenceBoostDb,
    });
  };

  const handleFineTunePatch = (patch: Partial<AudioConfig>) => {
    onUpdateAudio({
      voiceDenoiseEnabled: true,
      voiceDenoisePresetId: 'custom',
      voiceDenoiseStrength: effective.strength,
      voiceDenoiseThresholdDb: effective.noiseGateDb,
      voiceDenoiseHighpassHz: effective.highpassHz,
      voiceDenoisePresenceBoostDb: effective.presenceBoostDb,
      ...patch,
    });
  };

  const handleResetToDefault = () => {
    if (audio.voiceDenoiseProfile) {
      handleSelectProfile('ai-calibrated');
    } else {
      handleSelectProfile('balanced');
    }
  };

  return (
    <div className="pt-2.5 border-t border-zinc-800/80 space-y-2">
      <div className="rounded-lg border border-cyan-500/30 bg-[#0B0D10] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-cyan-300 flex items-center gap-1.5">
            <AudioLines className="w-3.5 h-3.5 shrink-0" />
            <span>人声降噪精调</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(audio.voiceDenoiseEnabled)}
            aria-label="开启人声降噪"
            onClick={() =>
              onUpdateAudio({
                voiceDenoiseEnabled: !audio.voiceDenoiseEnabled,
                voiceDenoiseStrength: effective.strength,
                voiceDenoisePresetId: effective.presetId,
                voiceDenoiseThresholdDb: effective.noiseGateDb,
                voiceDenoiseHighpassHz: effective.highpassHz,
                voiceDenoisePresenceBoostDb: effective.presenceBoostDb,
              })
            }
            className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full border transition-colors ${
              audio.voiceDenoiseEnabled
                ? 'bg-cyan-600 border-cyan-500'
                : 'bg-zinc-800 border-zinc-700'
            }`}
          >
            <span
              className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                audio.voiceDenoiseEnabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <p className="text-[10px] text-zinc-400 leading-relaxed">
          针对个人录音与配音轨精细调节降噪方案、抑制阈值、低频切除与人声清晰度。
        </p>

        {/* Denoise Profile Dropdown */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="voice-denoise-profile"
              className="text-[10px] font-medium text-zinc-300"
            >
              降噪方案预设 (Profile)
            </label>
            {effective.presetId === 'custom' && (
              <button
                type="button"
                onClick={handleResetToDefault}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>恢复默认</span>
              </button>
            )}
          </div>
          <select
            id="voice-denoise-profile"
            aria-label="选择人声降噪方案"
            value={effective.presetId}
            onChange={(e) => handleSelectProfile(e.target.value as VoiceDenoisePresetId)}
            className="w-full rounded-md bg-[#11141B] border border-zinc-800 px-2.5 py-1.5 text-[11px] text-zinc-100 focus:outline-none focus:border-cyan-500"
          >
            {VOICE_DENOISE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
            {audio.voiceDenoiseProfile && (
              <option value="ai-calibrated">AI 频谱自动校准 (AI Calibrated)</option>
            )}
            <option value="custom">自定义精调参数 (Custom)</option>
          </select>
          <p className="text-[10px] text-zinc-500 leading-snug">
            {activePresetDef
              ? activePresetDef.description
              : effective.presetId === 'ai-calibrated'
                ? '使用 AI 实时频谱检测生成的定制降噪参数。'
                : '已按下方滑块自定义门限、强度与均衡参数。'}
          </p>
        </div>

        {/* Granular Fine-Tune Controls */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
          {/* Noise Suppression Threshold Slider */}
          <div>
            <div className="flex items-center justify-between text-[10px] mb-0.5">
              <label htmlFor="voice-denoise-threshold" className="text-zinc-300">
                噪声抑制阈值 (Threshold)
              </label>
              <span className="font-mono-nums text-cyan-300">
                {Math.round(effective.noiseGateDb)} dB
              </span>
            </div>
            <input
              id="voice-denoise-threshold"
              type="range"
              min={-60}
              max={-20}
              step={1}
              value={Math.round(effective.noiseGateDb)}
              onChange={(e) =>
                handleFineTunePatch({ voiceDenoiseThresholdDb: Number(e.target.value) })
              }
              className="w-full accent-cyan-500 h-1.5 cursor-pointer"
            />
            <div className="flex items-center justify-between text-[9px] text-zinc-500 mt-0.5">
              <span>-60 dB 保留细微气声</span>
              <span>-20 dB 强力截断底噪</span>
            </div>
          </div>

          {/* Denoise Strength Slider */}
          <div>
            <div className="flex items-center justify-between text-[10px] mb-0.5">
              <label htmlFor="voice-denoise-strength" className="text-zinc-300">
                降噪滤除强度 (Strength)
              </label>
              <span className="font-mono-nums text-cyan-300">
                {Math.round(effective.strength * 100)}%
              </span>
            </div>
            <input
              id="voice-denoise-strength"
              type="range"
              min={0.15}
              max={1.0}
              step={0.05}
              value={effective.strength}
              onChange={(e) =>
                handleFineTunePatch({ voiceDenoiseStrength: Number(e.target.value) })
              }
              className="w-full accent-cyan-500 h-1.5 cursor-pointer"
            />
          </div>

          {/* Low-Cut Highpass Filter Slider */}
          <div>
            <div className="flex items-center justify-between text-[10px] mb-0.5">
              <label htmlFor="voice-denoise-highpass" className="text-zinc-300">
                低频嗡鸣切除 (Low-Cut)
              </label>
              <span className="font-mono-nums text-cyan-300">
                {Math.round(effective.highpassHz)} Hz
              </span>
            </div>
            <input
              id="voice-denoise-highpass"
              type="range"
              min={60}
              max={220}
              step={5}
              value={Math.round(effective.highpassHz)}
              onChange={(e) =>
                handleFineTunePatch({ voiceDenoiseHighpassHz: Number(e.target.value) })
              }
              className="w-full accent-cyan-500 h-1.5 cursor-pointer"
            />
          </div>

          {/* Vocal Presence / Clarity Boost Slider */}
          <div>
            <div className="flex items-center justify-between text-[10px] mb-0.5">
              <label htmlFor="voice-denoise-presence" className="text-zinc-300">
                人声清晰度提亮 (Clarity)
              </label>
              <span className="font-mono-nums text-cyan-300">
                +{effective.presenceBoostDb.toFixed(1)} dB
              </span>
            </div>
            <input
              id="voice-denoise-presence"
              type="range"
              min={0}
              max={4.5}
              step={0.2}
              value={effective.presenceBoostDb}
              onChange={(e) =>
                handleFineTunePatch({ voiceDenoisePresenceBoostDb: Number(e.target.value) })
              }
              className="w-full accent-cyan-500 h-1.5 cursor-pointer"
            />
          </div>
        </div>

        {/* AI Spectrum Calibration Action */}
        <button
          type="button"
          disabled={analyzingNoise || !canAnalyzeNoise}
          onClick={onAnalyzeAndDenoise}
          className="w-full py-1.5 px-2.5 rounded-md border border-cyan-600/60 bg-cyan-950/35 hover:bg-cyan-900/45 disabled:opacity-45 text-[11px] font-semibold text-cyan-200 flex items-center justify-center gap-1.5 transition-colors"
        >
          {analyzingNoise ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>正在检测环境噪声频谱...</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {audio.voiceDenoiseProfile ? '重新分析环境音并校准参数' : 'AI 分析环境音并自动校准'}
              </span>
            </>
          )}
        </button>

        {noiseError && (
          <p className="text-[10px] text-red-300 leading-relaxed">{noiseError}</p>
        )}

        {audio.voiceDenoiseProfile && (
          <div className="rounded border border-zinc-800 bg-[#11141B] p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-400">AI 频谱分析 · 清晰度预估</span>
              <span className="font-mono-nums text-emerald-300 font-semibold">
                {audio.voiceDenoiseProfile.clarityScoreBefore} →{' '}
                {audio.voiceDenoiseProfile.clarityScoreAfter} 分
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-nums text-zinc-400">
              <span>环境底噪 {audio.voiceDenoiseProfile.ambientNoiseLevelDb} dB</span>
              <span>信噪比 {audio.voiceDenoiseProfile.snrDb} dB</span>
            </div>
            <div className="flex flex-wrap gap-1 pt-0.5">
              {audio.voiceDenoiseProfile.detectedNoiseTypes.map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-800/50 text-[9px] text-cyan-200"
                >
                  {tag}
                </span>
              ))}
            </div>
            <p className="text-[10px] text-zinc-300 leading-relaxed">
              {audio.voiceDenoiseProfile.summary}
            </p>
          </div>
        )}

        {auditionSampleCue && (
          <button
            type="button"
            onClick={() => onPreviewVoiceoverCue(auditionSampleCue)}
            className="w-full py-1.5 px-2 rounded border border-zinc-700 bg-[#151A22] hover:bg-zinc-800 text-[10px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
          >
            <Volume2 className="w-3 h-3 text-cyan-400" />
            <span>
              {audio.voiceDenoiseEnabled ? '试听当前降噪后人声' : '试听降噪前原始人声'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
