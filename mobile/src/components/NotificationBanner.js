import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { getWebPushState, requestNotificationPermission } from '../services/notifications';
import { COLORS } from '../theme/colors';

// Proposé tant que ce téléphone n'a pas répondu à la demande de notifications
export default function NotificationBanner() {
  const [state, setState] = useState(getWebPushState);
  const [error, setError] = useState('');

  if (state !== 'default' && state !== 'install') return null;

  const enable = async () => {
    const res = await requestNotificationPermission();
    setError(res.granted ? '' : res.reason);
    setState(res.granted ? 'granted' : getWebPushState());
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>🔔 Reçois les messages et les flammes de ton Bae</Text>
      {state === 'install' ? (
        <Text style={styles.text}>
          Sur iPhone : touche Partager dans Safari, puis « Sur l’écran d’accueil ». Ouvre ensuite
          l’app depuis cette icône pour activer les notifications.
        </Text>
      ) : (
        <TouchableOpacity style={styles.button} onPress={enable}>
          <Text style={styles.buttonText}>Activer les notifications</Text>
        </TouchableOpacity>
      )}
      {!!error && <Text style={styles.text}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
    borderColor: COLORS.primaryRose,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  title: { color: COLORS.offWhite, fontWeight: '700', fontSize: 14 },
  text: { color: COLORS.offWhite, opacity: 0.8, fontSize: 13, marginTop: 8, lineHeight: 19 },
  button: {
    backgroundColor: COLORS.primaryRose,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: { color: COLORS.deepBlack, fontWeight: '700' },
});
