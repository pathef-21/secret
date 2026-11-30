import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { AmbientFloatingParticles, FadeSlideIn, PulseView } from '../../src/components/RomanticAnimations';
import { COLORS } from '../../src/theme/colors';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const { login } = useAuth();
  const router = useRouter();

  const handleLogin = async () => {
    setErrorMessage('');
    if (!email.trim() || !password) {
      const msg = 'Veuillez saisir votre adresse email et votre mot de passe.';
      setErrorMessage(msg);
      if (Platform.OS !== 'web') Alert.alert('Champs incomplets', msg);
      return;
    }

    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
    } catch (error) {
      const msg =
        error.response?.data?.detail ||
        error.response?.data?.non_field_errors?.[0] ||
        (error.code === 'ECONNABORTED'
          ? 'Le serveur se réveille, réessayez dans quelques secondes.'
          : 'Identifiants incorrects ou serveur indisponible. Veuillez réessayer.');
      setErrorMessage(msg);
      if (Platform.OS !== 'web') Alert.alert('Connexion impossible', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Ambient glowing background orbs */}
      <View pointerEvents="none" style={styles.orbTopRight} />
      <View pointerEvents="none" style={styles.orbBottomLeft} />
      <AmbientFloatingParticles />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.centerWrap}>
          {/* Hero Logo & Branding */}
          <FadeSlideIn delay={30}>
            <View style={styles.header}>
              <PulseView active mode="breath">
                <View style={styles.logoHalo}>
                  <Image
                    source={require('../../assets/icon.png')}
                    style={styles.logoImage}
                    resizeMode="cover"
                  />
                </View>
              </PulseView>

              <Text style={styles.brandTitle}>Man Ak Bae</Text>
              <View style={styles.pillBadge}>
                <Ionicons name="lock-closed" size={11} color={COLORS.primaryRose} />
                <Text style={styles.pillBadgeText}>Espace privé à deux</Text>
              </View>
            </View>
          </FadeSlideIn>

          {/* Modern Glassmorphism Card */}
          <FadeSlideIn delay={130}>
            <View style={styles.glassCard}>
              {/* Segmented Switcher */}
              <View style={styles.segmentedBar}>
                <View style={[styles.segTab, styles.segTabActive]}>
                  <Text style={styles.segTextActive}>Connexion</Text>
                </View>
                <TouchableOpacity
                  style={styles.segTab}
                  onPress={() => router.replace('/(auth)/register')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.segText}>Créer un compte</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.welcomeHeading}>Bon retour parmi nous ✨</Text>
              <Text style={styles.welcomeSub}>
                Retrouvez vos messages, souvenirs et moments intimes.
              </Text>

              {!!errorMessage && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={18} color="#FCA5A5" style={{ marginRight: 8 }} />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              {/* Email Field */}
              <Text style={styles.fieldLabel}>Adresse email</Text>
              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'email' && styles.inputWrapFocused,
                ]}
              >
                <Ionicons
                  name="mail-outline"
                  size={19}
                  color={focusedField === 'email' ? COLORS.primaryRose : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="vous@exemple.com"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                  returnKeyType="next"
                />
              </View>

              {/* Password Field */}
              <Text style={styles.fieldLabel}>Mot de passe</Text>
              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'password' && styles.inputWrapFocused,
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={19}
                  color={focusedField === 'password' ? COLORS.primaryRose : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="••••••••"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => setFocusedField(null)}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeBtn}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              {/* Primary CTA */}
              <TouchableOpacity
                style={[styles.ctaButton, loading && { opacity: 0.75 }]}
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.deepBlack} />
                ) : (
                  <View style={styles.ctaInner}>
                    <Text style={styles.ctaText}>Se connecter</Text>
                    <Ionicons name="arrow-forward" size={19} color={COLORS.deepBlack} />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </FadeSlideIn>

          {/* Subtle privacy footer */}
          <FadeSlideIn delay={220}>
            <View style={styles.trustFooter}>
              <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.textMuted} />
              <Text style={styles.trustText}>100 % privé • Réservé uniquement à votre couple</Text>
            </View>
          </FadeSlideIn>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0C0A11',
    overflow: 'hidden',
  },
  orbTopRight: {
    position: 'absolute',
    top: -110,
    right: -90,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(242, 167, 198, 0.16)',
    ...(Platform.OS === 'web' ? { filter: 'blur(70px)' } : {}),
  },
  orbBottomLeft: {
    position: 'absolute',
    bottom: -120,
    left: -100,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
    ...(Platform.OS === 'web' ? { filter: 'blur(80px)' } : {}),
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 36,
  },
  centerWrap: {
    width: '100%',
    maxWidth: 420,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoHalo: {
    width: 94,
    height: 94,
    borderRadius: 28,
    padding: 4,
    backgroundColor: 'rgba(242, 167, 198, 0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(242, 167, 198, 0.45)',
    marginBottom: 14,
    shadowColor: COLORS.primaryRose,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 22,
    elevation: 10,
  },
  logoImage: {
    width: '100%',
    height: '100%',
    borderRadius: 23,
  },
  brandTitle: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFF9F7',
    letterSpacing: 0.6,
  },
  pillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.25)',
  },
  pillBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryRose,
  },
  glassCard: {
    backgroundColor: 'rgba(24, 21, 32, 0.84)',
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.45,
    shadowRadius: 30,
    elevation: 12,
    ...(Platform.OS === 'web' ? { backdropFilter: 'blur(20px)' } : {}),
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    padding: 4,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  segTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  segTabActive: {
    backgroundColor: COLORS.primaryRose,
  },
  segText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segTextActive: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.deepBlack,
  },
  welcomeHeading: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFF9F7',
    marginBottom: 4,
  },
  welcomeSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: 20,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginLeft: 2,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    paddingHorizontal: 14,
    marginBottom: 16,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    height: 54,
  },
  inputWrapFocused: {
    borderColor: COLORS.primaryRose,
    backgroundColor: 'rgba(242, 167, 198, 0.07)',
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: '#FFF9F7',
    fontSize: 15,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  eyeBtn: {
    padding: 6,
  },
  ctaButton: {
    backgroundColor: COLORS.primaryRose,
    borderRadius: 16,
    height: 54,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
    shadowColor: COLORS.primaryRose,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 6,
  },
  ctaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ctaText: {
    color: COLORS.deepBlack,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  trustFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 22,
  },
  trustText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
});
