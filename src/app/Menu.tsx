import { useEffect, useRef, type ReactNode } from 'react';

/** Button with a list below it; closes after a choice, with Esc, and when the visitor goes elsewhere */
export function Menu({ name, title, children }: { name: string; title: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => {
    menu.current?.removeAttribute('open');
    menu.current?.querySelector('summary')?.focus();
  };
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) menu.current?.removeAttribute('open');
    };
    addEventListener('pointerdown', onPointer);
    return () => removeEventListener('pointerdown', onPointer);
  }, []);
  return (
    <details
      className="sim-menu"
      data-testid={`menu-${name}`}
      ref={menu}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.removeAttribute('open');
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !e.currentTarget.open) return;
        e.stopPropagation(); // Esc also ends the selection on the drawing area
        close();
      }}
    >
      <summary className="btn btn-outline-secondary dropdown-toggle">{title}</summary>
      <ul
        className="dropdown-menu show"
        // before the action of the entry itself
        onClickCapture={(e) => {
          if ((e.target as Element).closest('button')) close();
        }}
      >
        {children}
      </ul>
    </details>
  );
}
