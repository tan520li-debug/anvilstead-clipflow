import { describe, expect, it } from 'vitest';
import {
  ALL_TRANSITION_IDS,
  ALL_VISUAL_EFFECT_IDS,
  TRANSITION_CATALOG,
  TRANSITION_DISPLAY_NAMES,
  TRANSITION_SHORT_LABELS,
  VIRAL_PLUGIN_BUNDLES,
  VIRAL_TRANSITION_PACKS,
  VIRAL_TRANSITION_PRESETS,
  VISUAL_EFFECT_CATALOG,
  countEnabledViralPlugins,
  getViralPluginBundleConfig,
  isValidTransition,
  isValidViralPluginBundle,
  isValidVisualEffect,
} from './effectsCatalog';
import { applyAiPlanToProjects, createEmptyPlatformProjects } from './autoEditEngine';
import { computeVisualEffectTransform } from './viralPluginsRenderer';

describe('effectsCatalog & viral plugins', () => {
  it('exposes 24 unique transitions including core viral presets and curated packs', () => {
    expect(ALL_TRANSITION_IDS).toHaveLength(24);
    expect(new Set(ALL_TRANSITION_IDS).size).toBe(24);
    expect(TRANSITION_CATALOG).toHaveLength(24);

    for (const id of ALL_TRANSITION_IDS) {
      expect(isValidTransition(id)).toBe(true);
      expect(TRANSITION_DISPLAY_NAMES[id].length).toBeGreaterThan(0);
      expect(TRANSITION_SHORT_LABELS[id].length).toBeGreaterThan(0);
    }

    // Core viral short-video transitions requested
    expect(isValidTransition('motion-blur-whip')).toBe(true);
    expect(isValidTransition('fast-stretch')).toBe(true);
    expect(isValidTransition('glitch-dissolve')).toBe(true);
    expect(isValidTransition('split-wipe')).toBe(true);
    expect(TRANSITION_DISPLAY_NAMES['motion-blur-whip']).toBe('运镜模糊');
    expect(TRANSITION_DISPLAY_NAMES['fast-stretch']).toBe('快速拉伸');
    expect(TRANSITION_DISPLAY_NAMES['glitch-dissolve']).toBe('故障叠化');
    expect(TRANSITION_DISPLAY_NAMES['split-wipe']).toBe('分屏擦除');

    expect(VIRAL_TRANSITION_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(VIRAL_TRANSITION_PRESETS.slice(0, 4).map((t) => t.id)).toEqual([
      'motion-blur-whip',
      'fast-stretch',
      'glitch-dissolve',
      'split-wipe',
    ]);
    expect(VIRAL_TRANSITION_PACKS.length).toBeGreaterThanOrEqual(4);
    for (const pack of VIRAL_TRANSITION_PACKS) {
      expect(pack.sequence.length).toBeGreaterThan(0);
      pack.sequence.forEach((tr) => expect(isValidTransition(tr)).toBe(true));
    }

    expect(isValidTransition('non-existent')).toBe(false);
  });

  it('exposes 10 visual effects and valid viral plugin bundles', () => {
    expect(ALL_VISUAL_EFFECT_IDS).toHaveLength(10);
    expect(VISUAL_EFFECT_CATALOG).toHaveLength(10);
    expect(isValidVisualEffect('beat-pulse')).toBe(true);
    expect(isValidVisualEffect('vhs-retro')).toBe(true);
    expect(isValidVisualEffect('bogus')).toBe(false);

    expect(VIRAL_PLUGIN_BUNDLES.length).toBeGreaterThanOrEqual(5);
    expect(isValidViralPluginBundle('douyin-viral')).toBe(true);
    expect(countEnabledViralPlugins(getViralPluginBundleConfig('douyin-viral'))).toBe(5);
    expect(countEnabledViralPlugins(getViralPluginBundleConfig('none'))).toBe(0);
  });

  it('computes dynamic transforms for beat-pulse and kinetic-shake VFX', () => {
    const beatT = computeVisualEffectTransform('beat-pulse', 0.8, 0.0, 120, 720, 1280);
    expect(beatT.extraScale).toBeGreaterThan(1.01);

    const shakeT = computeVisualEffectTransform('kinetic-shake', 0.8, 0.4, 120, 720, 1280);
    expect(shakeT.extraScale).toBeGreaterThan(1.04);
    expect(Math.abs(shakeT.offsetX) + Math.abs(shakeT.offsetY)).toBeGreaterThan(0);

    const noneT = computeVisualEffectTransform('none', 0.8, 0.4, 120, 720, 1280);
    expect(noneT).toEqual({ extraScale: 1, offsetX: 0, offsetY: 0, rotationRad: 0 });
  });

  it('applies new transitions, per-clip visualEffect, and recommendedViralBundle via applyAiPlanToProjects', () => {
    const empty = createEmptyPlatformProjects();
    const assets = [
      {
        id: 'vid-1',
        name: 'demo.mp4',
        type: 'video' as const,
        url: 'blob:demo',
        duration: 12,
        width: 720,
        height: 1280,
        source: 'upload' as const,
      },
    ];

    const updated = applyAiPlanToProjects(
      {
        projectTitle: '测试成片',
        recommendedBpm: 124,
        recommendedViralBundle: 'douyin-viral',
        platforms: [
          {
            platform: 'douyin',
            title: '测试标题',
            caption: '测试正文',
            hashtags: ['测试'],
            hookOpening: '三秒看懂核心亮点',
            ctaText: '点赞收藏不迷路',
            clips: [
              {
                assetIndex: 0,
                label: '开场镜头',
                trimStart: 0,
                duration: 2.2,
                transition: 'cut',
                motion: 'ken-burns-in',
                filter: 'cinematic',
                visualEffect: 'light-leak-glow',
              },
              {
                assetIndex: 0,
                label: '转场高光',
                trimStart: 3,
                duration: 2.6,
                transition: 'light-leak',
                motion: 'pan-left',
                filter: 'warm-film',
                visualEffect: 'film-grain',
              },
            ],
            subtitles: [],
          },
        ],
      },
      assets,
      empty
    );

    expect(updated.douyin.clips[1].transition).toBe('light-leak');
    expect(updated.douyin.clips[0].visualEffect).toBe('light-leak-glow');
    expect(updated.douyin.clips[1].visualEffect).toBe('film-grain');
    expect(updated.douyin.viralPlugins?.progressBar?.enabled).toBe(true);
    expect(updated.douyin.viralPlugins?.hookBanner?.enabled).toBe(true);
  });
});
