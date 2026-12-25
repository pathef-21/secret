import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import api from '../services/api';
import useLiveResource from './useLiveResource';
import { COLORS } from '../theme/colors';

const PAIN = ['Aucune', 'Légère', 'Moyenne', 'Forte'];
const TIPS = [
  'Un petit message tendre fait toujours plaisir 💕',
  'Prends de ses nouvelles et propose-lui une soirée tranquille.',
  'Sois patient(e) : bouillotte, boisson chaude et douceur.',
  'Elle a très mal : appelle-la, rassure-la, et si la douleur est inhabituelle, conseille-lui de voir un médecin.',
];
const STARTS = ['Aujourd’hui', 'Hier', 'Avant-hier', 'Il y a 3 jours'];

function estimate(summary) {
  if (!summary?.next_expected) return null;
  const days = summary.days_until_next;
  if (days < 0) return `attendues depuis ${-days} jour${days < -1 ? 's' : ''}`;
  if (days === 0) return 'attendues aujourd’hui';
  const date = new Date(`${summary.next_expected}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  return `prévues vers le ${date} (dans ${days} jour${days > 1 ? 's' : ''})`;
}

export default function PeriodCard({ refreshKey }) {
  const router = useRouter();
  const [data, setData, reload] = useLiveResource('/together/period/', refreshKey);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!data) return null;
  const { me, partner } = data;
  // Le bouton n'apparaît que chez la personne qui a activé le suivi dans son profil
  const canDeclare = me.tracks && !me.active;
  if (!me.tracks && !me.active && !partner?.active && !estimate(partner)) return null;

  const run = async (request) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await request();
      setData(res.data);
      setChoosing(false);
    } catch (e) {
      setError(e?.response?.data?.detail || 'Action impossible. Réessaie.');
      reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, (me.active || partner?.active) && styles.cardActive]}>
      <Text style={styles.title}>🌸 Règles</Text>

      {partner?.active && (
        <>
          <Text style={styles.headline}>{partner.name} a ses règles · jour {partner.day}</Text>
          <Text style={styles.text}>Douleur : {PAIN[partner.pain_level]}</Text>
          <Text style={styles.text}>{TIPS[partner.pain_level]}</Text>
          <TouchableOpacity style={styles.button} onPress={() => router.push('/(tabs)/chat')}>
            <Text style={styles.buttonText}>Lui envoyer un mot</Text>
          </TouchableOpacity>
        </>
      )}

      {me.active && (
        <>
          <Text style={styles.headline}>Tes règles · jour {me.day}</Text>
          <Text style={styles.text}>Tu as mal ?</Text>
          <View style={styles.chips}>
            {PAIN.map((label, level) => (
              <Chip
                key={label}
                label={label}
                selected={me.pain_level === level}
                onPress={() => run(() => api.patch('/together/period/', { pain_level: level }))}
              />
            ))}
          </View>
          <TouchableOpacity style={styles.button} onPress={() => run(() => api.patch('/together/period/', { ended: true }))} disabled={busy}>
            <Text style={styles.buttonText}>Elles sont finies</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => run(() => api.delete('/together/period/'))} disabled={busy}>
            <Text style={styles.link}>Déclaré par erreur ? Annuler</Text>
          </TouchableOpacity>
        </>
      )}

      {!partner?.active && estimate(partner) && (
        <Text style={styles.text}>Prochaines règles de {partner.name} : {estimate(partner)}.</Text>
      )}
      {me.tracks && !me.active && estimate(me) && <Text style={styles.text}>Tes prochaines règles : {estimate(me)}.</Text>}

      {canDeclare &&
        (choosing ? (
          <>
            <Text style={styles.text}>Elles ont commencé quand ?</Text>
            <View style={styles.chips}>
              {STARTS.map((label, daysAgo) => (
                <Chip key={label} label={label} onPress={() => run(() => api.post('/together/period/', { days_ago: daysAgo }))} />
              ))}
            </View>
            <TouchableOpacity onPress={() => setChoosing(false)}>
              <Text style={styles.link}>Annuler</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            {!me.has_history && <Text style={styles.text}>Déclare-les ici : ton partenaire sera prévenu.</Text>}
            <TouchableOpacity style={styles.button} onPress={() => setChoosing(true)}>
              <Text style={styles.buttonText}>J’ai mes règles</Text>
            </TouchableOpacity>
          </>
        ))}

      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

function Chip({ label, selected, onPress }) {
  return (
    <TouchableOpacity style={[styles.chip, selected && styles.chipSelected]} onPress={onPress}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderRadius: 22, padding: 18, marginBottom: 18, borderWidth: 1, borderColor: COLORS.surfaceBorder },
  cardActive: { borderColor: COLORS.primaryRose, backgroundColor: COLORS.surfaceElevated },
  title: { color: COLORS.primaryRose, fontSize: 15.5, fontWeight: '800', marginBottom: 8 },
  headline: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800', marginBottom: 6 },
  text: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  button: { backgroundColor: COLORS.primaryRose, borderRadius: 14, paddingVertical: 11, alignItems: 'center', marginTop: 4 },
  buttonText: { color: COLORS.deepBlack, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: COLORS.primaryRose, paddingHorizontal: 12, paddingVertical: 7 },
  chipSelected: { backgroundColor: COLORS.primaryRose },
  chipText: { color: COLORS.primaryRose, fontSize: 12.5, fontWeight: '700' },
  chipTextSelected: { color: COLORS.deepBlack },
  link: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center', marginTop: 10 },
  error: { color: COLORS.error, fontSize: 12, marginTop: 8 },
});
