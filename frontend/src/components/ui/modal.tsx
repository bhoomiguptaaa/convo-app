"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
}

const sizeClasses = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-2xl",
  full: "max-w-4xl",
};

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = "md",
}: ModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 overlay"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
            className={`relative w-full ${sizeClasses[size]} bg-[#111726] border border-slate-800/90 rounded-2xl shadow-2xl max-h-[90vh] overflow-hidden flex flex-col`}
          >
            {(title || description) && (
              <div className="p-6 pb-0">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    {title && (
                      <h2 className="text-lg font-semibold text-slate-50">
                        {title}
                      </h2>
                    )}
                    {description && (
                      <p className="text-sm text-slate-300 mt-1">
                        {description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    onClick={onClose}
                    className="p-2 rounded-xl hover:bg-[#182034] text-slate-400 hover:text-slate-50 transition-colors"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <div className="p-6 overflow-y-auto flex-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export default Modal;
