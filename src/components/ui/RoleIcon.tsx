import React from 'react';
import {
  AudioWaveform,
  Cloud,
  Code2,
  Drum,
  Layers,
  Music,
  Repeat,
  Scissors,
  Sparkles,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { getRoleMeta, type RoleIconName } from '../../data/roleCatalog';
import type { Role } from '../../types/studio';

const ROLE_ICON_MAP: Record<RoleIconName, LucideIcon> = {
  drum: Drum,
  sparkles: Sparkles,
  waves: AudioWaveform,
  music: Music,
  layers: Layers,
  cloud: Cloud,
  repeat: Repeat,
  scissors: Scissors,
  wind: Wind,
  code: Code2,
};

interface RoleIconProps {
  role: Role;
  size?: number;
  className?: string;
}

/** Renders the Lucide icon assigned to a Studio frame role. */
export const RoleIcon: React.FC<RoleIconProps> = ({ role, size = 14, className }) => {
  const iconName = getRoleMeta(role).icon;
  const Icon = ROLE_ICON_MAP[iconName] ?? Code2;
  return <Icon size={size} className={className} aria-hidden="true" />;
};
