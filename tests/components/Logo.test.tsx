// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import Logo from '../../components/Logo';

describe('Logo', () => {
  afterEach(cleanup);

  it('renders stacked variant centered with emblem on top and wordmark below', () => {
    const { container } = render(<Logo variant="stacked" size={56} />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('flex-col');
    expect(wrapper.className).toContain('items-center');

    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('height')).toBe('76');

    const wordmark = screen.getByLabelText('SIIFMART');
    expect(wordmark).toBeTruthy();
  });

  it('does not hijack stacked variant into a horizontal receipt logo layout', () => {
    const { container } = render(
      <Logo variant="stacked" size={40} storeName="SIIFMART" />
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain('flex-col');
    expect(wrapper.className).toContain('items-center');
    expect(wrapper.className).not.toContain('gap-2 items-center inline-flex');
  });
});
