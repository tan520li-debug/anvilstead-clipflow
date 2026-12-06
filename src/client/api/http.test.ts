import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JOB_DEADLINE_MS,
  JOB_QUEUE_MAX,
  JOB_STILL_RUNNING_MESSAGE,
} from '../../contracts/http';
import { setApiSessionToken } from '../../utils/apiAuth';
import { apiFetch } from './http';

const store = new Map<string, string>();

function installBrowserDoubles(focus: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  vi.stubGlobal('document', {
    querySelector: (selector: string) =>
      selector === '[aria-label="访问令牌"]' ? { focus } : null,
  });
}

afterEach(() => {
  store.clear();
  setApiSessionToken(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('apiFetch', () => {
  it('calls the studio without a token', async () => {
    const focus = vi.fn();
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    installBrowserDoubles(focus);
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiFetch('/api/generate-voiceover', {
      method: 'POST',
      body: JSON.stringify({ cues: [{ text: '几克豆子' }] }),
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(focus).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
  });

  it('sends a saved token and does not focus the field', async () => {
    const focus = vi.fn();
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    installBrowserDoubles(focus);
    vi.stubGlobal('fetch', fetchMock);
    setApiSessionToken('stored-token');

    const response = await apiFetch('/api/voice-clone/preview', { method: 'POST', body: '{}' });

    expect(response.status).toBe(200);
    expect(focus).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get('x-clipflow-token')).toBe('stored-token');
  });

  it('keeps an explicit token header when storage is empty', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiFetch('/api/digital-human/clone', {
      method: 'POST',
      headers: { 'x-clipflow-token': 'explicit-token' },
      body: '{}',
    });

    expect(response.status).toBe(200);
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get('x-clipflow-token')).toBe('explicit-token');
  });

  it('keeps polling a running job past two minutes', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('stored-token');
    let polls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(JSON.stringify({ jobId: 'job-1', status: 'queued' }), { status: 202 });
      }
      polls += 1;
      if (polls < 152) {
        return new Response(JSON.stringify({ status: 'running' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          status: 'succeeded',
          resultKind: 'json',
          httpStatus: 200,
          jsonBody: { ready: true },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const pending = apiFetch('/api/export/transcode-mp4', { method: 'POST', body: '{}' });
    await vi.advanceTimersByTimeAsync(120_000);
    await vi.advanceTimersByTimeAsync(800);
    const response = await pending;

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ready: true });
    expect(polls).toBe(152);
  });

  it('keeps polling a queued job past one job deadline', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('stored-token');
    let polls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(JSON.stringify({ jobId: 'job-2', status: 'queued' }), { status: 202 });
      }
      polls += 1;
      if (polls < 1127) {
        return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          status: 'succeeded',
          resultKind: 'json',
          httpStatus: 200,
          jsonBody: { ready: true },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    let settled = false;
    const pending = apiFetch('/api/export/transcode-mp4', { method: 'POST', body: '{}' }).then(
      (response) => {
        settled = true;
        return response;
      },
    );
    await vi.advanceTimersByTimeAsync(JOB_DEADLINE_MS);
    expect(settled).toBe(false);
    expect(polls).toBe(1126);
    await vi.advanceTimersByTimeAsync(800);
    const response = await pending;

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ready: true });
  });

  it('stops after the whole queue window when the job never finishes', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('stored-token');
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(JSON.stringify({ jobId: 'job-3', status: 'queued' }), { status: 202 });
      }
      return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const pending = apiFetch('/api/digital-human/talking-video', { method: 'POST', body: '{}' });
    const result = pending.then(async (response) => ({
      status: response.status,
      body: await response.json(),
    }));
    await vi.advanceTimersByTimeAsync(JOB_QUEUE_MAX * JOB_DEADLINE_MS + 800);
    await expect(result).resolves.toEqual({
      status: 504,
      body: { error: JOB_STILL_RUNNING_MESSAGE, jobId: 'job-3' },
    });
  });

  it('uses the deadline and queue cap from the accepted job', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('stored-token');
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(
          JSON.stringify({ jobId: 'job-4', status: 'queued', deadlineMs: 1000, queueMax: 2 }),
          { status: 202 },
        );
      }
      return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    let settled = false;
    const pending = apiFetch('/api/polish-brief', { method: 'POST', body: '{}' }).then(async (response) => {
      settled = true;
      return { status: response.status, body: await response.json() };
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1800);
    await expect(pending).resolves.toEqual({
      status: 504,
      body: { error: JOB_STILL_RUNNING_MESSAGE, jobId: 'job-4' },
    });
  });

  it('keeps polling when the server queue cap is larger than the default', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('stored-token');
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(
          JSON.stringify({
            jobId: 'job-5',
            status: 'queued',
            deadlineMs: JOB_DEADLINE_MS,
            queueMax: JOB_QUEUE_MAX + 1,
          }),
          { status: 202 },
        );
      }
      return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    let settled = false;
    const pending = apiFetch('/api/suggest-bgm', { method: 'POST', body: '{}' }).then(async (response) => {
      settled = true;
      return { status: response.status, body: await response.json() };
    });
    await vi.advanceTimersByTimeAsync(JOB_QUEUE_MAX * JOB_DEADLINE_MS + 800);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(JOB_DEADLINE_MS);
    await expect(pending).resolves.toEqual({
      status: 504,
      body: { error: JOB_STILL_RUNNING_MESSAGE, jobId: 'job-5' },
    });
  });

  it('continues the same job on the next click instead of starting another', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    const session = new Map<string, string>();
    installBrowserDoubles(focus);
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => {
        session.set(key, value);
      },
      removeItem: (key: string) => {
        session.delete(key);
      },
    });
    setApiSessionToken('stored-token');
    let posts = 0;
    let release = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        posts += 1;
        return new Response(
          JSON.stringify({ jobId: 'job-6', status: 'queued', deadlineMs: 1000, queueMax: 1 }),
          { status: 202 },
        );
      }
      if (!release) return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
      return new Response(
        JSON.stringify({
          status: 'succeeded',
          resultKind: 'json',
          httpStatus: 200,
          jsonBody: { ready: true },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = apiFetch('/api/polish-brief', { method: 'POST', body: '{}' });
    const firstResult = first.then(async (response) => ({
      status: response.status,
      body: await response.json(),
    }));
    await vi.advanceTimersByTimeAsync(1800);
    await expect(firstResult).resolves.toEqual({
      status: 504,
      body: { error: JOB_STILL_RUNNING_MESSAGE, jobId: 'job-6' },
    });
    expect(posts).toBe(1);
    expect(session.size).toBe(1);

    release = true;
    const second = await apiFetch('/api/polish-brief', { method: 'POST', body: '{}' });
    expect(posts).toBe(1);
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual({ ready: true });
    expect(session.get('clipflow_pending_jobs_v1')).toBe('{}');
  });

  it('starts a new job when the same path is called with different content', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    const session = new Map<string, string>();
    installBrowserDoubles(focus);
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => {
        session.set(key, value);
      },
      removeItem: (key: string) => {
        session.delete(key);
      },
    });
    setApiSessionToken('stored-token');
    let posts = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        posts += 1;
        if (posts === 1) {
          return new Response(
            JSON.stringify({ jobId: 'job-8', status: 'queued', deadlineMs: 1000, queueMax: 1 }),
            { status: 202 },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = apiFetch('/api/polish-brief', { method: 'POST', body: '{"script":"第一句"}' });
    await vi.advanceTimersByTimeAsync(1800);
    expect((await first).status).toBe(504);
    expect(posts).toBe(1);

    const second = await apiFetch('/api/polish-brief', { method: 'POST', body: '{"script":"第二句"}' });
    expect(posts).toBe(2);
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual({ ok: true });
  });

  it('does not reuse a job when the body is a blob', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    const session = new Map<string, string>();
    installBrowserDoubles(focus);
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => {
        session.set(key, value);
      },
      removeItem: (key: string) => {
        session.delete(key);
      },
    });
    setApiSessionToken('stored-token');
    let posts = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        posts += 1;
        if (posts === 1) {
          return new Response(
            JSON.stringify({ jobId: 'job-9', status: 'queued', deadlineMs: 1000, queueMax: 1 }),
            { status: 202 },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = apiFetch('/api/export/transcode-mp4', {
      method: 'POST',
      body: new Blob(['first-video']),
    });
    await vi.advanceTimersByTimeAsync(1800);
    expect((await first).status).toBe(504);
    expect(posts).toBe(1);
    expect(session.get('clipflow_pending_jobs_v1') ?? '{}').toBe('{}');

    const second = await apiFetch('/api/export/transcode-mp4', {
      method: 'POST',
      body: new Blob(['second-video']),
    });
    expect(posts).toBe(2);
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual({ ok: true });
  });

  it('starts a new job when the remembered one has already failed', async () => {
    vi.useFakeTimers();
    const focus = vi.fn();
    const session = new Map<string, string>();
    installBrowserDoubles(focus);
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => {
        session.set(key, value);
      },
      removeItem: (key: string) => {
        session.delete(key);
      },
    });
    setApiSessionToken('stored-token');
    let failed = false;
    let posts = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        posts += 1;
        if (posts === 1) {
          return new Response(
            JSON.stringify({ jobId: 'job-7', status: 'queued', deadlineMs: 1000, queueMax: 1 }),
            { status: 202 },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (!failed) return new Response(JSON.stringify({ status: 'queued' }), { status: 200 });
      return new Response(
        JSON.stringify({ status: 'failed', httpStatus: 500, error: '任务执行失败，请稍后重试。' }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = apiFetch('/api/suggest-sfx', { method: 'POST', body: '{}' });
    await vi.advanceTimersByTimeAsync(1800);
    expect((await first).status).toBe(504);
    expect(posts).toBe(1);

    failed = true;
    const second = await apiFetch('/api/suggest-sfx', { method: 'POST', body: '{}' });
    expect(second.status).toBe(500);
    await expect(second.json()).resolves.toEqual({ error: '任务执行失败，请稍后重试。' });
    expect(posts).toBe(1);

    const third = await apiFetch('/api/suggest-sfx', { method: 'POST', body: '{}' });
    expect(posts).toBe(2);
    expect(third.status).toBe(200);
    await expect(third.json()).resolves.toEqual({ ok: true });
  });

  it('stops polling immediately when a job disappears with 404', async () => {
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('stored-token');
    let polls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(JSON.stringify({ jobId: 'job-missing', status: 'queued' }), { status: 202 });
      }
      polls += 1;
      return new Response(JSON.stringify({ error: '任务不存在或已过期。' }), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiFetch('/api/generate-voiceover', { method: 'POST', body: '{}' });
    expect(polls).toBe(1);
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: '任务不存在或已过期。' });
  });

  it('stops polling and returns 401 when auth stays invalid during polling', async () => {
    const focus = vi.fn();
    installBrowserDoubles(focus);
    setApiSessionToken('expired-token');
    let polls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes('/api/jobs/')) {
        return new Response(JSON.stringify({ jobId: 'job-unauth', status: 'queued' }), { status: 202 });
      }
      polls += 1;
      return new Response(JSON.stringify({ error: '登录状态已过期' }), { status: 401 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await apiFetch('/api/generate-voiceover', { method: 'POST', body: '{}' });
    expect(polls).toBeLessThanOrEqual(2);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: '登录状态已过期' });
  });
});
