// The icons of the current app (Components/Symbols and inline SVGs there), Heroicons.
// Each takes a class for its size and colour; they are decoration, hidden from screen readers.
import type { PresentationItem } from '@gp/core';
import type { ReactNode } from 'react';

interface IconProps {
  className?: string;
}

/** An outline icon the current app draws in more than one weight. */
interface StrokeIconProps extends IconProps {
  strokeWidth?: number;
}

/** An icon's classes: never shrunk in a flex row, where a long text beside it took its width (Lars, 2026-11-24). */
function icon(className?: string) {
  return `shrink-0 ${className ?? ''}`;
}

function Solid({ className, viewBox = '0 0 24 24', children }: IconProps & { viewBox?: string; children: ReactNode }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} fill="currentColor" className={icon(className)} aria-hidden="true">
      {children}
    </svg>
  );
}

function Outline({ className, strokeWidth = 1.5, children }: IconProps & { strokeWidth?: number; children: ReactNode }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={strokeWidth} stroke="currentColor" className={icon(className)} aria-hidden="true">
      {children}
    </svg>
  );
}

/** The logo's shape, on a 24 by 24 grid: LogoIcon draws it, and a QR code carries it in its middle (QrCode.tsx). */
export const LOGO_PATH =
  'M4.5,5.653C4.5,4.226 6.029,3.323 7.279,4.01L18.819,10.357C20.114,11.069 20.114,12.93 18.819,13.643L10.898,18C10.883,18.008 10.852,17.994 10.852,17.977L10.852,14.109C10.852,14.087 10.876,14.063 10.898,14.063L12.703,14.063C12.725,14.062 12.749,14.038 12.75,14.016L12.75,12.867C12.749,12.845 12.725,12.821 12.703,12.82L10.898,12.82C10.876,12.82 10.852,12.796 10.852,12.773L10.852,10.969C10.851,10.947 10.827,10.923 10.805,10.922L9.656,10.922C9.634,10.923 9.61,10.947 9.609,10.969L9.609,12.773C9.609,12.796 9.585,12.82 9.563,12.82L7.758,12.82C7.736,12.821 7.712,12.845 7.711,12.867L7.711,14.016C7.712,14.038 7.736,14.062 7.758,14.063L9.562,14.062C9.585,14.063 9.609,14.087 9.609,14.109L9.609,18.656C9.609,18.687 9.589,18.719 9.563,18.735L7.28,19.99C6.03,20.677 4.501,19.773 4.501,18.347L4.501,5.653L4.5,5.653Z';

export function LogoIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 1024 1024">
      <g transform="matrix(42.6667,0,0,42.6667,0,0)">
        <path d={LOGO_PATH} />
      </g>
    </Solid>
  );
}

/** Google's G, in its four colours (Components/SignIn.razor). */
export function GoogleIcon({ className }: IconProps) {
  return (
    <svg className={icon(className)} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export function PlusIcon({ className, strokeWidth }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
    </Outline>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
    </Outline>
  );
}

export function ChevronDownIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
    </Outline>
  );
}

export function MenuIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </Outline>
  );
}

/** Two lines: an arrangement chip's drag handle (SongArrangementEditor.razor). */
export function GripIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 9h16.5m-16.5 6.75h16.5" />
    </Outline>
  );
}

export function TrashIcon({ className, strokeWidth = 2 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
      />
    </Outline>
  );
}

export function CogIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a6.932 6.932 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.542-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.28Z M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"
      />
    </Solid>
  );
}

export function UserIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M10 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.465 14.493a1.23 1.23 0 0 0 .41 1.412A9.957 9.957 0 0 0 10 18c2.31 0 4.438-.784 6.131-2.1.43-.333.604-.903.408-1.41a7.002 7.002 0 0 0-13.074.003Z" />
    </Solid>
  );
}

export function CheckIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z"
      />
    </Solid>
  );
}

/** A bold tick, for a success circle (PairingCodeDialog.razor). */
export function TickIcon({ className, strokeWidth = 3 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
    </Outline>
  );
}

export function CheckCircleIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z"
      />
    </Solid>
  );
}

export function WarningIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
      />
    </Outline>
  );
}

/** The filled triangle of a warning toast (Components/ToastContainer.razor). */
export function WarningSolidIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 5Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
      />
    </Solid>
  );
}

export function CloudOffIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m3 3 18 18M6.75 7.547A8.25 8.25 0 0 0 4.5 18.75h11.69m3.148-1.42a4.5 4.5 0 0 0-2.09-8.28 6.75 6.75 0 0 0-9.815-4.588" />
    </Outline>
  );
}

export function DocumentIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
      />
    </Outline>
  );
}

export function SpinnerIcon({ className }: IconProps) {
  return (
    <svg className={icon(`animate-spin ${className ?? ''}`)} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

// The admin menu (Layout/AdminLayout.razor).

export function MusicalNoteIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M19.952 1.651a.75.75 0 0 1 .298.599V16.303a3 3 0 0 1-2.176 2.884l-1.32.377a2.553 2.553 0 1 1-1.403-4.909l2.311-.66a1.5 1.5 0 0 0 1.088-1.442V6.994l-9 2.572v9.737a3 3 0 0 1-2.176 2.884l-1.32.377a2.553 2.553 0 1 1-1.402-4.909l2.31-.66a1.5 1.5 0 0 0 1.088-1.442V5.25a.75.75 0 0 1 .544-.721l10.5-3a.75.75 0 0 1 .658.122Z"
      />
    </Solid>
  );
}

export function BookOpenIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path d="M11.25 4.533A9.707 9.707 0 0 0 6 3a9.735 9.735 0 0 0-3.25.555.75.75 0 0 0-.5.707v14.25a.75.75 0 0 0 1 .707A8.237 8.237 0 0 1 6 18.75c1.995 0 3.823.707 5.25 1.886V4.533ZM12.75 20.636A8.214 8.214 0 0 1 18 18.75c.966 0 1.89.166 2.75.47a.75.75 0 0 0 1-.708V4.262a.75.75 0 0 0-.5-.707A9.735 9.735 0 0 0 18 3a9.707 9.707 0 0 0-5.25 1.533v16.103Z" />
    </Solid>
  );
}

export function PhotoIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M1.5 6a2.25 2.25 0 0 1 2.25-2.25h16.5A2.25 2.25 0 0 1 22.5 6v12a2.25 2.25 0 0 1-2.25 2.25H3.75A2.25 2.25 0 0 1 1.5 18V6ZM3 16.06V18c0 .414.336.75.75.75h16.5A.75.75 0 0 0 21 18v-1.94l-2.69-2.689a1.5 1.5 0 0 0-2.12 0l-.88.879.97.97a.75.75 0 1 1-1.06 1.06l-5.16-5.159a1.5 1.5 0 0 0-2.12 0L3 16.061Zm10.125-7.81a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0Z"
      />
    </Solid>
  );
}

export function SpeakerWaveIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.508c-1.141 0-2.318.664-2.66 1.905A9.76 9.76 0 0 0 1.5 12c0 .898.121 1.768.35 2.595.341 1.24 1.518 1.905 2.659 1.905h1.93l4.5 4.5c.945.945 2.561.276 2.561-1.06V4.06ZM18.584 5.106a.75.75 0 0 1 1.06 0c3.808 3.807 3.808 9.98 0 13.788a.75.75 0 0 1-1.06-1.06 8.25 8.25 0 0 0 0-11.668.75.75 0 0 1 0-1.06Z" />
      <path d="M15.932 7.757a.75.75 0 0 1 1.061 0 6 6 0 0 1 0 8.486.75.75 0 0 1-1.06-1.061 4.5 4.5 0 0 0 0-6.364.75.75 0 0 1 0-1.06Z" />
    </Solid>
  );
}

/** A slide deck item (RectangleStackSymbol.razor). */
export function RectangleStackIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path d="M5.566 4.657A4.505 4.505 0 0 1 6.75 4.5h10.5c.41 0 .806.055 1.183.157A3 3 0 0 0 15.75 3h-7.5a3 3 0 0 0-2.684 1.657ZM2.25 12a3 3 0 0 1 3-3h13.5a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H5.25a3 3 0 0 1-3-3v-6ZM5.25 7.5c-.41 0-.806.055-1.184.157A3 3 0 0 1 6.75 6h10.5a3 3 0 0 1 2.683 1.657A4.505 4.505 0 0 0 18.75 7.5H5.25Z" />
    </Solid>
  );
}

/** A building: Lokaler, the church's rooms. */
export function BuildingIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21"
      />
    </Outline>
  );
}

export function SquaresOverlapIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2 4.25A2.25 2.25 0 0 1 4.25 2h6.5A2.25 2.25 0 0 1 13 4.25v1.5h2.75A2.25 2.25 0 0 1 18 8v7.75A2.25 2.25 0 0 1 15.75 18H9.25A2.25 2.25 0 0 1 7 15.75v-1.5H4.25A2.25 2.25 0 0 1 2 12V4.25Zm5 9.25v2.25c0 .414.336.75.75.75h6.5a.75.75 0 0 0 .75-.75V8a.75.75 0 0 0-.75-.75H13v4.75A2.25 2.25 0 0 1 10.75 14.25h-3.75Z"
      />
    </Solid>
  );
}

/**
 * A screen struck through, for Släck (Lars, 2026-12-31): told at a glance from the outputs' icon under it on a phone.
 * Its frame is broken beside the line, so it needs no colour of the button behind it.
 */
export function BlackScreenIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 4h10.75a2.25 2.25 0 0 1 2.25 2.25v8a2.25 2.25 0 0 1-.4 1.3M2.5 6v8.25a2.25 2.25 0 0 0 2.25 2.25h8.75M12 16.5V20M8.5 20h7M3 2l18.5 19" />
    </Outline>
  );
}

/**
 * A screen with an arrow up in it, for the outputs' button on a phone (Lars, 2026-12-31): the picture goes to a screen.
 * Not AirPlay's symbol, which Apple allows in no button of one's own; the outputs are more than AirPlay's.
 */
export function ToScreenIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.75 4h14.5a2.25 2.25 0 0 1 2.25 2.25v8a2.25 2.25 0 0 1-2.25 2.25H4.75a2.25 2.25 0 0 1-2.25-2.25v-8A2.25 2.25 0 0 1 4.75 4ZM12 16.5V20M8.5 20h7M12 13V7.5M9.5 9.75 12 7.25l2.5 2.5" />
    </Outline>
  );
}

export function DesktopIcon({ className, off }: IconProps & { off?: boolean }) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M3 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Z" />
      <path d="M8 13h4v2H8v-2Z" />
      <path d="M6 16a1 1 0 0 0 0 2h8a1 1 0 1 0 0-2H6Z" />
      {/* A screen whose page is not open: struck through (LivePanel.razor). */}
      {off && (
        <>
          <line x1="3" y1="2" x2="17" y2="18" stroke="white" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="3" y1="2" x2="17" y2="18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
    </Solid>
  );
}

export function BarsIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M1 2.75A.75.75 0 0 1 1.75 2h16.5a.75.75 0 0 1 0 1.5H1.75A.75.75 0 0 1 1 2.75Zm0 5A.75.75 0 0 1 1.75 7h16.5a.75.75 0 0 1 0 1.5H1.75A.75.75 0 0 1 1 7.75ZM1.75 12a.75.75 0 0 0 0 1.5h10.5a.75.75 0 0 0 0-1.5H1.75Zm0 5a.75.75 0 0 0 0 1.5h6.5a.75.75 0 0 0 0-1.5h-6.5Z"
      />
    </Solid>
  );
}

export function UsersIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M7 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM14.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.615 16.428a1.224 1.224 0 0 1-.569-1.175 6.002 6.002 0 0 1 11.908 0c.058.467-.172.92-.57 1.174A9.953 9.953 0 0 1 7 18a9.953 9.953 0 0 1-5.385-1.572ZM14.5 16h-.106c.07-.297.088-.611.048-.933a7.47 7.47 0 0 0-1.588-3.755 4.502 4.502 0 0 1 5.874 2.636.818.818 0 0 1-.36.98A7.465 7.465 0 0 1 14.5 16Z" />
    </Solid>
  );
}

export function DevicesIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25m18 0A2.25 2.25 0 0 0 18.75 3H5.25A2.25 2.25 0 0 0 3 5.25m18 0V12a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 12V5.25"
      />
    </Outline>
  );
}

// The presentation, live and stage view (Pages/Presentation.razor, LivePanel.razor, StageView.razor).

export function PlayIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path fillRule="evenodd" clipRule="evenodd" d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z" />
    </Solid>
  );
}

export function PauseIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.75 5.25a.75.75 0 0 1 .75-.75H9a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H7.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0A.75.75 0 0 1 15 4.5h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H15a.75.75 0 0 1-.75-.75V5.25Z"
      />
    </Solid>
  );
}

export function StopIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path fillRule="evenodd" clipRule="evenodd" d="M4.5 7.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9Z" />
    </Solid>
  );
}

/** Tona ut: the speaker with its wave faded (Components/Presentations/AudioPlayer.razor). */
export function FadeOutIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.508c-1.141 0-2.318.664-2.66 1.905A9.76 9.76 0 0 0 1.5 12c0 .898.121 1.768.35 2.595.341 1.24 1.518 1.905 2.659 1.905h1.93l4.5 4.5c.945.945 2.561.276 2.561-1.06V4.06Z" />
      <path d="M16.5 12a4.5 4.5 0 0 0-.93-2.737.75.75 0 1 1 1.18-.926A6 6 0 0 1 18 12a6 6 0 0 1-1.25 3.663.75.75 0 1 1-1.18-.926A4.5 4.5 0 0 0 16.5 12Z" opacity="0.4" />
    </Solid>
  );
}

export function SpeakerOutlineIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z"
      />
    </Outline>
  );
}

export function SearchIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
    </Outline>
  );
}

export function ChevronLeftIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
    </Outline>
  );
}

/** Up and down, as iOS marks a pop-up menu's value. */
export function ChevronUpDownIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 16 16">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.22 10.22a.75.75 0 0 1 1.06 0L8 11.94l1.72-1.72a.75.75 0 1 1 1.06 1.06l-2.25 2.25a.75.75 0 0 1-1.06 0l-2.25-2.25a.75.75 0 0 1 0-1.06ZM10.78 5.78a.75.75 0 0 1-1.06 0L8 4.06 6.28 5.78a.75.75 0 0 1-1.06-1.06l2.25-2.25a.75.75 0 0 1 1.06 0l2.25 2.25a.75.75 0 0 1 0 1.06Z"
      />
    </Solid>
  );
}

export function ChevronRightIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </Outline>
  );
}

export function ChevronUpIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
    </Outline>
  );
}

/** Fjärrstyrning (LivePanel.razor). */
export function RemoteIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25m18 0A2.25 2.25 0 0 0 18.75 3H5.25A2.25 2.25 0 0 0 3 5.25m18 0H3"
      />
    </Outline>
  );
}

/** The empty presentation's picture: three slides and a plus (SlideGrid.razor). */
export function EmptySlidesPicture({ className }: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 200 160" className={className} aria-hidden="true">
      <rect x="50" y="10" width="120" height="80" rx="8" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.5" />
      <rect x="35" y="25" width="120" height="80" rx="8" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.7" />
      <rect x="20" y="40" width="120" height="80" rx="8" stroke="currentColor" strokeWidth="2" className="fill-stone-100 dark:fill-stone-800" />
      <line x1="40" y1="65" x2="120" y2="65" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
      <line x1="40" y1="78" x2="100" y2="78" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.3" />
      <line x1="40" y1="91" x2="110" y2="91" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.2" />
      <circle cx="160" cy="130" r="20" stroke="currentColor" strokeWidth="2" className="fill-stone-100 dark:fill-stone-800" />
      <line x1="160" y1="120" x2="160" y2="140" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="150" y1="130" x2="170" y2="130" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** Etiketter in the admin menu (TagSymbol.razor). */
export function TagIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        d="M4.5 2A2.5 2.5 0 0 0 2 4.5v3.879a2.5 2.5 0 0 0 .732 1.767l7.5 7.5a2.5 2.5 0 0 0 3.536 0l3.878-3.878a2.5 2.5 0 0 0 0-3.536l-7.5-7.5A2.5 2.5 0 0 0 8.38 2H4.5ZM5 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </Solid>
  );
}

/** CCLI-rapport in the admin menu (DocumentDuplicateSymbol.razor, the solid one). */
export function CcliReportIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        d="M15.988 3.012A2.25 2.25 0 0 1 18 5.25v6.5A2.25 2.25 0 0 1 15.75 14H13.5V7A2.5 2.5 0 0 0 11 4.5H8.128a2.252 2.252 0 0 1 1.884-1.488A2.25 2.25 0 0 1 12.25 1h1.5a2.25 2.25 0 0 1 2.238 2.012ZM11.5 3.25a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v.25h-3v-.25Z"
        clipRule="evenodd"
      />
      <path
        fillRule="evenodd"
        d="M2 7a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7Zm2 3.25a.75.75 0 0 1 .75-.75h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1-.75-.75Zm0 3.5a.75.75 0 0 1 .75-.75h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1-.75-.75Z"
        clipRule="evenodd"
      />
    </Solid>
  );
}

/** Two squares, one behind the other (Heroicons' square-2-stack): an overlay, in a menu of outline icons. */
export function SquaresOverlapOutlineIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6"
      />
    </Outline>
  );
}

/** Ångra (Heroicons' arrow-uturn-left). */
export function ArrowUturnLeftIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
    </Outline>
  );
}

/** Gör om (Heroicons' arrow-uturn-right). */
export function ArrowUturnRightIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m15 15 6-6m0 0-6-6m6 6H9a6 6 0 0 0 0 12h3" />
    </Outline>
  );
}

/** Format, as Keynote's brush (Heroicons' paint-brush). */
export function PaintBrushIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={1.75}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.53 16.122a3 3 0 0 0-5.78 1.128 2.25 2.25 0 0 1-2.4 2.245 4.5 4.5 0 0 0 8.4-2.245c0-.399-.078-.78-.22-1.128Zm0 0a15.998 15.998 0 0 0 3.388-1.62m-5.043-.025a15.994 15.994 0 0 1 1.622-3.395m3.42 3.42a15.995 15.995 0 0 0 4.764-4.648l3.876-5.814a1.151 1.151 0 0 0-1.597-1.597L14.146 6.32a15.996 15.996 0 0 0-4.649 4.763m3.42 3.42a6.776 6.776 0 0 0-3.42-3.42"
      />
    </Outline>
  );
}

/** Four squares (Heroicons' squares-2x2): a library shown as a grid. */
/** One large tile over a thin one: the large view, a picture a row (ui/ViewPicker.tsx). */
export function LargeTileIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 3.75h13.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-9a1.5 1.5 0 0 1 1.5-1.5ZM3.75 19.5h16.5" />
    </Outline>
  );
}

export function Squares2x2Icon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z"
      />
    </Outline>
  );
}

/** Lines with dots (Heroicons' list-bullet): a library shown as a list. */
/** A table of rows and columns: Kalender's Tabell. */
export function TableCellsIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 0 1-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0 1 12 18.375m9.75-12.75c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0h7.5c.621 0 1.125.504 1.125 1.125M3.375 8.25c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m17.25-3.75h-7.5c-.621 0-1.125.504-1.125 1.125m8.625-1.125c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h7.5m-7.5 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125M12 10.875v-1.5m0 1.5c0 .621-.504 1.125-1.125 1.125M12 10.875c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125M13.125 12h7.5m-7.5 0c-.621 0-1.125.504-1.125 1.125M20.625 12c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h7.5M12 14.625v-1.5m0 1.5c0 .621-.504 1.125-1.125 1.125M12 14.625c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125m0 1.5v-1.5m0 0c0-.621.504-1.125 1.125-1.125m0 0h7.5"
      />
    </Outline>
  );
}

export function ListBulletIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"
      />
    </Outline>
  );
}

/** A row over lines (Heroicons' queue-list): parts in an order, an arrangement. */
export function QueueListIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.625 4.5h12.75a1.875 1.875 0 0 1 0 3.75H5.625a1.875 1.875 0 0 1 0-3.75Z" />
    </Outline>
  );
}

export function PencilIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125"
      />
    </Outline>
  );
}

/** "Ingen sång vald" (AddItem/Song/SongTab.razor): an outlined note. */
export function MusicalNoteOutlineIcon({ className, strokeWidth = 1 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m9 9 10.5-3m0 6.553v3.75a2.25 2.25 0 0 1-1.632 2.163l-1.32.377a1.803 1.803 0 1 1-.99-3.467l2.31-.66a2.25 2.25 0 0 0 1.632-2.163Zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 0 1-1.632 2.163l-1.32.377a1.803 1.803 0 0 1-.99-3.467l2.31-.66A2.25 2.25 0 0 0 9 15.553Z"
      />
    </Outline>
  );
}

/** A video (Heroicons' video camera): the Video tab and a video item. */
export function VideoIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path d="M4.5 4.5a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h8.25a3 3 0 0 0 3-3v-9a3 3 0 0 0-3-3H4.5ZM19.94 18.75l-2.69-2.69V7.94l2.69-2.69c.944-.945 2.56-.276 2.56 1.06v11.38c0 1.336-1.616 2.005-2.56 1.06Z" />
    </Solid>
  );
}

/** A video in the trash, as the other kinds' outline icons there. */
export function VideoOutlineIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z"
      />
    </Outline>
  );
}

/** A custom slide (docs/custom-slides.md): a square, a circle and a line, as the shapes it is made of. */
/** A slideshow (Bildspel): a slide with a pie chart on a stand, as PowerPoint's, which most know (Lars, 2026-11-04). */
export function SlideshowIcon({ className }: IconProps) {
  return (
    <Solid className={className}>
      <path fillRule="evenodd" d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm.5 1.75a.75.75 0 0 0-.75.75v9c0 .41.34.75.75.75h15a.75.75 0 0 0 .75-.75v-9a.75.75 0 0 0-.75-.75h-15Z" />
      <path d="M10.5 6.75a3.25 3.25 0 1 0 3.25 3.25H10.5V6.75Z" />
      <path d="M11.75 5.5v3.25H15a3.25 3.25 0 0 0-3.25-3.25Z" opacity=".75" />
      <path d="M11.25 17h1.5v2.75h3.5a.75.75 0 0 1 0 1.5h-8.5a.75.75 0 0 1 0-1.5h3.5V17Z" />
    </Solid>
  );
}

/** A speech bubble (Heroicons' chat-bubble-bottom-center-text): an item's comment (spec 03 2f). */
export function CommentIcon({ className, strokeWidth = 1.5 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"
      />
    </Outline>
  );
}

/**
 * A point of the programme that shows nothing (spec 03 2f): a filled dot, neutral, saying only that it is a point of
 * the programme (Lars, 2026-11-25, chosen among some twenty).
 */
export function PointIcon({ className, strokeWidth = 2 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none" />
    </Outline>
  );
}

const ITEM_ICONS = { song: MusicalNoteIcon, bible: BookOpenIcon, image: PhotoIcon, audio: SpeakerWaveIcon, video: VideoIcon, custom: SlideshowIcon, header: PointIcon };

/** Each kind's colour, as its library's in Inställningar (settingsLinks.ts); a programme point grey, as it shows nothing. */
const ITEM_COLOURS: Record<PresentationItem['type'], string> = {
  song: 'bg-blue-500',
  bible: 'bg-amber-700',
  image: 'bg-rose-500',
  audio: 'bg-orange-500',
  video: 'bg-purple-500',
  custom: 'bg-teal-600',
  header: 'bg-stone-500',
};

/**
 * An item's kind in the running order as Inställningar draws a library: its icon white on a small tile of the
 * library's colour (Lars, 2026-11-25: tried, so a kind is told at a glance); a programme point a dot on grey.
 */
export function ItemBadge({ type, className = '' }: { type: PresentationItem['type']; className?: string }) {
  const Icon = ITEM_ICONS[type];
  return (
    <span className={`size-6 shrink-0 rounded-md flex items-center justify-center text-white! ${ITEM_COLOURS[type]} ${className}`}>
      <Icon className="size-3.5" />
    </span>
  );
}

/** An item's kind on paper (pages/print/RunSheet.tsx; Lars, 2026-12-12): its icon alone, thin, no tile of colour. */
export function ItemGlyph({ type, className = '' }: { type: PresentationItem['type']; className?: string }) {
  const Icon = ITEM_ICONS[type];
  return <Icon className={className} />;
}

// The admin pages (Pages/Admin/*.razor, Trash.razor, Components/DropZone.razor).

/** A printer: Skriv ut (ui/print.tsx). */
export function PrinterIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z"
      />
    </Outline>
  );
}

/** Import, and the drop zone's hint: a tray with an arrow into it. */
export function ArrowDownTrayIcon({ className, strokeWidth = 2 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
    </Outline>
  );
}

/** A box with a check, drawn as the boxes Markera shows (SF Symbols' checkmark.square): Markera. */
export function CheckSquareIcon({ className, strokeWidth = 1.5 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="3.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 12.25 2.5 2.5 5-5.5" />
    </Outline>
  );
}

/** A door with an arrow out (Heroicons' arrow-right-start-on-rectangle): Logga ut. */
export function SignOutIcon({ className, strokeWidth = 1.5 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
    </Outline>
  );
}

/** Two arrows, left and right (Heroicons' arrows-right-left): Byt organisation. */
export function ArrowsRightLeftIcon({ className, strokeWidth = 1.5 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
    </Outline>
  );
}

/** Two chevrons pointing apart: Fäll ut alla, every item of a phone's running order opened. */
export function ChevronsApartIcon({ className, strokeWidth = 2 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m7.5 8.25 4.5-4.5 4.5 4.5m-9 7.5 4.5 4.5 4.5-4.5" />
    </Outline>
  );
}

/** Two chevrons pointing together: Fäll ihop alla, every item of a phone's running order closed. */
export function ChevronsTogetherIcon({ className, strokeWidth = 2 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m7.5 3.75 4.5 4.5 4.5-4.5m-9 16.5 4.5-4.5 4.5 4.5" />
    </Outline>
  );
}

/** An arrow up and one down (Heroicons' arrows-up-down): Sortera, as iOS draws it beside the word. */
export function ArrowsUpDownIcon({ className, strokeWidth = 1.75 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" />
    </Outline>
  );
}

/** "⋯", a menu of one thing (Images.razor, Audios.razor). */
export function EllipsisIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M3 10a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0ZM8.5 10a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0ZM15.5 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z" />
    </Solid>
  );
}

export function LinkIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M12.232 4.232a2.5 2.5 0 0 1 3.536 3.536l-1.225 1.224a.75.75 0 0 0 1.061 1.06l1.224-1.224a4 4 0 0 0-5.656-5.656l-3 3a4 4 0 0 0 .225 5.865.75.75 0 0 0 .977-1.138 2.5 2.5 0 0 1-.142-3.667l3-3Z" />
      <path d="M11.603 7.963a.75.75 0 0 0-.977 1.138 2.5 2.5 0 0 1 .142 3.667l-3 3a2.5 2.5 0 0 1-3.536-3.536l1.225-1.224a.75.75 0 0 0-1.061-1.06l-1.224 1.224a4 4 0 1 0 5.656 5.656l3-3a4 4 0 0 0-.225-5.865Z" />
    </Solid>
  );
}

export function QrCodeIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M3 3h5v5H3V3Zm1.5 1.5v2h2v-2h-2ZM12 3h5v5h-5V3Zm1.5 1.5v2h2v-2h-2ZM3 12h5v5H3v-5Zm1.5 1.5v2h2v-2h-2ZM12 12h1.5v1.5H12V12Zm3.5 0H17v1.5h-1.5V12ZM12 15.5h1.5V17H12v-1.5Zm3.5 0H17V17h-1.5v-1.5ZM9.5 3H11v1.5H9.5V3Zm0 3H11v1.5H9.5V6Zm0 3H11v1.5H9.5V9ZM3 9.5h1.5V11H3V9.5Zm3.5 0H8V11H6.5V9.5Zm6.5 0h1.5V11H13V9.5Zm3 0H17V11h-1V9.5Z" />
    </Solid>
  );
}

/** Copy to the clipboard: two sheets. */
export function CopyIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h3.879a1.5 1.5 0 0 1 1.06.44l3.122 3.12A1.5 1.5 0 0 1 17 6.622V12.5a1.5 1.5 0 0 1-1.5 1.5h-1v-3.379a3 3 0 0 0-.879-2.121L10.5 5.379A3 3 0 0 0 8.379 4.5H7v-1Z" />
      <path d="M4.5 6A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18h7a1.5 1.5 0 0 0 1.5-1.5v-5.879a1.5 1.5 0 0 0-.44-1.06L9.44 6.439A1.5 1.5 0 0 0 8.378 6H4.5Z" />
    </Solid>
  );
}

/** A screen, green while it is online; struck through while it is not (Displays.razor). */
export function ScreenIcon({ className, offline }: IconProps & { offline?: boolean }) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path d="M3 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Z" />
      <path d="M8 13h4v2H8v-2Z" />
      <path d="M6 16a1 1 0 0 0 0 2h8a1 1 0 1 0 0-2H6Z" />
      {offline && (
        <>
          <line x1="3" y1="2" x2="17" y2="18" stroke="white" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="3" y1="2" x2="17" y2="18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
    </Solid>
  );
}

export function BookOpenOutlineIcon({ className, strokeWidth = 1 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"
      />
    </Outline>
  );
}

/** A picture: the empty image library, and a picture in the trash. */
export function PhotoOutlineIcon({ className, strokeWidth = 1 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"
      />
    </Outline>
  );
}

/** A slide deck being imported (AddItem/Slides/SlidesTab.razor). */
export function PresentationChartOutlineIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5m.75-9 3-3 2.148 2.148A12.061 12.061 0 0 1 16.5 7.605"
      />
    </Outline>
  );
}

/** A presentation in the trash: a folded map (Trash.razor). */
export function MapIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 6.75V15m6-6v8.25m.503 3.498 4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 0 0-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0Z"
      />
    </Outline>
  );
}

// The large grey pictures of the admin pages' empty lists.

const PICTURE_FILL = 'fill-stone-100 dark:fill-stone-800';

/** A circle with a plus, at the lower right of several pictures. */
function PlusBadge() {
  return (
    <>
      <circle cx="155" cy="120" r="16" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <line x1="155" y1="112" x2="155" y2="128" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="147" y1="120" x2="163" y2="120" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </>
  );
}

function Picture({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 200 160" className={className} aria-hidden="true">
      {children}
    </svg>
  );
}

/** No labels: two label pills (Labels.razor). */
export function LabelsPicture({ className }: IconProps) {
  return (
    <Picture className={className}>
      <rect x="30" y="30" width="140" height="40" rx="20" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <circle cx="55" cy="50" r="10" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.5" />
      <line x1="75" y1="50" x2="145" y2="50" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
      <rect x="30" y="80" width="140" height="40" rx="20" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <circle cx="55" cy="100" r="10" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.5" />
      <line x1="75" y1="100" x2="130" y2="100" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
    </Picture>
  );
}

/** No CCLI entries: a list with a plus (CcliReport.razor). */
export function CcliPicture({ className }: IconProps) {
  return (
    <Picture className={className}>
      <rect x="40" y="30" width="120" height="100" rx="8" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <line x1="60" y1="55" x2="140" y2="55" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
      <line x1="60" y1="70" x2="130" y2="70" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
      <line x1="60" y1="85" x2="120" y2="85" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.3" />
      <line x1="60" y1="100" x2="110" y2="100" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.2" />
      <circle cx="155" cy="120" r="16" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <path d="M149 120h12M155 114v12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />
    </Picture>
  );
}

/** No users: a person and a plus (Users.razor). */
export function UsersPicture({ className }: IconProps) {
  return (
    <Picture className={className}>
      <circle cx="100" cy="50" r="24" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <circle cx="100" cy="50" r="10" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
      <path d="M60 130c0-22.091 17.909-40 40-40s40 17.909 40 40" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      <PlusBadge />
    </Picture>
  );
}

/** No logins: a key and a plus (UserDetail.razor). */
export function KeyPicture({ className }: IconProps) {
  return (
    <Picture className={className}>
      <circle cx="80" cy="70" r="24" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <circle cx="80" cy="70" r="10" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
      <line x1="104" y1="70" x2="155" y2="70" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line x1="140" y1="70" x2="140" y2="82" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line x1="150" y1="70" x2="150" y2="78" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <PlusBadge />
    </Picture>
  );
}

/** No devices: a laptop (Devices.razor). */
export function DevicesPicture({ className }: IconProps) {
  return (
    <Picture className={className}>
      <rect x="42" y="34" width="116" height="76" rx="6" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <path d="M42 96h116" stroke="currentColor" strokeWidth="2" />
      <path d="M76 126h48M88 110l-4 16M112 110l4 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="100" cy="103" r="2.5" fill="currentColor" opacity="0.5" />
    </Picture>
  );
}

/** The ⋯ by a presentation's name (Presentations/Sidebar.razor): three outlined dots. */
export function EllipsisOutlineIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z"
      />
    </Outline>
  );
}

// Templates (Pages/Admin/Templates.razor, Dashboard.razor's picker, Sidebar.razor).

/** The templates entry of the admin menu (ViewGridSymbol.razor). */
export function ViewGridIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 20 20">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M3.75 2A1.75 1.75 0 0 0 2 3.75v3.5C2 8.216 2.784 9 3.75 9h3.5A1.75 1.75 0 0 0 9 7.25v-3.5A1.75 1.75 0 0 0 7.25 2h-3.5ZM3.5 3.75a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.5a.25.25 0 0 1-.25.25h-3.5a.25.25 0 0 1-.25-.25v-3.5ZM3.75 11A1.75 1.75 0 0 0 2 12.75v3.5c0 .966.784 1.75 1.75 1.75h3.5A1.75 1.75 0 0 0 9 16.25v-3.5A1.75 1.75 0 0 0 7.25 11h-3.5Zm-.25 1.75a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.5a.25.25 0 0 1-.25.25h-3.5a.25.25 0 0 1-.25-.25v-3.5ZM12.75 2A1.75 1.75 0 0 0 11 3.75v3.5c0 .966.784 1.75 1.75 1.75h3.5A1.75 1.75 0 0 0 18 7.25v-3.5A1.75 1.75 0 0 0 16.25 2h-3.5Zm-.25 1.75a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.5a.25.25 0 0 1-.25.25h-3.5a.25.25 0 0 1-.25-.25v-3.5ZM12.75 11A1.75 1.75 0 0 0 11 12.75v3.5c0 .966.784 1.75 1.75 1.75h3.5A1.75 1.75 0 0 0 18 16.25v-3.5A1.75 1.75 0 0 0 16.25 11h-3.5Zm-.25 1.75a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.5a.25.25 0 0 1-.25.25h-3.5a.25.25 0 0 1-.25-.25v-3.5Z"
      />
    </Solid>
  );
}

/** A template in the picker and the trash: a page with lines of text. */
export function DocumentTextIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
      />
    </Outline>
  );
}

/** "Spara som mall": two documents, one copied from the other. */
export function DocumentDuplicateIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M8.25 7.5V6.108c0-1.135.845-2.098 1.976-2.192.373-.03.748-.057 1.123-.08M15.75 18H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08M15.75 18.75v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5A3.375 3.375 0 0 0 6.375 7.5H5.25m11.9-3.664A2.251 2.251 0 0 0 15 2.25h-1.5a2.251 2.251 0 0 0-2.15 1.586m5.8 0c.065.21.1.433.1.664v.75h-6V4.5c0-.231.035-.454.1-.664M6.75 7.5H4.875c-.621 0-1.125.504-1.125 1.125v12c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V16.5a9 9 0 0 0-9-9Z"
      />
    </Outline>
  );
}

/** No templates: two documents and a star (Templates.razor). */
export function TemplatesPicture({ className }: IconProps) {
  return (
    <Picture className={className}>
      <rect x="55" y="12" width="100" height="130" rx="8" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
      <rect x="35" y="22" width="100" height="130" rx="8" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <line x1="55" y1="50" x2="115" y2="50" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.5" />
      <line x1="55" y1="70" x2="110" y2="70" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.3" />
      <line x1="55" y1="83" x2="100" y2="83" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.25" />
      <circle cx="155" cy="130" r="18" stroke="currentColor" strokeWidth="2" className={PICTURE_FILL} />
      <path d="M155 118l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="currentColor" opacity="0.5" />
    </Picture>
  );
}

/** A date field's calendar (Symbols/CalendarSymbol.razor). */
export function CalendarIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5"
      />
    </Outline>
  );
}

/** A time field's clock (Symbols/ClockSymbol.razor). */
export function ClockIcon({ className, strokeWidth }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </Outline>
  );
}

/** A checkbox as the current app draws it: empty, ticked, or ticked and filled (Symbols/CheckboxSymbol.razor). */
export function CheckboxIcon({ className, checked, filled }: IconProps & { checked: boolean; filled?: boolean }) {
  if (checked && filled)
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className={icon(className)} aria-hidden="true">
        <rect width="20" height="20" x="2" y="2" rx="4" fill="currentColor" stroke="currentColor" strokeWidth="1.5" />
        <path d="M9.5 16.5 5.5 12.5 7 11l2.5 2.5 7-7L18 8Z" fill="white" />
      </svg>
    );
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className={icon(className)} aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="4" stroke="currentColor" strokeWidth="1.5" />
      {checked && <path d="M9.5 16.5 5.5 12.5 7 11l2.5 2.5 7-7L18 8Z" fill="currentColor" />}
    </svg>
  );
}

/** Sliders: Hantera sånger in the add dialog's empty song tab (SongTab.razor). */
export function AdjustmentsIcon({ className }: IconProps) {
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
    </Outline>
  );
}

export function InformationCircleIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
    </Outline>
  );
}

export function GlobeIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418"
      />
    </Outline>
  );
}

export function LockClosedIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
    </Outline>
  );
}

/** A key: a rental (Heroicons' key). */
export function KeyIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
    </Outline>
  );
}

/** GitHub's mark (Octicons mark-github, MIT); Heroicons has no brands. */
export function GitHubIcon({ className }: IconProps) {
  return (
    <Solid className={className} viewBox="0 0 16 16">
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </Solid>
  );
}

/** Share (Heroicons' arrow-up-on-square): the device's share sheet. */
export function ShareIcon({ className, strokeWidth = 1.75 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 8.25H7.5a2.25 2.25 0 0 0-2.25 2.25v9a2.25 2.25 0 0 0 2.25 2.25h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25H15m0-3-3-3m0 0-3 3m3-3V15" />
    </Outline>
  );
}

/** Open elsewhere (Heroicons' arrow-top-right-on-square): a link, or a file in the browser. */
export function ArrowTopRightOnSquareIcon({ className, strokeWidth = 1.75 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
    </Outline>
  );
}

/** − (Heroicons' minus): zoom out. */
export function MinusIcon({ className, strokeWidth = 2 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14" />
    </Outline>
  );
}

/** A bug (Heroicons' bug-ant): Rapportera fel and Felrapporter (docs/bug-reports.md). */
export function BugIcon({ className, strokeWidth = 1.5 }: StrokeIconProps) {
  return (
    <Outline className={className} strokeWidth={strokeWidth}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 12.75c1.148 0 2.278.08 3.383.237 1.037.146 1.866.966 1.866 2.013 0 3.728-2.35 6.75-5.25 6.75S6.75 18.728 6.75 15c0-1.046.83-1.867 1.866-2.013A24.204 24.204 0 0 1 12 12.75Zm0 0c2.883 0 5.647.508 8.207 1.44a23.91 23.91 0 0 1-1.152 6.06M12 12.75c-2.883 0-5.647.508-8.208 1.44.125 2.104.52 4.136 1.153 6.06M12 12.75a2.25 2.25 0 0 0 2.248-2.354M12 12.75a2.25 2.25 0 0 1-2.248-2.354M12 8.25c.995 0 1.971-.08 2.922-.236.403-.066.74-.358.795-.762a3.778 3.778 0 0 0-.399-2.25M12 8.25c-.995 0-1.97-.08-2.922-.236-.402-.066-.74-.358-.795-.762a3.734 3.734 0 0 1 .4-2.253M12 8.25a2.25 2.25 0 0 0-2.248 2.146M12 8.25a2.25 2.25 0 0 1 2.248 2.146M8.683 5a6.032 6.032 0 0 1-1.155-1.002c.07-.63.27-1.222.574-1.747m.581 2.749A3.75 3.75 0 0 1 15.318 5m0 0c.427-.283.815-.62 1.155-.999a4.471 4.471 0 0 0-.575-1.752M4.921 6a24.048 24.048 0 0 0-.392 3.314c1.668.546 3.416.914 5.223 1.082M19.08 6c.205 1.08.337 2.187.392 3.314a23.882 23.882 0 0 1-5.223 1.082"
      />
    </Outline>
  );
}

/** A map pin (Heroicons' map-pin): where a presentation is, in ⌘K's preview. */
export function MapPinIcon({ className }: IconProps) {
  return (
    <Outline className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
    </Outline>
  );
}

/** A paragraph's lines lined up left, in the middle or right, as Keynote's alignment (Lars, 2026-11-26). */
export function TextAlignIcon({ align, className }: IconProps & { align: 'left' | 'center' | 'right' }) {
  const short = { left: 'M3', center: 'M6', right: 'M9' }[align];
  return (
    <Outline className={className} strokeWidth={2}>
      <path strokeLinecap="round" d={`M3 6h18${short} 10h12M3 14h18${short} 18h12`} />
    </Outline>
  );
}

/** Two lines of text at the top, the middle or the foot of a box, as Keynote's vertical alignment. */
export function TextPlaceIcon({ place, className }: IconProps & { place: 'top' | 'middle' | 'bottom' }) {
  const y = { top: 7.5, middle: 10.5, bottom: 13.5 }[place];
  return (
    <Outline className={className}>
      <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="2.5" />
      <path strokeLinecap="round" strokeWidth={2} d={`M7.5 ${y}h9M7.5 ${y + 3}h6`} />
    </Outline>
  );
}
