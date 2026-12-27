import { describe, expect, it } from 'vitest';
import { horizontalSwipe, inwardDirection } from './horizontal-swipe';

describe('horizontal swipe', () => {
  it.each([
    [2, 1],
    [388, -1],
  ])('only accepts inward motion at x=%i', (x, direction) => {
    expect(inwardDirection(x, 390)).toBe(direction);
    expect(inwardDirection(195, 390)).toBe(0);
    const move = horizontalSwipe(x, 50, direction);
    expect(move(x - direction * 12, 50)).toBeNull();
    expect(move(x + direction * 80, 50)).toBeNull();
    const inward = horizontalSwipe(x, 50, direction);
    expect(inward(x + direction * 9, 60)).toBeNull();
    expect(inward(x + direction * 14, 60)?.distance).toBe(14);
    expect(inward(x + direction * 60, 65)?.ready).toBe(true);
  });

  it.each([-1, 1])('tracks direction %i and re-arms after reversing', (sign) => {
    const move = horizontalSwipe(150, 40);
    const drag = (distance: number) => move(150 + sign * distance, 43);
    expect(drag(5)).toBeNull();
    expect(drag(12)).toMatchObject({ left: sign > 0, y: 40, distance: 12, ready: false });
    expect(drag(59)?.ready).toBe(false);
    expect(drag(60)?.crossed).toBe(true);
    expect(drag(110)?.crossed).toBe(false);
    expect(drag(52)?.ready).toBe(false);
    expect(drag(86)?.crossed).toBe(true);
    expect(drag(0)?.ready).toBe(false);
    expect(drag(-100)).toBeNull();
  });
  it.each([
    [2, 11],
    [12, -12],
    [-12, 10],
  ])('locks out scrolling at %i,%i', (x, y) => {
    const move = horizontalSwipe(0, 0);
    expect(move(x, y)).toBeNull();
    expect(move(150, 0)).toBeNull();
  });
});
