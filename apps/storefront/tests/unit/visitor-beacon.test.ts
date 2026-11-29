import { PATH_MAX, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { createVisitorBeacon, islandDeviceId, type VisitorBeaconDeps } from '../../src/visitors/visitor-beacon';
import { VISITOR_BEACON_INTERVAL_MS } from '../../src/visitors/constants';

const DEVICE = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** A page with fake timers and a visibility the test flips. */
function aPage(visible = true) {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const listeners: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  let nextTimer = 0;
  const page = { visible, path: '/product/kaftan' };
  const deps: VisitorBeaconDeps = {
    post: (path, body) => {
      sent.push({ path, body });
      return Promise.resolve();
    },
    deviceId: () => DEVICE,
    attribution: () => ({ utmSource: 'facebook' }),
    currentPath: () => page.path,
    isVisible: () => page.visible,
    onVisibilityChange: (listener) => {
      listeners.push(listener);
      return () => listeners.splice(listeners.indexOf(listener), 1);
    },
    setInterval: (run, ms) => {
      expect(ms).toBe(VISITOR_BEACON_INTERVAL_MS);
      nextTimer += 1;
      timers.set(nextTimer, run);
      return nextTimer;
    },
    clearInterval: (timer) => {
      timers.delete(timer);
    },
  };
  const tick = (): void => {
    for (const run of [...timers.values()]) run();
  };
  const setVisible = (value: boolean): void => {
    page.visible = value;
    for (const listener of [...listeners]) listener();
  };
  return { deps, sent, tick, setVisible, timers, listeners, page };
}

const beacons = (sent: { path: string }[]): number =>
  sent.filter((entry) => entry.path === STOREFRONT_RELAY_PATHS.liveBeacon).length;

describe('the visitor beacon island (D3417, D3423)', () => {
  it('sends a beacon every 30 seconds while the page is visible', () => {
    // Arrange
    const page = aPage();
    const beacon = createVisitorBeacon(page.deps);

    // Act
    beacon.start();
    page.tick();
    page.tick();

    // Assert
    expect(beacons(page.sent)).toBe(3);
    expect(page.sent[0]).toEqual({
      path: STOREFRONT_RELAY_PATHS.liveBeacon,
      body: { deviceId: DEVICE, path: '/product/kaftan' },
    });
  });

  it('stops beaconing while the page is hidden and resumes at once when it shows again', () => {
    // Arrange
    const page = aPage();
    const beacon = createVisitorBeacon(page.deps);
    beacon.start();

    // Act
    page.setVisible(false);
    page.tick();
    const whileHidden = beacons(page.sent);
    page.setVisible(true);

    // Assert
    expect(whileHidden).toBe(1);
    expect(page.timers.size).toBe(1);
    expect(beacons(page.sent)).toBe(2);
  });

  it('sends nothing for a page that opens hidden until it shows', () => {
    // Arrange
    const page = aPage(false);
    const beacon = createVisitorBeacon(page.deps);

    // Act
    beacon.start();
    page.tick();

    // Assert
    expect(page.sent).toEqual([]);
    expect(page.timers.size).toBe(0);
  });

  it('sends one track per page view with the session attribution', () => {
    // Arrange
    const page = aPage();
    const beacon = createVisitorBeacon(page.deps);

    // Act
    beacon.pageView();
    page.page.path = '/c/robes';
    beacon.pageView();

    // Assert
    expect(page.sent).toEqual([
      {
        path: STOREFRONT_RELAY_PATHS.visitorsTrack,
        body: { deviceId: DEVICE, path: '/product/kaftan', attribution: { utmSource: 'facebook' } },
      },
      {
        path: STOREFRONT_RELAY_PATHS.visitorsTrack,
        body: { deviceId: DEVICE, path: '/c/robes', attribution: { utmSource: 'facebook' } },
      },
    ]);
  });

  it('clips a path longer than the contract allows instead of losing the visit', () => {
    // Arrange
    const page = aPage();
    page.page.path = `/${'a'.repeat(PATH_MAX + 50)}`;
    const beacon = createVisitorBeacon(page.deps);

    // Act
    beacon.pageView();

    // Assert
    expect((page.sent[0]?.body['path'] as string).length).toBe(PATH_MAX);
  });

  it('clears its timer and its visibility listener when stopped', () => {
    // Arrange
    const page = aPage();
    const beacon = createVisitorBeacon(page.deps);
    beacon.start();

    // Act
    beacon.stop();
    page.tick();

    // Assert
    expect(page.timers.size).toBe(0);
    expect(page.listeners).toEqual([]);
    expect(beacons(page.sent)).toBe(1);
  });

  it('never throws when a send fails', async () => {
    // Arrange
    const page = aPage();
    const failing = vi.fn(() => Promise.reject(new Error('offline')));
    const beacon = createVisitorBeacon({ ...page.deps, post: failing });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    // Act
    beacon.start();
    beacon.pageView();
    await Promise.resolve();
    await Promise.resolve();

    // Assert
    expect(failing).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('the island device id', () => {
  it('keeps one generated id for the island when the browser has no storage', () => {
    // Arrange
    let generated = 0;
    const deviceId = islandDeviceId(
      () => null,
      () => {
        generated += 1;
        return `00000000-0000-4000-8000-00000000000${String(generated)}`;
      },
    );

    // Act
    const ids = [deviceId(), deviceId(), deviceId()];

    // Assert
    expect(new Set(ids).size).toBe(1);
    expect(generated).toBe(1);
  });

  it('reads the stored id when the browser keeps one', () => {
    // Arrange
    const storage = { getItem: () => DEVICE, setItem: () => undefined };

    // Act
    const id = islandDeviceId(
      () => storage,
      () => 'unused',
    )();

    // Assert
    expect(id).toBe(DEVICE);
  });
});
