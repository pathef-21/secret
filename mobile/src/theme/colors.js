export const COLORS = {
  // Palette officielle Man Ak Bae ❤️ — édition « néon spatial »
  deepBlack: '#0B0A14',
  primaryRose: '#FF9CC8',
  lightRose: '#FCE4ED',
  violet: '#B79BFF',
  offWhite: '#FFF9F7',
  neonCyan: '#6EE7F9',

  // Variations UI (surfaces en verre sombre)
  background: '#0B0A14',
  surface: '#15122A',
  surfaceElevated: '#1E1A3A',
  surfaceBorder: '#322C57',

  textPrimary: '#F8F5FF',
  textSecondary: '#B3ABD1',
  textMuted: '#7A7399',

  accentHeart: '#FF4D8D',
  flameOrange: '#FF8833',
  flameYellow: '#FFC837',
  success: '#4ADE80',
  error: '#F87171',

  glassBackground: 'rgba(21, 18, 42, 0.78)',
  glassBorder: 'rgba(255, 255, 255, 0.08)',
  tintOverlay: 'rgba(255, 156, 200, 0.12)',
};

export const GRADIENTS = {
  primary: ['#FF9CC8', '#B79BFF'],
  neon: ['#FF9CC8', '#B79BFF', '#6EE7F9'],
  surface: ['rgba(30,26,58,0.95)', 'rgba(21,18,42,0.95)'],
  aurora: ['rgba(183,155,255,0.35)', 'rgba(255,156,200,0.12)', 'transparent'],
};

// Halo lumineux réutilisable (iOS shadow + Android elevation + web boxShadow)
export const glow = (color = COLORS.primaryRose, radius = 14, opacity = 0.55) => ({
  shadowColor: color,
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: opacity,
  shadowRadius: radius,
  elevation: 8,
});

export const RADII = { sm: 12, md: 18, lg: 24, pill: 999 };
