import React from 'react';
import { X, Download, ExternalLink } from 'lucide-react';

export default function ImageLightboxModal({
  imageUrl,
  onClose
}) {
  if (!imageUrl) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150 select-none"
    >
      <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center">
        {/* Top Control Bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute -top-12 right-0 flex items-center gap-2"
        >
          <a
            href={imageUrl}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
            title="Download image"
          >
            <Download className="w-5 h-5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Image preview */}
        <img
          onClick={(e) => e.stopPropagation()}
          src={imageUrl}
          alt="preview"
          className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl border border-white/10"
        />
      </div>
    </div>
  );
}
