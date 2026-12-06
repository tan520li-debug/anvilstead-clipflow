import { describe, expect, it } from 'vitest';
import { createInitialPlatformProjects } from '../../utils/autoEditEngine';
import type { StudioSessionSnapshot } from './studioSession';
import {
  buildProjectDraftRecord,
  parseDraftBackupJson,
  sanitizeSnapshotForCloud,
  serializeDraftToBackupJson,
} from './projectDrafts';

function sampleSnapshot(): StudioSessionSnapshot {
  const projects = createInitialPlatformProjects();
  return {
    activePlatform: 'douyin',
    projects,
    brief: '早八人3分钟手冲咖啡教程',
    editingStyle: 'beat-sync',
    targetPlatforms: ['douyin', 'tiktok'],
    targetDuration: 15,
    bpm: 128,
    autoSoundOnEdit: true,
    selectedClipId: projects.douyin.clips[0]?.id ?? null,
    selectedSubtitleId: null,
    selectedAssetIdsForGen: [],
    playheadSec: 2.5,
  };
}

describe('projectDrafts', () => {
  it('builds a normalized draft record with derived name and timeline metrics', () => {
    const snap = sampleSnapshot();
    const record = buildProjectDraftRecord(snap, { id: 'proj_test_1' });

    expect(record.id).toBe('proj_test_1');
    expect(record.name.length).toBeGreaterThan(0);
    expect(record.clipCount).toBe(snap.projects.douyin!.clips.length);
    expect(record.totalDurationSec).toBeGreaterThan(0);
    expect(record.aspectRatio).toBe('9:16');
  });

  it('strips undefined values, blob URLs, and raw base64 audio before cloud sync', () => {
    const snap = sampleSnapshot();
    const dy = snap.projects.douyin!;
    dy.audio.customAudioUrl = 'blob:http://localhost/audio-123';
    dy.voiceoverCues = [
      {
        id: 'cue-1',
        startTime: 0,
        duration: 2.0,
        text: '测试配音',
        audioBase64: 'A'.repeat(250_000),
        mimeType: 'audio/wav',
        voiceName: 'Kore',
      },
    ];

    const cleaned = sanitizeSnapshotForCloud(snap);
    expect(cleaned.projects.douyin?.audio.customAudioUrl).toBeUndefined();
    expect('customAudioUrl' in (cleaned.projects.douyin?.audio ?? {})).toBe(false);
    expect(cleaned.projects.douyin?.voiceoverCues?.[0]?.audioBase64).toBe('');
    expect(cleaned.projects.douyin?.voiceoverCues?.[0]?.text).toBe('测试配音');
  });

  it('round-trips local JSON project backup export and import safely', () => {
    const snap = sampleSnapshot();
    const record = buildProjectDraftRecord(snap, { name: '咖啡测评第一期' });
    const json = serializeDraftToBackupJson(record);
    const imported = parseDraftBackupJson(json);

    expect(imported).not.toBeNull();
    expect(imported!.name).toContain('咖啡测评第一期');
    expect(imported!.id).not.toBe(record.id);
    expect(imported!.clipCount).toBe(record.clipCount);
    expect(parseDraftBackupJson('{invalid-json')).toBeNull();
  });
});
