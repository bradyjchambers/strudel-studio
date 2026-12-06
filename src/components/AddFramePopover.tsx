import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { ROLE_CATALOG } from '../data/roleCatalog';
import type { Role } from '../types/studio';
import { RoleIcon } from './ui/RoleIcon';

interface AddFramePopoverProps {
  onAddFrame: (role: Role) => void;
}

interface PopoverPosition {
  left: number;
  bottom: number;
  maxHeight: number;
}

/**
 * Pinned bottom-of-Scene "+ Add Frame" button and 2-column role picker popover.
 */
export const AddFramePopover: React.FC<AddFramePopoverProps> = ({ onAddFrame }) => {
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<PopoverPosition | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popoverWidth = Math.min(468, vw - 24);
    const left = Math.max(12, Math.min(rect.left, vw - popoverWidth - 12));
    const rawBottom = vh - rect.top + 8;
    const bottom = Math.max(12, Math.min(rawBottom, vh - 172));
    const maxHeight = Math.max(160, Math.min(vh - 96, vh - bottom - 12));
    setPopoverPos({ left, bottom, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const frameId = requestAnimationFrame(() => {
      cardRefs.current[0]?.focus();
    });
    return () => cancelAnimationFrame(frameId);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleResize = () => updatePopoverPosition();

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, updatePopoverPosition]);

  const handleSelectRole = (role: Role) => {
    onAddFrame(role);
    setOpen(false);
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const count = ROLE_CATALOG.length;
    let nextIdx: number | null = null;

    switch (e.key) {
      case 'ArrowRight':
        nextIdx = (idx + 1) % count;
        break;
      case 'ArrowLeft':
        nextIdx = (idx - 1 + count) % count;
        break;
      case 'ArrowDown':
        nextIdx = idx + 2 < count ? idx + 2 : idx % 2;
        break;
      case 'ArrowUp':
        nextIdx = idx - 2 >= 0 ? idx - 2 : count - 2 + (idx % 2);
        break;
      case 'Home':
        nextIdx = 0;
        break;
      case 'End':
        nextIdx = count - 1;
        break;
      default:
        break;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      cardRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="add-frame-anchor" ref={containerRef}>
      {open && (
        <div
          className="add-frame-popover"
          role="dialog"
          aria-label="Add Frame — Choose a Role"
          style={
            popoverPos
              ? {
                  left: `${popoverPos.left}px`,
                  bottom: `${popoverPos.bottom}px`,
                  maxHeight: `${popoverPos.maxHeight}px`,
                }
              : undefined
          }
        >
          <div className="add-frame-popover-head">
            <span>Add Frame</span>
            <span className="add-frame-popover-hint">Choose a musical role</span>
          </div>
          <div className="role-card-grid">
            {ROLE_CATALOG.map((meta, idx) => (
              <button
                key={meta.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                className="role-card"
                style={
                  {
                    '--card-role-color': meta.colorToken,
                    borderLeftColor: meta.colorToken,
                  } as React.CSSProperties
                }
                onClick={() => handleSelectRole(meta.id)}
                onKeyDown={(e) => handleCardKeyDown(e, idx)}
              >
                <span className="role-card-top">
                  <span className="role-card-icon" style={{ color: meta.colorToken }}>
                    <RoleIcon role={meta.id} size={15} />
                  </span>
                  <span className="role-card-name">{meta.name}</span>
                </span>
                <span className="role-card-oneliner">{meta.oneLiner}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        ref={triggerRef}
        type="button"
        className="add-frame-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Plus size={14} />
        <span>Add Frame</span>
      </button>
    </div>
  );
};
