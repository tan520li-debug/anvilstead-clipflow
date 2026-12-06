import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  FlipHorizontal2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Square,
  Video,
  X,
} from 'lucide-react';
import type { TimelineClip } from '../types/studio';

interface ClipCameraRecordModalProps {
  clip: TimelineClip;
  teleprompterLines?: string[];
  onConfirmReplace: (clipId: string, file: File) => void | Promise<void>;
  onClose: () => void;
}

function pickSupportedRecorderMime(): { mimeType?: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') return { ext: 'webm' };
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { ext: 'webm' };
}

export function ClipCameraRecordModal({
  clip,
  teleprompterLines = [],
  onConfirmReplace,
  onClose,
}: ClipCameraRecordModalProps) {
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const recordStartMsRef = useRef<number>(0);

  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mirrorPreview, setMirrorPreview] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [useCountdown, setUseCountdown] = useState(true);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedExt, setRecordedExt] = useState('webm');
  const [replacing, setReplacing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('当前浏览器不支持摄像头录制，请改用右键菜单里的「本地上传」导入重录视频。');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1080 }, height: { ideal: 1920 } },
          audio: includeAudio,
        });
      } catch (primaryErr) {
        if (includeAudio) {
          // Retry video-only if microphone permission was denied or mic is unavailable
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode },
            audio: false,
          });
          setIncludeAudio(false);
        } else {
          throw primaryErr;
        }
      }

      streamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        await liveVideoRef.current.play().catch(() => undefined);
      }
      setCameraReady(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
        setError('未获得摄像头/麦克风权限，请在浏览器地址栏允许权限后点击重试。');
      } else {
        setError('无法打开摄像头，请确认设备已连接摄像头且未被其他软件占用。');
      }
    }
  }, [facingMode, includeAudio, stopStream]);

  useEffect(() => {
    if (!recordedUrl) {
      void startCamera();
    }
    return () => {
      clearTimers();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopStream();
    };
  }, [recordedUrl, startCamera, clearTimers, stopStream]);

  useEffect(() => {
    return () => {
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [recordedUrl]);

  const beginMediaRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;

    const { mimeType, ext } = pickSupportedRecorderMime();
    setRecordedExt(ext);
    chunksRef.current = [];

    try {
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        clearTimers();
        setIsRecording(false);
        const blob = new Blob(chunksRef.current, {
          type: mimeType || 'video/webm',
        });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setRecordedBlob(blob);
          setRecordedUrl(url);
          stopStream();
        }
      };

      recorderRef.current = recorder;
      recordStartMsRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(200);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((Date.now() - recordStartMsRef.current) / 1000);
      }, 100);
    } catch {
      setError('当前浏览器不支持视频录制编码，请使用 Chrome/Edge 或直接本地上传视频。');
    }
  }, [clearTimers, stopStream]);

  const handleStartRecordClick = () => {
    if (!cameraReady || isRecording || countdownSec !== null) return;
    setError(null);
    if (!useCountdown) {
      beginMediaRecording();
      return;
    }
    let left = 3;
    setCountdownSec(left);
    countdownTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownSec(null);
        beginMediaRecording();
      } else {
        setCountdownSec(left);
      }
    }, 1000);
  };

  const handleStopRecord = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleRetake = () => {
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
    }
    setRecordedBlob(null);
    setRecordedUrl(null);
    setElapsedSec(0);
  };

  const handleConfirm = async () => {
    if (!recordedBlob) return;
    setReplacing(true);
    try {
      const safeLabel = clip.label.replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 24) || 'clip';
      const file = new File(
        [recordedBlob],
        `重录_${safeLabel}_${Date.now().toString(36)}.${recordedExt}`,
        { type: recordedBlob.type || 'video/webm' }
      );
      await onConfirmReplace(clip.id, file);
      onClose();
    } finally {
      setReplacing(false);
    }
  };

  const progressPct = Math.min(100, (elapsedSec / Math.max(0.5, clip.duration)) * 100);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isRecording && !replacing) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-[#11141B] border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-zinc-100 truncate">
                摄像头现场重录 · {clip.label}
              </h2>
              <p className="text-[11px] text-zinc-400">
                原片段参考时长 {clip.duration.toFixed(1)} 秒，录完预览确认后直接替换轨道中本段视频
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isRecording || replacing}
            onClick={onClose}
            aria-label="关闭现场重录"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Teleprompter Cue Reference */}
        {teleprompterLines.length > 0 && (
          <div className="px-5 py-2.5 bg-[#0D1016] border-b border-zinc-800/80">
            <div className="text-[10px] font-medium text-amber-400 mb-1">本段对应字幕提词参考</div>
            <p className="text-xs text-zinc-100 leading-relaxed">
              {teleprompterLines.join('  /  ')}
            </p>
          </div>
        )}

        {/* Viewport */}
        <div className="p-4 bg-[#090B0F] flex flex-col items-center gap-3">
          <div className="relative w-full max-w-[340px] aspect-[9/16] max-h-[46vh] rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center">
            {recordedUrl ? (
              <video
                src={recordedUrl}
                controls
                playsInline
                autoPlay
                loop
                className="w-full h-full object-cover"
              />
            ) : (
              <video
                ref={liveVideoRef}
                muted
                playsInline
                autoPlay
                className={`w-full h-full object-cover ${mirrorPreview ? '-scale-x-100' : ''}`}
              />
            )}

            {!recordedUrl && !cameraReady && !error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/85 text-xs text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin text-rose-400" />
                <span>正在启动摄像头…</span>
              </div>
            )}

            {countdownSec !== null && (
              <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                <span className="text-6xl font-bold text-white font-mono-nums drop-shadow-lg">
                  {countdownSec}
                </span>
              </div>
            )}

            {isRecording && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-red-600/90 text-white text-xs font-mono-nums font-semibold flex items-center gap-1.5 shadow">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>REC {elapsedSec.toFixed(1)}s</span>
              </div>
            )}
          </div>

          {/* Progress vs Original Clip Duration */}
          {(isRecording || recordedUrl) && (
            <div className="w-full max-w-[340px] space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono-nums text-zinc-400">
                <span>已录 {elapsedSec.toFixed(1)}s</span>
                <span>原片段 {clip.duration.toFixed(1)}s</span>
              </div>
              <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 text-[11px] shrink-0"
              >
                重试
              </button>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-zinc-800/90 bg-[#11141B] flex flex-wrap items-center justify-between gap-3">
          {!recordedUrl ? (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => setMirrorPreview((v) => !v)}
                  title="镜像预览"
                  className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition-colors ${
                    mirrorPreview
                      ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-[#0D1016] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>镜像</span>
                </button>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => setIncludeAudio((v) => !v)}
                  title="录制人声"
                  className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition-colors ${
                    includeAudio
                      ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-[#0D1016] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {includeAudio ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5 text-zinc-500" />}
                  <span>{includeAudio ? '收音开' : '静音录'}</span>
                </button>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                  title="切换前后摄像头"
                  className="p-1.5 rounded-lg border border-zinc-800 bg-[#0D1016] text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <label className="ml-1 flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    disabled={isRecording}
                    checked={useCountdown}
                    onChange={(e) => setUseCountdown(e.target.checked)}
                    className="accent-rose-500 rounded"
                  />
                  <span>3秒倒计时</span>
                </label>
              </div>

              {isRecording ? (
                <button
                  type="button"
                  onClick={handleStopRecord}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>停止录制</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!cameraReady || countdownSec !== null}
                  onClick={handleStartRecordClick}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>{countdownSec !== null ? `准备中 (${countdownSec})` : '开始录制'}</span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={replacing}
                onClick={handleRetake}
                className="px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-800/80 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>重新录制</span>
              </button>

              <button
                type="button"
                disabled={replacing}
                onClick={() => void handleConfirm()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
              >
                {replacing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在替换片段…</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>确认替换本段视频</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
