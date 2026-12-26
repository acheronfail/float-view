import { describe, expect, it } from 'vitest';
import { menuSwipe } from './menu-swipe';

describe('dashboard menu swipe', () => {
  it.each([-1, 1])('tracks direction %i and re-arms after reversing', (sign) => {
    const move = menuSwipe(150, 40);
    const drag = (distance: number) => move(150 + sign * distance, 43);
    expect(drag(5)).toBeNull();
    expect(drag(12)).toMatchObject({ left: sign > 0, y: 40, distance: 12, ready: false });
    expect(drag(71)?.ready).toBe(false);
    expect(drag(72)?.crossed).toBe(true);
    expect(drag(110)?.crossed).toBe(false);
    expect(drag(52)?.ready).toBe(false);
    expect(drag(86)?.crossed).toBe(true);
    expect(drag(0)?.ready).toBe(false);
    expect(drag(-100)).toBeNull();
  });
  it.each([
    [2, 11],
    [12, -12],
    [-14, 10],
  ])('locks out scrolling at %i,%i', (x, y) => {
    const move = menuSwipe(0, 0);
    expect(move(x, y)).toBeNull();
    expect(move(150, 0)).toBeNull();
  });
});
