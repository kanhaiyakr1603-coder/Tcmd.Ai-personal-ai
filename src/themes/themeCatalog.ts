export type AppThemeId =
  | 'pure-white'
  | 'sky-blue'
  | 'lavender'
  | 'mint-green'
  | 'warm-cream'
  | 'aurora-dreams'
  | 'royal-galaxy'
  | 'ocean-symphony'
  | 'sunset-paradise'
  | 'emerald-royale';

export type ThemeCategory = 'clean' | 'mixed';

export interface ThemeLogoPalette {
  /** Circular medallion background fill */
  emblemBg: string;
  /** Circular medallion secondary gradient stop */
  emblemBgDeep: string;
  /** Circular medallion border/ring color */
  emblemRing: string;
  /** Highlight facet of the 4-point Tcmd.A Assistant Star */
  starLight: string;
  /** Midtone facet of the 4-point Assistant Star */
  starMid: string;
  /** Deep facet of the 4-point Assistant Star */
  starDeep: string;
  /** Four surrounding diagonal growth stars */
  subStarTop: string;
  subStarBottom: string;
  /** Wordmark "Tcmd" + "A" ink color */
  wordmark: string;
  /** Accent dot "." color between Tcmd and A */
  dot: string;
  /** Soft glow used on splash/hero focus */
  glow: string;
}

export interface ThemeChartPalette {
  grid: string;
  axis: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  series1: string;
  series1Fill: string;
  series2: string;
  series3: string;
}

export interface ThemeDefinition {
  id: AppThemeId;
  name: string;
  category: ThemeCategory;
  isDark: boolean;
  tagline: string;
  description: string;
  /** Swatch dots displayed on preview card */
  swatches: [string, string, string];
  /** Browser theme-color meta tag value */
  metaThemeColor: string;
  /** Solid hex canvas color used for contrast verification and fallback */
  bgHex: string;
  /** Full CSS background-image value ('none' for Pure White) */
  bgImage: string;
  /** Solid hex surface color used for contrast verification */
  surfaceHex: string;
  /** Actual CSS surface background (supports subtle glass frost on mixed gradients) */
  surfaceCss: string;
  surfaceSecondary: string;
  surfaceSubtle: string;
  surfaceHover: string;
  sidebarBg: string;
  headerBg: string;
  inputBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
  accentText: string;
  buttonPrimary: string;
  buttonPrimaryHover: string;
  buttonText: string;
  activeNavBg: string;
  activeNavText: string;
  heroBg: string;
  heroBorder: string;
  focusRing: string;
  shadowCard: string;
  shadowElevated: string;
  success: string;
  warning: string;
  danger: string;
  logo: ThemeLogoPalette;
  charts: ThemeChartPalette;
}

export const DEFAULT_THEME_ID: AppThemeId = 'pure-white';
export const LOCAL_THEME_STORAGE_KEY = 'tcmda_theme_v1';

export const APP_THEMES: readonly ThemeDefinition[] = [
  // =========================================================================
  // 5 CLEAN COLOR THEMES
  // =========================================================================
  {
    id: 'pure-white',
    name: 'Pure White',
    category: 'clean',
    isDark: false,
    tagline: 'Default minimalist clarity',
    description: 'Pure #FFFFFF workspace with crisp neutral borders, soft depth, and refined navy-blue accents.',
    swatches: ['#FFFFFF', '#0B1736', '#1D4ED8'],
    metaThemeColor: '#FFFFFF',
    bgHex: '#FFFFFF',
    bgImage: 'none',
    surfaceHex: '#FFFFFF',
    surfaceCss: '#FFFFFF',
    surfaceSecondary: '#F8FAFC',
    surfaceSubtle: '#F1F5F9',
    surfaceHover: '#F3F6FB',
    sidebarBg: '#FFFFFF',
    headerBg: 'rgba(255, 255, 255, 0.94)',
    inputBg: '#F8FAFC',
    textPrimary: '#0B1736',
    textSecondary: '#334155',
    textMuted: '#64748B',
    border: '#E5E7EB',
    borderStrong: '#CBD5E1',
    accent: '#1D4ED8',
    accentHover: '#1E40AF',
    accentSoft: '#EFF6FF',
    accentBorder: '#BFDBFE',
    accentText: '#1D4ED8',
    buttonPrimary: '#1D4ED8',
    buttonPrimaryHover: '#1E40AF',
    buttonText: '#FFFFFF',
    activeNavBg: '#0B1736',
    activeNavText: '#FFFFFF',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #F8FAFF 60%, #EFF6FF 100%)',
    heroBorder: '#DBEAFE',
    focusRing: '#2563EB',
    shadowCard: '0 1px 2px rgba(11, 23, 54, 0.04), 0 4px 14px rgba(11, 23, 54, 0.03)',
    shadowElevated: '0 10px 30px rgba(11, 23, 54, 0.08)',
    success: '#15803D',
    warning: '#B45309',
    danger: '#B91C1C',
    logo: {
      emblemBg: '#0B1736',
      emblemBgDeep: '#152B5C',
      emblemRing: '#93C5FD',
      starLight: '#F0F9FF',
      starMid: '#7DD3FC',
      starDeep: '#38BDF8',
      subStarTop: '#BAE6FD',
      subStarBottom: '#60A5FA',
      wordmark: '#0B1736',
      dot: '#1D4ED8',
      glow: 'rgba(29, 78, 216, 0.16)',
    },
    charts: {
      grid: '#E2E8F0',
      axis: '#475569',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#E2E8F0',
      tooltipText: '#0B1736',
      series1: '#1D4ED8',
      series1Fill: '#3B82F6',
      series2: '#0B1736',
      series3: '#D97706',
    },
  },
  {
    id: 'sky-blue',
    name: 'Sky Blue',
    category: 'clean',
    isDark: false,
    tagline: 'Calm open-sky focus',
    description: 'Airy light sky-blue canvas with deep maritime navy text and crisp ocean-blue controls.',
    swatches: ['#EFF8FF', '#0C2D48', '#0369A1'],
    metaThemeColor: '#F0F9FF',
    bgHex: '#F0F9FF',
    bgImage: 'linear-gradient(180deg, #EBF7FF 0%, #F5FBFF 55%, #EDF8FF 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: '#FFFFFF',
    surfaceSecondary: '#F0F9FF',
    surfaceSubtle: '#E0F2FE',
    surfaceHover: '#E6F5FF',
    sidebarBg: '#F7FCFF',
    headerBg: 'rgba(247, 252, 255, 0.92)',
    inputBg: '#F4FAFF',
    textPrimary: '#0C2D48',
    textSecondary: '#1E4E75',
    textMuted: '#4A7294',
    border: '#CBE7FA',
    borderStrong: '#93D3F7',
    accent: '#0369A1',
    accentHover: '#075985',
    accentSoft: '#E0F2FE',
    accentBorder: '#7DD3FC',
    accentText: '#0369A1',
    buttonPrimary: '#0369A1',
    buttonPrimaryHover: '#075985',
    buttonText: '#FFFFFF',
    activeNavBg: '#0369A1',
    activeNavText: '#FFFFFF',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #EBF7FF 65%, #DFF2FE 100%)',
    heroBorder: '#BAE6FD',
    focusRing: '#0284C7',
    shadowCard: '0 1px 2px rgba(12, 45, 72, 0.05), 0 6px 18px rgba(3, 105, 161, 0.05)',
    shadowElevated: '0 12px 32px rgba(3, 105, 161, 0.12)',
    success: '#047857',
    warning: '#B45309',
    danger: '#BE123C',
    logo: {
      emblemBg: '#0C3559',
      emblemBgDeep: '#075985',
      emblemRing: '#38BDF8',
      starLight: '#F0F9FF',
      starMid: '#7DD3FC',
      starDeep: '#0EA5E9',
      subStarTop: '#E0F2FE',
      subStarBottom: '#38BDF8',
      wordmark: '#0C2D48',
      dot: '#0284C7',
      glow: 'rgba(2, 132, 199, 0.22)',
    },
    charts: {
      grid: '#CBE7FA',
      axis: '#1E4E75',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#BAE6FD',
      tooltipText: '#0C2D48',
      series1: '#0284C7',
      series1Fill: '#38BDF8',
      series2: '#0C3559',
      series3: '#EA580C',
    },
  },
  {
    id: 'lavender',
    name: 'Lavender',
    category: 'clean',
    isDark: false,
    tagline: 'Serene creative clarity',
    description: 'Soft lavender backdrop paired with deep plum typography and refined violet accents.',
    swatches: ['#F6F2FF', '#2E1065', '#6D28D9'],
    metaThemeColor: '#F6F2FF',
    bgHex: '#F6F2FF',
    bgImage: 'linear-gradient(180deg, #F5F0FF 0%, #FAF7FF 55%, #F2ECFF 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: '#FFFFFF',
    surfaceSecondary: '#F5F3FF',
    surfaceSubtle: '#EDE9FE',
    surfaceHover: '#F0EBFF',
    sidebarBg: '#FAF8FF',
    headerBg: 'rgba(250, 248, 255, 0.92)',
    inputBg: '#F8F5FF',
    textPrimary: '#2E1065',
    textSecondary: '#4C1D95',
    textMuted: '#6D4C9E',
    border: '#DFD6FC',
    borderStrong: '#C4B5FD',
    accent: '#6D28D9',
    accentHover: '#5B21B6',
    accentSoft: '#EDE9FE',
    accentBorder: '#C4B5FD',
    accentText: '#6D28D9',
    buttonPrimary: '#6D28D9',
    buttonPrimaryHover: '#5B21B6',
    buttonText: '#FFFFFF',
    activeNavBg: '#5B21B6',
    activeNavText: '#FFFFFF',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #F5F0FF 65%, #EDE9FE 100%)',
    heroBorder: '#DDD6FE',
    focusRing: '#7C3AED',
    shadowCard: '0 1px 2px rgba(46, 16, 101, 0.05), 0 6px 18px rgba(109, 40, 217, 0.05)',
    shadowElevated: '0 12px 32px rgba(91, 33, 182, 0.12)',
    success: '#047857',
    warning: '#B45309',
    danger: '#BE123C',
    logo: {
      emblemBg: '#3B1578',
      emblemBgDeep: '#5B21B6',
      emblemRing: '#C4B5FD',
      starLight: '#FAF5FF',
      starMid: '#DDD6FE',
      starDeep: '#A78BFA',
      subStarTop: '#EDE9FE',
      subStarBottom: '#C084FC',
      wordmark: '#2E1065',
      dot: '#7C3AED',
      glow: 'rgba(124, 58, 237, 0.22)',
    },
    charts: {
      grid: '#DFD6FC',
      axis: '#4C1D95',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#DDD6FE',
      tooltipText: '#2E1065',
      series1: '#7C3AED',
      series1Fill: '#A78BFA',
      series2: '#3B1578',
      series3: '#DB2777',
    },
  },
  {
    id: 'mint-green',
    name: 'Mint Green',
    category: 'clean',
    isDark: false,
    tagline: 'Fresh balanced wellness',
    description: 'Very light mint canvas with deep forest-green ink and refreshing emerald interactive accents.',
    swatches: ['#ECFDF5', '#064E3B', '#047857'],
    metaThemeColor: '#ECFDF5',
    bgHex: '#ECFDF5',
    bgImage: 'linear-gradient(180deg, #E9FCF3 0%, #F4FDF8 55%, #E7FBF0 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: '#FFFFFF',
    surfaceSecondary: '#ECFDF5',
    surfaceSubtle: '#D1FAE5',
    surfaceHover: '#E2FAEE',
    sidebarBg: '#F4FDF8',
    headerBg: 'rgba(244, 253, 248, 0.92)',
    inputBg: '#F2FCF7',
    textPrimary: '#064E3B',
    textSecondary: '#0F5E48',
    textMuted: '#2F6F5B',
    border: '#B8F0D4',
    borderStrong: '#6EE7B7',
    accent: '#047857',
    accentHover: '#065F46',
    accentSoft: '#D1FAE5',
    accentBorder: '#6EE7B7',
    accentText: '#047857',
    buttonPrimary: '#047857',
    buttonPrimaryHover: '#065F46',
    buttonText: '#FFFFFF',
    activeNavBg: '#065F46',
    activeNavText: '#FFFFFF',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #ECFDF5 65%, #D1FAE5 100%)',
    heroBorder: '#A7F3D0',
    focusRing: '#059669',
    shadowCard: '0 1px 2px rgba(6, 78, 59, 0.05), 0 6px 18px rgba(4, 120, 87, 0.05)',
    shadowElevated: '0 12px 32px rgba(4, 120, 87, 0.12)',
    success: '#047857',
    warning: '#B45309',
    danger: '#BE123C',
    logo: {
      emblemBg: '#064E3B',
      emblemBgDeep: '#047857',
      emblemRing: '#6EE7B7',
      starLight: '#ECFDF5',
      starMid: '#A7F3D0',
      starDeep: '#34D399',
      subStarTop: '#D1FAE5',
      subStarBottom: '#34D399',
      wordmark: '#064E3B',
      dot: '#059669',
      glow: 'rgba(5, 150, 105, 0.20)',
    },
    charts: {
      grid: '#B8F0D4',
      axis: '#0F5E48',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#A7F3D0',
      tooltipText: '#064E3B',
      series1: '#059669',
      series1Fill: '#34D399',
      series2: '#064E3B',
      series3: '#D97706',
    },
  },
  {
    id: 'warm-cream',
    name: 'Warm Cream',
    category: 'clean',
    isDark: false,
    tagline: 'Editorial paper warmth',
    description: 'Elegant warm cream background with deep charcoal typography and rich golden-amber highlights.',
    swatches: ['#FDF8F0', '#292018', '#B45309'],
    metaThemeColor: '#FDF8F0',
    bgHex: '#FDF8F0',
    bgImage: 'linear-gradient(180deg, #FCF5E8 0%, #FEFBF5 55%, #F9F0E1 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: '#FFFFFF',
    surfaceSecondary: '#FAF4EA',
    surfaceSubtle: '#F3E8D6',
    surfaceHover: '#F6EDE0',
    sidebarBg: '#FDF9F2',
    headerBg: 'rgba(253, 249, 242, 0.92)',
    inputBg: '#FBF6EE',
    textPrimary: '#292018',
    textSecondary: '#57483A',
    textMuted: '#786756',
    border: '#E7D8C0',
    borderStrong: '#D6BE9B',
    accent: '#B45309',
    accentHover: '#92400E',
    accentSoft: '#FEF3C7',
    accentBorder: '#FCD34D',
    accentText: '#92400E',
    buttonPrimary: '#B45309',
    buttonPrimaryHover: '#92400E',
    buttonText: '#FFFFFF',
    activeNavBg: '#292018',
    activeNavText: '#FFFBEB',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #FCF6EA 65%, #F7EBDA 100%)',
    heroBorder: '#E7D8C0',
    focusRing: '#D97706',
    shadowCard: '0 1px 2px rgba(41, 32, 24, 0.05), 0 6px 18px rgba(180, 83, 9, 0.05)',
    shadowElevated: '0 12px 32px rgba(146, 64, 14, 0.12)',
    success: '#15803D',
    warning: '#B45309',
    danger: '#B91C1C',
    logo: {
      emblemBg: '#3B2614',
      emblemBgDeep: '#6B3F19',
      emblemRing: '#F59E0B',
      starLight: '#FFFBEB',
      starMid: '#FDE68A',
      starDeep: '#F59E0B',
      subStarTop: '#FEF3C7',
      subStarBottom: '#FBBF24',
      wordmark: '#292018',
      dot: '#B45309',
      glow: 'rgba(217, 119, 6, 0.22)',
    },
    charts: {
      grid: '#E7D8C0',
      axis: '#57483A',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#E7D8C0',
      tooltipText: '#292018',
      series1: '#B45309',
      series1Fill: '#F59E0B',
      series2: '#3B2614',
      series3: '#0F766E',
    },
  },

  // =========================================================================
  // 5 MAGNIFICENT MIXED-COLOR THEMES
  // =========================================================================
  {
    id: 'aurora-dreams',
    name: 'Aurora Dreams',
    category: 'mixed',
    isDark: false,
    tagline: 'Cyan, blue, violet & soft rose',
    description: 'Luminous northern-lights mesh gradient balanced with crisp translucent cards and deep indigo ink.',
    swatches: ['#38BDF8', '#7C3AED', '#F472B6'],
    metaThemeColor: '#EFF7FF',
    bgHex: '#F2F5FF',
    bgImage:
      'radial-gradient(ellipse 85% 58% at 8% 0%, rgba(56, 189, 248, 0.24) 0%, transparent 56%), radial-gradient(ellipse 72% 54% at 92% 8%, rgba(167, 139, 250, 0.24) 0%, transparent 58%), radial-gradient(ellipse 65% 50% at 50% 100%, rgba(244, 114, 182, 0.16) 0%, transparent 60%), linear-gradient(155deg, #EFF8FF 0%, #F4F1FF 52%, #FFF1F8 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: 'rgba(255, 255, 255, 0.90)',
    surfaceSecondary: '#F3F6FF',
    surfaceSubtle: '#E8EDFF',
    surfaceHover: '#EDF2FF',
    sidebarBg: 'rgba(255, 255, 255, 0.86)',
    headerBg: 'rgba(255, 255, 255, 0.84)',
    inputBg: 'rgba(248, 250, 255, 0.95)',
    textPrimary: '#14193B',
    textSecondary: '#353E6B',
    textMuted: '#56608F',
    border: '#D5DCF7',
    borderStrong: '#B5C2F2',
    accent: '#4F46E5',
    accentHover: '#4338CA',
    accentSoft: '#EEF2FF',
    accentBorder: '#C7D2FE',
    accentText: '#4338CA',
    buttonPrimary: '#4F46E5',
    buttonPrimaryHover: '#4338CA',
    buttonText: '#FFFFFF',
    activeNavBg: '#3730A3',
    activeNavText: '#FFFFFF',
    heroBg:
      'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(238,242,255,0.92) 55%, rgba(252,231,243,0.88) 100%)',
    heroBorder: '#C7D2FE',
    focusRing: '#4F46E5',
    shadowCard: '0 2px 6px rgba(20, 25, 59, 0.05), 0 8px 24px rgba(79, 70, 229, 0.07)',
    shadowElevated: '0 14px 36px rgba(79, 70, 229, 0.14)',
    success: '#047857',
    warning: '#B45309',
    danger: '#BE123C',
    logo: {
      emblemBg: '#1A1B4B',
      emblemBgDeep: '#3B1F7A',
      emblemRing: '#38BDF8',
      starLight: '#F0F9FF',
      starMid: '#7DD3FC',
      starDeep: '#A78BFA',
      subStarTop: '#BAE6FD',
      subStarBottom: '#F472B6',
      wordmark: '#14193B',
      dot: '#4F46E5',
      glow: 'rgba(79, 70, 229, 0.25)',
    },
    charts: {
      grid: '#D5DCF7',
      axis: '#353E6B',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#C7D2FE',
      tooltipText: '#14193B',
      series1: '#4F46E5',
      series1Fill: '#818CF8',
      series2: '#0284C7',
      series3: '#EC4899',
    },
  },
  {
    id: 'royal-galaxy',
    name: 'Royal Galaxy',
    category: 'mixed',
    isDark: true,
    tagline: 'Deep royal blue, indigo & silver',
    description: 'Cosmic midnight sanctuary blending royal blue, rich purple, indigo depth, and starlight silver text.',
    swatches: ['#0F1538', '#4F46E5', '#C7D2FE'],
    metaThemeColor: '#0A0F29',
    bgHex: '#0A0F29',
    bgImage:
      'radial-gradient(ellipse 80% 55% at 14% 0%, rgba(59, 130, 246, 0.28) 0%, transparent 56%), radial-gradient(ellipse 72% 52% at 88% 12%, rgba(139, 92, 246, 0.26) 0%, transparent 58%), radial-gradient(ellipse 60% 45% at 50% 100%, rgba(99, 102, 241, 0.18) 0%, transparent 60%), linear-gradient(165deg, #070B1E 0%, #0E1436 52%, #15123C 100%)',
    surfaceHex: '#11183D',
    surfaceCss: 'rgba(17, 24, 61, 0.90)',
    surfaceSecondary: '#0C1230',
    surfaceSubtle: '#1B2457',
    surfaceHover: '#222D68',
    sidebarBg: 'rgba(12, 17, 46, 0.94)',
    headerBg: 'rgba(12, 17, 46, 0.88)',
    inputBg: '#0B102B',
    textPrimary: '#F8FAFF',
    textSecondary: '#CBD5F5',
    textMuted: '#99A8D8',
    border: '#28356E',
    borderStrong: '#3C4D94',
    accent: '#6366F1',
    accentHover: '#818CF8',
    accentSoft: 'rgba(99, 102, 241, 0.20)',
    accentBorder: 'rgba(147, 197, 253, 0.35)',
    accentText: '#A5B4FC',
    buttonPrimary: '#4F46E5',
    buttonPrimaryHover: '#6366F1',
    buttonText: '#FFFFFF',
    activeNavBg: '#4F46E5',
    activeNavText: '#FFFFFF',
    heroBg:
      'linear-gradient(135deg, rgba(24, 33, 82, 0.95) 0%, rgba(36, 28, 92, 0.92) 55%, rgba(17, 24, 61, 0.95) 100%)',
    heroBorder: 'rgba(165, 180, 252, 0.28)',
    focusRing: '#818CF8',
    shadowCard: '0 2px 10px rgba(3, 6, 20, 0.40), 0 10px 28px rgba(7, 11, 30, 0.35)',
    shadowElevated: '0 16px 40px rgba(3, 6, 20, 0.55)',
    success: '#34D399',
    warning: '#FBBF24',
    danger: '#FB7185',
    logo: {
      emblemBg: '#192259',
      emblemBgDeep: '#2C1E6B',
      emblemRing: '#A5B4FC',
      starLight: '#FFFFFF',
      starMid: '#BAE6FD',
      starDeep: '#818CF8',
      subStarTop: '#E0E7FF',
      subStarBottom: '#60A5FA',
      wordmark: '#F8FAFF',
      dot: '#93C5FD',
      glow: 'rgba(129, 140, 248, 0.35)',
    },
    charts: {
      grid: '#28356E',
      axis: '#CBD5F5',
      tooltipBg: '#11183D',
      tooltipBorder: '#3C4D94',
      tooltipText: '#F8FAFF',
      series1: '#818CF8',
      series1Fill: '#6366F1',
      series2: '#38BDF8',
      series3: '#F59E0B',
    },
  },
  {
    id: 'ocean-symphony',
    name: 'Ocean Symphony',
    category: 'mixed',
    isDark: false,
    tagline: 'Turquoise, aqua & deep teal',
    description: 'Refreshing coastal gradient of turquoise, ocean blue, and aqua with crisp teal contrast.',
    swatches: ['#2DD4BF', '#0EA5E9', '#0F766E'],
    metaThemeColor: '#E9FAF9',
    bgHex: '#EAF9FA',
    bgImage:
      'radial-gradient(ellipse 85% 58% at 10% 0%, rgba(45, 212, 191, 0.24) 0%, transparent 56%), radial-gradient(ellipse 74% 55% at 92% 14%, rgba(14, 165, 233, 0.22) 0%, transparent 58%), radial-gradient(ellipse 65% 48% at 50% 100%, rgba(13, 148, 136, 0.15) 0%, transparent 60%), linear-gradient(160deg, #E8FBF9 0%, #EDF8FE 54%, #E6F6F8 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: 'rgba(255, 255, 255, 0.91)',
    surfaceSecondary: '#EDF9FA',
    surfaceSubtle: '#D6F3F5',
    surfaceHover: '#E1F6F8',
    sidebarBg: 'rgba(255, 255, 255, 0.88)',
    headerBg: 'rgba(255, 255, 255, 0.86)',
    inputBg: 'rgba(244, 252, 253, 0.95)',
    textPrimary: '#083344',
    textSecondary: '#155263',
    textMuted: '#387182',
    border: '#B5E6EB',
    borderStrong: '#7AD3DD',
    accent: '#0F766E',
    accentHover: '#115E59',
    accentSoft: '#CCFBF1',
    accentBorder: '#5EEAD4',
    accentText: '#0F766E',
    buttonPrimary: '#0F766E',
    buttonPrimaryHover: '#115E59',
    buttonText: '#FFFFFF',
    activeNavBg: '#083344',
    activeNavText: '#FFFFFF',
    heroBg:
      'linear-gradient(135deg, rgba(255,255,255,0.96) 0%, rgba(204,251,241,0.72) 58%, rgba(224,242,254,0.85) 100%)',
    heroBorder: '#99F6E4',
    focusRing: '#0D9488',
    shadowCard: '0 2px 6px rgba(8, 51, 68, 0.05), 0 8px 22px rgba(15, 118, 110, 0.07)',
    shadowElevated: '0 14px 34px rgba(8, 51, 68, 0.13)',
    success: '#047857',
    warning: '#B45309',
    danger: '#BE123C',
    logo: {
      emblemBg: '#083344',
      emblemBgDeep: '#0F5E66',
      emblemRing: '#2DD4BF',
      starLight: '#F0FDFA',
      starMid: '#5EEAD4',
      starDeep: '#0EA5E9',
      subStarTop: '#CCFBF1',
      subStarBottom: '#38BDF8',
      wordmark: '#083344',
      dot: '#0D9488',
      glow: 'rgba(13, 148, 136, 0.24)',
    },
    charts: {
      grid: '#B5E6EB',
      axis: '#155263',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#99F6E4',
      tooltipText: '#083344',
      series1: '#0D9488',
      series1Fill: '#2DD4BF',
      series2: '#0369A1',
      series3: '#EA580C',
    },
  },
  {
    id: 'sunset-paradise',
    name: 'Sunset Paradise',
    category: 'mixed',
    isDark: false,
    tagline: 'Coral, peach, rose & soft violet',
    description: 'Warm golden-hour glow weaving coral, peach, rose pink, and soft violet into an uplifting workspace.',
    swatches: ['#FB923C', '#F472B6', '#A78BFA'],
    metaThemeColor: '#FFF5EF',
    bgHex: '#FFF4F2',
    bgImage:
      'radial-gradient(ellipse 85% 58% at 10% 0%, rgba(251, 146, 60, 0.24) 0%, transparent 56%), radial-gradient(ellipse 74% 55% at 90% 10%, rgba(244, 114, 182, 0.22) 0%, transparent 58%), radial-gradient(ellipse 65% 50% at 54% 100%, rgba(167, 139, 250, 0.18) 0%, transparent 60%), linear-gradient(155deg, #FFF5EC 0%, #FFF0F5 52%, #F6F0FF 100%)',
    surfaceHex: '#FFFFFF',
    surfaceCss: 'rgba(255, 255, 255, 0.91)',
    surfaceSecondary: '#FFF5F0',
    surfaceSubtle: '#FFE7DE',
    surfaceHover: '#FFEDE6',
    sidebarBg: 'rgba(255, 255, 255, 0.88)',
    headerBg: 'rgba(255, 255, 255, 0.86)',
    inputBg: 'rgba(255, 250, 247, 0.96)',
    textPrimary: '#3B1424',
    textSecondary: '#692B42',
    textMuted: '#8A4E65',
    border: '#F7CFC4',
    borderStrong: '#F0AE9C',
    accent: '#C2410C',
    accentHover: '#9A3412',
    accentSoft: '#FFEDD5',
    accentBorder: '#FDBA74',
    accentText: '#C2410C',
    buttonPrimary: '#C2410C',
    buttonPrimaryHover: '#9A3412',
    buttonText: '#FFFFFF',
    activeNavBg: '#4A152C',
    activeNavText: '#FFFFFF',
    heroBg:
      'linear-gradient(135deg, rgba(255,255,255,0.96) 0%, rgba(255,237,213,0.78) 54%, rgba(252,231,243,0.82) 100%)',
    heroBorder: '#FDBA74',
    focusRing: '#EA580C',
    shadowCard: '0 2px 6px rgba(59, 20, 36, 0.05), 0 8px 22px rgba(194, 65, 12, 0.07)',
    shadowElevated: '0 14px 34px rgba(154, 52, 18, 0.13)',
    success: '#047857',
    warning: '#B45309',
    danger: '#BE123C',
    logo: {
      emblemBg: '#431429',
      emblemBgDeep: '#7C2D12',
      emblemRing: '#FB923C',
      starLight: '#FFF7ED',
      starMid: '#FDBA74',
      starDeep: '#F472B6',
      subStarTop: '#FED7AA',
      subStarBottom: '#F9A8D4',
      wordmark: '#3B1424',
      dot: '#C2410C',
      glow: 'rgba(234, 88, 12, 0.24)',
    },
    charts: {
      grid: '#F7CFC4',
      axis: '#692B42',
      tooltipBg: '#FFFFFF',
      tooltipBorder: '#FDBA74',
      tooltipText: '#3B1424',
      series1: '#C2410C',
      series1Fill: '#FB923C',
      series2: '#9D174D',
      series3: '#7C3AED',
    },
  },
  {
    id: 'emerald-royale',
    name: 'Emerald Royale',
    category: 'mixed',
    isDark: true,
    tagline: 'Deep emerald, teal & warm gold',
    description: 'Rich jewel-toned emerald and forest sanctuary accented with warm champagne gold and crisp ivory text.',
    swatches: ['#09261E', '#059669', '#F5C451'],
    metaThemeColor: '#061A15',
    bgHex: '#061A15',
    bgImage:
      'radial-gradient(ellipse 80% 55% at 14% 0%, rgba(16, 185, 129, 0.24) 0%, transparent 56%), radial-gradient(ellipse 70% 50% at 88% 12%, rgba(20, 184, 166, 0.20) 0%, transparent 56%), radial-gradient(ellipse 58% 45% at 54% 100%, rgba(245, 196, 81, 0.14) 0%, transparent 58%), linear-gradient(165deg, #051612 0%, #09241D 52%, #071D18 100%)',
    surfaceHex: '#0C2922',
    surfaceCss: 'rgba(12, 41, 34, 0.91)',
    surfaceSecondary: '#071D17',
    surfaceSubtle: '#133A30',
    surfaceHover: '#18483C',
    sidebarBg: 'rgba(8, 28, 23, 0.94)',
    headerBg: 'rgba(8, 28, 23, 0.88)',
    inputBg: '#071B16',
    textPrimary: '#F4FBF8',
    textSecondary: '#C6E6DB',
    textMuted: '#8EB8AA',
    border: '#1E4D40',
    borderStrong: '#2D6B59',
    accent: '#059669',
    accentHover: '#10B981',
    accentSoft: 'rgba(16, 185, 129, 0.20)',
    accentBorder: 'rgba(245, 196, 81, 0.35)',
    accentText: '#6EE7B7',
    buttonPrimary: '#047857',
    buttonPrimaryHover: '#059669',
    buttonText: '#FFFFFF',
    activeNavBg: '#047857',
    activeNavText: '#FFFFFF',
    heroBg:
      'linear-gradient(135deg, rgba(14, 52, 42, 0.95) 0%, rgba(12, 41, 34, 0.94) 60%, rgba(36, 48, 28, 0.90) 100%)',
    heroBorder: 'rgba(245, 196, 81, 0.28)',
    focusRing: '#34D399',
    shadowCard: '0 2px 10px rgba(2, 12, 9, 0.42), 0 10px 28px rgba(4, 18, 14, 0.36)',
    shadowElevated: '0 16px 40px rgba(2, 12, 9, 0.56)',
    success: '#34D399',
    warning: '#F5C451',
    danger: '#FB7185',
    logo: {
      emblemBg: '#092B22',
      emblemBgDeep: '#114A3B',
      emblemRing: '#F5C451',
      starLight: '#FFFBEB',
      starMid: '#6EE7B7',
      starDeep: '#F5C451',
      subStarTop: '#D1FAE5',
      subStarBottom: '#F5C451',
      wordmark: '#F4FBF8',
      dot: '#F5C451',
      glow: 'rgba(245, 196, 81, 0.28)',
    },
    charts: {
      grid: '#1E4D40',
      axis: '#C6E6DB',
      tooltipBg: '#0C2922',
      tooltipBorder: '#2D6B59',
      tooltipText: '#F4FBF8',
      series1: '#34D399',
      series1Fill: '#10B981',
      series2: '#2DD4BF',
      series3: '#F5C451',
    },
  },
];

export const CLEAN_THEMES = APP_THEMES.filter((t) => t.category === 'clean');
export const MIXED_THEMES = APP_THEMES.filter((t) => t.category === 'mixed');

export function isValidThemeId(value: unknown): value is AppThemeId {
  return typeof value === 'string' && APP_THEMES.some((t) => t.id === value);
}

export function resolveThemeId(value?: unknown, fallbackMode?: 'light' | 'dark'): AppThemeId {
  if (isValidThemeId(value)) return value;
  if (fallbackMode === 'dark') return 'royal-galaxy';
  return DEFAULT_THEME_ID;
}

export function getThemeById(themeId?: unknown): ThemeDefinition {
  const validId = isValidThemeId(themeId) ? themeId : DEFAULT_THEME_ID;
  return APP_THEMES.find((t) => t.id === validId) || APP_THEMES[0];
}

export function readStoredThemeId(): AppThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    const raw = window.localStorage.getItem(LOCAL_THEME_STORAGE_KEY);
    return isValidThemeId(raw) ? raw : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function persistLocalThemeId(themeId: AppThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_THEME_STORAGE_KEY, themeId);
  } catch {
    // ignore storage errors
  }
}

/**
 * Applies the selected theme tokens globally to documentElement so every screen,
 * logo, modal, chart, and navigation surface updates instantaneously without reload.
 */
export function applyThemeToDocument(themeId: AppThemeId, fontSize?: 'small' | 'medium' | 'large'): ThemeDefinition {
  const theme = getThemeById(themeId);
  if (typeof document === 'undefined') return theme;

  const html = document.documentElement;
  html.setAttribute('data-theme', theme.id);
  html.setAttribute('data-theme-category', theme.category);
  if (theme.isDark) {
    html.classList.add('dark');
  } else {
    html.classList.remove('dark');
  }
  if (fontSize) {
    html.setAttribute('data-font-size', fontSize);
  }

  // Synchronize semantic CSS variables on :root (ensures immediate Live Preview consistency)
  const vars: Record<string, string> = {
    '--theme-bg': theme.bgHex,
    '--theme-bg-image': theme.bgImage,
    '--theme-surface': theme.surfaceCss,
    '--theme-surface-solid': theme.surfaceHex,
    '--theme-surface-secondary': theme.surfaceSecondary,
    '--theme-surface-subtle': theme.surfaceSubtle,
    '--theme-surface-hover': theme.surfaceHover,
    '--theme-sidebar-bg': theme.sidebarBg,
    '--theme-header-bg': theme.headerBg,
    '--theme-input-bg': theme.inputBg,
    '--theme-text-primary': theme.textPrimary,
    '--theme-text-secondary': theme.textSecondary,
    '--theme-text-muted': theme.textMuted,
    '--theme-border': theme.border,
    '--theme-border-strong': theme.borderStrong,
    '--theme-accent': theme.accent,
    '--theme-accent-hover': theme.accentHover,
    '--theme-accent-soft': theme.accentSoft,
    '--theme-accent-border': theme.accentBorder,
    '--theme-accent-text': theme.accentText,
    '--theme-button-primary': theme.buttonPrimary,
    '--theme-button-primary-hover': theme.buttonPrimaryHover,
    '--theme-button-text': theme.buttonText,
    '--theme-active-nav-bg': theme.activeNavBg,
    '--theme-active-nav-text': theme.activeNavText,
    '--theme-hero-bg': theme.heroBg,
    '--theme-hero-border': theme.heroBorder,
    '--theme-focus-ring': theme.focusRing,
    '--theme-shadow-card': theme.shadowCard,
    '--theme-shadow-elevated': theme.shadowElevated,
    '--theme-success': theme.success,
    '--theme-warning': theme.warning,
    '--theme-danger': theme.danger,
    // Backwards-compatible aliases consumed across existing modules
    '--brand-bg': theme.bgHex,
    '--brand-surface': theme.surfaceCss,
    '--brand-surface-subtle': theme.surfaceSubtle,
    '--brand-text-primary': theme.textPrimary,
    '--brand-text-secondary': theme.textSecondary,
    '--brand-border': theme.border,
    '--sonal-accent': theme.buttonPrimary,
    '--sonal-accent-hover': theme.buttonPrimaryHover,
    '--sonal-accent-soft': theme.accentSoft,
    '--sonal-accent-border': theme.accentBorder,
    // Adaptive Round Logo tokens
    '--logo-emblem-bg': theme.logo.emblemBg,
    '--logo-emblem-bg-deep': theme.logo.emblemBgDeep,
    '--logo-emblem-ring': theme.logo.emblemRing,
    '--logo-star-light': theme.logo.starLight,
    '--logo-star-mid': theme.logo.starMid,
    '--logo-star-deep': theme.logo.starDeep,
    '--logo-sub-star-top': theme.logo.subStarTop,
    '--logo-sub-star-bottom': theme.logo.subStarBottom,
    '--logo-wordmark': theme.logo.wordmark,
    '--logo-dot': theme.logo.dot,
    '--logo-glow': theme.logo.glow,
  };

  for (const [prop, val] of Object.entries(vars)) {
    html.style.setProperty(prop, val);
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme.metaThemeColor);
  }

  return theme;
}

// =========================================================================
// Pure WCAG 2.1 Contrast Verification Utilities (Tested via node:test)
// =========================================================================

function parseHexColor(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linearize = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(parseHexColor(hexA));
  const lumB = relativeLuminance(parseHexColor(hexB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
