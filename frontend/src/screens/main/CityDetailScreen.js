import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import apiClient, { getApiErrorMessage } from '../../api/client';
import { CustomButton } from '../../components/common/CustomButton';
import { TodaysTipCard } from '../../components/weather/TodaysTipCard';
import { FiveDayForecast } from '../../components/weather/FiveDayForecast';
import { MetricsGrid } from '../../components/weather/MetricsGrid';

export const CityDetailScreen = ({ route, navigation }) => {
  const { city = 'Mumbai', lat, lon, isDefault = false, isCurrentLocation = false } = route.params || {};
  const { colors } = useTheme();
  const { user } = useAuth();

  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const units = user?.profile?.units || 'metric';
  const tempUnit = units === 'imperial' ? '°F' : '°C';

  const fetchCityForecast = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let endpoint = `/forecast/?city=${encodeURIComponent(city)}`;
      if (lat != null && lon != null) {
        endpoint = `/forecast/?lat=${lat}&lon=${lon}&city=${encodeURIComponent(city)}`;
      }
      const res = await apiClient.get(endpoint);
      setForecastData(res.data);
    } catch (e) {
      console.log('Error fetching forecast:', e?.message);
      setError(getApiErrorMessage(e, 'Unable to load city forecast.'));
    } finally {
      setLoading(false);
    }
  }, [city, lat, lon, units]);

  useEffect(() => {
    fetchCityForecast();
  }, [fetchCityForecast]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Navigation Bar */}
        <View style={styles.navBar}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : error && !forecastData ? (
          <View style={[styles.errorCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
            <Ionicons name="cloud-offline-outline" size={36} color={colors.textSecondary} style={{ marginBottom: 10 }} />
            <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>Failed to load forecast</Text>
            <Text style={[styles.errorBody, { color: colors.textSecondary }]}>{error}</Text>
            <CustomButton title="Retry" onPress={fetchCityForecast} style={{ marginTop: 16 }} />
          </View>
        ) : (
          <>
            {/* Top City Header */}
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Text style={[styles.headerLabel, { color: colors.textSecondary }]}>
                  {isCurrentLocation ? 'Current area' : isDefault ? 'Default city' : 'Favorite city'}
                </Text>
                <Text style={[styles.cityName, { color: colors.textPrimary }]}>
                  {forecastData?.city || city}
                </Text>
              </View>
              <Text style={[styles.headerTemp, { color: colors.textPrimary }]}>
                {forecastData?.temperature ?? '--'}{tempUnit}
              </Text>
            </View>

            {/* Condition & Status */}
            <View style={styles.statusSection}>
              <Text style={[styles.conditionText, { color: colors.textPrimary }]}>
                {forecastData?.condition ?? 'Unavailable'}
              </Text>
              <Text style={[styles.subText, { color: colors.textSecondary }]}>
                Feels like {forecastData?.feels_like ?? '--'}° · Updated just now
              </Text>
            </View>

            {/* Today's Tip */}
            <TodaysTipCard
              tip={forecastData?.tip}
            />

            {/* 5-Day Forecast Table */}
            <FiveDayForecast daily={forecastData?.daily} />

            {/* 2x2 Metrics Grid (Humidity, Wind, Sunrise, Sunset) */}
            <MetricsGrid metrics={forecastData?.metrics} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 30,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  backBtn: {
    padding: 6,
    marginLeft: -6,
  },
  loaderContainer: {
    paddingVertical: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: 4,
  },
  headerLeft: {
    flex: 1,
  },
  headerLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  cityName: {
    fontSize: 28,
    fontWeight: '800',
  },
  headerTemp: {
    fontSize: 36,
    fontWeight: '800',
  },
  statusSection: {
    marginTop: 10,
    marginBottom: 6,
  },
  conditionText: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 4,
  },
  subText: {
    fontSize: 13,
    fontWeight: '400',
  },
  errorCard: {
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    marginVertical: 20,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  errorBody: {
    fontSize: 14,
    textAlign: 'center',
  },
});
