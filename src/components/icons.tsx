import type { SVGProps } from "react";

/** Small inline icons (24px grid, stroke style), so no icon library is needed. */
const base = (d: React.ReactNode) =>
  function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" width={20} height={20} {...props}>
        {d}
      </svg>
    );
  };

export const HomeIcon = base(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></>);
export const DocIcon = base(<><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>);
export const ReceiptIcon = base(<><path d="M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3z" /><path d="M9 8h6M9 12h6" /></>);
export const InvoiceIcon = base(<><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h4" /></>);
export const CarIcon = base(<><path d="M5 17h14v-5l-2-5H7l-2 5z" /><circle cx="8" cy="17" r="1.5" /><circle cx="16" cy="17" r="1.5" /></>);
export const ChartIcon = base(<><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-7" /></>);
export const ChevronDown = base(<path d="m6 9 6 6 6-6" />);
export const CheckIcon = base(<path d="m5 12 5 5 9-10" />);
export const PlusIcon = base(<path d="M12 5v14M5 12h14" />);
export const MenuIcon = base(<path d="M4 6h16M4 12h16M4 18h16" />);
export const CloseIcon = base(<path d="M6 6l12 12M18 6 6 18" />);
export const LogoutIcon = base(<><path d="M15 4h4v16h-4" /><path d="M10 8l-4 4 4 4M6 12h10" /></>);
export const UploadIcon = base(<><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></>);
export const CameraIcon = base(<><path d="M4 8h3.2L8.5 5.5h7L17 8H20v11H4z" /><circle cx="12" cy="13.2" r="3.2" /></>);
export const SearchIcon = base(<><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>);
export const SparkIcon = base(<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />);
export const AlertIcon = base(<><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17h.01" /></>);
export const UsersIcon = base(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.9.7 3.1 2.5 3.5 5.2" /></>);
export const GearIcon = base(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" /></>);
export const ShieldIcon = base(<><path d="M12 3 5 6v5.5c0 4.3 2.9 7.7 7 9.5 4.1-1.8 7-5.2 7-9.5V6z" /><path d="m9 12 2.2 2.2L15 10" /></>);
export const StepsIcon = base(<><path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17" /><path d="M12 6h8M12 12h8M12 18h8" /></>);
export const BuildingIcon = base(<><path d="M5 21V4h9v17M14 9h5v12M3 21h18" /><path d="M8 8h3M8 12h3M8 16h3" /></>);
export const PulseIcon = base(<path d="M3 12h4l3-7 4 14 3-7h4" />);
export const ClockIcon = base(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>);
