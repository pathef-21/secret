import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const USE_NATIVE = Platform.OS !== 'web';

// Halo « aurore » discret. Le conteneur coupe tout débordement (overflow hidden)
// pour ne jamais élargir la page, et ne capte jamais les touches.
export default function AuroraOverlay() {
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
        Animated.timing(drift, { toValue: 0, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [drift]);

  const shiftA = drift.interpolate({ inputRange: [0, 1], outputRange: [-18, 18] });
  const shiftB = drift.interpolate({ inputRange: [0, 1], outputRange: [14, -14] });

  return (
    <View pointerEvents="none" style={styles.clip}>
      <Animated.View style={[styles.blobTop, { transform: [{ translateY: shiftA }] }]}>
        <LinearGradient colors={['rgba(183,155,255,0.20)', 'rgba(183,155,255,0)']} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[styles.blobBottom, { transform: [{ translateY: shiftB }] }]}>
        <LinearGradient colors={['rgba(255,156,200,0)', 'rgba(255,156,200,0.14)']} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  blobTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 260 },
  blobBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 240 },
});
