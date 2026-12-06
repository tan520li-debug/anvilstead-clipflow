import { describe, expect, it } from 'vitest';
import { createInitialPlatformProjects } from '../../utils/autoEditEngine';
import {
  applyStyleTemplateToProject,
  BUILTIN_STYLE_TEMPLATES,
  extractStyleTemplateFromProject,
  renameCustomStyleTemplate,
} from './styleTemplates';

describe('styleTemplates', () => {
  it('applies a brand template to clips, subtitles, audio, and plugins while keeping first clip cut', () => {
    const initial = createInitialPlatformProjects().douyin;
    const cinemaTpl = BUILTIN_STYLE_TEMPLATES.find((t) => t.id === 'tpl-cinema-story')!;

    const updated = applyStyleTemplateToProject(initial, cinemaTpl);
    expect(updated.clips[0]?.transition).toBe('cut');
    if (updated.clips.length > 1) {
      expect(updated.clips[1]?.transition).toBe(cinemaTpl.transition);
    }
    expect(updated.clips.every((c) => c.filter === cinemaTpl.filter)).toBe(true);
    expect(updated.clips.every((c) => c.motion === cinemaTpl.motion)).toBe(true);
    expect(updated.subtitles.every((s) => s.style === cinemaTpl.subtitleStyle)).toBe(true);
    expect(updated.audio.bgmPreset).toBe(cinemaTpl.bgmPreset);
    expect(updated.audio.bpm).toBe(cinemaTpl.bpm);
    expect(updated.viralPlugins?.cinemaLetterbox?.enabled).toBe(true);
  });

  it('extracts a reusable custom style template from an existing project', () => {
    const project = createInitialPlatformProjects().douyin;
    const extracted = extractStyleTemplateFromProject(project, '我的主号风格', '用于日常咖啡教程');

    expect(extracted.source).toBe('custom');
    expect(extracted.name).toBe('我的主号风格');
    expect(extracted.bpm).toBe(project.audio.bpm);
    expect(extracted.bgmPreset).toBe(project.audio.bgmPreset);
  });

  it('renames custom templates cleanly while leaving builtin templates and empty names untouched', () => {
    const project = createInitialPlatformProjects().douyin;
    const custom = extractStyleTemplateFromProject(project, '初始风格');
    const builtin = BUILTIN_STYLE_TEMPLATES[0]!;

    const renamed = renameCustomStyleTemplate([custom, builtin], custom.id, '  新咖啡主号模板  ');
    expect(renamed[0]?.name).toBe('新咖啡主号模板');
    expect(renamed[1]?.name).toBe(builtin.name);

    const blankAttempt = renameCustomStyleTemplate(renamed, custom.id, '   ');
    expect(blankAttempt[0]?.name).toBe('新咖啡主号模板');

    const builtinAttempt = renameCustomStyleTemplate(renamed, builtin.id, '试图修改内置');
    expect(builtinAttempt[1]?.name).toBe(builtin.name);
  });
});
