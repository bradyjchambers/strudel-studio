import type React from 'react';
import type { Role } from '../types/studio';

export const STUDIO_DRAG_MIME = 'application/x-strudel-studio-item';

export type StudioDragPayload =
  | {
      kind: 'token';
      value: string;
      variant?: number;
      role?: Role;
    }
  | {
      kind: 'bank';
      bankId: string;
    }
  | {
      kind: 'synth';
      synthId: string;
    }
  | {
      kind: 'step';
      frameId: string;
      cellId: string;
      laneId?: string;
    }
  | {
      kind: 'explorer-sound';
      soundKey: string;
      sourceType: 'kit' | 'hit' | 'synth' | 'sample' | 'noise';
      sound: string;
      bank?: string;
      bestRole: Role;
    };

export function setStudioDragData(
  e: React.DragEvent<HTMLElement>,
  payload: StudioDragPayload,
  plainTextFallback?: string
): void {
  e.dataTransfer.setData(STUDIO_DRAG_MIME, JSON.stringify(payload));
  if (plainTextFallback) {
    e.dataTransfer.setData('text/plain', plainTextFallback);
  } else if (payload.kind === 'token') {
    e.dataTransfer.setData('text/plain', payload.value);
  } else if (payload.kind === 'explorer-sound') {
    e.dataTransfer.setData('text/plain', payload.bank || payload.sound);
  }
  e.dataTransfer.effectAllowed = payload.kind === 'step' ? 'copyMove' : 'copy';
}

export function getStudioDragData(e: React.DragEvent<HTMLElement>): StudioDragPayload | null {
  try {
    const raw = e.dataTransfer.getData(STUDIO_DRAG_MIME);
    if (!raw) return null;
    return JSON.parse(raw) as StudioDragPayload;
  } catch {
    return null;
  }
}

export function hasStudioDragData(e: React.DragEvent<HTMLElement>): boolean {
  return Array.from(e.dataTransfer.types).includes(STUDIO_DRAG_MIME);
}
