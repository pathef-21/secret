import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../src/services/api';
import chatWS from '../src/services/websocket';
import { useAuth } from '../src/context/AuthContext';
import { COLORS } from '../src/theme/colors';

// Coordonnées sur une grille 1000×1300 (format portrait) : le dessin est identique sur les deux téléphones
const GRID_W = 1000;
const GRID_H = 1300;
const PAPER = '#FFF9F7';
const INKS = ['#17151C', '#FF4D6D', '#FF8833', '#FFC837', '#4ADE80', '#38BDF8', '#A78BFA', '#F2A7C6'];
const SIZES = [8, 18, 36];
const ERASER_SCALE = 1.6;
const MAX_POINTS = 800;

const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));

// Courbes passant par le milieu des points : le trait est lisse au lieu d'être anguleux
function smoothPath(points) {
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x, y] = points[i];
    d += ` Q${x} ${y} ${(x + points[i + 1][0]) / 2} ${(y + points[i + 1][1]) / 2}`;
  }
  const last = points[points.length - 1];
  return `${d} L${last[0]} ${last[1]}`;
}

const Stroke = React.memo(function Stroke({ stroke }) {
  const { points, color, width } = stroke;
  if (points.length === 1) return <Circle cx={points[0][0]} cy={points[0][1]} r={width / 2} fill={color} />;
  return (
    <Path d={smoothPath(points)} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  );
});

export default function DrawScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [area, setArea] = useState(null);
  const [strokes, setStrokes] = useState([]);
  const [current, setCurrent] = useState(null);
  const [color, setColor] = useState(INKS[0]);
  const [erasing, setErasing] = useState(false);
  const [brush, setBrush] = useState(SIZES[1]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [partnerDrawing, setPartnerDrawing] = useState(false);
  const [error, setError] = useState('');
  const currentRef = useRef(null);
  const pendingRef = useRef(new Map());
  const partnerTimerRef = useRef(null);

  // La plus grande feuille au bon format qui tient dans l'espace disponible
  const scale = area ? Math.min(area.width / GRID_W, area.height / GRID_H) : 0;
  const boardW = Math.floor(GRID_W * scale);
  const boardH = Math.floor(GRID_H * scale);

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
        if (data.stroke.user !== user?.id) {
          setPartnerDrawing(true);
          clearTimeout(partnerTimerRef.current);
          partnerTimerRef.current = setTimeout(() => setPartnerDrawing(false), 6000);
        }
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
      clearTimeout(partnerTimerRef.current);
    };
  }, [load, user?.id]);

  const pointFrom = (e) => [
    clamp(e.nativeEvent.locationX / scale, GRID_W),
    clamp(e.nativeEvent.locationY / scale, GRID_H),
  ];

  const start = (e) => {
    setConfirmClear(false);
    currentRef.current = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      color: erasing ? PAPER : color,
      width: erasing ? Math.round(brush * ERASER_SCALE) : brush,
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

  const pickInk = (ink) => {
    setColor(ink);
    setErasing(false);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.status}>
        <View style={[styles.dot, partnerDrawing && styles.dotLive]} />
        <Text style={[styles.statusText, !!error && { color: COLORS.error }]} numberOfLines={1}>
          {error || (partnerDrawing ? 'Ton Bae dessine avec toi…' : 'Chaque trait apparaît chez ton Bae')}
        </Text>
      </View>

      <View style={styles.area} onLayout={(e) => setArea(e.nativeEvent.layout)}>
        {scale > 0 && (
          <View style={[styles.frame, { width: boardW, height: boardH }]}>
            <View
              style={[styles.board, Platform.OS === 'web' && styles.webBoard]}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={start}
              onResponderMove={move}
              onResponderRelease={end}
              onResponderTerminate={end}
            >
              <View pointerEvents="none">
                <Svg width={boardW} height={boardH} viewBox={`0 0 ${GRID_W} ${GRID_H}`}>
                  {strokes.map((s) => <Stroke key={s.id} stroke={s} />)}
                  {current && <Stroke stroke={current} />}
                </Svg>
              </View>
            </View>
            {strokes.length === 0 && !current && (
              <View style={styles.empty} pointerEvents="none">
                <Text style={styles.emptyHeart}>💕</Text>
                <Text style={styles.emptyText}>Dessine-lui quelque chose</Text>
              </View>
            )}
          </View>
        )}
      </View>

      <View style={[styles.toolbar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.palette}>
          {INKS.map((ink) => {
            const selected = !erasing && color === ink;
            return (
              <TouchableOpacity
                key={ink}
                accessibilityLabel={`Couleur ${ink}`}
                style={[styles.inkRing, selected && { borderColor: COLORS.offWhite }]}
                onPress={() => pickInk(ink)}
              >
                <View style={[styles.ink, { backgroundColor: ink }]} />
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.tools}>
          <View style={styles.sizes}>
            {SIZES.map((s, i) => (
              <TouchableOpacity
                key={s}
                accessibilityLabel={`Épaisseur ${i + 1}`}
                style={[styles.size, brush === s && styles.sizeSelected]}
                onPress={() => setBrush(s)}
              >
                <View style={[styles.sizeDot, { width: 6 + i * 6, height: 6 + i * 6, backgroundColor: erasing ? COLORS.textSecondary : color }]} />
              </TouchableOpacity>
            ))}
          </View>

          <Tool icon={erasing ? 'brush-outline' : 'bandage-outline'} label={erasing ? 'Pinceau' : 'Gomme'} active={erasing} onPress={() => setErasing((v) => !v)} />
          <Tool icon="arrow-undo" label="Annuler" onPress={() => remove('?mine=last')} />
          <Tool
            icon={confirmClear ? 'checkmark' : 'trash-outline'}
            label={confirmClear ? 'Sûr ?' : 'Effacer'}
            danger={confirmClear}
            onPress={() => (confirmClear ? remove('') : setConfirmClear(true))}
          />
        </View>
      </View>
    </View>
  );
}

function Tool({ icon, label, active, danger, onPress }) {
  return (
    <TouchableOpacity style={styles.tool} onPress={onPress}>
      <View style={[styles.toolIcon, active && styles.toolActive, danger && styles.toolDanger]}>
        <Ionicons name={icon} size={19} color={active ? COLORS.deepBlack : COLORS.textPrimary} />
      </View>
      <Text style={styles.toolLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.deepBlack },
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 16 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.textMuted },
  dotLive: { backgroundColor: COLORS.success },
  statusText: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '600' },
  area: { flex: 1, marginHorizontal: 12, marginBottom: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  frame: { borderRadius: 22, backgroundColor: PAPER, overflow: 'hidden' },
  board: { flex: 1 },
  // Empêche la page de défiler pendant qu'on dessine au doigt
  webBoard: { touchAction: 'none', userSelect: 'none', cursor: 'crosshair' },
  empty: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  emptyHeart: { fontSize: 34, marginBottom: 6 },
  emptyText: { color: '#8B8598', fontSize: 14, fontWeight: '600' },
  toolbar: { backgroundColor: COLORS.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, borderColor: COLORS.surfaceBorder, paddingTop: 14, paddingHorizontal: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  palette: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  inkRing: { flex: 1, maxWidth: 38, aspectRatio: 1, borderRadius: 19, borderWidth: 2, borderColor: 'transparent', padding: 3 },
  ink: { flex: 1, borderRadius: 19, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  tools: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  sizes: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceElevated, borderRadius: 20, padding: 3 },
  size: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  sizeSelected: { backgroundColor: COLORS.surfaceBorder },
  sizeDot: { borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  tool: { alignItems: 'center', minWidth: 52 },
  toolIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  toolActive: { backgroundColor: COLORS.primaryRose },
  toolDanger: { backgroundColor: '#B91C1C' },
  toolLabel: { color: COLORS.textSecondary, fontSize: 10.5, fontWeight: '600', marginTop: 4 },
});
