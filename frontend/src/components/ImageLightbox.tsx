import { X, ZoomIn } from "lucide-react";
import { useEffect } from "react";
import { getDisplayImageUrl } from "../utils/image";

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

/** แสดงรูปเต็มทับหน้าจอ ปิดด้วยปุ่ม กดพื้นหลัง หรือ Esc */
export const ImageLightbox = ({ src, alt, onClose }: ImageLightboxProps) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    // กันไม่ให้หน้าเลื่อนตามขณะเปิดรูป
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-slate-900 shadow-soft"
        aria-label="ปิดรูป"
      >
        <X size={20} aria-hidden="true" />
      </button>
      <img
        src={getDisplayImageUrl(src)}
        alt={alt}
        className="max-h-[88vh] max-w-full rounded-lg object-contain shadow-soft"
        onClick={(event) => event.stopPropagation()}
      />
    </div>
  );
};

interface ImageThumbButtonProps {
  src: string;
  alt: string;
  onOpen: () => void;
  className?: string;
}

/** รูปตัวอย่างขนาดเล็ก กดแล้วเปิดรูปเต็ม */
export const ImageThumbButton = ({
  src,
  alt,
  onOpen,
  className = "h-14 w-14"
}: ImageThumbButtonProps) => (
  <button
    type="button"
    onClick={(event) => {
      event.stopPropagation();
      onOpen();
    }}
    className={`group relative shrink-0 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200 ${className}`}
    aria-label={`ดูรูปเต็มของ ${alt}`}
    title="กดเพื่อดูรูปเต็ม"
  >
    <img src={getDisplayImageUrl(src)} alt={alt} className="h-full w-full object-cover" />
    <span className="absolute inset-0 grid place-items-center bg-slate-950/0 text-white opacity-0 transition group-hover:bg-slate-950/40 group-hover:opacity-100">
      <ZoomIn size={18} aria-hidden="true" />
    </span>
  </button>
);
