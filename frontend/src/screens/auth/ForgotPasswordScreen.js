import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import apiClient, { getApiErrorMessage } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { SunBadge } from '../../components/common/SunBadge';
import { CustomInput } from '../../components/common/CustomInput';
import { CustomButton } from '../../components/common/CustomButton';

export const ForgotPasswordScreen = ({ navigation }) => {
  const { colors } = useTheme();

  const [step, setStep] = useState(1); // 1: request code, 2: confirm reset
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading) {
      setSlowNotice(false);
      return;
    }
    const timer = setTimeout(() => setSlowNotice(true), 4000);
    return () => clearTimeout(timer);
  }, [loading]);

  const handleRequestCode = async () => {
    if (!identifier.trim()) {
      setError('Please enter your username or email.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post('/password-reset/request/', {
        identifier: identifier.trim(),
      });
      setInfoMessage(res.data?.message || 'Reset code generated.');
      setDemoCode(res.data?.demo_code || '');
      setStep(2);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not generate reset code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!code.trim()) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiClient.post('/password-reset/confirm/', {
        identifier: identifier.trim(),
        code: code.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      Alert.alert(
        'Password Updated',
        res.data?.message || 'Password reset successfully. Please log in with your new password.',
        [{ text: 'OK', onPress: () => navigation.navigate('Login') }]
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reset password. Please check your code.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <SunBadge size={72} />
            <Text style={[styles.title, { color: colors.textPrimary }]}>Reset password</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {step === 1
                ? 'Enter your username or email to get a reset code'
                : 'Enter the 6-digit code and choose a new password'}
            </Text>
          </View>

          <View style={styles.form}>
            {step === 1 ? (
              <>
                <CustomInput
                  label="Username or Email"
                  value={identifier}
                  onChangeText={(text) => {
                    setIdentifier(text);
                    setError('');
                  }}
                  placeholder="e.g. rahul_sharma or rahul@example.com"
                  autoCapitalize="none"
                />

                {error ? <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text> : null}
                {slowNotice && !error ? (
                  <Text style={[styles.slowText, { color: colors.textSecondary }]}>
                    Waking up weather server, please wait a moment...
                  </Text>
                ) : null}

                <CustomButton
                  title="Send reset code"
                  onPress={handleRequestCode}
                  loading={loading}
                  style={styles.primaryBtn}
                />
              </>
            ) : (
              <>
                {infoMessage ? (
                  <View style={[styles.infoBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Text style={[styles.infoText, { color: colors.textSecondary }]}>{infoMessage}</Text>
                    {demoCode ? (
                      <Text style={[styles.demoCodeText, { color: colors.primary }]}>
                        Verification code: {demoCode}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <CustomInput
                  label="6-digit Reset Code"
                  value={code}
                  onChangeText={(text) => {
                    setCode(text);
                    setError('');
                  }}
                  placeholder="e.g. 123456"
                  keyboardType="number-pad"
                />

                <CustomInput
                  label="New Password"
                  value={newPassword}
                  onChangeText={(text) => {
                    setNewPassword(text);
                    setError('');
                  }}
                  placeholder="••••••••••••"
                  secureTextEntry
                  helperText="At least 6 characters"
                />

                <CustomInput
                  label="Confirm Password"
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    setError('');
                  }}
                  placeholder="••••••••••••"
                  secureTextEntry
                />

                {error ? <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text> : null}
                {slowNotice && !error ? (
                  <Text style={[styles.slowText, { color: colors.textSecondary }]}>
                    Waking up weather server, please wait a moment...
                  </Text>
                ) : null}

                <CustomButton
                  title="Reset password"
                  onPress={handleResetPassword}
                  loading={loading}
                  style={styles.primaryBtn}
                />

                <View style={styles.secondaryLinksRow}>
                  <TouchableOpacity onPress={handleRequestCode} disabled={loading}>
                    <Text style={[styles.footerLink, { color: colors.primary }]}>Resend code</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setStep(1);
                      setCode('');
                      setDemoCode('');
                      setError('');
                    }}
                  >
                    <Text style={[styles.footerText, { color: colors.textSecondary }]}>Change account</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <View style={styles.footerRow}>
              <Text style={[styles.footerText, { color: colors.textSecondary }]}>Remember your password? </Text>
              <TouchableOpacity onPress={() => navigation.navigate('Login')}>
                <Text style={[styles.footerLink, { color: colors.primary }]}>Log in</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 32,
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 18,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 20,
  },
  form: {
    width: '100%',
  },
  infoBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 16,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 18,
  },
  demoCodeText: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 6,
  },
  primaryBtn: {
    marginTop: 8,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    marginBottom: 10,
    textAlign: 'center',
  },
  slowText: {
    fontSize: 12,
    marginBottom: 8,
    textAlign: 'center',
  },
  secondaryLinksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  footerText: {
    fontSize: 14,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
  },
});
