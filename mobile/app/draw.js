import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import api from '../src/services/api';
import chatWS from '../src/services/websocket';
import { COLORS } from '../src/theme/colors';

// Coordonnées sur une grille 1000×1000 : le dessin est identique sur les deux téléphones
const GRID = 1000;
const PAPER = '#FFF9F7';
const INKS = ['#17151C', '#FF4D6D', '#F2A7C6', '#A78BFA', '#38BDF8', '#4ADE80', '#FFC837'];
const SIZES = [8, 18, 36];
const MAX_POINTS = 800;

const clamp = (v) => Math.max(0, Math.min(GRID, Math.round(v)));

function Stroke({ stroke }) {
  const [first, ...rest] = stroke.points;
  if (!rest.length) return <Circle cx={first[0]} cy={first[1]} r={stroke.width / 2} fill={stroke.color} />;
  return (
    <Path
      d={`M${first.join(' ')} L${rest.map((p) => p.join(' ')).join(' ')}`}
      stroke={stroke.color}
      strokeWidth={stroke.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

export default function DrawScreen() {
  const { width, height } = useWindowDimensions();
  const size = Math.max(200, Math.min(width - 32, height - 290, 640));
  const [strokes, setStrokes] = useState([]);
  const [current, setCurrent] = useState(null);
  const [color, setColor] = useState(INKS[0]);
  const [brush, setBrush] = useState(SIZES[1]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState('');
  const currentRef = useRef(null);
  const pendingRef = useRef(new Map());

  const load = useCallback(async () => {
    try {
      const res = await api.get('/together/drawing/');
      const saved = res.data.strokes || [];
      const ids = new Set(saved.map((s) => s.id));
      // Garder mes traits dont l'envoi n'est pas encore terminé
      setStrokes([...saved, ...[...pendingRef.current.values()].filter((s) => !ids.has(s.id))]);
    } catch {
      // Le prochain rafraîchissement réessaiera
    }
  }, []);

  useEffect(() => {
    load();
    chatWS.connect();
    const removeListener = chatWS.addListener((data) => {
      if (data.type === 'connection_status' && data.connected) load();
      if (data.type !== 'drawing') return;
      if (data.action === 'stroke') {
        setStrokes((prev) => (prev.some((s) => s.id === data.stroke.id) ? prev : [...prev, data.stroke]));
      } else if (data.action === 'remove') {
        setStrokes((prev) => prev.filter((s) => s.id !== data.id));
      } else if (data.action === 'clear') {
        setStrokes([]);
      }
    });
    // Filet de sécurité si le direct est coupé
    const timer = setInterval(load, 8000);
    return () => {
      removeListener();
      clearInterval(timer);
    };
  }, [load]);

  const pointFrom = (e) => [
    clamp((e.nativeEvent.locationX / size) * GRID),
    clamp((e.nativeEvent.locationY / size) * GRID),
  ];

  const start = (e) => {
    setConfirmClear(false);
    currentRef.current = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      color,
      width: brush,
      points: [pointFrom(e)],
    };
    setCurrent(currentRef.current);
  };

  const move = (e) => {
    const stroke = currentRef.current;
    if (!stroke || stroke.points.length >= MAX_POINTS) return;
    const point = pointFrom(e);
    const last = stroke.points[stroke.points.length - 1];
    if (Math.abs(point[0] - last[0]) + Math.abs(point[1] - last[1]) < 5) return;
    currentRef.current = { ...stroke, points: [...stroke.points, point] };
    setCurrent(currentRef.current);
  };

  const end = async () => {
    const stroke = currentRef.current;
    if (!stroke) return;
    currentRef.current = null;
    setCurrent(null);
    setStrokes((prev) => [...prev, stroke]);
    pendingRef.current.set(stroke.id, stroke);
    try {
      await api.post('/together/drawing/', stroke);
      setError('');
    } catch {
      setStrokes((prev) => prev.filter((s) => s.id !== stroke.id));
      setError('Trait non envoyé. Vérifie ta connexion.');
    } finally {
      pendingRef.current.delete(stroke.id);
    }
  };

  const remove = async (query) => {
    setConfirmClear(false);
    try {
      await api.delete(`/together/drawing/${query}`);
      await load();
    } catch {
      setError('Action impossible. Réessaie.');
    }
  };

  return (
    <View style={styles.screen}>
      <View
        style={[styles.board, { width: size, height: size }, Platform.OS === 'web' && styles.webBoard]}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={start}
        onResponderMove={move}
        onResponderRelease={end}
        onResponderTerminate={end}
      >
        <View pointerEvents="none">
          <Svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`}>
            {strokes.map((s) => <Stroke key={s.id} stroke={s} />)}
            {current && <Stroke stroke={current} />}
          </Svg>
        </View>
      </View>

      <View style={styles.row}>
        {INKS.map((ink) => (
          <TouchableOpacity
            key={ink}
            accessibilityLabel={`Couleur ${ink}`}
            style={[styles.ink, { backgroundColor: ink }, color === ink && styles.selected]}
            onPress={() => setColor(ink)}
          />
        ))}
        <TouchableOpacity
          accessibilityLabel="Gomme"
          style={[styles.tool, color === PAPER && styles.selected]}
          onPress={() => setColor(PAPER)}
        >
          <Ionicons name="bandage-outline" size={18} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={styles.row}>
        {SIZES.map((s) => (
          <TouchableOpacity key={s} style={[styles.tool, brush === s && styles.selected]} onPress={() => setBrush(s)}>
            <View style={{ width: s / 2 + 3, height: s / 2 + 3, borderRadius: 20, backgroundColor: COLORS.textPrimary }} />
          </TouchableOpacity>
        ))}
        <TouchableOpacity accessibilityLabel="Annuler mon dernier trait" style={styles.tool} onPress={() => remove('?mine=last')}>
          <Ionicons name="arrow-undo" size={18} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.clear, confirmClear && styles.clearConfirm]}
          onPress={() => (confirmClear ? remove('') : setConfirmClear(true))}
        >
          <Text style={styles.clearText}>{confirmClear ? 'Confirmer ?' : 'Tout effacer'}</Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.hint, !!error && { color: COLORS.error }]}>
        {error || 'Dessinez à deux : chaque trait apparaît chez l’autre 💕'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.deepBlack, alignItems: 'center', paddingTop: 16, paddingHorizontal: 16 },
  board: { backgroundColor: PAPER, borderRadius: 18, overflow: 'hidden' },
  // Empêche la page de défiler pendant qu'on dessine au doigt
  webBoard: { touchAction: 'none', userSelect: 'none', cursor: 'crosshair' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 16 },
  ink: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: COLORS.surfaceBorder },
  tool: { width: 38, height: 38, borderRadius: 19, backgroundColor: COLORS.surfaceElevated, borderWidth: 2, borderColor: 'transparent', justifyContent: 'center', alignItems: 'center' },
  selected: { borderColor: COLORS.primaryRose, borderWidth: 3 },
  clear: { backgroundColor: COLORS.surfaceElevated, borderRadius: 19, paddingHorizontal: 14, height: 38, justifyContent: 'center' },
  clearConfirm: { backgroundColor: '#7f1d1d' },
  clearText: { color: COLORS.textPrimary, fontSize: 12.5, fontWeight: '700' },
  hint: { color: COLORS.textMuted, fontSize: 12, marginTop: 14, textAlign: 'center' },
});
