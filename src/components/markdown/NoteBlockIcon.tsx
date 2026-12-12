import type { IconType } from 'react-icons';
import {
  RiAddCircleFill,
  RiArrowRightCircleFill,
  RiCheckboxCircleFill,
  RiErrorWarningFill,
  RiIndeterminateCircleFill,
  RiInformationFill,
} from 'react-icons/ri';

const NOTE_TYPES = ['default', 'primary', 'info', 'success', 'warning', 'danger'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

const NOTE_ICON_MAP: Record<NoteType, { icon: IconType; colorVar: string }> = {
  default: { icon: RiArrowRightCircleFill, colorVar: '--shoka-default' },
  primary: { icon: RiAddCircleFill, colorVar: '--primary' },
  info: { icon: RiInformationFill, colorVar: '--shoka-info' },
  success: { icon: RiCheckboxCircleFill, colorVar: '--shoka-success' },
  warning: { icon: RiErrorWarningFill, colorVar: '--shoka-warning' },
  danger: { icon: RiIndeterminateCircleFill, colorVar: '--shoka-danger' },
};

export function extractNoteType(element: HTMLElement): NoteType {
  for (const type of NOTE_TYPES) {
    if (element.classList.contains(`note-${type}`)) return type;
  }
  return 'default';
}

interface NoteBlockIconProps {
  noteType: NoteType;
}

export function NoteBlockIcon({ noteType }: NoteBlockIconProps) {
  const { icon: Icon, colorVar } = NOTE_ICON_MAP[noteType];
  return <Icon size="1.1em" style={{ color: `hsl(var(${colorVar}))` }} aria-hidden="true" />;
}
