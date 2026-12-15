import { afterEach, expect, it, vi } from 'vitest';
import { selectionFeedback } from './selection-feedback';

afterEach(() => vi.unstubAllGlobals());

it('requests a single selection pulse without any ride data', () => {
  const postMessage = vi.fn();
  vi.stubGlobal('webkit', { messageHandlers: { floatViewFeedback: { postMessage } } });
  selectionFeedback();
  expect(postMessage).toHaveBeenCalledExactlyOnceWith('selection');
  const direct = vi.fn();
  vi.stubGlobal('floatViewFeedback', { postMessage: direct });
  selectionFeedback();
  expect(direct).toHaveBeenCalledExactlyOnceWith('selection');
  expect(postMessage).toHaveBeenCalledTimes(1);
});

it('does not require feedback support or successful delivery', () => {
  expect(selectionFeedback).not.toThrow();
  vi.stubGlobal('floatViewFeedback', {
    postMessage() {
      throw new Error('unavailable');
    },
  });
  expect(selectionFeedback).not.toThrow();
});
