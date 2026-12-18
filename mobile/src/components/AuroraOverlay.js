import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

// Halo « aurore » très discret qui flotte au-dessus du fond de l'app.
// pointerEvents="none" : n'intercepte jamais les touches.
export default function AuroraOverlay() {
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [drift]);

  const translateA = drift.interpolate({ inputRange: [0, 1], outputRange: [-24, 24] });
  const translateB = drift.interpolate({ inputRange: [0, 1], outputRange: [20, -20] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.blobTop, { transform: [{ translateX: translateA }] }]}>
        <LinearGradient
          colors={['rgba(183,155,255,0.22)', 'rgba(183,155,255,0)']}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View style={[styles.blobBottom, { transform: [{ translateX: translateB }] }]}>
        <LinearGradient
          colors={['rgba(255,156,200,0)', 'rgba(255,156,200,0.16)']}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  blobTop: { position: 'absolute', top: -60, left: -80, right: -80, height: 280, borderRadius: 200 },
  blobBottom: { position: 'absolute', bottom: -60, left: -80, right: -80, height: 260, borderRadius: 200 },
});
