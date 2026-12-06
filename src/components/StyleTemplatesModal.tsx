import { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Film,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../client/api/http';
import {
  BUILTIN_STYLE_TEMPLATES,
  type BrandStyleTemplate,
} from '../client/storage/styleTemplates';
import {
  computeFrameVisualMetrics,
  extractVideoKeyframes,
} from '../utils/videoFrameExtractor';

interface StyleTemplatesModalProps {
  customTemplates: BrandStyleTemplate[];
  onClose: () => void;
  onSaveCurrentAsTemplate: (name: string, description: string) => void;
  onAddCustomTemplate: (template: BrandStyleTemplate) => void;
  onRenameCustomTemplate: (id: string, nextName: string) => void;
  onApplyTemplate: (template: BrandStyleTemplate, applyToAllEditions: boolean) => void;
  onDeleteCustomTemplate: (id: string) => void;
}

const FILTER_LABELS: Record<string, string> = {
  natural: '原色',
  cinematic: '电影感',
  vibrant: '鲜明高饱和',
  'warm-film': '暖调胶片',
  'cool-clean': '清爽通透',
};

const SUBTITLE_LABELS: Record<string, string> = {
  'douyin-yellow': '抖音黄字',
  'xiaohongshu-card': '小红书卡片',
  'tiktok-pill': 'TikTok 胶囊',
  'instagram-bold': 'IG 粗体',
  'facebook-cinema': '电影字幕',
  'minimal-clean': '极简白字',
};

interface ExtractedReferencePayload {
  durationSec: number;
  keyframes: Array<{
    base64: string;
    mimeType: 'image/jpeg';
    timeSec?: number;
    metrics?: {
      brightness?: number;
      sharpness?: number;
      motion?: number;
    };
  }>;
}

async function extractImageReferenceFrame(file: File): Promise<ExtractedReferencePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取图片文件，请换一张常见格式的图片。'));
      el.src = objectUrl;
    });

    const maxSide = 480;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(64, Math.round((img.naturalWidth || 480) * scale));
    const height = Math.max(64, Math.round((img.naturalHeight || 480) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('浏览器画布初始化失败，请重试。');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] ?? '';

    const metricCanvas = document.createElement('canvas');
    metricCanvas.width = 64;
    metricCanvas.height = 64;
    const mCtx = metricCanvas.getContext('2d');
    let metrics: { brightness: number; sharpness: number; motion: number } | undefined;
    if (mCtx) {
      mCtx.drawImage(canvas, 0, 0, 64, 64);
      const rgba = mCtx.getImageData(0, 0, 64, 64).data;
      metrics = computeFrameVisualMetrics(rgba, 64, 64).metrics;
    }

    return {
      durationSec: 10,
      keyframes: base64
        ? [
            {
              base64,
              mimeType: 'image/jpeg',
              timeSec: 0,
              metrics,
            },
          ]
        : [],
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function extractReferenceKeyframesFromFile(file: File): Promise<ExtractedReferencePayload> {
  if (file.type.startsWith('image/')) {
    return extractImageReferenceFrame(file);
  }
  if (!file.type.startsWith('video/')) {
    throw new Error('请上传视频（MP4/MOV/WebM）或参考图片（JPG/PNG/WebP）。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const extracted = await extractVideoKeyframes(objectUrl, 12, 6);
    const keyframes = extracted.keyframes
      .filter((k) => Boolean(k.base64))
      .slice(0, 6)
      .map((k) => ({
        base64: k.base64,
        mimeType: 'image/jpeg' as const,
        timeSec: k.timeSec,
        metrics: k.metrics,
      }));
    return {
      durationSec: extracted.durationSec,
      keyframes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function StyleTemplatesModal({
  customTemplates,
  onClose,
  onSaveCurrentAsTemplate,
  onAddCustomTemplate,
  onRenameCustomTemplate,
  onApplyTemplate,
  onDeleteCustomTemplate,
}: StyleTemplatesModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [aiTemplateName, setAiTemplateName] = useState('');
  const [isAnalyzingRef, setIsAnalyzingRef] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);
  const [refSuccess, setRefSuccess] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [applyToAll, setApplyToAll] = useState(true);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allTemplates = [...customTemplates, ...BUILTIN_STYLE_TEMPLATES];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveCurrentAsTemplate(name.trim(), description.trim());
    setName('');
    setDescription('');
  };

  const handleApply = (tpl: BrandStyleTemplate) => {
    onApplyTemplate(tpl, applyToAll);
    setAppliedId(tpl.id);
    window.setTimeout(() => {
      setAppliedId(null);
      onClose();
    }, 450);
  };

  const handleStartRename = (tpl: BrandStyleTemplate) => {
    setEditingId(tpl.id);
    setEditingName(tpl.name);
  };

  const handleCommitRename = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const trimmed = editingName.trim();
    if (trimmed) {
      onRenameCustomTemplate(id, trimmed);
    }
    setEditingId(null);
    setEditingName('');
  };

  const handleReferenceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRefError(null);
    setRefSuccess(null);
    setIsAnalyzingRef(true);

    try {
      const extracted = await extractReferenceKeyframesFromFile(file);
      if (extracted.keyframes.length === 0) {
        throw new Error('未能从上传的素材中提取到有效画面，请换一段常见编码的视频或图片重试。');
      }

      const response = await apiFetch('/api/analyze-style-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: extracted.keyframes,
          fileName: file.name,
          customName: aiTemplateName.trim() || undefined,
          durationSec: extracted.durationSec,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as Partial<BrandStyleTemplate> & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || 'AI 风格分析失败，请稍后重试。');
      }

      const created: BrandStyleTemplate = {
        id: `tpl_ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: (payload.name || aiTemplateName.trim() || 'AI 拆解风格').slice(0, 48),
        description:
          payload.description ||
          `基于参考素材「${file.name.slice(0, 32)}」自动分析生成的风格模板`,
        source: 'custom',
        createdAtMs: Date.now(),
        filter: payload.filter ?? 'cinematic',
        motion: payload.motion ?? 'ken-burns-in',
        transition: payload.transition ?? 'zoom-punch',
        visualEffect: payload.visualEffect ?? 'none',
        visualEffectIntensity: payload.visualEffectIntensity ?? 0.55,
        subtitleStyle: payload.subtitleStyle ?? 'douyin-yellow',
        subtitlePosition: payload.subtitlePosition ?? 'bottom',
        subtitleFontScale: payload.subtitleFontScale ?? 1.0,
        bgmPreset: payload.bgmPreset ?? 'upbeat-128',
        bgmVolume: payload.bgmVolume ?? 0.58,
        bpm: payload.bpm ?? 118,
        voiceoverVoice: payload.voiceoverVoice,
        masterEqPresetId: payload.masterEqPresetId,
        autoFrameExpand: payload.autoFrameExpand ?? true,
        viralPlugins: payload.viralPlugins,
      };

      onAddCustomTemplate(created);
      setAiTemplateName('');
      setRefSuccess(`已生成模板「${created.name}」，可点击铅笔图标随时改名或直接套用。`);
    } catch (err: unknown) {
      setRefError(err instanceof Error ? err.message : 'AI 参考风格分析失败，请稍后重试。');
    } finally {
      setIsAnalyzingRef(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-[#11141B] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">账号风格模板库</h2>
              <p className="text-[11px] text-zinc-400">
                支持上传参考视频让 AI 自动拆解风格、保存当前工程风格，自定义模板均可随时改名复用
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭风格模板库"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* AI Reference Clip Analyzer */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-rose-500/[0.08] via-[#111520] to-amber-500/[0.08] border-b border-zinc-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Film className="w-4 h-4 text-rose-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-100">
                  上传参考视频 / 画面，AI 自动拆解生成模板
                </div>
                <div className="text-[11px] text-zinc-400">
                  自动抽帧分析色调、运镜节奏、转场、字幕样式与配乐氛围
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={aiTemplateName}
                onChange={(e) => setAiTemplateName(e.target.value)}
                maxLength={48}
                disabled={isAnalyzingRef}
                placeholder="自定义名称（留空则 AI 命名）"
                className="w-48 px-3 py-1.5 text-xs bg-[#151923] border border-zinc-700/90 rounded-lg text-zinc-100 focus:outline-none focus:border-rose-500 disabled:opacity-50"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,image/*"
                className="hidden"
                onChange={handleReferenceFileChange}
              />
              <button
                type="button"
                disabled={isAnalyzingRef}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {isAnalyzingRef ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>AI 抽帧拆解中…</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>上传参考片段</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {refError && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{refError}</span>
            </div>
          )}

          {refSuccess && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{refSuccess}</span>
            </div>
          )}
        </div>

        {/* Save current style form */}
        <form
          onSubmit={handleSave}
          className="px-5 py-3 bg-[#0D1016] border-b border-zinc-800/80 flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={48}
            placeholder="或把当前工程存为模板（如：咖啡测评主号风格）"
            className="w-56 flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-[#151923] border border-zinc-700/90 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            placeholder="备注说明（可选）"
            className="w-48 flex-1 min-w-[150px] px-3 py-1.5 text-xs bg-[#151923] border border-zinc-700/90 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold text-zinc-950 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>存为我的模板</span>
          </button>
        </form>

        {/* Scope toggle */}
        <div className="px-5 py-2.5 bg-[#0F131B] border-b border-zinc-800/70 flex items-center justify-between text-xs">
          <span className="text-zinc-400">套用模板支持撤销（Ctrl/Cmd+Z）</span>
          <label className="flex items-center gap-2 text-zinc-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={applyToAll}
              onChange={(e) => setApplyToAll(e.target.checked)}
              className="rounded border-zinc-600 accent-rose-500"
            />
            <span>同时套用到中文版与英文版</span>
          </label>
        </div>

        {/* Templates Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {allTemplates.map((tpl) => {
            const isApplied = appliedId === tpl.id;
            const isEditing = editingId === tpl.id;
            return (
              <div
                key={tpl.id}
                className="p-4 rounded-xl border border-zinc-800/90 bg-[#151923]/75 hover:border-zinc-700 flex flex-col justify-between gap-3.5 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleCommitRename(e, tpl.id)}
                        className="flex items-center gap-1.5 flex-1 min-w-0"
                      >
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingId(null);
                              setEditingName('');
                            }
                          }}
                          maxLength={48}
                          autoFocus
                          aria-label="修改模板名称"
                          className="flex-1 min-w-0 px-2 py-1 text-xs bg-[#0E1015] border border-amber-500/80 rounded text-zinc-100 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!editingName.trim()}
                          title="保存名称"
                          className="p-1 rounded bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="取消改名"
                          onClick={() => {
                            setEditingId(null);
                            setEditingName('');
                          }}
                          className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles
                          className={`w-3.5 h-3.5 shrink-0 ${
                            tpl.source === 'custom' ? 'text-amber-400' : 'text-rose-400'
                          }`}
                        />
                        <h3 className="text-sm font-semibold text-zinc-100 truncate">{tpl.name}</h3>
                      </div>
                    )}

                    {!isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] text-zinc-400 px-1.5 py-0.5 rounded bg-zinc-800/90">
                          {tpl.source === 'custom' ? '自定义' : '官方预设'}
                        </span>
                        {tpl.source === 'custom' && (
                          <>
                            <button
                              type="button"
                              title="重命名模板"
                              aria-label={`重命名模板 ${tpl.name}`}
                              onClick={() => handleStartRename(tpl)}
                              className="p-1 rounded text-zinc-400 hover:text-amber-300 hover:bg-amber-500/10 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="删除模板"
                              aria-label={`删除模板 ${tpl.name}`}
                              onClick={() => onDeleteCustomTemplate(tpl.id)}
                              className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{tpl.description}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-mono-nums text-zinc-300">
                    <span className="px-2 py-0.5 rounded bg-[#0E1015] border border-zinc-800">
                      {FILTER_LABELS[tpl.filter] ?? tpl.filter}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#0E1015] border border-zinc-800">
                      {SUBTITLE_LABELS[tpl.subtitleStyle] ?? tpl.subtitleStyle}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#0E1015] border border-zinc-800">
                      {tpl.bpm} BPM
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleApply(tpl)}
                  className={`w-full py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    isApplied
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-100 hover:bg-white text-zinc-950'
                  }`}
                >
                  {isApplied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>已套用风格</span>
                    </>
                  ) : (
                    <span>一键套用此风格</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
