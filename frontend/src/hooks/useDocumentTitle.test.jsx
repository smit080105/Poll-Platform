import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { APP_TITLE, useDocumentTitle } from './useDocumentTitle.js';

describe('useDocumentTitle', () => {
  it('suffixes page titles with the app name', () => {
    renderHook(() => useDocumentTitle('Dashboard'));
    expect(document.title).toBe('Dashboard · PollWave');
  });

  it('falls back to the default title and follows updates', () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: null }
    });
    expect(document.title).toBe(APP_TITLE);

    rerender({ title: 'Budget vote' });
    expect(document.title).toBe('Budget vote · PollWave');
  });
});
