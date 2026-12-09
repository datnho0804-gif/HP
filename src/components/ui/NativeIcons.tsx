import type { SVGProps } from "react";

export interface NativeIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

function baseProps(size = 18, className?: string): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    className: className ? `shrink-0 ${className}` : "shrink-0",
  };
}

export function IconBell({ size = 19, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function IconSettings({ size = 19, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export function IconChevronRight({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

export function IconChevronDown({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function IconChevronUp({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M18 15l-6-6-6 6" />
    </svg>
  );
}

export function IconExternalLink({ size = 16, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6" />
      <path d="M10 14L21 3" />
    </svg>
  );
}

export function IconSend({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

export function IconSave({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <path d="M17 21v-8H7v8" />
      <path d="M7 3v5h8" />
    </svg>
  );
}

export function IconFileText({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
      <path d="M10 9H8" />
    </svg>
  );
}

export function IconCamera({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

export function IconImage({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  );
}

export function IconShare({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.59 13.51l6.83 3.98" />
      <path d="M15.41 6.51l-6.82 3.98" />
    </svg>
  );
}

export function IconKey({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
    </svg>
  );
}

export function IconLock({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function IconZap({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
    </svg>
  );
}

export function IconTrash({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

export function IconAlertTriangle({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function IconCheck({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

export function IconCopy({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function IconMapPin({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

export function IconActivity({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M2 12h4l2.5-6 4 12 3-8 2.5 2H22" />
    </svg>
  );
}

export function IconFolder({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function IconServer({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="3" y="4" width="18" height="6" rx="1.5" />
      <rect x="3" y="14" width="18" height="6" rx="1.5" />
      <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
      <circle cx="7" cy="17" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconSparkles({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z" />
      <path d="M19 16v4M17 18h4" />
    </svg>
  );
}

export function IconThumbsUp({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z" />
      <path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
    </svg>
  );
}

export function IconThumbsDown({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3H10z" />
      <path d="M17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17" />
    </svg>
  );
}

export function IconDownload({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M7 10l5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}

export function IconUpload({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M17 8l-5-5-5 5" />
      <path d="M12 3v12" />
    </svg>
  );
}

export function IconEye({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function IconEyeOff({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <path d="M1 1l22 22" />
    </svg>
  );
}

export function IconX({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export function IconClock({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  );
}

export function IconCalendar({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

export function IconInfo({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export function IconCalculator({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <line x1="8" y1="6" x2="16" y2="6" />
      <line x1="8" y1="10" x2="8.01" y2="10" />
      <line x1="12" y1="10" x2="12.01" y2="10" />
      <line x1="16" y1="10" x2="16.01" y2="10" />
      <line x1="8" y1="14" x2="8.01" y2="14" />
      <line x1="12" y1="14" x2="12.01" y2="14" />
      <line x1="16" y1="14" x2="16.01" y2="14" />
      <line x1="8" y1="18" x2="8.01" y2="18" />
      <line x1="12" y1="18" x2="16" y2="18" />
    </svg>
  );
}

export function IconQrCode({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="3" y="3" width="6" height="6" rx="1" />
      <rect x="15" y="3" width="6" height="6" rx="1" />
      <rect x="3" y="15" width="6" height="6" rx="1" />
      <path d="M15 15h2v2h-2zM19 15h2v2h-2zM15 19h2v2h-2zM19 19h2v2h-2zM11 3v6M3 11h6M11 11h2v2h-2z" />
    </svg>
  );
}

export function IconWrench({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  );
}

export function IconCheckCircle({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle cx="12" cy="12" r="10" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

export function IconMail({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="M22 6l-10 7L2 6" />
    </svg>
  );
}

export function IconRotateCcw({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function IconWind({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
      <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
      <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
    </svg>
  );
}

export function IconPlus({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconGauge({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M12 14l4-4" />
      <path d="M3.34 19a10 10 0 1 1 17.32 0" />
    </svg>
  );
}

export function IconCpu({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <rect x="9" y="9" width="6" height="6" />
      <path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3" />
    </svg>
  );
}

export function IconShieldAlert({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  );
}

export function IconVolume2({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

export function IconVolumeX({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </svg>
  );
}

export function IconCloudFog({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
      <path d="M16 17H7" />
      <path d="M17 21H9" />
    </svg>
  );
}

export function IconRotateCw({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

export function IconVideo({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="m22 8-6 4 6 4V8Z" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </svg>
  );
}

export function IconArrowLeft({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

export function IconGrid3x3({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </svg>
  );
}

export function IconHome({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z" />
    </svg>
  );
}

export function IconLayers({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

export function IconMinus({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconPlay({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  );
}

export function IconPower({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M12 2v10" />
      <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
    </svg>
  );
}

export function IconRefreshCw({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </svg>
  );
}

export function IconSlidersHorizontal({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <line x1="21" y1="4" x2="14" y2="4" />
      <line x1="10" y1="4" x2="3" y2="4" />
      <line x1="21" y1="12" x2="12" y2="12" />
      <line x1="8" y1="12" x2="3" y2="12" />
      <line x1="21" y1="20" x2="16" y2="20" />
      <line x1="12" y1="20" x2="3" y2="20" />
      <line x1="14" y1="2" x2="14" y2="6" />
      <line x1="8" y1="10" x2="8" y2="14" />
      <line x1="16" y1="18" x2="16" y2="22" />
    </svg>
  );
}

export function IconSquare({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
    </svg>
  );
}

export function IconBox({ size = 18, className, ...rest }: NativeIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </svg>
  );
}

