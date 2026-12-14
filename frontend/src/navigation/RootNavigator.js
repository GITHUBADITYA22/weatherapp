import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AuthNavigator } from './AuthNavigator';
import { MainStack } from './MainStack';
import { SunBadge } from '../components/common/SunBadge';
import { CustomButton } from '../components/common/CustomButton';

export const RootNavigator = () => {
  const { isAuthenticated, isLoading, sessionError, refreshProfile, logout } = useAuth();
  const { colors, isDark } = useTheme();

  if (isLoading) {
    return (
      <View style={[styles.splashContainer, { backgroundColor: colors.background }]}>
        <SunBadge size={80} />
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
        <Text style={[styles.statusText, { color: colors.textSecondary }]}>
          Connecting to Weather App...
        </Text>
      </View>
    );
  }

  if (!isAuthenticated && sessionError) {
    return (
      <View style={[styles.splashContainer, { backgroundColor: colors.background, paddingHorizontal: 28 }]}>
        <SunBadge size={72} />
        <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>Connection Issue</Text>
        <Text style={[styles.errorBody, { color: colors.textSecondary }]}>{sessionError}</Text>
        <CustomButton title="Retry" onPress={refreshProfile} style={{ marginTop: 20 }} />
        <CustomButton
          title="Back to Login"
          variant="outline"
          onPress={logout}
          style={{ marginTop: 12 }}
        />
      </View>
    );
  }

  const navigationTheme = {
    dark: isDark,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.textPrimary,
      border: colors.border,
      notification: colors.primary,
    },
    fonts: {
      regular: { fontFamily: 'System', fontWeight: '400' },
      medium: { fontFamily: 'System', fontWeight: '500' },
      bold: { fontFamily: 'System', fontWeight: '700' },
      heavy: { fontFamily: 'System', fontWeight: '900' },
    },
  };

  return (
    <NavigationContainer theme={navigationTheme}>
      {isAuthenticated ? <MainStack /> : <AuthNavigator />}
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusText: {
    marginTop: 14,
    fontSize: 14,
    fontWeight: '500',
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 20,
    marginBottom: 8,
  },
  errorBody: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
