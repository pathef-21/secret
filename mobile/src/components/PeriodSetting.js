import React, { useState } from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import api from '../services/api';
import useLiveResource from './useLiveResource';
import { COLORS } from '../theme/colors';

// Désactivé par défaut : seule la personne qui a ses règles voit le bouton sur l'accueil
export default function PeriodSetting() {
  const [data, setData, reload] = useLiveResource('/together/period/');
  const [error, setError] = useState('');

  if (!data) return null;

  const toggle = async (tracks) => {
    setError('');
    try {
      const res = await api.put('/together/period/', { tracks });
      setData(res.data);
    } catch {
      setError('Réglage non enregistré. Réessaie.');
      reload();
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.texts}>
          <Text style={styles.title}>🌸 Suivre mes règles</Text>
          <Text style={styles.hint}>À activer seulement si c’est toi qui as tes règles.</Text>
        </View>
        <Switch
          value={data.me.tracks}
          onValueChange={toggle}
          trackColor={{ false: COLORS.surfaceBorder, true: COLORS.primaryRose }}
          thumbColor={COLORS.offWhite}
        />
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderRadius: 20, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: COLORS.surfaceBorder },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  texts: { flex: 1 },
  title: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800', marginBottom: 4 },
  hint: { color: COLORS.textMuted, fontSize: 12 },
  error: { color: COLORS.error, fontSize: 12, marginTop: 8 },
});
