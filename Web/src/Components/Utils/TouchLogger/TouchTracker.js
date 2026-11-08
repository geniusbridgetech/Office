import React, { useEffect, useRef, useContext } from 'react';
import SocketContext from '../../context/SocketContext';
import Backend from '../../Backend/Backend';

/**
 * Global Touch & Interaction Tracker for GBT Office
 * Captures user touch/clicks, gestures, and interaction telemetry across the entire app
 * and automatically persists them into `system_logs` (MySQL) and real-time streaming sockets.
 */
export default function TouchTracker() {
  const socket = useContext(SocketContext);
  const backendRef = useRef(null);
  const lastTouchRef = useRef({ time: 0, targetKey: '' });

  useEffect(() => {
    const b = new Backend();
    b.init().then(() => {
      backendRef.current = b;
    });
  }, []);

  useEffect(() => {
    // Helper to get descriptive label from an element
    const getElementDescriptor = (el) => {
      if (!el) return 'Screen';
      const interactive = el.closest('button, a, input, select, textarea, [role="button"], [data-clickable="true"]');
      const target = interactive || el;

      const tag = target.tagName.toLowerCase();
      const text = (target.innerText || target.textContent || '').trim().replace(/\s+/g, ' ').substring(0, 40);
      const aria = target.getAttribute('aria-label') || target.getAttribute('title') || '';
      const name = target.getAttribute('name') || target.getAttribute('placeholder') || '';
      const id = target.id ? `#${target.id}` : '';
      
      let label = aria || text || name || id || tag;
      if (tag === 'button' && !aria && !text) label = 'Action Button';
      if (tag === 'input') label = `Input (${name || target.type || 'text'})`;

      return {
        tag,
        label: label.substring(0, 60),
        id: target.id || null,
        className: (target.className && typeof target.className === 'string') ? target.className.substring(0, 80) : null
      };
    };

    const handlePointerInteraction = (e) => {
      try {
        const isTouch = e.pointerType === 'touch' || e.type === 'touchstart';
        const clientX = Math.round(e.clientX || (e.touches && e.touches[0]?.clientX) || 0);
        const clientY = Math.round(e.clientY || (e.touches && e.touches[0]?.clientY) || 0);
        const targetEl = e.target;

        // Skip clicks inside the log details drawer or terminal to prevent recursive log tracking of the log viewer itself
        if (targetEl && targetEl.closest && targetEl.closest('#system-logs-container')) {
          // If it's a test button or action button inside the logs screen, we still allow
          if (!targetEl.closest('.system-logs-allow-trace')) {
            return;
          }
        }

        const descriptor = getElementDescriptor(targetEl);
        const currentPath = window.location.pathname || '/';

        // Throttle rapid repeated taps on identical target
        const targetKey = `${descriptor.tag}:${descriptor.label}:${clientX}:${clientY}`;
        const now = Date.now();
        if (now - lastTouchRef.current.time < 350 && lastTouchRef.current.targetKey === targetKey) {
          return;
        }
        lastTouchRef.current = { time: now, targetKey };

        const username = localStorage.getItem('username') || localStorage.getItem('savedUsername') || 'Guest';
        const userId = localStorage.getItem('id') || null;
        const userType = parseInt(localStorage.getItem('userType') || '1', 10);

        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight;
        const deviceType = isTouch ? 'Mobile / Touch Screen' : 'Desktop / Pointer Device';

        const payloadObj = {
          x: clientX,
          y: clientY,
          viewport: `${screenWidth}x${screenHeight}`,
          element: descriptor.tag,
          elementId: descriptor.id,
          elementClass: descriptor.className,
          route: currentPath,
          pointerType: e.pointerType || (isTouch ? 'touch' : 'mouse')
        };

        const actionName = isTouch ? `TOUCH_${descriptor.tag.toUpperCase()}` : `CLICK_${descriptor.tag.toUpperCase()}`;
        const targetName = descriptor.label ? `[${descriptor.label}] on ${currentPath}` : `${descriptor.tag} on ${currentPath}`;

        const logItem = {
          user_id: userId,
          username: username,
          user_type: userType,
          log_type: 'TOUCH',
          action: actionName,
          target: targetName,
          status: 'SUCCESS',
          status_code: 200,
          execution_time_ms: 1,
          ip_address: '127.0.0.1',
          device: `${deviceType} (${screenWidth}x${screenHeight})`,
          payload: payloadObj,
          response_data: `User interacted with ${descriptor.label || descriptor.tag}`,
          date_created: new Date().toISOString()
        };

        // 1. Instant local zero-latency event for active System Logs screen
        window.dispatchEvent(new CustomEvent('app_touch_logged', { detail: logItem }));

        // 2. Broadcast via Socket.io if available
        if (socket && socket.connected) {
          socket.emit('system_log_push', logItem);
        } else if (backendRef.current) {
          // 3. Fallback to API endpoint
          backendRef.current.storeSystemLog(logItem).catch(() => {});
        }
      } catch (err) {
        // Safe fail silently
      }
    };

    // Listen on pointerdown (handles both touch and mouse click reliably)
    window.addEventListener('pointerdown', handlePointerInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handlePointerInteraction);
    };
  }, [socket]);

  return null; // Headless telemetry component
}
