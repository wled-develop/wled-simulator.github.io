import type { ReactNode } from 'react';
import type { Tool } from './store';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width={20} height={20} className="sim-icon" aria-hidden="true">
    {children}
  </svg>
);
const EDIT = {
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  undo: 'M9 6L4 11l5 5M4 11h10a6 6 0 0 1 0 9h-3',
  redo: 'M15 6l5 5-5 5M20 11H10a6 6 0 0 0 0 9h3',
};
const TOOLS: Record<Tool, ReactNode> = {
  select: <path d="M5 3l14 9-6 1.5L10 20z" />,
  line: <path d="M4 19L20 5" />,
  arc: <path d="M3 18a9 11 0 0 1 18 0" />,
  rect: <path d="M4 6h16v12H4z" />,
  circle: <circle cx="12" cy="12" r="8" />,
  matrix: <path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16" />,
  scale: <path d="M2 8h20v8H2zM6 8v4M10 8v3M14 8v4M18 8v3" />,
};
export const EditIcon = ({ name }: { name: keyof typeof EDIT }) => (
  <Icon>
    <path d={EDIT[name]} />
  </Icon>
);
export const ToolIcon = ({ tool }: { tool: Tool }) => <Icon>{TOOLS[tool]}</Icon>;
