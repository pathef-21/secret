import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import api from '../services/api';
import useLiveResource from './useLiveResource';
import { COLORS } from '../theme/colors';

export default function DailyQuestionCard({ partnerName, refreshKey }) {
  const [data, setData, reload] = useLiveResource('/together/daily-question/', refreshKey);
  const [answer, setAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  if (!data) return null;

  const send = async () => {
    if (!answer.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await api.post('/together/daily-question/', { answer: answer.trim() });
      setData((prev) => ({ ...prev, ...res.data }));
      setAnswer('');
    } catch (e) {
      setError(e?.response?.data?.detail || 'Envoi impossible. Réessaie.');
      reload();
    } finally {
      setSending(false);
    }
  };

  const previous = data.previous;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>💬 Question du jour</Text>
      <Text style={styles.question}>{data.question}</Text>

      {data.my_answer === null ? (
        <>
          <Text style={styles.hint}>
            {data.partner_answered
              ? `${partnerName} a répondu. Réponds pour voir sa réponse 👀`
              : 'Vos réponses s’affichent quand vous avez répondu tous les deux.'}
          </Text>
          <TextInput
            style={styles.input}
            value={answer}
            onChangeText={setAnswer}
            placeholder="Ta réponse…"
            placeholderTextColor={COLORS.textMuted}
            multiline
            maxLength={1000}
          />
          <TouchableOpacity style={[styles.button, !answer.trim() && styles.disabled]} onPress={send} disabled={!answer.trim() || sending}>
            {sending ? <ActivityIndicator color={COLORS.deepBlack} /> : <Text style={styles.buttonText}>Répondre</Text>}
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Answer label="Toi" text={data.my_answer} />
          {data.partner_answer ? (
            <Answer label={partnerName} text={data.partner_answer} />
          ) : (
            <Text style={styles.hint}>En attente de la réponse de {partnerName}… ⏳</Text>
          )}
        </>
      )}
      {!!error && <Text style={styles.error}>{error}</Text>}

      {previous && (
        <View style={styles.previous}>
          <Text style={styles.label}>Hier : {previous.question}</Text>
          <Answer label="Toi" text={previous.my_answer} />
          <Answer label={partnerName} text={previous.partner_answer} />
        </View>
      )}
    </View>
  );
}

function Answer({ label, text }) {
  return (
    <View style={styles.answer}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.answerText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderRadius: 22, padding: 18, marginBottom: 18, borderWidth: 1, borderColor: COLORS.surfaceBorder },
  title: { color: COLORS.violet, fontSize: 15.5, fontWeight: '800', marginBottom: 10 },
  question: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700', lineHeight: 21, marginBottom: 8 },
  hint: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4, marginBottom: 10 },
  input: { backgroundColor: COLORS.surfaceElevated, color: COLORS.textPrimary, borderRadius: 14, padding: 12, minHeight: 64, textAlignVertical: 'top', marginBottom: 10 },
  button: { backgroundColor: COLORS.primaryRose, borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: COLORS.deepBlack, fontWeight: '800' },
  answer: { backgroundColor: COLORS.surfaceElevated, borderRadius: 14, padding: 12, marginTop: 8 },
  label: { color: COLORS.primaryRose, fontSize: 11.5, fontWeight: '800', marginBottom: 3 },
  answerText: { color: COLORS.textPrimary, fontSize: 13.5, lineHeight: 19 },
  previous: { marginTop: 14, borderTopWidth: 1, borderTopColor: COLORS.surfaceBorder, paddingTop: 12 },
  error: { color: COLORS.error, fontSize: 12, marginTop: 8 },
});
