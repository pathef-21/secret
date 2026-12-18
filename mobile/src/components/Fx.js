import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, glow } from '../theme/colors';

const USE_NATIVE = Platform.OS !== 'web';

/** Pressable avec ressort : s'enfonce au toucher, rebondit au relâchement. */
export function PressableScale({ children, onPress, style, scaleTo = 0.94, disabled, ...rest }) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v) =>
    Animated.spring(scale, { toValue: v, speed: 40, bounciness: 9, useNativeDriver: USE_NATIVE }).start();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      {...rest}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Carte « verre » : dégradé sombre, liseré lumineux dégradé et halo coloré. */
export function GlassCard({ children, style, tint = COLORS.violet, innerStyle }) {
  return (
    <View style={[styles.glassOuter, glow(tint, 22, 0.28), style]}>
      <LinearGradient
        colors={[`${tint}88`, 'rgba(255,255,255,0.05)', `${COLORS.primaryRose}55`]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.glassBorder}
      >
        <LinearGradient
          colors={['rgba(32,27,64,0.97)', 'rgba(17,14,36,0.97)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.glassInner, innerStyle]}
        >
          {children}
        </LinearGradient>
      </LinearGradient>
    </View>
  );
}

/** Nombre qui s'incrémente en douceur jusqu'à sa valeur. */
export function CountUp({ value = 0, duration = 1100, style, suffix = '' }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const target = Number(value) || 0;
    const start = Date.now();
    let raf;
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(target * eased));
      if (p < 1) raf = setTimeout(tick, 16);
    };
    tick();
    return () => clearTimeout(raf);
  }, [value, duration]);
  return <Text style={style}>{shown}{suffix}</Text>;
}

/** Bouton principal en dégradé néon avec reflet qui balaie. */
export function NeonButton({ label, onPress, icon, style, textStyle, disabled }) {
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1800),
        Animated.timing(sweep, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: USE_NATIVE }),
        Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: USE_NATIVE }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [sweep]);
  const x = sweep.interpolate({ inputRange: [0, 1], outputRange: [-160, 360] });
  return (
    <PressableScale onPress={onPress} disabled={disabled} scaleTo={0.96} style={[glow(COLORS.violet, 20, 0.6), style]}>
      <LinearGradient colors={['#FF9CC8', '#B79BFF', '#6EE7F9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.neon}>
        <Animated.View pointerEvents="none" style={[styles.shine, { transform: [{ translateX: x }, { skewX: '-20deg' }] }]} />
        {icon}
        <Text style={[styles.neonText, textStyle]}>{label}</Text>
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  glassOuter: { borderRadius: 26, marginBottom: 16 },
  glassBorder: { borderRadius: 26, padding: 1.2 },
  glassInner: { borderRadius: 25, overflow: 'hidden' },
  neon: { borderRadius: 18, paddingVertical: 15, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  neonText: { color: COLORS.deepBlack, fontWeight: '900', fontSize: 16, letterSpacing: 0.4 },
  shine: { position: 'absolute', top: 0, bottom: 0, width: 60, backgroundColor: 'rgba(255,255,255,0.45)' },
});
