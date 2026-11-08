import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, AlertCircle, Info, X } from 'lucide-react';

export default function Toast({ message, type = "success", isVisible, onClose }) {

    // Auto-hide timer
    useEffect(() => {
        if (isVisible) {
            const timer = setTimeout(() => onClose(), 4000);
            return () => clearTimeout(timer);
        }
    }, [isVisible, onClose]);

    const config = {
        success: {
            icon: <CheckCircle className="w-5 h-5 text-[var(--buy)]" />,
            border: "border-[var(--buy)]",
            bg: "bg-[var(--buy)]/10"
        },
        error: {
            icon: <AlertCircle className="w-5 h-5 text-[var(--sell)]" />,
            border: "border-[var(--sell)]",
            bg: "bg-[var(--sell)]/10"
        },
        info: {
            icon: <Info className="w-5 h-5 text-[var(--primary)]" />,
            border: "border-[var(--primary)]",
            bg: "bg-[var(--primary)]/10"
        }
    };

    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    initial={{ opacity: 0, x: 50, scale: 0.9 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                    className={`fixed top-12 right-6 z-[99999999] flex flex-col min-w-[320px] 
            bg-[var(--surface)] border ${config[type].border} 
            backdrop-blur-md rounded-xl shadow-2xl shadow-[var(--shadowColor)] 
            overflow-hidden`}
                >
                    {/* Main Content */}
                    <div className="flex items-center p-4 gap-3">
                        <div className={`p-2 rounded-lg ${config[type].bg}`}>
                            {config[type].icon}
                        </div>

                        <div className="flex-1">
                            <p className="text-[var(--text)] text-sm font-semibold tracking-wide">
                                {message}
                            </p>
                        </div>

                        <button
                            onClick={onClose}
                            className="text-[var(--textSecondary)] hover:text-[var(--text)] transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    {/* Animated Progress Bar */}
                    <div className="h-[3px] w-full bg-[var(--border)]/20">
                        <motion.div
                            initial={{ width: "100%" }}
                            animate={{ width: "0%" }}
                            transition={{ duration: 4, ease: "linear" }}
                            className="h-full bg-gradient-to-r from-[var(--primary)] to-[var(--secondary)]"
                        />
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}