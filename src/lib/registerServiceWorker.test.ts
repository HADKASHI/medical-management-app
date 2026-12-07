import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker, type ServiceWorkerContainerLike } from './registerServiceWorker';

function fakeContainer(controller: object | null) {
  const listeners: Array<() => void> = [];
  const container: ServiceWorkerContainerLike = {
    controller,
    register: vi.fn(async () => ({})),
    addEventListener: (_type, listener) => void listeners.push(listener),
  };
  return { container, fireControllerChange: () => listeners.forEach((l) => l()) };
}

describe('registerServiceWorker', () => {
  it('registers the built service worker for the whole app', async () => {
    const { container } = fakeContainer(null);

    await registerServiceWorker(container, vi.fn());

    expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('reloads once when a new version takes over an already controlled page', async () => {
    const { container, fireControllerChange } = fakeContainer({});
    const reload = vi.fn();

    await registerServiceWorker(container, reload);
    fireControllerChange();
    fireControllerChange();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the first service worker takes control', async () => {
    const { container, fireControllerChange } = fakeContainer(null);
    const reload = vi.fn();

    await registerServiceWorker(container, reload);
    fireControllerChange();

    expect(reload).not.toHaveBeenCalled();
  });

  it('keeps the app running when registration fails', async () => {
    const { container } = fakeContainer(null);
    vi.mocked(container.register).mockRejectedValueOnce(new Error('not allowed'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(registerServiceWorker(container, vi.fn())).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
