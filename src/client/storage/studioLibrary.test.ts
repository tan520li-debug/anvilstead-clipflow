import { describe, expect, it } from 'vitest';
import type { MediaAsset } from '../../types/studio';
import {
  assembleLibraryAssets,
  mediaBlobStorageKey,
  restoreHydratedMediaAssets,
  serializeUploadedAssetsForStorage,
} from './studioLibrary';

describe('studioLibrary media persistence', () => {
  it('serializes blob-backed user uploads into IndexedDB blob keys and preserves AI tags', () => {
    const assets: MediaAsset[] = [
      {
        id: 'upload-1',
        name: 'lookbook.jpg',
        type: 'image',
        url: 'blob:http://localhost:3000/abc-1',
        duration: 5,
        width: 1080,
        height: 1920,
        source: 'upload',
        fileSizeLabel: '1.2MB',
        aiTags: {
          subjects: ['人物'],
          visuals: ['暖色'],
          sceneSummary: '法式风衣穿搭特写',
        },
      },
      {
        id: 'upload-2',
        name: 'clip.mp4',
        type: 'video',
        url: 'blob:http://localhost:3000/abc-2',
        duration: 8.4,
        width: 1080,
        height: 1920,
        source: 'upload',
        fileSizeLabel: '6.5MB',
      },
      {
        id: 'builtin-coffee',
        name: '示例咖啡',
        type: 'image',
        url: 'https://example.com/coffee.jpg',
        duration: 5,
        width: 1080,
        height: 1920,
        source: 'builtin',
      },
    ];

    const serialized = serializeUploadedAssetsForStorage(assets);
    expect(serialized).toHaveLength(2);
    expect(serialized[0].url).toBe(mediaBlobStorageKey('upload-1'));
    expect(serialized[0].aiTags?.sceneSummary).toBe('法式风衣穿搭特写');
    expect(serialized[1].url).toBe(mediaBlobStorageKey('upload-2'));

    const restored = restoreHydratedMediaAssets(
      serialized,
      new Map([
        [mediaBlobStorageKey('upload-1'), 'blob:http://localhost:3000/reloaded-1'],
        [mediaBlobStorageKey('upload-2'), 'blob:http://localhost:3000/reloaded-2'],
      ]),
    );

    expect(restored).toHaveLength(2);
    expect(restored[0].url).toBe('blob:http://localhost:3000/reloaded-1');
    expect(restored[0].aiTags?.subjects).toEqual(['人物']);
    expect(restored[1].url).toBe('blob:http://localhost:3000/reloaded-2');

    const assembled = assembleLibraryAssets([], [], restored);
    expect(assembled[0].id).toBe('upload-1');
    expect(assembled[1].id).toBe('upload-2');
    expect(assembled.length).toBeGreaterThan(2);
  });

  it('gracefully skips blob-referenced records whose binary payload is missing', () => {
    const serialized: MediaAsset[] = [
      {
        id: 'upload-missing',
        name: 'gone.jpg',
        type: 'image',
        url: mediaBlobStorageKey('upload-missing'),
        duration: 5,
        width: 1080,
        height: 1920,
        source: 'upload',
      },
      {
        id: 'upload-data',
        name: 'kept.png',
        type: 'image',
        url: 'data:image/png;base64,AAAA',
        duration: 5,
        width: 1080,
        height: 1920,
        source: 'upload',
      },
    ];

    const restored = restoreHydratedMediaAssets(serialized, new Map());
    expect(restored).toHaveLength(1);
    expect(restored[0].id).toBe('upload-data');
  });
});
