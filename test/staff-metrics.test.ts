import { estimateStorageBytes, formatElapsed, RollingFps } from '../src/booth/staff-metrics';

describe('staff metrics', () => {
  it('averages a fixed rolling window of frame times', () => {
    const fps = new RollingFps(3);

    expect(fps.frame(0)).toBe(0);
    expect(fps.frame(10)).toBe(100);
    expect(fps.frame(20)).toBe(100);
    expect(fps.frame(40)).toBeCloseTo(1000 / ((10 + 10 + 20) / 3));
    expect(fps.frame(70)).toBe(50);
    expect(fps.average()).toBe(50);
  });

  it('estimates localStorage payload size in UTF-16 bytes', () => {
    expect(estimateStorageBytes(null)).toBe(0);
    expect(estimateStorageBytes('ABC')).toBe(6);
    expect(estimateStorageBytes('é🙂')).toBe(6);
  });

  it('formats page uptime as hours, minutes, and seconds', () => {
    expect(formatElapsed(0)).toBe('00:00:00');
    expect(formatElapsed(3_661_999)).toBe('01:01:01');
    expect(formatElapsed(-1)).toBe('00:00:00');
  });
});