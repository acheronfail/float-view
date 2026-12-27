import { describe, expect, it } from 'vitest';
import { horizontalSwipe, inwardDirection } from './horizontal-swipe';

describe('horizontal swipe', () => {
  it.each([
    [2, 1],
    [388, -1],
  ])('only accepts inward motion at x=%i', (x, direction) => {
    expect(inwardDirection(x, 390)).toBe(direction);
    expect(inwardDirection(195, 390)).toBe(0);
    const { move } = horizontalSwipe(x, 50, direction);
    expect(move(x - direction * 12, 50)).toBeNull();
    expect(move(x + direction * 80, 50)).toBeNull();
    const { move: inward } = horizontalSwipe(x, 50, direction);
    expect(inward(x + direction * 9, 60)).toBeNull();
    expect(inward(x + direction * 14, 60)?.distance).toBe(14);
    expect(inward(x + direction * 60, 65)?.ready).toBe(true);
  });

  it.each([-1, 1])('tracks direction %i and re-arms after reversing', (sign) => {
    const { move } = horizontalSwipe(150, 40);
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

  it.each([-1, 1])('waits for a curved start to resolve in direction %i', (sign) => {
    const { move } = horizontalSwipe(0, 0, sign);
    expect(move(sign * 9, -11)).toBeNull();
    expect(move(sign * 14, -14)).toBeNull();
    expect(move(sign * 18, -16)?.distance).toBe(18);
    expect(move(sign * 59, -68)?.ready).toBe(false);
    expect(move(sign * 60, -75)?.crossed).toBe(true);
  });

  it('reserves a horizontal pan before preview without consuming the feedback crossing', () => {
    const { claim, move } = horizontalSwipe(0, 0);
    expect(claim(3, 2)).toBe(false);
    expect(claim(7, 6)).toBe(true);
    expect(move(7, 6)?.distance).toBe(0);
    expect(claim(60, 74)).toBe(true);
    expect(move(60, 74)?.crossed).toBe(true);
    expect(move(61, 75)?.crossed).toBe(false);
  });

  it('leaves a sustained diagonal drag alone', () => {
    const { move } = horizontalSwipe(0, 0);
    expect(move(12, 12)).toBeNull();
    expect(move(35, 35)).toBeNull();
    expect(move(90, 40)).toBeNull();
  });

  it.each([
    [2, 15],
    [12, -30],
    [-23, 24],
  ])('never reclaims a scroll starting at %i,%i', (x, y) => {
    const { move } = horizontalSwipe(0, 0);
    expect(move(x, y)).toBeNull();
    expect(move(150, 0)).toBeNull();
  });
});
