import { afterEach, describe, expect, it, vi } from 'vitest';
import * as httpClient from '../client/api/http';
import type { AutoEditApiResponse, MediaAsset, PlatformProjectState } from '../types/studio';
import {
  alignCutsToStrongBeats,
  alignProjectTimelineToVoiceover,
  alignSubtitlesToStrongBeatsAndBreath,
  analyzeScriptEmotion,
  applyAiPlanToProjects,
  applyNarrativePacingToClips,
  buildLocalBeatSyncTimeline,
  buildSmartRemixTimeline,
  BUILTIN_MEDIA_ASSETS,
  computeNaturalSpeechGapSec,
  createInitialPlatformProjects,
  detectStrongWeakBeats,
  detectStrongWeakBeatsFromAudioSamples,
  detectVideoActionClimaxPoints,
  estimateScriptDurationSeconds,
  evaluateNarrativePacing,
  getNarrativeRhythmConfig,
  NARRATIVE_RHYTHM_PRESETS,
  orderLibraryAssetsForScriptMatching,
  resolveGenerationAssets,
  resolveEmotionArchetype,
  runSmartRemixForAssets,
  scoreNarrativePacing,
  snapSpeechOnsetToGentleBeat,
  snapSpeechOnsetToStrongBeat,
} from './autoEditEngine';

describe('applyAiPlanToProjects visual auto-selection', () => {
  const samplePlan: AutoEditApiResponse = {
    projectTitle: '法式风衣穿搭展示',
    recommendedBpm: 106,
    recommendedStyle: 'cinematic-story',
    recommendedBgmPreset: 'french-chic-106',
    recommendedVoice: 'Zephyr',
    recommendedVoiceMode: 'standard',
    recommendedColorSummary: '法式暖调胶片 · 柔和对比',
    aiMatchSummary: 'AI 已按照片自动匹配法式轻奢音乐、温柔知性女声与暖调统一调色。',
    platforms: [
      {
        platform: 'douyin',
        title: '早秋风衣氛围感穿搭',
        caption: '一眼心动的法式通勤造型',
        hashtags: ['秋冬穿搭', '法式风'],
        hookOpening: '这件风衣一上身气质拉满',
        ctaText: '评论区告诉我你最喜欢哪一套',
        clips: [
          {
            assetIndex: 0,
            label: '风衣全身亮相',
            trimStart: 0,
            duration: 2.8,
            transition: 'cut',
            motion: 'ken-burns-in',
            filter: 'warm-film',
            colorAdjustments: {
              contrast: 1.08,
              saturation: 1.12,
              brightness: 1.03,
              colorTempLabel: '法式暖光',
            },
          },
        ],
        subtitles: [
          { startTime: 0, duration: 2.4, text: '这件风衣一上身气质拉满', position: 'bottom' },
        ],
      },
    ],
  };

  it('applies AI-chosen BGM, narrator voice, delivery mode, and per-clip colorAdjustments in auto mode', () => {
    const initial = createInitialPlatformProjects();
    const updated = applyAiPlanToProjects(samplePlan, BUILTIN_MEDIA_ASSETS, initial, {
      autoBgm: true,
      autoVoice: true,
    });

    expect(updated.douyin.audio.bgmPreset).toBe('french-chic-106');
    expect(updated.douyin.audio.bpm).toBe(106);
    expect(updated.douyin.audio.voiceoverVoice).toBe('Zephyr');
    expect(updated.douyin.audio.naturalMode).toBe('standard');
    expect(updated.douyin.clips[0].colorAdjustments).toMatchObject({
      contrast: 1.08,
      saturation: 1.12,
      brightness: 1.03,
      colorTempLabel: '法式暖光',
      aiMatched: true,
    });
  });

  it('preserves manually selected BGM and voice when autoBgm and autoVoice are disabled', () => {
    const initial = createInitialPlatformProjects();
    initial.douyin.audio.bgmPreset = 'guofeng-100';
    initial.douyin.audio.bpm = 100;
    initial.douyin.audio.voiceoverVoice = 'Charon';

    const updated = applyAiPlanToProjects(samplePlan, BUILTIN_MEDIA_ASSETS, initial, {
      autoBgm: false,
      autoVoice: false,
    });

    expect(updated.douyin.audio.bgmPreset).toBe('guofeng-100');
    expect(updated.douyin.audio.bpm).toBe(100);
    expect(updated.douyin.audio.voiceoverVoice).toBe('Charon');
    // Unified per-clip color adjustments still apply cleanly
    expect(updated.douyin.clips[0].colorAdjustments?.aiMatched).toBe(true);
  });
});

describe('script-to-video library matching helpers', () => {
  it('orders user-uploaded library assets ahead of built-in assets while preserving all library items', () => {
    const uploaded: MediaAsset = {
      id: 'user-1',
      name: '外滩夜景.jpg',
      type: 'image',
      url: 'blob:user-1',
      duration: 5,
      width: 1080,
      height: 1920,
      source: 'upload',
    };
    const ordered = orderLibraryAssetsForScriptMatching([
      BUILTIN_MEDIA_ASSETS[0],
      uploaded,
      BUILTIN_MEDIA_ASSETS[1],
    ]);

    expect(ordered.map((a) => a.id)).toEqual([
      'user-1',
      BUILTIN_MEDIA_ASSETS[0].id,
      BUILTIN_MEDIA_ASSETS[1].id,
    ]);
  });

  it('prioritizes selectedAssetIds and excludes builtin coffee demos for non-coffee scripts when uploads exist', () => {
    const uploadA: MediaAsset = {
      id: 'user-a',
      name: '家庭晚餐.jpg',
      type: 'image',
      url: 'blob:user-a',
      duration: 5,
      width: 1080,
      height: 1920,
      source: 'upload',
    };
    const uploadB: MediaAsset = {
      id: 'user-b',
      name: '黄昏散步.jpg',
      type: 'image',
      url: 'blob:user-b',
      duration: 5,
      width: 1080,
      height: 1920,
      source: 'upload',
    };
    const orderedNonCoffee = orderLibraryAssetsForScriptMatching(
      [BUILTIN_MEDIA_ASSETS[0], uploadA, uploadB, BUILTIN_MEDIA_ASSETS[1]],
      30,
      {
        selectedAssetIds: ['user-b'],
        scriptText: '先生啊，今天记得早点回家，我给你炖了热汤。',
      }
    );
    expect(orderedNonCoffee.map((a) => a.id)).toEqual(['user-b', 'user-a']);
  });

  it('drops video files from image-to-video and text-to-video material', () => {
    const photo: MediaAsset = {
      id: 'photo-1',
      name: '天台.jpg',
      type: 'image',
      url: 'blob:photo-1',
      duration: 5,
      width: 1080,
      height: 1920,
      source: 'upload',
    };
    const clip: MediaAsset = {
      id: 'clip-1',
      name: '街拍.mp4',
      type: 'video',
      url: 'blob:clip-1',
      duration: 12,
      width: 1080,
      height: 1920,
      source: 'upload',
    };
    expect(resolveGenerationAssets([clip, photo], ['clip-1', 'photo-1']).map((asset) => asset.id)).toEqual([
      'photo-1',
    ]);
    expect(resolveGenerationAssets([clip], ['clip-1']).every((asset) => asset.type !== 'video')).toBe(true);
    expect(
      orderLibraryAssetsForScriptMatching([clip, photo, BUILTIN_MEDIA_ASSETS[0]], 30, {
        selectedAssetIds: ['clip-1', 'photo-1'],
        scriptText: '今天在天台看了很久的云。',
      }).map((asset) => asset.id)
    ).toEqual(['photo-1']);
  });

  it('estimates realistic speaking duration for Chinese and English scripts', () => {
    expect(estimateScriptDurationSeconds('')).toBe(0);
    expect(estimateScriptDurationSeconds('每天早上的仪式感，从手冲一杯现磨咖啡开始。')).toBeGreaterThanOrEqual(4);
    expect(estimateScriptDurationSeconds('Start every morning with fresh pour over coffee by the window.')).toBeGreaterThanOrEqual(3);
  });
});

describe('analyzeScriptEmotion', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls /api/analyze-script-emotion and returns the trimmed Gemini emotion label', async () => {
    const fetchMock = vi.spyOn(httpClient, 'apiFetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ emotion: ' 兴奋 ', intent: '新品发布' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const emotion = await analyzeScriptEmotion('太炸裂了！今天终于拿到了梦寐以求的新款旗舰机！');
    expect(emotion).toBe('兴奋');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/analyze-script-emotion',
      expect.objectContaining({
        method: 'POST',
      })
    );
  });

  it('throws on empty input or server failure', async () => {
    await expect(analyzeScriptEmotion('   ')).rejects.toThrow();

    vi.spyOn(httpClient, 'apiFetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: '服务繁忙' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await expect(analyzeScriptEmotion('这是一段冷静分析的文稿')).rejects.toThrow('服务繁忙');
  });
});

describe('narrative pacing & emotion-tag calibration', () => {
  it('maps Chinese and English emotion tags into distinct emotion archetypes', () => {
    expect(resolveEmotionArchetype({ emotionTag: '高燃兴奋' })).toBe('energetic-hype');
    expect(resolveEmotionArchetype({ emotionTag: '悬念反转揭秘' })).toBe('suspense-tense');
    expect(resolveEmotionArchetype({ emotionTag: '悲伤孤独' })).toBe('melancholy-cool');
    expect(resolveEmotionArchetype({ emotionTag: '深情转为释然' })).toBe('melancholy-cool');
    expect(resolveEmotionArchetype({ emotionTag: '幽默种草安利' })).toBe('playful-bright');
    expect(resolveEmotionArchetype({ emotionTag: '温暖治愈' })).toBe('warm-healing');
    expect(resolveEmotionArchetype({ emotionTag: '法式轻奢电影质感' })).toBe('luxury-cinematic');
    expect(resolveEmotionArchetype({ emotionTag: '冷静理性科普' })).toBe('calm-minimal');
    expect(resolveEmotionArchetype({ emotionTag: 'suspense thriller twist' })).toBe('suspense-tense');
  });

  it('keeps a deep-feeling film on the main-line edit when one line says 高燃', () => {
    const clips = [
      { label: '渡口', duration: 3.2 },
      { label: '浪头', duration: 2.8 },
      { label: '靠岸', duration: 3.6 },
    ];
    const mixed = evaluateNarrativePacing({
      emotionTag: '深情转为释然',
      bpm: 86,
      platform: 'douyin',
      clips: [
        { ...clips[0], emotion: '深情' },
        { ...clips[1], label: '浪头反转', emotion: '高燃', emotionKey: 'energetic-hype' },
        { ...clips[2], emotion: '释然' },
      ],
    });
    const pure = evaluateNarrativePacing({
      emotionTag: '深情转为释然',
      bpm: 86,
      platform: 'douyin',
      clips: [
        { ...clips[0], emotion: '深情' },
        { ...clips[1], emotion: '深情' },
        { ...clips[2], emotion: '释然' },
      ],
    });

    expect(mixed.dominantArchetype).toBe('melancholy-cool');
    expect(mixed.clips.map((clip) => clip.emotionArchetype)).toEqual([
      'melancholy-cool',
      'melancholy-cool',
      'melancholy-cool',
    ]);
    expect(mixed.clips[1].emotionLabel).toBe('高燃');
    expect(mixed.clips.map((clip) => clip.stage)).toEqual(['hook', 'setup', 'climax']);
    expect(mixed.clips[2].recommendedVfxIntensity).toBeGreaterThan(mixed.clips[1].recommendedVfxIntensity);
    expect(mixed.clips.map((clip) => clip.recommendedTransition)).toEqual(
      pure.clips.map((clip) => clip.recommendedTransition)
    );
    expect(mixed.clips.map((clip) => clip.recommendedVisualEffect)).toEqual(
      pure.clips.map((clip) => clip.recommendedVisualEffect)
    );
    expect(mixed.clips.map((clip) => clip.targetDurationWeight)).toEqual(
      pure.clips.map((clip) => clip.targetDurationWeight)
    );
    expect(mixed.clips[0].recommendedTransition).toBe('cut');
    expect(['shake-impact', 'flash', 'fast-stretch', 'whip-pan', 'zoom-punch', 'glitch-slice']).not.toContain(
      mixed.clips[1].recommendedTransition
    );
    expect(mixed.clips[1].recommendedVisualEffect).not.toBe('kinetic-shake');

    const mixedScore = scoreNarrativePacing({
      emotionTag: '深情转为释然',
      bpm: 86,
      clips: [
        { ...clips[0], emotion: '深情' },
        { ...clips[1], emotion: '高燃', emotionKey: 'energetic-hype' },
        { ...clips[2], emotion: '释然' },
      ],
    });
    const pureScore = scoreNarrativePacing({
      emotionTag: '深情转为释然',
      bpm: 86,
      clips: [
        { ...clips[0], emotion: '深情' },
        { ...clips[1], emotion: '深情' },
        { ...clips[2], emotion: '释然' },
      ],
    });
    expect(mixedScore.clips.map((clip) => clip.recommendedDurationSec)).toEqual(
      pureScore.clips.map((clip) => clip.recommendedDurationSec)
    );
    expect(mixedScore.clips[1].recommendedDurationSec).toBeGreaterThan(2.8);
  });

  it('keeps a lengthened spoken line intact when the plan asks to preserve it', () => {
    const longLine = '先生啊，你可曾听过这渡口里那一段很长很长的深情，我把它原句留住';
    const plan: AutoEditApiResponse = {
      projectTitle: '深情长句',
      recommendedBpm: 92,
      speechRate: 0.92,
      intentAnalysis: {
        primaryIntent: '情绪共鸣',
        coreEmotion: '深情',
        emotionArc: ['深情'],
        visualToneDirective: '暖调',
        rewrittenScript: longLine,
        rewriteHighlights: '',
      },
      platforms: [
        {
          platform: 'douyin',
          title: '深情',
          caption: longLine,
          hashtags: [],
          hookOpening: longLine,
          ctaText: '',
          clips: [
            {
              assetIndex: 0,
              label: '渡口',
              trimStart: 0,
              duration: 16,
              transition: 'cut',
              motion: 'ken-burns-in',
              filter: 'warm-film',
              emotion: '深情',
            },
            {
              assetIndex: 1,
              label: '靠岸',
              trimStart: 0,
              duration: 8,
              transition: 'crossfade',
              motion: 'ken-burns-in',
              filter: 'warm-film',
              emotion: '释然',
            },
          ],
          subtitles: [
            { startTime: 0, duration: 16, text: longLine, position: 'bottom' },
            { startTime: 16, duration: 8, text: '船已靠岸，该释然了', position: 'bottom' },
          ],
        },
      ],
    };

    const projects = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, createInitialPlatformProjects(), {
      emotionTag: '深情',
      preserveSpokenDurations: true,
    });
    const clips = projects.douyin.clips;
    expect(clips).toHaveLength(2);
    expect(clips[0].duration).toBe(16);
    expect(clips[1].duration).toBe(8);
    expect(projects.douyin.lockedDurationSec).toBeUndefined();
    expect(clips[0].transition).toBe('cut');
    expect(['blur-dissolve', 'ink-fade', 'crossfade', 'film-burn', 'push-pull']).toContain(
      clips[1].transition
    );
  });

  it('keeps a locked film punctuation when the same transition repeats', () => {
    const plan: AutoEditApiResponse = {
      projectTitle: '悬念',
      recommendedBpm: 128,
      editingSkeleton: 'suspense',
      speechRate: 1.08,
      intentAnalysis: {
        primaryIntent: '悬念',
        coreEmotion: '悬念',
        emotionArc: ['悬念'],
        visualToneDirective: '冷',
        rewrittenScript: '先停一下',
        rewriteHighlights: '',
      },
      platforms: [
        {
          platform: 'douyin',
          title: '悬念',
          caption: '先停一下',
          hashtags: [],
          hookOpening: '先停一下',
          ctaText: '',
          clips: [0, 1, 2].map((index) => ({
            assetIndex: index,
            label: `镜${index + 1}`,
            trimStart: 0,
            duration: 3,
            transition: index === 0 ? ('cut' as const) : ('ink-fade' as const),
            motion: 'ken-burns-in' as const,
            filter: 'cinematic' as const,
            emotion: '悬念',
          })),
          subtitles: [],
        },
      ],
    };
    const projects = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, createInitialPlatformProjects(), {
      emotionTag: '悬念',
      preserveSpokenDurations: true,
    });
    expect(projects.douyin.clips.map((clip) => clip.transition)).toEqual(['cut', 'ink-fade', 'ink-fade']);
  });

  it('keeps a requested film length on the timeline and drops it when the next plan has none', () => {
    const longLine = '先生啊，你可曾听过这渡口里那一段很长很长的深情，我把它原句留住';
    const plan: AutoEditApiResponse = {
      projectTitle: '十分钟深情',
      recommendedBpm: 92,
      speechRate: 0.92,
      userDurationSec: 10,
      intentAnalysis: {
        primaryIntent: '情绪共鸣',
        coreEmotion: '深情',
        emotionArc: ['深情'],
        visualToneDirective: '暖调',
        rewrittenScript: longLine,
        rewriteHighlights: '',
      },
      platforms: [
        {
          platform: 'douyin',
          title: '深情',
          caption: longLine,
          hashtags: [],
          hookOpening: longLine,
          ctaText: '',
          clips: [
            {
              assetIndex: 0,
              label: '渡口',
              trimStart: 0,
              duration: 6,
              transition: 'cut',
              motion: 'ken-burns-in',
              filter: 'warm-film',
              emotion: '深情',
            },
            {
              assetIndex: 1,
              label: '靠岸',
              trimStart: 0,
              duration: 4,
              transition: 'crossfade',
              motion: 'ken-burns-in',
              filter: 'warm-film',
              emotion: '释然',
            },
          ],
          subtitles: [
            { startTime: 0, duration: 6, text: longLine, position: 'bottom' },
            { startTime: 6, duration: 4, text: '船已靠岸，该释然了', position: 'bottom' },
          ],
        },
      ],
    };
    const projects = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, createInitialPlatformProjects(), {
      emotionTag: '深情',
      preserveSpokenDurations: true,
    });
    const total = Number(projects.douyin.clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(2));
    expect(projects.douyin.lockedDurationSec).toBe(10);
    expect(total).toBe(10);
    expect(projects.douyin.subtitles.map((subtitle) => subtitle.text)).toEqual([
      longLine,
      '船已靠岸，该释然了',
    ]);
    expect(projects.douyin.audio.voicePlaybackRate).toBe(0.92);

    const { userDurationSec: _dropped, ...clearedPlan } = plan;
    void _dropped;
    const cleared = applyAiPlanToProjects(clearedPlan, BUILTIN_MEDIA_ASSETS, projects, {
      emotionTag: '深情',
      preserveSpokenDurations: true,
    });
    expect(cleared.douyin.lockedDurationSec).toBeUndefined();
  });

  it('evaluates hook -> setup -> build -> climax -> resolution arc with peak intensity at climax', () => {
    const assessment = evaluateNarrativePacing({
      emotionTag: '高燃兴奋',
      bpm: 132,
      platform: 'douyin',
      clips: [
        { label: '开场爆发', duration: 1.6 },
        { label: '铺垫镜头', duration: 2.2 },
        { label: '节奏递进', duration: 2.0 },
        { label: '高潮核心画面', duration: 1.8 },
        { label: '结尾收束', duration: 2.6 },
      ],
    });

    expect(assessment.dominantArchetype).toBe('energetic-hype');
    expect(assessment.clips.map((c) => c.stage)).toEqual([
      'hook',
      'setup',
      'build',
      'climax',
      'resolution',
    ]);
    expect(assessment.clips[0].recommendedTransition).toBe('cut');

    // Climax intensity and energy must peak above setup and resolution
    expect(assessment.clips[3].recommendedVfxIntensity).toBeGreaterThan(
      assessment.clips[1].recommendedVfxIntensity
    );
    expect(assessment.clips[3].recommendedVfxIntensity).toBeGreaterThan(
      assessment.clips[4].recommendedVfxIntensity
    );
    expect(assessment.clips[3].recommendedMotionBlur).toBe(true);
    expect(assessment.clips[3].recommendedBlurIntensity).toBeGreaterThanOrEqual(12);

    // Consecutive non-first transitions should not blindly repeat
    for (let i = 2; i < assessment.clips.length; i++) {
      expect(assessment.clips[i].recommendedTransition).not.toBe(
        assessment.clips[i - 1].recommendedTransition
      );
    }
  });

  it('upgrades generic crossfade defaults on energetic videos and tames jarring cuts on sad/calm videos', () => {
    const makeGenericPlan = (coreEmotion: string, rawTransition: 'crossfade' | 'glitch-slice'): AutoEditApiResponse => ({
      projectTitle: `${coreEmotion}测试成片`,
      recommendedBpm: coreEmotion === '高燃兴奋' ? 132 : 88,
      intentAnalysis: {
        primaryIntent: '情绪表达',
        coreEmotion,
        emotionArc: [coreEmotion, coreEmotion, `${coreEmotion}高潮`, '平静收尾'],
        visualToneDirective: coreEmotion,
        rewrittenScript: '测试脚本文案',
        rewriteHighlights: '节奏增强',
      },
      platforms: [
        {
          platform: 'douyin',
          title: '测试成片',
          caption: '测试正文',
          hashtags: ['测试'],
          hookOpening: '开场钩子',
          ctaText: '欢迎留言',
          clips: [
            { assetIndex: 0, label: '开场', trimStart: 0, duration: 2.0, transition: 'cut', motion: 'ken-burns-in', filter: 'cinematic' },
            { assetIndex: 1, label: '递进', trimStart: 0, duration: 2.2, transition: rawTransition, motion: 'pan-left', filter: 'cinematic' },
            { assetIndex: 2, label: '高潮时刻', trimStart: 0, duration: 2.0, transition: rawTransition, motion: 'ken-burns-out', filter: 'cinematic' },
            { assetIndex: 3, label: '结尾收尾', trimStart: 0, duration: 2.4, transition: rawTransition, motion: 'pan-right', filter: 'cinematic' },
          ],
          subtitles: [],
        },
      ],
    });

    const hypeProjects = applyAiPlanToProjects(
      makeGenericPlan('高燃兴奋', 'crossfade'),
      BUILTIN_MEDIA_ASSETS,
      createInitialPlatformProjects()
    );
    const hypeClips = hypeProjects.douyin.clips;

    // Energetic video upgrades generic crossfades to kinetic viral transitions with higher VFX intensity & motion blur
    expect(hypeClips[1].transition).not.toBe('crossfade');
    expect(hypeClips[2].transition).not.toBe('crossfade');
    expect(hypeClips[2].visualEffect).toBe('kinetic-shake');
    expect(hypeClips[2].visualEffectIntensity).toBeGreaterThanOrEqual(0.8);
    expect(hypeClips[2].transitionMotionBlur).toBe(true);

    const sadProjects = applyAiPlanToProjects(
      makeGenericPlan('悲伤孤独', 'glitch-slice'),
      BUILTIN_MEDIA_ASSETS,
      createInitialPlatformProjects()
    );
    const sadClips = sadProjects.douyin.clips;

    // Melancholy video overrides jarring glitch-slice cuts with gentle dissolves/fades and disables harsh motion blur
    expect(sadClips[1].transition).not.toBe('glitch-slice');
    expect(['blur-dissolve', 'ink-fade', 'push-pull', 'film-burn', 'crossfade']).toContain(
      sadClips[1].transition
    );
    expect(['blur-dissolve', 'ink-fade', 'film-burn', 'crossfade']).toContain(
      sadClips[2].transition
    );
    expect(sadClips[2].transitionMotionBlur).toBeUndefined();
    expect(sadClips[2].visualEffectIntensity!).toBeLessThan(hypeClips[2].visualEffectIntensity!);

    const calmProjects = applyAiPlanToProjects(
      makeGenericPlan('冷静科普', 'glitch-slice'),
      BUILTIN_MEDIA_ASSETS,
      createInitialPlatformProjects()
    );
    const calmClips = calmProjects.douyin.clips;
    // Calm video stays clean without unnecessary VFX on non-climax clips and keeps climax intensity restrained
    expect(calmClips[0].visualEffect).toBeUndefined();
    expect(calmClips[1].visualEffect).toBeUndefined();
    expect(calmClips[2].visualEffectIntensity!).toBeLessThanOrEqual(0.46);
  });

  it('calibrates buildLocalBeatSyncTimeline rhythm contrast, transitions, and VFX by emotion tag', () => {
    const hypeTimeline = buildLocalBeatSyncTimeline(
      'douyin',
      BUILTIN_MEDIA_ASSETS,
      130,
      [],
      'zh-CN',
      '高燃兴奋'
    );
    const healingTimeline = buildLocalBeatSyncTimeline(
      'xiaohongshu',
      BUILTIN_MEDIA_ASSETS,
      92,
      [],
      'zh-CN',
      '温暖治愈'
    );

    expect(hypeTimeline.clips.length).toBeGreaterThanOrEqual(4);
    expect(hypeTimeline.clips[0].transition).toBe('cut');

    // Narrative rhythm contrast: durations are no longer flat identical values
    const uniqueHypeDurations = new Set(hypeTimeline.clips.map((c) => c.duration));
    expect(uniqueHypeDurations.size).toBeGreaterThan(1);

    // Contrasting VFX intensities between energetic hype and warm healing
    const hypeAvgIntensity =
      hypeTimeline.clips.reduce((acc, c) => acc + (c.visualEffectIntensity ?? 0), 0) /
      hypeTimeline.clips.length;
    const healingAvgIntensity =
      healingTimeline.clips.reduce((acc, c) => acc + (c.visualEffectIntensity ?? 0), 0) /
      healingTimeline.clips.length;
    expect(hypeAvgIntensity).toBeGreaterThan(healingAvgIntensity + 0.15);

    // Healing timeline should avoid aggressive glitch/shake transitions
    for (const clip of healingTimeline.clips.slice(1)) {
      expect(['glitch-slice', 'glitch-dissolve', 'shake-impact', 'rgb-split']).not.toContain(
        clip.transition
      );
    }
  });
});

describe('narrative pacing scoring module (shot duration & cut frequency)', () => {
  const uniformSeedClips = [
    { label: '开场镜头', duration: 3.0 },
    { label: '推进镜头', duration: 3.0 },
    { label: '高潮镜头', duration: 3.0 },
    { label: '结尾镜头', duration: 3.0 },
  ];

  it('scores 兴奋, 幽默, 冷静, and 悲伤 with distinct cut frequencies and shot lengths', () => {
    const excited = scoreNarrativePacing({ clips: uniformSeedClips, emotionTag: '兴奋' });
    const humorous = scoreNarrativePacing({ clips: uniformSeedClips, emotionTag: '幽默' });
    const calm = scoreNarrativePacing({ clips: uniformSeedClips, emotionTag: '冷静' });
    const sad = scoreNarrativePacing({ clips: uniformSeedClips, emotionTag: '悲伤' });

    for (const report of [excited, humorous, calm, sad]) {
      expect(report.overallScore).toBeGreaterThanOrEqual(0);
      expect(report.overallScore).toBeLessThanOrEqual(100);
      expect(report.tempoAlignmentScore).toBeGreaterThanOrEqual(0);
      expect(report.cutFrequencyScore).toBeGreaterThanOrEqual(0);
      expect(report.rhythmContrastScore).toBeGreaterThanOrEqual(0);
    }

    expect(excited.cadenceTier).toBe('rapid-punchy');
    expect(humorous.cadenceTier).toBe('brisk-playful');
    expect(calm.cadenceTier).toBe('balanced-steady');
    expect(sad.cadenceTier).toBe('slow-contemplative');

    // Cut frequency order: 兴奋 > 幽默 > 冷静 > 悲伤
    expect(excited.targetCutFrequencyPerMin).toBeGreaterThan(humorous.targetCutFrequencyPerMin);
    expect(humorous.targetCutFrequencyPerMin).toBeGreaterThan(calm.targetCutFrequencyPerMin);
    expect(calm.targetCutFrequencyPerMin).toBeGreaterThan(sad.targetCutFrequencyPerMin);

    // Average shot duration order: 悲伤 > 冷静 > 幽默 > 兴奋
    expect(sad.targetAvgShotDurationSec).toBeGreaterThan(calm.targetAvgShotDurationSec);
    expect(calm.targetAvgShotDurationSec).toBeGreaterThan(humorous.targetAvgShotDurationSec);
    expect(humorous.targetAvgShotDurationSec).toBeGreaterThan(excited.targetAvgShotDurationSec);
  });

  it('dynamically subdivides long shots for 兴奋 and lengthens shots for 悲伤 in applyAiPlanToProjects', () => {
    const longVideoAsset: MediaAsset = {
      id: 'long-vid-1',
      name: '街拍长镜头.mp4',
      type: 'video',
      url: 'blob:long-vid-1',
      duration: 24,
      width: 1080,
      height: 1920,
      source: 'upload',
    };

    const longClipPlan: AutoEditApiResponse = {
      projectTitle: '节奏测试成片',
      recommendedBpm: 118,
      platforms: [
        {
          platform: 'douyin',
          title: '节奏测试',
          caption: '测试正文',
          hashtags: ['节奏'],
          hookOpening: '看这一段节奏变化',
          ctaText: '欢迎留言',
          clips: [
            { assetIndex: 0, label: '镜头一', trimStart: 0, duration: 4.5, transition: 'cut', motion: 'ken-burns-in', filter: 'cinematic' },
            { assetIndex: 0, label: '镜头二', trimStart: 5, duration: 4.5, transition: 'crossfade', motion: 'pan-left', filter: 'cinematic' },
            { assetIndex: 0, label: '镜头三', trimStart: 10, duration: 4.5, transition: 'crossfade', motion: 'ken-burns-out', filter: 'cinematic' },
          ],
          subtitles: [
            { startTime: 0.2, duration: 3.5, text: '第一句字幕', position: 'bottom' },
            { startTime: 4.8, duration: 3.5, text: '第二句字幕', position: 'bottom' },
            { startTime: 9.2, duration: 3.5, text: '第三句字幕', position: 'bottom' },
          ],
        },
      ],
    };

    const excitedProject = applyAiPlanToProjects(
      longClipPlan,
      [longVideoAsset],
      createInitialPlatformProjects(),
      { emotionTag: '兴奋' }
    ).douyin;

    const sadProject = applyAiPlanToProjects(
      longClipPlan,
      [longVideoAsset],
      createInitialPlatformProjects(),
      { emotionTag: '悲伤' }
    ).douyin;

    // 兴奋 subdivides 4.5s shots into rapid cuts, sharply increasing clip count & cut frequency
    expect(excitedProject.clips.length).toBeGreaterThan(longClipPlan.platforms[0].clips.length);
    const excitedAvgDur =
      excitedProject.clips.reduce((s, c) => s + c.duration, 0) / excitedProject.clips.length;
    const sadAvgDur =
      sadProject.clips.reduce((s, c) => s + c.duration, 0) / sadProject.clips.length;

    expect(excitedProject.clips.length).toBeGreaterThan(sadProject.clips.length);
    expect(excitedAvgDur).toBeLessThan(2.2);
    expect(sadAvgDur).toBeGreaterThan(3.5);

    // Every split clip stays within source video bounds and subtitles stay within total timeline duration
    const excitedTotalDur = excitedProject.clips.reduce((s, c) => s + c.duration, 0);
    for (const clip of excitedProject.clips) {
      expect(clip.trimStart).toBeGreaterThanOrEqual(0);
      expect(clip.trimStart + clip.duration).toBeLessThanOrEqual(longVideoAsset.duration + 0.05);
    }
    for (const sub of excitedProject.subtitles) {
      expect(sub.startTime).toBeLessThan(excitedTotalDur);
    }
  });

  it('adjusts cut frequency and shot lengths in buildLocalBeatSyncTimeline for 兴奋 vs 幽默 vs 冷静 vs 悲伤', () => {
    const excited = buildLocalBeatSyncTimeline('douyin', BUILTIN_MEDIA_ASSETS, 116, [], 'zh-CN', '兴奋');
    const humorous = buildLocalBeatSyncTimeline('douyin', BUILTIN_MEDIA_ASSETS, 116, [], 'zh-CN', '幽默');
    const calm = buildLocalBeatSyncTimeline('douyin', BUILTIN_MEDIA_ASSETS, 116, [], 'zh-CN', '冷静');
    const sad = buildLocalBeatSyncTimeline('douyin', BUILTIN_MEDIA_ASSETS, 116, [], 'zh-CN', '悲伤');

    const avgDur = (clips: { duration: number }[]) =>
      clips.reduce((sum, c) => sum + c.duration, 0) / clips.length;

    // Shot count (cut frequency) decreases from 兴奋 -> 冷静 -> 悲伤
    expect(excited.clips.length).toBeGreaterThan(calm.clips.length);
    expect(humorous.clips.length).toBeGreaterThan(sad.clips.length);
    expect(calm.clips.length).toBeGreaterThanOrEqual(sad.clips.length);

    // Shot duration lengthens from 兴奋 < 幽默 < 冷静 < 悲伤
    expect(avgDur(excited.clips)).toBeLessThan(avgDur(humorous.clips));
    expect(avgDur(humorous.clips)).toBeLessThan(avgDur(calm.clips));
    expect(avgDur(calm.clips)).toBeLessThan(avgDur(sad.clips));
  });

  it('exposes applyNarrativePacingToClips directly for standalone retiming and cut-rate telemetry', () => {
    const initialClips = createInitialPlatformProjects().douyin.clips;
    const score = scoreNarrativePacing({
      clips: initialClips.map((c) => ({ label: c.label, duration: 4.0 })),
      emotionTag: '幽默',
    });
    const res = applyNarrativePacingToClips(initialClips, score, {
      assets: BUILTIN_MEDIA_ASSETS,
      enableSubdivision: true,
    });

    expect(res.clips.length).toBeGreaterThan(initialClips.length);
    expect(res.effectiveCutFrequencyPerMin).toBeGreaterThan(25);
  });
});

describe('smart remix (action climax detection & forced BPM beat alignment)', () => {
  const actionVideoA: MediaAsset = {
    id: 'vid-action-a',
    name: '街舞起跳爆发.mp4',
    type: 'video',
    url: 'blob:action-a',
    duration: 12,
    width: 1080,
    height: 1920,
    source: 'upload',
  };

  const actionVideoB: MediaAsset = {
    id: 'vid-action-b',
    name: '跑车漂移特写.mp4',
    type: 'video',
    url: 'blob:action-b',
    duration: 14,
    width: 1080,
    height: 1920,
    source: 'upload',
  };

  it('detects true high-motion action climax peaks via frame analysis with NMS spacing', () => {
    const peaks = detectVideoActionClimaxPoints(
      actionVideoA,
      [
        { timeSec: 0.5, motion: 18, sharpness: 65, brightness: 50 },
        { timeSec: 1.4, motion: 22, sharpness: 70, brightness: 52 },
        { timeSec: 2.37, motion: 94, sharpness: 88, brightness: 76 }, // Peak 1 (sudden burst)
        { timeSec: 2.75, motion: 86, sharpness: 80, brightness: 70 }, // Too close to Peak 1 -> suppressed
        { timeSec: 4.5, motion: 25, sharpness: 66, brightness: 50 },
        { timeSec: 7.19, motion: 91, sharpness: 92, brightness: 82 }, // Peak 2
        { timeSec: 10.2, motion: 30, sharpness: 60, brightness: 48 },
      ],
      { maxPeaks: 2, minPeakGapSec: 2.0 }
    );

    expect(peaks).toHaveLength(2);
    expect(peaks.every((p) => p.source === 'frame-analysis')).toBe(true);
    expect(peaks.map((p) => p.peakTimeSec)).toEqual([2.37, 7.19]);
    expect(peaks[0].climaxScore).toBeGreaterThanOrEqual(85);
    expect(peaks[1].climaxScore).toBeGreaterThanOrEqual(85);
  });

  it('forcibly locks off-beat action climax points and all cut boundaries onto exact BPM beats', () => {
    for (const bpm of [120, 128, 140]) {
      const beatSec = 60 / bpm;
      const result = buildSmartRemixTimeline({
        platform: 'douyin',
        assets: [actionVideoA, actionVideoB],
        bpm,
        emotionTag: '高燃兴奋',
        motionSamplesByAssetId: {
          [actionVideoA.id]: [
            { timeSec: 0.4, motion: 15, sharpness: 60 },
            { timeSec: 2.37, motion: 95, sharpness: 90, brightness: 80 },
            { timeSec: 5.0, motion: 20, sharpness: 65 },
            { timeSec: 8.63, motion: 89, sharpness: 84, brightness: 74 },
          ],
          [actionVideoB.id]: [
            { timeSec: 0.6, motion: 18, sharpness: 62 },
            { timeSec: 3.91, motion: 92, sharpness: 88, brightness: 78 },
            { timeSec: 6.5, motion: 24, sharpness: 66 },
            { timeSec: 10.47, motion: 96, sharpness: 92, brightness: 85 },
          ],
        },
        maxClips: 4,
      });

      expect(result.clips).toHaveLength(4);
      expect(result.beatAlignments).toHaveLength(4);
      expect(result.sfxEvents).toHaveLength(4);

      let cursorSec = 0;
      for (let i = 0; i < result.clips.length; i++) {
        const clip = result.clips[i];
        const alignment = result.beatAlignments[i];
        const asset = clip.assetId === actionVideoA.id ? actionVideoA : actionVideoB;

        // Cut boundary MUST sit on an exact integer BPM beat
        const startBeatDeltaMs =
          Math.abs(cursorSec - Math.round(cursorSec / beatSec) * beatSec) * 1000;
        expect(startBeatDeltaMs).toBeLessThanOrEqual(3);

        // Action climax inside the clip MUST forcibly lock to exact integer BPM beat
        const actualTimelinePeakSec = cursorSec + (alignment.sourcePeakTimeSec - clip.trimStart) / clip.speed;
        const targetBeatSec = alignment.beatIndex * beatSec;
        expect(Math.abs(actualTimelinePeakSec - targetBeatSec) * 1000).toBeLessThanOrEqual(3);
        expect(alignment.beatErrorMs).toBeLessThanOrEqual(3);

        // Synchronized SFX event sits on the exact same beat timestamp
        expect(Math.abs(result.sfxEvents[i].time - targetBeatSec) * 1000).toBeLessThanOrEqual(3);

        // Source video bounds respected
        expect(clip.trimStart).toBeGreaterThanOrEqual(0);
        expect(clip.trimStart + clip.duration * clip.speed).toBeLessThanOrEqual(asset.duration + 0.05);

        cursorSec += clip.duration;
      }

      // High-impact visual punch: non-first clips get kinetic motion blur & beat-synced VFX
      expect(result.clips[1].transition).not.toBe('crossfade');
      expect(result.clips[1].transitionMotionBlur).toBe(true);
      expect(result.sfxEvents.some((e) => e.type === 'bass-drop')).toBe(true);
    }
  });

  it('runs cleanly via async runSmartRemixForAssets even in headless environments', async () => {
    const result = await runSmartRemixForAssets({
      platform: 'tiktok',
      assets: [actionVideoA, actionVideoB],
      bpm: 126,
      emotionTag: '兴奋',
      maxClips: 4,
    });

    expect(result.clips).toHaveLength(4);
    expect(result.beatAlignments.every((m) => m.beatErrorMs <= 3)).toBe(true);
    expect(result.summaryText).toContain('126 BPM');
  });
});

describe('natural speech breath pacing & gentle BGM beat snap', () => {
  it('computes punctuation-, cut-, emotion-, and tightness-aware breath gaps', () => {
    const commaGap = computeNaturalSpeechGapSec({ prevText: '先磨好豆子，', breathPacing: 'natural' });
    const periodGap = computeNaturalSpeechGapSec({ prevText: '这就是手冲的秘密。', breathPacing: 'natural' });
    const ellipsisGap = computeNaturalSpeechGapSec({ prevText: '等你喝下第一口……', breathPacing: 'natural' });
    const crossCutGap = computeNaturalSpeechGapSec({
      prevText: '这就是手冲的秘密。',
      crossesClipBoundary: true,
      breathPacing: 'natural',
    });

    expect(ellipsisGap).toBeGreaterThan(periodGap);
    expect(periodGap).toBeGreaterThan(commaGap);
    expect(crossCutGap).toBeGreaterThan(periodGap);

    const tightGap = computeNaturalSpeechGapSec({ prevText: '太震撼了！', breathPacing: 'tight' });
    const naturalGap = computeNaturalSpeechGapSec({ prevText: '太震撼了！', breathPacing: 'natural' });
    const relaxedGap = computeNaturalSpeechGapSec({ prevText: '太震撼了！', breathPacing: 'relaxed' });
    expect(relaxedGap).toBeGreaterThan(naturalGap);
    expect(naturalGap).toBeGreaterThan(tightGap);

    const hypeGap = computeNaturalSpeechGapSec({ prevText: '准备起飞！', emotionTag: '高燃兴奋' });
    const sadGap = computeNaturalSpeechGapSec({ prevText: '再也没见过他。', emotionTag: '悲伤' });
    expect(sadGap).toBeGreaterThan(hypeGap);
  });

  it('snaps sentence onset gently forward to upcoming BGM half-beat without shortening breath', () => {
    // At 120 BPM, half-beat grid = 0.25s (2.00, 2.25, 2.50, ...)
    const snapped = snapSpeechOnsetToGentleBeat(2.14, 120, 0.16);
    expect(snapped).toBe(2.25);
    expect(snapped).toBeGreaterThanOrEqual(2.14);

    // If next grid point exceeds maxForwardShiftSec, keep candidate unchanged
    const unsnapped = snapSpeechOnsetToGentleBeat(2.02, 120, 0.12);
    expect(unsnapped).toBe(2.02);
  });

  it('inserts natural breath gaps and supports bidirectional tight/natural/relaxed re-spacing in alignProjectTimelineToVoiceover', () => {
    const baseProject = createInitialPlatformProjects().douyin;
    baseProject.audio.bpm = 120; // half-beat = 0.25s

    const crampedCues = [
      {
        id: 'vo-1',
        subtitleId: baseProject.subtitles[0]?.id,
        startTime: 0.1,
        duration: 1.8,
        audioDurationSec: 1.8,
        text: '你有没有发现，每次剪辑都感觉少了点呼吸感？',
        audioBase64: '',
        mimeType: 'audio/wav',
        voiceName: 'Kore' as const,
      },
      {
        id: 'vo-2',
        subtitleId: baseProject.subtitles[1]?.id,
        startTime: 1.95, // Way too tight (only 0.05s after vo-1 ends at 1.90s!)
        duration: 1.9,
        audioDurationSec: 1.9,
        text: '因为两句话接得太急，观众根本来不及反应。',
        audioBase64: '',
        mimeType: 'audio/wav',
        voiceName: 'Kore' as const,
      },
    ];

    const naturalAligned = alignProjectTimelineToVoiceover(baseProject, crampedCues, {
      breathPacing: 'natural',
      beatSnap: true,
    });
    const naturalGap =
      naturalAligned.voiceoverCues![1].startTime -
      (naturalAligned.voiceoverCues![0].startTime + naturalAligned.voiceoverCues![0].duration);
    // Natural breath pause after a question mark should be comfortably >= 0.35s (not 0.05s or 0.14s!)
    expect(naturalGap).toBeGreaterThanOrEqual(0.35);

    // Re-spacing to relaxed widens the pause; switching back to tight cleanly pulls it back closer
    const relaxedAligned = alignProjectTimelineToVoiceover(naturalAligned, naturalAligned.voiceoverCues!, {
      breathPacing: 'relaxed',
      beatSnap: false,
      recomputeSpacing: true,
    });
    const tightAligned = alignProjectTimelineToVoiceover(relaxedAligned, relaxedAligned.voiceoverCues!, {
      breathPacing: 'tight',
      beatSnap: false,
      recomputeSpacing: true,
    });

    const relaxedGap =
      relaxedAligned.voiceoverCues![1].startTime -
      (relaxedAligned.voiceoverCues![0].startTime + relaxedAligned.voiceoverCues![0].duration);
    const tightGap =
      tightAligned.voiceoverCues![1].startTime -
      (tightAligned.voiceoverCues![0].startTime + tightAligned.voiceoverCues![0].duration);

    expect(relaxedGap).toBeGreaterThan(naturalGap);
    expect(tightGap).toBeLessThan(relaxedGap);
    expect(tightGap).toBeGreaterThanOrEqual(0.18);
  });

  it('keeps a user length still when measured speech would stretch or trim the shots', () => {
    const base = createInitialPlatformProjects().douyin;
    const project: PlatformProjectState = {
      ...base,
      lockedDurationSec: 10,
      clips: [
        { ...base.clips[0], duration: 6, speed: 0.85, filter: 'warm-film' },
        { ...base.clips[1], duration: 4, speed: 0.85, filter: 'warm-film' },
      ],
      subtitles: [
        {
          id: 's1',
          startTime: 0.1,
          duration: 5,
          text: '先生啊，你可曾听过这渡口',
          style: 'douyin-yellow',
          position: 'bottom',
        },
        {
          id: 's2',
          startTime: 6.1,
          duration: 3,
          text: '船已靠岸，该释然了',
          style: 'douyin-yellow',
          position: 'bottom',
        },
      ],
      audio: { ...base.audio, bpm: 120, voiceBeatSnap: false, voicePlaybackRate: 0.92 },
    };
    const longCues = [
      {
        id: 'vo-1',
        subtitleId: 's1',
        startTime: 0.1,
        duration: 6,
        audioDurationSec: 6,
        playbackRate: 0.92,
        text: '先生啊，你可曾听过这渡口',
        audioBase64: '',
        mimeType: 'audio/wav',
        voiceName: 'Kore' as const,
      },
      {
        id: 'vo-2',
        subtitleId: 's2',
        startTime: 6.1,
        duration: 6,
        audioDurationSec: 6,
        playbackRate: 0.92,
        text: '船已靠岸，该释然了',
        audioBase64: '',
        mimeType: 'audio/wav',
        voiceName: 'Kore' as const,
      },
    ];

    const locked = alignProjectTimelineToVoiceover(project, longCues, { beatSnap: false });
    const lockedTotal = Number(
      locked.clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(2)
    );
    expect(lockedTotal).toBe(10);
    expect(locked.clips.map((clip) => clip.duration)).toEqual([6, 4]);
    expect(locked.clips.map((clip) => clip.speed)).toEqual([0.85, 0.85]);
    expect(locked.subtitles.map((subtitle) => subtitle.text)).toEqual([
      '先生啊，你可曾听过这渡口',
      '船已靠岸，该释然了',
    ]);
    expect(locked.voiceoverCues?.map((cue) => cue.playbackRate)).toEqual([0.92, 0.92]);
    expect(locked.voiceoverCues?.map((cue) => cue.text)).toEqual([
      '先生啊，你可曾听过这渡口',
      '船已靠岸，该释然了',
    ]);
    expect(locked.audio.voicePlaybackRate).toBe(0.92);

    const open = alignProjectTimelineToVoiceover(
      { ...project, lockedDurationSec: undefined },
      longCues,
      { beatSnap: false }
    );
    const openTotal = open.clips.reduce((sum, clip) => sum + clip.duration, 0);
    expect(openTotal).toBeGreaterThan(10);

    const shortCues = longCues.map((cue) => ({
      ...cue,
      duration: 1,
      audioDurationSec: 1,
    }));
    const trimmed = alignProjectTimelineToVoiceover(
      { ...project, lockedDurationSec: undefined },
      shortCues,
      { beatSnap: false }
    );
    const held = alignProjectTimelineToVoiceover(project, shortCues, { beatSnap: false });
    expect(trimmed.clips[0].duration).toBeLessThan(6);
    expect(held.clips.map((clip) => clip.duration)).toEqual([6, 4]);

    const drifted = alignProjectTimelineToVoiceover(
      {
        ...project,
        clips: [
          { ...project.clips[0], duration: 8 },
          { ...project.clips[1], duration: 6 },
        ],
      },
      longCues,
      { beatSnap: false }
    );
    expect(Number(drifted.clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(2))).toBe(10);
    expect(drifted.voiceoverCues?.map((cue) => cue.playbackRate)).toEqual([0.92, 0.92]);
    expect(drifted.subtitles.map((subtitle) => subtitle.text)).toEqual([
      '先生啊，你可曾听过这渡口',
      '船已靠岸，该释然了',
    ]);
  });

  it('restores a decrescendo tail after voice alignment and keeps a locked total', () => {
    const base = createInitialPlatformProjects().douyin;
    const opening = '先生啊，你可曾听过这渡口';
    const arrival = '船已靠岸，该释然了';
    const project: PlatformProjectState = {
      ...base,
      editingSkeleton: 'decrescendo',
      clips: [
        { ...base.clips[0], duration: 3, speed: 0.85, filter: 'warm-film', transition: 'cut' },
        { ...base.clips[1], duration: 3, speed: 0.85, filter: 'warm-film', transition: 'crossfade' },
      ],
      subtitles: [
        { id: 's1', startTime: 0.1, duration: 2.4, text: opening, style: 'douyin-yellow', position: 'bottom' },
        { id: 's2', startTime: 3.1, duration: 2.2, text: arrival, style: 'douyin-yellow', position: 'bottom' },
      ],
      audio: { ...base.audio, bpm: 92, voiceBeatSnap: false, voicePlaybackRate: 0.92 },
    };
    const cues = [
      {
        id: 'vo-1',
        subtitleId: 's1',
        startTime: 0.1,
        duration: 2.4,
        audioDurationSec: 2.4,
        playbackRate: 0.92,
        text: opening,
        audioBase64: '',
        mimeType: 'audio/wav',
        voiceName: 'Kore' as const,
      },
      {
        id: 'vo-2',
        subtitleId: 's2',
        startTime: 3.1,
        duration: 2.2,
        audioDurationSec: 2.2,
        playbackRate: 0.92,
        text: arrival,
        audioBase64: '',
        mimeType: 'audio/wav',
        voiceName: 'Kore' as const,
      },
    ];

    const open = alignProjectTimelineToVoiceover(project, cues, { beatSnap: false });
    expect(open.clips[1].duration).toBeGreaterThan(open.clips[0].duration);
    expect(open.clips[0].duration).toBeGreaterThanOrEqual(2.4);
    expect(open.clips[1].duration).toBeGreaterThanOrEqual(2.2);
    expect(open.subtitles.map((subtitle) => subtitle.text)).toEqual([opening, arrival]);
    expect(open.voiceoverCues?.map((cue) => cue.text)).toEqual([opening, arrival]);
    expect(open.clips.map((clip) => clip.speed)).toEqual([0.85, 0.85]);
    expect(open.audio.voicePlaybackRate).toBe(0.92);

    const locked = alignProjectTimelineToVoiceover(
      {
        ...project,
        lockedDurationSec: 10,
        clips: [
          { ...project.clips[0], duration: 4 },
          { ...project.clips[1], duration: 6 },
        ],
      },
      cues,
      { beatSnap: false }
    );
    expect(Number(locked.clips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(2))).toBe(10);
    expect(locked.clips.map((clip) => clip.duration)).toEqual([4, 6]);
    expect(locked.subtitles.map((subtitle) => subtitle.text)).toEqual([opening, arrival]);
    expect(locked.voiceoverCues?.map((cue) => cue.playbackRate)).toEqual([0.92, 0.92]);
  });

  it('keeps short connected phrases tight (<= 0.16s) while preserving long emotional ellipsis pauses (>= 0.45s)', () => {
    const shortClauseGap = computeNaturalSpeechGapSec({
      prevText: '你看这个细节',
      breathPacing: 'natural',
    });
    const commaGap = computeNaturalSpeechGapSec({
      prevText: '别急着划走，',
      breathPacing: 'natural',
    });
    const ellipsisGap = computeNaturalSpeechGapSec({
      prevText: '直到那天晚上……',
      breathPacing: 'natural',
    });

    expect(shortClauseGap).toBeLessThanOrEqual(0.16);
    expect(commaGap).toBeLessThanOrEqual(0.15);
    expect(ellipsisGap).toBeGreaterThanOrEqual(0.45);
    expect(ellipsisGap - shortClauseGap).toBeGreaterThanOrEqual(0.3);
  });
});

describe('Strong/Weak Beat Detection & Downbeat-Priority Cut/Breath Alignment', () => {
  function synthesizeFourOnTheFloorTrack(params: {
    bpm: number;
    durationSec: number;
    sampleRate: number;
    phaseOffsetSec: number;
  }): Float32Array {
    const { bpm, durationSec, sampleRate, phaseOffsetSec } = params;
    const totalSamples = Math.floor(durationSec * sampleRate);
    const buffer = new Float32Array(totalSamples);
    const beatSec = 60 / bpm;

    for (let beatIdx = 0; ; beatIdx++) {
      const beatStart = phaseOffsetSec + beatIdx * beatSec;
      if (beatStart >= durationSec - 0.05) break;
      const beatInBar = beatIdx % 4;
      const amp = beatInBar === 0 ? 0.95 : beatInBar === 2 ? 0.52 : 0.16;
      const freq = beatInBar === 0 ? 82 : beatInBar === 2 ? 155 : 420;
      const hitLenSamples = Math.floor(0.08 * sampleRate);
      const startSample = Math.floor(beatStart * sampleRate);

      for (let i = 0; i < hitLenSamples && startSample + i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.exp(-t * 36);
        buffer[startSample + i] += amp * env * Math.sin(2 * Math.PI * freq * t);
      }
    }
    return buffer;
  }

  it('detects strong downbeats and phase offset accurately from raw PCM audio waveforms', () => {
    const sampleRate = 8000;
    const pcm = synthesizeFourOnTheFloorTrack({
      bpm: 120, // beatInterval = 0.5s, bar = 2.0s
      durationSec: 8.5,
      sampleRate,
      phaseOffsetSec: 0.25, // downbeats at 0.25s, 2.25s, 4.25s, 6.25s, 8.25s
    });

    const grid = detectStrongWeakBeatsFromAudioSamples({
      samples: pcm,
      sampleRate,
      bpm: 120,
      beatsPerBar: 4,
    });

    expect(grid.source).toBe('audio-pcm');
    expect(grid.strongBeatTimes.length).toBeGreaterThanOrEqual(4);

    // Every expected kick downbeat (0.25, 2.25, 4.25, 6.25) should match a detected strong beat within ±0.05s
    for (const expectedDownbeat of [0.25, 2.25, 4.25, 6.25]) {
      const nearestDist = Math.min(
        ...grid.strongBeatTimes.map((t) => Math.abs(t - expectedDownbeat))
      );
      expect(nearestDist).toBeLessThanOrEqual(0.05);
    }

    const strongBeats = grid.beats.filter((b) => b.level === 'strong');
    const weakBeats = grid.beats.filter((b) => b.level === 'weak');
    const avgStrong =
      strongBeats.reduce((sum, b) => sum + b.strength, 0) / Math.max(1, strongBeats.length);
    const avgWeak =
      weakBeats.reduce((sum, b) => sum + b.strength, 0) / Math.max(1, weakBeats.length);
    expect(avgStrong).toBeGreaterThan(avgWeak + 0.35);
  });

  it('generates musical 4/4 and 3/4 strong/medium/weak grids when raw PCM is unavailable', () => {
    const grid44 = detectStrongWeakBeats({ durationSec: 8, bpm: 120, beatsPerBar: 4 });
    expect(grid44.source).toBe('bpm-meter');
    expect(grid44.strongBeatTimes.slice(0, 4)).toEqual([0, 2, 4, 6]);
    expect(grid44.mediumBeatTimes.slice(0, 4)).toEqual([1, 3, 5, 7]);

    const grid34 = detectStrongWeakBeats({ durationSec: 6, bpm: 120, beatsPerBar: 3 });
    expect(grid34.strongBeatTimes.slice(0, 4)).toEqual([0, 1.5, 3, 4.5]);
    expect(grid34.mediumBeatTimes.length).toBe(0);
  });

  it('snaps off-beat clip cuts preferentially onto strong downbeats while respecting video bounds', () => {
    const grid = detectStrongWeakBeats({ durationSec: 12, bpm: 120, beatsPerBar: 4 });
    const boundedVideoAsset: MediaAsset = {
      id: 'vid-bounded',
      name: '短素材.mp4',
      type: 'video',
      url: 'https://example.com/bounded.mp4',
      thumbnail: 'https://example.com/bounded.jpg',
      duration: 2.2,
      aspectRatio: '9:16',
      source: 'upload',
    };

    const offBeatClips = [
      {
        id: 'c1',
        assetId: boundedVideoAsset.id,
        label: 'Shot 1',
        trimStart: 0.3, // max available duration = 1.9s -> cannot stretch past 2.0s strong beat!
        duration: 1.72,
        transition: 'cut' as const,
        motion: 'ken-burns-in' as const,
        filter: 'cinematic' as const,
        speed: 1,
      },
      {
        id: 'c2',
        assetId: BUILTIN_MEDIA_ASSETS[0].id,
        label: 'Shot 2',
        trimStart: 0,
        duration: 2.24,
        transition: 'zoom-blur' as const,
        motion: 'pan-left' as const,
        filter: 'cinematic' as const,
        speed: 1,
      },
      {
        id: 'c3',
        assetId: BUILTIN_MEDIA_ASSETS[1].id,
        label: 'Shot 3',
        trimStart: 0,
        duration: 1.88,
        transition: 'glitch-dissolve' as const,
        motion: 'ken-burns-out' as const,
        filter: 'cinematic' as const,
        speed: 1,
      },
      {
        id: 'c4',
        assetId: BUILTIN_MEDIA_ASSETS[2].id,
        label: 'Shot 4',
        trimStart: 0,
        duration: 2.1,
        transition: 'crossfade' as const,
        motion: 'pan-right' as const,
        filter: 'cinematic' as const,
        speed: 1,
      },
    ];

    const aligned = alignCutsToStrongBeats({
      clips: offBeatClips,
      beatGrid: grid,
      assets: [boundedVideoAsset, ...BUILTIN_MEDIA_ASSETS],
    });

    // Clip 0 must strictly respect its video asset bound (trimStart 0.3 + duration <= 2.2)
    expect(aligned.clips[0].trimStart + aligned.clips[0].duration).toBeLessThanOrEqual(
      boundedVideoAsset.duration + 0.01
    );

    // Subsequent cuts on unbounded image assets should land cleanly on strong downbeats (4.0s, 6.0s)
    expect(aligned.strongCutCount).toBeGreaterThanOrEqual(2);
    const cut2 = aligned.alignedCutMarkers[1];
    const cut3 = aligned.alignedCutMarkers[2];
    expect(cut2.beatLevel).toBe('strong');
    expect(cut3.beatLevel).toBe('strong');
    expect(cut2.cutTimeSec).toBeCloseTo(4.0, 1);
    expect(cut3.cutTimeSec).toBeCloseTo(6.0, 1);
  });

  it('places one-click AI cuts on strong beats and spaces out cramped consecutive subtitles', () => {
    const sampleRate = 8000;
    const pcm = synthesizeFourOnTheFloorTrack({
      bpm: 120,
      durationSec: 10,
      sampleRate,
      phaseOffsetSec: 0, // Strong beats at 0, 2, 4, 6, 8s
    });

    const plan: AutoEditApiResponse = {
      projectTitle: '强弱节拍卡点测试',
      recommendedBpm: 120,
      recommendedStyle: 'beat-sync',
      recommendedBgmPreset: 'french-chic-106',
      recommendedVoice: 'Kore',
      recommendedVoiceMode: 'standard',
      platforms: [
        {
          platform: 'douyin',
          title: '强拍切点测试',
          caption: '重拍切换与自然呼吸感。',
          hashtags: ['卡点'],
          hookOpening: '开场钩子',
          ctaText: '点赞收藏',
          clips: [
            { assetIndex: 0, label: '镜头1', trimStart: 0, duration: 1.82, transition: 'cut', motion: 'ken-burns-in', filter: 'cinematic' },
            { assetIndex: 1, label: '镜头2', trimStart: 0, duration: 2.16, transition: 'zoom-blur', motion: 'pan-left', filter: 'cinematic' },
            { assetIndex: 2, label: '镜头3', trimStart: 0, duration: 1.94, transition: 'speed-stretch', motion: 'ken-burns-out', filter: 'cinematic' },
            { assetIndex: 3, label: '镜头4', trimStart: 0, duration: 2.08, transition: 'crossfade', motion: 'pan-right', filter: 'cinematic' },
          ],
          subtitles: [
            // Cramped consecutive lines (0.04s and 0.05s gaps!) that used to rush into each other
            { startTime: 0.1, duration: 1.86, text: '你是不是总觉得两句话接得太急？', position: 'bottom' },
            { startTime: 2.0, duration: 1.85, text: '其实问题出在切点没有落在重拍上！', position: 'bottom' },
            { startTime: 3.9, duration: 1.9, text: '留出自然气口，整条视频瞬间高级。', position: 'bottom' },
          ],
        },
      ],
    };

    const initial = createInitialPlatformProjects();
    const updated = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, initial, {
      audioSamples: pcm,
      audioSampleRate: sampleRate,
    });

    const douyin = updated.douyin;
    const cuts: number[] = [];
    let cursor = 0;
    for (let i = 0; i < douyin.clips.length - 1; i++) {
      cursor += douyin.clips[i].duration;
      cuts.push(Number(cursor.toFixed(2)));
    }

    // All internal cuts should land directly on strong downbeats (2.0s, 4.0s, 6.0s)
    expect(cuts[0]).toBeCloseTo(2.0, 1);
    expect(cuts[1]).toBeCloseTo(4.0, 1);
    expect(cuts[2]).toBeCloseTo(6.0, 1);

    // Consecutive subtitles should now have natural breathing pauses (>= 0.30s), NOT 0.04s
    const gap01 =
      douyin.subtitles[1].startTime -
      (douyin.subtitles[0].startTime + douyin.subtitles[0].duration);
    const gap12 =
      douyin.subtitles[2].startTime -
      (douyin.subtitles[1].startTime + douyin.subtitles[1].duration);
    expect(gap01).toBeGreaterThanOrEqual(0.3);
    expect(gap12).toBeGreaterThanOrEqual(0.3);
  });

  it('prefers upcoming strong downbeats in snapSpeechOnsetToStrongBeat without shortening pauses', () => {
    const grid = detectStrongWeakBeats({ durationSec: 8, bpm: 120, beatsPerBar: 4 }); // Strong at 0, 2, 4, 6; Medium at 1, 3, 5, 7

    // Candidate 1.82s is 0.18s before strong downbeat 2.00s -> snaps cleanly forward to 2.00s
    expect(snapSpeechOnsetToStrongBeat(1.82, grid)).toBe(2.0);
    // Candidate 2.86s is 0.14s before medium beat 3.00s -> snaps cleanly forward to 3.00s
    expect(snapSpeechOnsetToStrongBeat(2.86, grid)).toBe(3.0);
    // Never moves earlier than candidateStartSec
    expect(snapSpeechOnsetToStrongBeat(2.04, grid)).toBeGreaterThanOrEqual(2.04);

    // alignSubtitlesToStrongBeatsAndBreath preserves well-spaced subtitles untouched
    const wellSpaced = alignSubtitlesToStrongBeatsAndBreath({
      subtitles: [
        { id: 's1', startTime: 0.1, duration: 1.5, text: '第一句。', style: 'clean', position: 'bottom' },
        { id: 's2', startTime: 2.2, duration: 1.5, text: '第二句。', style: 'clean', position: 'bottom' },
      ],
      clips: createInitialPlatformProjects().douyin.clips,
      beatGrid: grid,
    });
    expect(wellSpaced[1].startTime).toBe(2.2);
  });
});

describe('Narrative Rhythm Presets (叙事节奏: 紧张/舒缓/叙述/狂欢)', () => {
  it('orders beat alignment sensitivity and cut frequency multipliers monotonically (soothing < narrative < tense < carnival)', () => {
    const soothing = getNarrativeRhythmConfig('soothing');
    const narrative = getNarrativeRhythmConfig('narrative');
    const tense = getNarrativeRhythmConfig('tense');
    const carnival = getNarrativeRhythmConfig('carnival');

    expect(Object.keys(NARRATIVE_RHYTHM_PRESETS).sort()).toEqual([
      'carnival',
      'narrative',
      'soothing',
      'tense',
    ]);

    expect(soothing.beatSensitivity).toBeLessThan(narrative.beatSensitivity);
    expect(narrative.beatSensitivity).toBeLessThan(tense.beatSensitivity);
    expect(tense.beatSensitivity).toBeLessThan(carnival.beatSensitivity);

    expect(soothing.cutFrequencyMultiplier).toBeLessThan(narrative.cutFrequencyMultiplier);
    expect(narrative.cutFrequencyMultiplier).toBeLessThan(tense.cutFrequencyMultiplier);
    expect(tense.cutFrequencyMultiplier).toBeLessThan(carnival.cutFrequencyMultiplier);

    expect(carnival.durationMultiplier).toBeLessThan(tense.durationMultiplier);
    expect(tense.durationMultiplier).toBeLessThan(narrative.durationMultiplier);
    expect(narrative.durationMultiplier).toBeLessThan(soothing.durationMultiplier);
  });

  it('dynamically adjusts beat alignment sensitivity in alignCutsToStrongBeats', () => {
    const grid = detectStrongWeakBeats({ durationSec: 16, bpm: 120, beatsPerBar: 4 });
    const offBeatClips = [
      { id: 'c1', assetId: 'a1', label: '镜头1', trimStart: 0, duration: 1.58, transition: 'cut' as const, motion: 'ken-burns-in' as const, filter: 'natural' as const, speed: 1 },
      { id: 'c2', assetId: 'a2', label: '镜头2', trimStart: 0, duration: 1.78, transition: 'crossfade' as const, motion: 'pan-left' as const, filter: 'natural' as const, speed: 1 },
      { id: 'c3', assetId: 'a3', label: '镜头3', trimStart: 0, duration: 2.06, transition: 'crossfade' as const, motion: 'ken-burns-out' as const, filter: 'natural' as const, speed: 1 },
      { id: 'c4', assetId: 'a4', label: '镜头4', trimStart: 0, duration: 2.1, transition: 'crossfade' as const, motion: 'pan-right' as const, filter: 'natural' as const, speed: 1 },
    ];

    const soothingAligned = alignCutsToStrongBeats({
      clips: offBeatClips,
      beatGrid: grid,
      rhythmPreset: 'soothing',
    });
    const tenseAligned = alignCutsToStrongBeats({
      clips: offBeatClips,
      beatGrid: grid,
      rhythmPreset: 'tense',
    });
    const carnivalAligned = alignCutsToStrongBeats({
      clips: offBeatClips,
      beatGrid: grid,
      rhythmPreset: 'carnival',
    });

    expect(soothingAligned.beatSensitivity).toBeLessThan(tenseAligned.beatSensitivity);
    expect(tenseAligned.beatSensitivity).toBeLessThan(carnivalAligned.beatSensitivity);

    const snappedCount = (res: ReturnType<typeof alignCutsToStrongBeats>) =>
      res.alignedCutMarkers.filter((m) => m.beatIndex >= 0).length;
    expect(snappedCount(carnivalAligned)).toBeGreaterThan(snappedCount(soothingAligned));
    expect(tenseAligned.strongCutCount + tenseAligned.mediumCutCount).toBeGreaterThanOrEqual(
      soothingAligned.strongCutCount + soothingAligned.mediumCutCount
    );
  });

  it('dynamically adjusts cut frequency and shot lengths across all 4 narrative rhythms in AI auto-edit and local beat-sync', () => {
    const basePlan: AutoEditApiResponse = {
      projectTitle: '城市街拍灵感',
      recommendedBpm: 120,
      recommendedStyle: 'auto',
      recommendedBgmPreset: 'french-chic-106',
      recommendedVoice: 'Zephyr',
      recommendedVoiceMode: 'standard',
      platforms: [
        {
          platform: 'douyin',
          title: '城市街拍剪辑',
          caption: '测试不同叙事节奏的切镜频率',
          hashtags: ['节奏剪辑'],
          hookOpening: '开场画面',
          ctaText: '关注',
          clips: [
            { assetIndex: 0, label: '镜头1', trimStart: 0, duration: 4.6, transition: 'cut', motion: 'ken-burns-in', filter: 'cinematic' },
            { assetIndex: 1, label: '镜头2', trimStart: 0, duration: 4.8, transition: 'crossfade', motion: 'pan-left', filter: 'cinematic' },
            { assetIndex: 2, label: '镜头3', trimStart: 0, duration: 4.5, transition: 'crossfade', motion: 'ken-burns-out', filter: 'cinematic' },
          ],
          subtitles: [
            { startTime: 0.2, duration: 3.0, text: '第一段旁白介绍城市氛围。', position: 'bottom' },
            { startTime: 3.6, duration: 3.2, text: '第二段推进镜头与节奏。', position: 'bottom' },
          ],
        },
      ],
    };

    const initial = createInitialPlatformProjects();
    const runFor = (rhythmPreset: 'soothing' | 'narrative' | 'tense' | 'carnival') => {
      const updated = applyAiPlanToProjects(basePlan, BUILTIN_MEDIA_ASSETS, initial, {
        rhythmPreset,
      });
      const clips = updated.douyin.clips;
      const totalDur = clips.reduce((s, c) => s + c.duration, 0);
      return {
        clipCount: clips.length,
        avgShotSec: totalDur / clips.length,
        cutsPerMin: (clips.length / totalDur) * 60,
      };
    };

    const soothing = runFor('soothing');
    const narrative = runFor('narrative');
    const tense = runFor('tense');
    const carnival = runFor('carnival');

    expect(soothing.cutsPerMin).toBeLessThan(narrative.cutsPerMin);
    expect(narrative.cutsPerMin).toBeLessThan(tense.cutsPerMin);
    expect(tense.cutsPerMin).toBeLessThan(carnival.cutsPerMin);

    expect(carnival.avgShotSec).toBeLessThan(tense.avgShotSec);
    expect(tense.avgShotSec).toBeLessThan(narrative.avgShotSec);
    expect(narrative.avgShotSec).toBeLessThan(soothing.avgShotSec);

    const localSoothing = buildLocalBeatSyncTimeline(
      'douyin',
      BUILTIN_MEDIA_ASSETS,
      120,
      initial.douyin.subtitles,
      'zh-CN',
      undefined,
      { rhythmPreset: 'soothing' }
    );
    const localCarnival = buildLocalBeatSyncTimeline(
      'douyin',
      BUILTIN_MEDIA_ASSETS,
      120,
      initial.douyin.subtitles,
      'zh-CN',
      undefined,
      { rhythmPreset: 'carnival' }
    );
    expect(localCarnival.clips.length).toBeGreaterThan(localSoothing.clips.length);
  });

  it('defaults autoFrameExpand to true, preserves manual OFF, and leaves clip expand mode for AI to choose', () => {
    const initial = createInitialPlatformProjects();
    expect(initial.douyin.autoFrameExpand).toBe(true);
    expect(initial.tiktok.autoFrameExpand).toBe(true);

    const plan: AutoEditApiResponse = {
      projectTitle: '测试自动画面扩展',
      recommendedStyle: 'cinematic-story',
      recommendedBpm: 110,
      platforms: [
        {
          platform: 'douyin',
          title: '测试标题',
          caption: '测试文案',
          hashtags: ['测试'],
          hookOpening: '开头',
          ctaText: '关注',
          clips: [
            {
              assetIndex: 0,
              label: '镜头1',
              trimStart: 0,
              duration: 3,
              transition: 'cut',
              motion: 'ken-burns-in',
              filter: 'warm-film',
            },
          ],
          subtitles: [{ startTime: 0.2, duration: 2.2, text: '测试字幕', position: 'bottom' }],
        },
      ],
    };

    const withOn = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, initial);
    expect(withOn.douyin.autoFrameExpand).toBe(true);
    // Concrete frameExpand mode/tag is not hardcoded so AI can choose it per clip
    expect(withOn.douyin.clips[0]?.frameExpand).toBeUndefined();

    const manuallyOff = {
      ...initial,
      douyin: {
        ...initial.douyin,
        autoFrameExpand: false,
      },
    };
    const withOff = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, manuallyOff);
    expect(withOff.douyin.autoFrameExpand).toBe(false);
  });
});







