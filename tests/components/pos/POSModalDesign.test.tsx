// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Modal, { WorkspaceModalDesignProvider } from '../../../components/Modal';

afterEach(cleanup);

describe('POS modal workspace', () => {
  it('styles portaled dialogs and keeps Escape on the focused dialog', () => {
    const closeParent = vi.fn();
    const closeChild = vi.fn();

    render(
      <WorkspaceModalDesignProvider value={true}>
        <Modal isOpen onClose={closeParent} title="Stock lookup">
          <button type="button">Parent action</button>
        </Modal>
        <Modal isOpen onClose={closeChild} title="Print labels">
          <button type="button">Child action</button>
        </Modal>
      </WorkspaceModalDesignProvider>
    );

    expect(document.querySelectorAll('[role="dialog"].workspace-modal')).toHaveLength(2);
    const childAction = Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Child action');
    expect(childAction).toBeDefined();
    childAction!.focus();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(closeChild).toHaveBeenCalledTimes(1);
    expect(closeParent).not.toHaveBeenCalled();
  });
});
