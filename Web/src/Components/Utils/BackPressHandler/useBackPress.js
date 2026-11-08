import { useEffect, useId } from 'react';
import { backPressManager } from './backPressManager';

/**
 * Custom React hook to close modals, drawers, slide-ups, or dropdowns on mobile back button press.
 * @param {boolean} isOpen - Whether the modal/overlay is currently active
 * @param {Function} onClose - Callback function to invoke when user presses hardware back
 * @param {number} priority - Higher priority handlers execute first (default: 10). Modals: 20, Dialogs/Alerts: 30, Drawers: 5.
 */
export function useBackPress(isOpen, onClose, priority = 10) {
    const id = useId();

    useEffect(() => {
        if (!isOpen || typeof onClose !== 'function') return;

        backPressManager.register(id, onClose, priority);

        return () => {
            backPressManager.unregister(id);
        };
    }, [isOpen, onClose, priority, id]);
}

export default useBackPress;
