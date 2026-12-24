import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/** Full-screen image viewer. Closes on Escape or a click outside the image. */
export function Lightbox({ src, alt = 'Photo', onClose }) {
  useEffect(() => {
    if (!src) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-50 bg-ink/90 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <button
        type="button"
        autoFocus
        aria-label="Close"
        className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center cursor-pointer"
      >
        <X className="h-5 w-5" />
      </button>
      <img
        src={src}
        alt={alt}
        className="max-w-full max-h-[86vh] rounded-2xl object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
