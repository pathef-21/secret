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

export default function RegisterScreen() {
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const { register } = useAuth();
  const router = useRouter();

  const handleRegister = async () => {
    setErrorMessage('');
    if (!username.trim() || !email.trim() || !password || !passwordConfirm) {
      const msg = 'Veuillez remplir tous les champs obligatoires.';
      setErrorMessage(msg);
      if (Platform.OS !== 'web') Alert.alert('Champs incomplets', msg);
      return;
    }

    if (password !== passwordConfirm) {
      const msg = 'Les deux mots de passe ne correspondent pas.';
      setErrorMessage(msg);
      if (Platform.OS !== 'web') Alert.alert('Erreur', msg);
      return;
    }

    if (password.length < 8) {
      const msg = 'Le mot de passe doit comporter au moins 8 caractères.';
      setErrorMessage(msg);
      if (Platform.OS !== 'web') Alert.alert('Mot de passe trop court', msg);
      return;
    }

    setLoading(true);
    try {
      await register({
        username: username.trim(),
        email: email.trim().toLowerCase(),
        password,
        password_confirm: passwordConfirm,
        nickname: nickname.trim() || username.trim(),
      });
    } catch (error) {
      const errorData = error.response?.data;
      let msg = 'Une erreur est survenue lors de l’inscription.';
      if (errorData) {
        if (typeof errorData === 'string') msg = errorData;
        else if (errorData.email) msg = `Email : ${errorData.email[0]}`;
        else if (errorData.username) msg = `Nom d’utilisateur : ${errorData.username[0]}`;
        else if (errorData.password) msg = `Mot de passe : ${errorData.password[0]}`;
        else if (errorData.detail) msg = errorData.detail;
      } else if (error.code === 'ECONNABORTED') {
        msg = 'Le serveur se réveille, réessayez dans quelques secondes.';
      }
      setErrorMessage(msg);
      if (Platform.OS !== 'web') Alert.alert('Inscription impossible', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View pointerEvents="none" style={styles.orbTopRight} />
      <View pointerEvents="none" style={styles.orbBottomLeft} />
      <AmbientFloatingParticles />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.centerWrap}>
          {/* Compact Hero Logo */}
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
              <Text style={styles.subtitle}>Créez votre bulle d’amour privée</Text>
            </View>
          </FadeSlideIn>

          {/* Glassmorphism Card */}
          <FadeSlideIn delay={120}>
            <View style={styles.glassCard}>
              {/* Segmented Switcher */}
              <View style={styles.segmentedBar}>
                <TouchableOpacity
                  style={styles.segTab}
                  onPress={() => router.replace('/(auth)/login')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.segText}>Connexion</Text>
                </TouchableOpacity>
                <View style={[styles.segTab, styles.segTabActive]}>
                  <Text style={styles.segTextActive}>Créer un compte</Text>
                </View>
              </View>

              {!!errorMessage && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={18} color="#FCA5A5" style={{ marginRight: 8 }} />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              <Text style={styles.fieldLabel}>Nom d'utilisateur</Text>
              <View style={[styles.inputWrap, focusedField === 'username' && styles.inputWrapFocused]}>
                <Ionicons
                  name="person-outline"
                  size={19}
                  color={focusedField === 'username' ? COLORS.primaryRose : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: pathe"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  autoCapitalize="none"
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Text style={styles.fieldLabel}>Surnom d'amour (optionnel)</Text>
              <View style={[styles.inputWrap, focusedField === 'nickname' && styles.inputWrapFocused]}>
                <Ionicons
                  name="heart-outline"
                  size={19}
                  color={focusedField === 'nickname' ? COLORS.primaryRose : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Mon Bae, Sama Xol"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  value={nickname}
                  onChangeText={setNickname}
                  onFocus={() => setFocusedField('nickname')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Text style={styles.fieldLabel}>Adresse email</Text>
              <View style={[styles.inputWrap, focusedField === 'email' && styles.inputWrapFocused]}>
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
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Text style={styles.fieldLabel}>Mot de passe (8+ caractères)</Text>
              <View style={[styles.inputWrap, focusedField === 'password' && styles.inputWrapFocused]}>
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
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Confirmer le mot de passe</Text>
              <View style={[styles.inputWrap, focusedField === 'confirm' && styles.inputWrapFocused]}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={19}
                  color={focusedField === 'confirm' ? COLORS.primaryRose : COLORS.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="••••••••"
                  placeholderTextColor="rgba(255,255,255,0.32)"
                  secureTextEntry={!showPassword}
                  value={passwordConfirm}
                  onChangeText={setPasswordConfirm}
                  onFocus={() => setFocusedField('confirm')}
                  onBlur={() => setFocusedField(null)}
                  returnKeyType="done"
                  onSubmitEditing={handleRegister}
                />
              </View>

              <TouchableOpacity
                style={[styles.ctaButton, loading && { opacity: 0.75 }]}
                onPress={handleRegister}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.deepBlack} />
                ) : (
                  <View style={styles.ctaInner}>
                    <Text style={styles.ctaText}>Créer mon compte</Text>
                    <Ionicons name="sparkles" size={18} color={COLORS.deepBlack} />
                  </View>
                )}
              </TouchableOpacity>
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
    paddingVertical: 32,
  },
  centerWrap: {
    width: '100%',
    maxWidth: 420,
  },
  header: {
    alignItems: 'center',
    marginBottom: 18,
  },
  logoHalo: {
    width: 74,
    height: 74,
    borderRadius: 22,
    padding: 3,
    backgroundColor: 'rgba(242, 167, 198, 0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(242, 167, 198, 0.45)',
    marginBottom: 10,
  },
  logoImage: {
    width: '100%',
    height: '100%',
    borderRadius: 18,
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: '#FFF9F7',
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  glassCard: {
    backgroundColor: 'rgba(24, 21, 32, 0.84)',
    borderRadius: 28,
    padding: 22,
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
    marginBottom: 18,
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
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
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
    marginBottom: 5,
    marginLeft: 2,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 15,
    paddingHorizontal: 14,
    marginBottom: 13,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    height: 50,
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
    height: 52,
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
});
