import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { useEditorMode, useIsEditable } from './useIsEditable';

describe('useIsEditable', () => {
  it('returns true when editor is null', () => {
    const { result } = renderHook(() => useIsEditable(null));
    expect(result.current).toBe(true);
  });

  it('initializes with editor.isEditable', () => {
    const mockEditor = {
      isEditable: false,
      isDestroyed: false,
      on: vi.fn(),
      off: vi.fn(),
    } as any;
    
    const { result } = renderHook(() => useIsEditable(mockEditor));
    expect(result.current).toBe(false);
  });

  it('updates when editor triggers an update event', () => {
    let updateCallback: () => void = () => {};
    const mockEditor = {
      isEditable: false,
      isDestroyed: false,
      on: vi.fn((event, cb) => {
        if (event === 'update') updateCallback = cb;
      }),
      off: vi.fn(),
    } as any;
    
    const { result } = renderHook(() => useIsEditable(mockEditor));
    expect(result.current).toBe(false);
    
    // Simulate editor changing state and triggering update
    act(() => {
      mockEditor.isEditable = true;
      updateCallback();
    });
    
    expect(result.current).toBe(true);
  });

  it('cleans up event listeners on unmount', () => {
    const mockEditor = {
      isEditable: true,
      isDestroyed: false,
      on: vi.fn(),
      off: vi.fn(),
    } as any;
    
    const { unmount } = renderHook(() => useIsEditable(mockEditor));
    
    expect(mockEditor.on).toHaveBeenCalledWith('update', expect.any(Function));
    expect(mockEditor.on).toHaveBeenCalledWith('transaction', expect.any(Function));
    
    unmount();
    
    expect(mockEditor.off).toHaveBeenCalledWith('update', expect.any(Function));
    expect(mockEditor.off).toHaveBeenCalledWith('transaction', expect.any(Function));
  });
});

it('switches mounted controls in both directions without a click, save or transaction', () => {
  const save = vi.fn(), transaction = vi.fn();
  const editor = new Editor({
    editable: false,
    extensions: [StarterKit],
    content: '<p>Unchanged</p>',
    onTransaction: transaction,
    onUpdate: ({ transaction: tr }) => { if (tr.docChanged) save() },
  });
  const before = editor.state;
  const { result, rerender, unmount } = renderHook(({ edit }) => {
    useEditorMode(editor, edit);
    return useIsEditable(editor);
  }, {initialProps:{edit:false}});
  try {
    expect(result.current).toBe(false);
    rerender({edit:true});
    expect(result.current).toBe(true);
    rerender({edit:false});
    expect(result.current).toBe(false);
    expect(editor.state).toBe(before);
    expect(transaction).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  } finally {
    unmount();
    editor.destroy();
  }
});
