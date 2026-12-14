import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  useColorScheme,
  Image,
  ScrollView,
  Alert,
  Platform,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '@/lib/supabase';
import Colors from '@/constants/Colors';
import {
  enableBiometricLogin,
  getBiometricCapability,
  getStoredBiometricEmail,
  hasStoredBiometricCredentials,
  isBiometricLoginEnabled,
  signInWithBiometrics,
} from '@/lib/biometric-auth';
import { LegalFooter } from '@/components/LegalFooter';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useI18n } from '@/lib/i18n';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBiometricSignIn, setShowBiometricSignIn] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Face ID');
  const router = useRouter();
  const theme = useColorScheme() ?? 'light';
  const c = Colors[theme];
  const { t } = useI18n();

  const loadBiometricState = useCallback(async () => {
    const [{ available, label }, enabled, hasCredentials, storedEmail] = await Promise.all([
      getBiometricCapability(),
      isBiometricLoginEnabled(),
      hasStoredBiometricCredentials(),
      getStoredBiometricEmail(),
    ]);

    setBiometricLabel(label);
    setShowBiometricSignIn(available && enabled && hasCredentials);

    if (storedEmail) {
      setEmail(storedEmail);
    }
  }, []);

  useEffect(() => {
    void loadBiometricState();
  }, [loadBiometricState]);

  async function promptEnableBiometric(label: string): Promise<void> {
    const alreadyEnabled = await isBiometricLoginEnabled();
    if (alreadyEnabled) return;

    const { available } = await getBiometricCapability();
    if (!available) return;

    await new Promise<void>((resolve) => {
      Alert.alert(
        t('auth.enableBiometricTitle', { label }),
        t('auth.enableBiometricMessage', { label }),
        [
          { text: t('auth.notNow'), style: 'cancel', onPress: () => resolve() },
          {
            text: t('auth.enable'),
            onPress: () => {
              void (async () => {
                const result = await enableBiometricLogin();
                if (!result.ok) {
                  Alert.alert(t('auth.couldNotEnable'), result.error);
                } else {
                  await loadBiometricState();
                }
                resolve();
              })();
            },
          },
        ],
        { cancelable: true, onDismiss: () => resolve() }
      );
    });
  }

  async function handleSignIn() {
    setLoading(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (err) {
      setError(err.message);
      return;
    }

    await promptEnableBiometric(biometricLabel);
    router.replace('/(app)/(tabs)');
  }

  async function handleBiometricSignIn() {
    setBiometricLoading(true);
    setError(null);

    const result = await signInWithBiometrics();
    setBiometricLoading(false);

    if (!result.ok) {
      setError(result.error);
      if (result.error.includes('password')) {
        setShowBiometricSignIn(false);
        await loadBiometricState();
      }
      return;
    }

    router.replace('/(app)/(tabs)');
  }

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1 },
        gradient: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
        scrollContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: 48 },
        headerSection: { alignItems: 'center', marginBottom: 40 },
        logo: { width: 120, height: 120, marginBottom: 24 },
        brandName: { fontSize: 34, fontWeight: '500', color: '#F3EEE4', marginBottom: 12, letterSpacing: 0.3, fontFamily: Platform.select({ ios: 'Georgia', default: 'serif' }) },
        brassRule: { width: 54, height: 2, backgroundColor: '#C7A85F', borderRadius: 2, marginBottom: 12 },
        subtitle: { fontSize: 16, color: 'rgba(243, 238, 228, 0.78)', fontWeight: '500' },
        card: {
          borderRadius: 8,
          backgroundColor: c.card,
          overflow: 'hidden',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 12 },
          shadowOpacity: 0.15,
          shadowRadius: 16,
          elevation: 8,
          marginHorizontal: 16,
          paddingHorizontal: 24,
          paddingTop: 32,
          paddingBottom: 24,
        },
        welcomeText: { fontSize: 18, fontWeight: '700', color: c.text, marginBottom: 24, textAlign: 'center' },
        form: { gap: 18 },
        fieldWrapper: {},
        fieldLabel: { fontSize: 13, fontWeight: '600', color: c.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
        fieldLabelRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
        },
        fieldLabelInline: { marginBottom: 0 },
        input: {
          borderWidth: 1.5,
          borderColor: c.border,
          borderRadius: 12,
          paddingHorizontal: 16,
          paddingVertical: 12,
          height: 52,
          backgroundColor: c.inputBg,
          color: c.text,
          fontSize: 16,
          fontWeight: '500',
        },
        inputFocused: {
          borderColor: '#C7A85F',
          borderWidth: 2,
        },
        error: { color: c.error, fontSize: 13, marginTop: 6, fontWeight: '500' },
        button: {
          backgroundColor: '#C7A85F',
          borderRadius: 12,
          height: 56,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 12,
          shadowColor: '#C7A85F',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.3,
          shadowRadius: 12,
          elevation: 6,
        },
        biometricButton: {
          backgroundColor: c.card,
          borderRadius: 12,
          height: 56,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1.5,
          borderColor: c.tint,
        },
        buttonDisabled: { opacity: 0.6 },
        buttonText: { color: '#1a1407', fontWeight: '700', fontSize: 16, letterSpacing: 0.5 },
        biometricButtonText: { color: c.tint, fontWeight: '700', fontSize: 16, letterSpacing: 0.5 },
        divider: { height: 1, backgroundColor: c.border, marginVertical: 24 },
        footerText: { fontSize: 14, color: c.muted, textAlign: 'center' },
        footerLink: { fontWeight: '700', color: c.link },
        forgotLink: { fontSize: 13, color: c.link, fontWeight: '600' },
        languageBlock: { marginTop: 20, width: '100%', maxWidth: 280 },
        languageLabel: {
          fontSize: 12,
          fontWeight: '600',
          color: 'rgba(243, 238, 228, 0.72)',
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          marginBottom: 8,
          textAlign: 'center',
        },
      }),
    [c]
  );

  return (
    <LinearGradient
      colors={['#15191F', '#0F1419']}
      start={{ x: 0, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.headerSection}>
          <Image
            source={require('@/assets/images/icon.png')}
            style={styles.logo}
          />
          <Text style={styles.brandName}>Cadenza</Text>
          <View style={styles.brassRule} />
          <Text style={styles.subtitle}>{t('auth.portalSubtitle')}</Text>
          <View style={styles.languageBlock}>
            <Text style={styles.languageLabel}>{t('auth.language')}</Text>
            <LanguageSelector variant="auth" />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.welcomeText}>{t('auth.welcomeBack')}</Text>

          <View style={styles.form}>
            {showBiometricSignIn && (
              <Pressable
                style={[styles.biometricButton, biometricLoading && styles.buttonDisabled]}
                onPress={() => void handleBiometricSignIn()}
                disabled={biometricLoading || loading}
              >
                {biometricLoading ? (
                  <ActivityIndicator color={c.tint} size="small" />
                ) : (
                  <Text style={styles.biometricButtonText}>
                    {t('auth.signInWithBiometric', { label: biometricLabel })}
                  </Text>
                )}
              </Pressable>
            )}

            <View style={styles.fieldWrapper}>
              <Text style={styles.fieldLabel}>{t('auth.emailAddress')}</Text>
              <TextInput
                style={styles.input}
                placeholder="technician@cadenzaops.com"
                placeholderTextColor={c.placeholder}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                editable={!loading && !biometricLoading}
                testID="login-email"
                accessibilityLabel={t('auth.emailAddress')}
              />
            </View>

            <View style={styles.fieldWrapper}>
              <View style={styles.fieldLabelRow}>
                <Text style={[styles.fieldLabel, styles.fieldLabelInline]}>{t('auth.password')}</Text>
                <Link href="/(auth)/forgot-password" asChild>
                  <Pressable hitSlop={8} testID="login-forgot-password">
                    <Text style={styles.forgotLink}>{t('auth.forgotPassword')}</Text>
                  </Pressable>
                </Link>
              </View>
              <TextInput
                style={styles.input}
                placeholder={t('auth.enterPassword')}
                placeholderTextColor={c.placeholder}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                editable={!loading && !biometricLoading}
                testID="login-password"
                accessibilityLabel={t('auth.password')}
              />
            </View>

            {error && <Text style={styles.error}>❌ {error}</Text>}

            <Pressable
              style={[styles.button, (loading || biometricLoading) && styles.buttonDisabled]}
              onPress={() => void handleSignIn()}
              disabled={loading || biometricLoading}
              accessibilityRole="button"
              accessibilityLabel={t('auth.signIn')}
              testID="login-submit"
            >
              {loading ? (
                <ActivityIndicator color="#1a1407" size="small" />
              ) : (
                <Text style={styles.buttonText}>{t('auth.signIn')}</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.divider} />

          <Text style={styles.footerText}>{t('auth.newTechnicianHint')}</Text>
        </View>

        <LegalFooter compact />
      </ScrollView>
    </LinearGradient>
  );
}
