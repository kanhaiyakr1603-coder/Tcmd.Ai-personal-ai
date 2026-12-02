import React, { useId } from 'react';
import { type AppThemeId, getThemeById } from '../themes/themeCatalog';

export type TcmdStarVariant = 'adaptive' | 'color' | 'navy' | 'auto' | 'mono-white' | 'mono-black';

interface TcmdStarIconProps {
  variant?: TcmdStarVariant;
  /** Optional explicit theme ID (used in Theme Selector preview cards) */
  themeId?: AppThemeId;
  /** Render inside the signature Tcmd.A circular emblem (default: true) */
  round?: boolean;
  className?: string;
  /** Gentle luminous halo for splash screen or hero focus */
  glow?: boolean;
}

/**
 * Official Tcmd.A Circular Round Logo Emblem & "Assistant Star" vector mark.
 * Preserves the recognizable faceted 4-point star + 4 diagonal growth stars
 * seated inside a precision circular medallion that adapts intelligently to
 * every application theme.
 */
export const TcmdStarIcon: React.FC<TcmdStarIconProps> = ({
  variant = 'adaptive',
  themeId,
  round = true,
  className = 'w-8 h-8',
  glow = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const explicitTheme = themeId ? getThemeById(themeId) : null;

  const isMono = variant === 'mono-white' || variant === 'mono-black';

  if (isMono) {
    const strokeAndFill = variant === 'mono-white' ? '#FFFFFF' : '#0B1736';
    const innerFill = variant === 'mono-white' ? '#0B1736' : '#FFFFFF';
    return (
      <svg
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 aspect-square ${className}`}
      >
        {round && (
          <>
            <circle cx="60" cy="60" r="56" fill={strokeAndFill} />
            <circle cx="60" cy="60" r="52.5" stroke={innerFill} strokeOpacity="0.28" strokeWidth="2" />
          </>
        )}
        <g transform={round ? 'translate(60 60) scale(0.72) translate(-60 -60)' : undefined} fill={round ? innerFill : strokeAndFill}>
          <g transform="translate(33 33) rotate(45)">
            <path d="M0 -14 L3.4 -3.4 L14 0 L3.4 3.4 L0 14 L-3.4 3.4 L-14 0 L-3.4 -3.4 Z" />
          </g>
          <g transform="translate(87 33) rotate(45)">
            <path d="M0 -14 L3.4 -3.4 L14 0 L3.4 3.4 L0 14 L-3.4 3.4 L-14 0 L-3.4 -3.4 Z" />
          </g>
          <g transform="translate(87 87) rotate(45)">
            <path d="M0 -14 L3.4 -3.4 L14 0 L3.4 3.4 L0 14 L-3.4 3.4 L-14 0 L-3.4 -3.4 Z" />
          </g>
          <g transform="translate(33 87) rotate(45)">
            <path d="M0 -14 L3.4 -3.4 L14 0 L3.4 3.4 L0 14 L-3.4 3.4 L-14 0 L-3.4 -3.4 Z" />
          </g>
          <path
            fillRule="evenodd"
            d="M60 6 L73 47 L114 60 L73 73 L60 114 L47 73 L6 60 L47 47 Z M60 34 L53 53 L34 60 L53 67 L60 86 L67 67 L86 60 L67 53 Z"
          />
        </g>
      </svg>
    );
  }

  // Resolve palette: explicit themeId > fixed color/navy > adaptive active theme CSS variables
  const palette = explicitTheme
    ? explicitTheme.logo
    : variant === 'navy'
      ? {
          emblemBg: '#0B1736',
          emblemBgDeep: '#152B5C',
          emblemRing: '#93C5FD',
          starLight: '#F0F9FF',
          starMid: '#7DD3FC',
          starDeep: '#38BDF8',
          subStarTop: '#BAE6FD',
          subStarBottom: '#60A5FA',
        }
      : variant === 'color'
        ? {
            emblemBg: 'var(--logo-emblem-bg, #0B1736)',
            emblemBgDeep: 'var(--logo-emblem-bg-deep, #152B5C)',
            emblemRing: 'var(--logo-emblem-ring, #7DD3FC)',
            starLight: 'var(--logo-star-light, #F0F9FF)',
            starMid: 'var(--logo-star-mid, #7DD3FC)',
            starDeep: 'var(--logo-star-deep, #38BDF8)',
            subStarTop: 'var(--logo-sub-star-top, #BAE6FD)',
            subStarBottom: 'var(--logo-sub-star-bottom, #38BDF8)',
          }
        : {
            emblemBg: 'var(--logo-emblem-bg, #0B1736)',
            emblemBgDeep: 'var(--logo-emblem-bg-deep, #152B5C)',
            emblemRing: 'var(--logo-emblem-ring, #93C5FD)',
            starLight: 'var(--logo-star-light, #F0F9FF)',
            starMid: 'var(--logo-star-mid, #7DD3FC)',
            starDeep: 'var(--logo-star-deep, #38BDF8)',
            subStarTop: 'var(--logo-sub-star-top, #BAE6FD)',
            subStarBottom: 'var(--logo-sub-star-bottom, #60A5FA)',
          };

  const bgGradId = `${uid}-bg`;
  const ringGradId = `${uid}-ring`;
  const iceGradId = `${uid}-ice`;
  const midGradId = `${uid}-mid`;
  const deepGradId = `${uid}-deep`;

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 aspect-square ${className}`}
      style={
        glow
          ? { filter: `drop-shadow(0 6px 20px ${explicitTheme ? explicitTheme.logo.glow : 'var(--logo-glow, rgba(29, 78, 216, 0.24))'})` }
          : undefined
      }
    >
      <defs>
        <radialGradient id={bgGradId} cx="32%" cy="24%" r="78%">
          <stop offset="0%" stopColor={palette.emblemBgDeep} />
          <stop offset="100%" stopColor={palette.emblemBg} />
        </radialGradient>
        <linearGradient id={ringGradId} x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor={palette.starLight} stopOpacity="0.88" />
          <stop offset="50%" stopColor={palette.emblemRing} stopOpacity="0.92" />
          <stop offset="100%" stopColor={palette.starDeep} stopOpacity="0.72" />
        </linearGradient>
        <linearGradient id={iceGradId} x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor={palette.starLight} />
          <stop offset="60%" stopColor={palette.starMid} />
          <stop offset="100%" stopColor={palette.starDeep} />
        </linearGradient>
        <linearGradient id={midGradId} x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor={palette.starMid} />
          <stop offset="100%" stopColor={palette.starDeep} />
        </linearGradient>
        <linearGradient id={deepGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={palette.starDeep} />
          <stop offset="100%" stopColor={palette.emblemRing} />
        </linearGradient>
      </defs>

      {round && (
        <>
          {/* Circular outer medallion */}
          <circle cx="60" cy="60" r="56.5" fill={`url(#${bgGradId})`} />
          {/* Precision luminous outer ring */}
          <circle cx="60" cy="60" r="54.2" stroke={`url(#${ringGradId})`} strokeWidth="3.2" />
          {/* Subtle inner architectural hairline ring */}
          <circle cx="60" cy="60" r="47.5" stroke={palette.starLight} strokeOpacity="0.16" strokeWidth="1" />
        </>
      )}

      {/* Faceted Tcmd.A Assistant Star + 4 Diagonal Growth Stars proportionally centered inside circular frame */}
      <g transform={round ? 'translate(60 60) scale(0.70) translate(-60 -60)' : undefined}>
        <g transform="translate(32 32) rotate(45)">
          <path
            d="M0 -13.5 L3.4 -3.4 L13.5 0 L3.4 3.4 L0 13.5 L-3.4 3.4 L-13.5 0 L-3.4 -3.4 Z"
            fill={palette.subStarTop}
          />
        </g>
        <g transform="translate(88 32) rotate(45)">
          <path
            d="M0 -13.5 L3.4 -3.4 L13.5 0 L3.4 3.4 L0 13.5 L-3.4 3.4 L-13.5 0 L-3.4 -3.4 Z"
            fill={palette.subStarTop}
          />
        </g>
        <g transform="translate(88 88) rotate(45)">
          <path
            d="M0 -13.5 L3.4 -3.4 L13.5 0 L3.4 3.4 L0 13.5 L-3.4 3.4 L-13.5 0 L-3.4 -3.4 Z"
            fill={palette.subStarBottom}
          />
        </g>
        <g transform="translate(32 88) rotate(45)">
          <path
            d="M0 -13.5 L3.4 -3.4 L13.5 0 L3.4 3.4 L0 13.5 L-3.4 3.4 L-13.5 0 L-3.4 -3.4 Z"
            fill={palette.subStarBottom}
          />
        </g>

        {/* Primary faceted 4-point star with open hollow inner core */}
        <polygon points="60,5 46.5,46.5 53,53 60,33.5" fill={`url(#${iceGradId})`} />
        <polygon points="60,5 60,33.5 67,53 73.5,46.5" fill={`url(#${midGradId})`} />
        <polygon points="5,60 46.5,46.5 53,53 33.5,60" fill={`url(#${iceGradId})`} />
        <polygon points="5,60 33.5,60 53,67 46.5,73.5" fill={`url(#${midGradId})`} />
        <polygon points="115,60 73.5,46.5 67,53 86.5,60" fill={`url(#${iceGradId})`} />
        <polygon points="115,60 86.5,60 67,67 73.5,73.5" fill={`url(#${deepGradId})`} />
        <polygon points="60,115 46.5,73.5 53,67 60,86.5" fill={`url(#${midGradId})`} />
        <polygon points="60,115 60,86.5 67,67 73.5,73.5" fill={`url(#${deepGradId})`} />
      </g>
    </svg>
  );
};

export type BrandMarkVariant =
  | 'primary'
  | 'compact'
  | 'light'
  | 'dark'
  | 'mono-black'
  | 'mono-white'
  | 'splash'
  | 'symbol';

interface BrandMarkProps {
  /** Official logo variant (defaults to adaptive primary horizontal lockup) */
  variant?: BrandMarkVariant;
  /** Compact symbol-only mode for collapsed sidebar or tight mobile bars */
  iconOnly?: boolean;
  /** Surface tone override when not using automatic theme adaptation */
  tone?: 'auto' | 'light' | 'dark';
  /** Optional explicit theme ID (renders that exact theme's logo colors, e.g. in Theme Picker cards) */
  themeId?: AppThemeId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Optionally display "Tcmd Personal AI Assistant" underneath */
  showTagline?: boolean;
  /** Enable subtle entrance & gentle halo on splash/loading screens */
  animated?: boolean;
  className?: string;
}

/**
 * Official reusable Tcmd.A BrandMark component.
 * Renders the circular round Tcmd.A Assistant Star emblem paired with crisp
 * theme-adaptive "Tcmd.A" typography.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'primary',
  iconOnly = false,
  tone = 'auto',
  themeId,
  size = 'md',
  showTagline = false,
  animated = false,
  className = '',
}) => {
  const explicitTheme = themeId ? getThemeById(themeId) : null;
  const isSymbolOnly = iconOnly || variant === 'symbol';
  const isSplash = variant === 'splash';

  const emblemSize = isSplash
    ? 'w-24 h-24'
    : size === 'xs'
      ? 'w-6 h-6'
      : size === 'sm' || variant === 'compact'
        ? 'w-8 h-8'
        : size === 'lg'
          ? 'w-11 h-11'
          : size === 'xl'
            ? 'w-14 h-14'
            : 'w-9 h-9';

  const textSize = isSplash
    ? 'text-4xl'
    : size === 'xs'
      ? 'text-sm'
      : size === 'sm' || variant === 'compact'
        ? 'text-[1.05rem]'
        : size === 'lg'
          ? 'text-2xl'
          : size === 'xl'
            ? 'text-3xl'
            : 'text-[1.2rem]';

  const starVariant: TcmdStarVariant =
    variant === 'mono-black'
      ? 'mono-black'
      : variant === 'mono-white'
        ? 'mono-white'
        : variant === 'light' || tone === 'light'
          ? 'navy'
          : 'adaptive';

  const wordmarkColor = explicitTheme
    ? explicitTheme.logo.wordmark
    : variant === 'mono-black'
      ? '#0B1736'
      : variant === 'mono-white'
        ? '#FFFFFF'
        : variant === 'dark' || tone === 'dark'
          ? '#F8FAFF'
          : variant === 'light' || tone === 'light'
            ? '#0B1736'
            : 'var(--logo-wordmark, #0B1736)';

  const dotColor = explicitTheme
    ? explicitTheme.logo.dot
    : variant === 'mono-black'
      ? '#0B1736'
      : variant === 'mono-white'
        ? '#FFFFFF'
        : variant === 'dark' || tone === 'dark'
          ? '#7DD3FC'
          : variant === 'light' || tone === 'light'
            ? '#1D4ED8'
            : 'var(--logo-dot, #1D4ED8)';

  const taglineColor = explicitTheme
    ? explicitTheme.textMuted
    : variant === 'dark' || tone === 'dark'
      ? '#94A3B8'
      : 'var(--theme-text-muted, #64748B)';

  if (isSplash) {
    return (
      <div
        className={`inline-flex flex-col items-center justify-center gap-4 select-none ${
          animated ? 'tcmd-logo-enter' : ''
        } ${className}`}
      >
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            style={{ backgroundColor: explicitTheme ? explicitTheme.logo.glow : 'var(--logo-glow)' }}
            className={`absolute -inset-3 rounded-full blur-2xl ${animated ? 'tcmd-splash-glow' : ''}`}
          />
          <TcmdStarIcon
            variant="adaptive"
            themeId={themeId}
            round
            glow
            className={`${emblemSize} relative z-10`}
          />
        </div>
        <div className="text-center space-y-1.5">
          <span
            style={{ color: wordmarkColor }}
            className={`block font-display font-extrabold ${textSize} tracking-[-0.03em] leading-none`}
          >
            Tcmd<span style={{ color: dotColor }}>.</span>A
          </span>
          {(showTagline || isSplash) && (
            <p
              style={{ color: taglineColor }}
              className="text-xs sm:text-sm font-medium tracking-wide"
            >
              Timetable Control Manage Drawbacks . Ai
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <span
      className={`group inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none transition-opacity duration-200 ${
        animated ? 'tcmd-logo-enter' : ''
      } ${className}`}
    >
      <span className="inline-flex items-center justify-center shrink-0 rounded-full transition-transform duration-200 group-hover:scale-[1.04]">
        <TcmdStarIcon variant={starVariant} themeId={themeId} round className={emblemSize} />
      </span>
      {!isSymbolOnly && (
        <span className="inline-flex flex-col leading-none">
          <span
            style={{ color: wordmarkColor }}
            className={`font-display font-extrabold ${textSize} tracking-[-0.03em] leading-none transition-colors duration-200`}
          >
            Tcmd
            <span style={{ color: dotColor }} className="transition-colors duration-200">
              .
            </span>
            A
          </span>
          {showTagline && (
            <span
              style={{ color: taglineColor }}
              className="mt-1 text-[11px] font-medium tracking-tight"
            >
              Timetable Control Manage Drawbacks . Ai
            </span>
          )}
        </span>
      )}
    </span>
  );
};
