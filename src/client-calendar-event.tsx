import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, Dispatch, SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import './client-calendar-event.css';

export type CalendarPreview = { id: string; source: 'pointer' | 'keyboard' } | null;

type ClientCalendarEventProps = {
  consultation: string;
  lawyer: string;
  startTime: string;
  timeRange: string;
  status: string;
  statusLabel: string;
  selected: boolean;
  compact?: boolean;
  style?: CSSProperties;
  layoutKey?: string;
  onHeight: (key: string, height: number) => void;
  onOpen: () => void;
  activePreview: CalendarPreview;
  setActivePreview: Dispatch<SetStateAction<CalendarPreview>>;
};

type PreviewPosition = { top: number; left: number };

export function ClientCalendarEvent({
  consultation, lawyer, startTime, timeRange, status, statusLabel, selected, compact, style, layoutKey, onHeight, onOpen,
  activePreview, setActivePreview,
}: ClientCalendarEventProps) {
  const previewId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const leaveDelay = useRef<number | undefined>(undefined);
  const [position, setPosition] = useState<PreviewPosition | null>(null);
  const previewOpen = activePreview?.id === previewId;
  const pointerPreview = previewOpen && activePreview.source === 'pointer';
  const tone = status.toLowerCase();

  useLayoutEffect(() => {
    const card = trigger.current;
    if (!card || !layoutKey) return;

    const measure = () => {
      const height = card.getBoundingClientRect().height;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (height > 0) onHeight(layoutKey, Math.ceil(height * 16 / rem));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card, { box: 'border-box' });
    return () => observer.disconnect();
  }, [layoutKey, onHeight]);

  const cancelClose = useCallback(() => {
    window.clearTimeout(leaveDelay.current);
    leaveDelay.current = undefined;
  }, []);

  const queueClose = useCallback(() => {
    if (leaveDelay.current !== undefined) return;
    leaveDelay.current = window.setTimeout(() => {
      leaveDelay.current = undefined;
      setActivePreview(current => current?.id === previewId && current.source === 'pointer' ? null : current);
    }, 180);
  }, [previewId, setActivePreview]);

  useEffect(() => {
    if (!pointerPreview) return;
    const button = trigger.current;
    const tooltip = preview.current;
    if (!button || !tooltip) return;

    function trackPointer(event: PointerEvent) {
      if (event.pointerType !== 'mouse' || !button || !tooltip) return;
      const { left, right, top, bottom } = tooltip.getBoundingClientRect();
      if (event.composedPath().includes(button) ||
          (event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom)) {
        cancelClose();
      } else {
        queueClose();
      }
    }

    document.addEventListener('pointermove', trackPointer);
    return () => {
      document.removeEventListener('pointermove', trackPointer);
      cancelClose();
    };
  }, [pointerPreview, cancelClose, queueClose]);

  useEffect(() => {
    if (!previewOpen) return;
    function dismissPreview(event: KeyboardEvent) {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      setActivePreview(current => current?.id === previewId ? null : current);
    }
    document.addEventListener('keydown', dismissPreview, true);
    return () => document.removeEventListener('keydown', dismissPreview, true);
  }, [previewOpen, previewId, setActivePreview]);

  useLayoutEffect(() => {
    const button = trigger.current;
    const tooltip = preview.current;
    if (!previewOpen || !button || !tooltip) return;
    const viewport = window.visualViewport;

    function positionPreview() {
      if (!button || !tooltip) return;
      const inset = 8;
      const gap = 6;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportWidth = viewport?.width ?? document.documentElement.clientWidth;
      const viewportHeight = viewport?.height ?? document.documentElement.clientHeight;
      const viewportRight = viewportLeft + viewportWidth;
      const viewportBottom = viewportTop + viewportHeight;
      const anchor = button.getBoundingClientRect();

      if (anchor.bottom <= viewportTop || anchor.top >= viewportBottom ||
          anchor.right <= viewportLeft || anchor.left >= viewportRight) {
        setPosition(null);
        return;
      }

      tooltip.style.setProperty('--calendar-preview-viewport-width', viewportWidth + 'px');
      const { width, height } = tooltip.getBoundingClientRect();
      const centered = anchor.left + (anchor.width - width) / 2;
      const below = anchor.bottom + gap;
      const above = anchor.top - gap - height;
      const verticalLimit = viewportBottom - height - inset;
      const top = Math.max(viewportTop + inset, Math.min(below <= verticalLimit ? below : above, verticalLimit));
      setPosition({
        left: Math.max(viewportLeft + inset, Math.min(centered, viewportRight - width - inset)),
        top,
      });
    }

    positionPreview();
    const observer = new ResizeObserver(positionPreview);
    observer.observe(button);
    observer.observe(tooltip);
    window.addEventListener('scroll', positionPreview, true);
    window.addEventListener('resize', positionPreview);
    viewport?.addEventListener('scroll', positionPreview);
    viewport?.addEventListener('resize', positionPreview);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', positionPreview, true);
      window.removeEventListener('resize', positionPreview);
      viewport?.removeEventListener('scroll', positionPreview);
      viewport?.removeEventListener('resize', positionPreview);
    };
  }, [previewOpen]);

  return <>
    <button ref={trigger} type="button" className={`calendar-event-card ${tone}${compact ? ' is-month' : ''}`}
      style={style} aria-label={[consultation, lawyer, statusLabel].filter(Boolean).join(', ')}
      aria-describedby={previewId} aria-haspopup="dialog" aria-current={selected || undefined}
      onPointerEnter={event => {
        if (event.pointerType !== 'mouse') return;
        cancelClose();
        setActivePreview({ id: previewId, source: 'pointer' });
      }}
      onPointerLeave={event => { if (pointerPreview && event.pointerType === 'mouse') queueClose(); }}
      onFocus={event => {
        if (!event.currentTarget.matches(':focus-visible')) return;
        setActivePreview({ id: previewId, source: 'keyboard' });
      }}
      onBlur={() => setActivePreview(current => current?.id === previewId && current.source === 'keyboard' ? null : current)}
      onClick={() => {
        setActivePreview(current => current?.id === previewId ? null : current);
        onOpen();
      }}>
      {compact ? <><time>{startTime}</time><span>{lawyer}</span></> : <>
        <strong className="calendar-event-title">{consultation}</strong>
        <span className="calendar-event-lawyer">{lawyer}</span>
        <span className="calendar-event-start" aria-hidden="true">{timeRange}</span>
      </>}
    </button>
    {createPortal(
      <div ref={preview} id={previewId} role="tooltip" className={`calendar-event-preview ${tone}`}
        hidden={!previewOpen} style={position ?? { visibility: 'hidden' }}>
        <div className="calendar-event-preview-heading">
          <strong aria-hidden="true">{consultation}</strong>
          <span className="calendar-event-preview-time">{timeRange}</span>
        </div>
        <span className="calendar-event-preview-status" aria-hidden="true">{statusLabel}</span>
      </div>,
      document.body,
    )}
  </>;
}
