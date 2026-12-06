import { describe, expect, it } from 'vitest';
import type { AutoEditApiResponse } from '../types/studio';
import { ensureAutoEditPlatforms } from './ensureAutoEditPlatforms';
import { applyAiPlanToProjects, BUILTIN_MEDIA_ASSETS, createInitialPlatformProjects } from './autoEditEngine';

describe('ensureAutoEditPlatforms', () => {
  it('lifts a flat clip list into one platform plan', () => {
    const flat = {
      projectTitle: '把生活拍成电影',
      recommendedBpm: 92,
      platform: 'douyin',
      platformCopy: {
        title: '把生活拍成电影感',
        hook: '把生活过成电影',
        subtitle: '每一帧都值得珍藏',
        hashtags: ['治愈系'],
      },
      unifiedColorGrading: { filter: 'warm-film' },
      clips: [
        { assetIndex: 5, duration: 2, trimStart: 0, transition: 'cut', subtitle: '把生活过成电影' },
        { assetIndex: 2, duration: 2.4, trimStart: 0, transition: 'crossfade', subtitle: '夜市灯火' },
      ],
    } as unknown as AutoEditApiResponse;

    const plan = ensureAutoEditPlatforms(flat);
    expect(plan.platforms).toHaveLength(1);
    expect(plan.platforms[0].platform).toBe('douyin');
    expect(plan.platforms[0].clips.map((clip) => clip.assetIndex)).toEqual([5, 2]);
    expect(plan.platforms[0].clips[0].filter).toBe('warm-film');
    expect(plan.platforms[0].subtitles.map((cue) => cue.text)).toEqual(['把生活过成电影', '夜市灯火']);
    expect(plan.platforms[0].hookOpening).toBe('把生活过成电影');

    const projects = applyAiPlanToProjects(plan, BUILTIN_MEDIA_ASSETS, createInitialPlatformProjects());
    expect(projects.douyin.clips).toHaveLength(2);
    expect(projects.douyin.subtitles[0]?.text).toBe('把生活过成电影');
  });
});
