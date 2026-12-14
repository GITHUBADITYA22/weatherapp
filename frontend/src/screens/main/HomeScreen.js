import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import apiClient, { getApiErrorMessage } from '../../api/client';
import { storage } from '../../utils/storage';
import { CustomButton } from '../../components/common/CustomButton';
import { HeroWeatherCard } from '../../components/weather/HeroWeatherCard';
import { HourlyForecastStrip } from '../../components/weather/HourlyForecastStrip';
import { TodaysTipCard } from '../../components/weather/TodaysTipCard';
import { FavoriteCityCard } from '../../components/weather/FavoriteCityCard';

const getPositionWithTimeout = async (timeoutMs = 12000) => {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Location request timed out')), timeoutMs)
  );
  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      timeoutPromise,
    ]);
  } catch (err) {
    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown) return lastKnown;
    throw err;
  }
};

export const HomeScreen = ({ navigation }) => {
  const { user, updatePreferences } = useAuth();
  const { colors, themeMode, updateTheme, isDark } = useTheme();

  const [weatherData, setWeatherData] = useState(null);
  const [favoriteCities, setFavoriteCities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [locationMode, setLocationMode] = useState('default'); // 'current' | 'default'
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');

  const locationModeRef = useRef('default');
  const coordsRef = useRef(null);
  const initializedRef = useRef(false);

  const setActiveMode = useCallback((mode) => {
    locationModeRef.current = mode;
    setLocationMode(mode);
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const fetchWeatherAndFavorites = useCallback(async (modeOverride = null, coordsOverride = null) => {
    setError('');
    const activeMode = modeOverride ?? locationModeRef.current;
    const coords = coordsOverride ?? coordsRef.current;

    let weatherEndpoint = '/weather/';
    if (activeMode === 'current' && coords?.lat != null && coords?.lon != null) {
      weatherEndpoint = `/weather/?lat=${coords.lat}&lon=${coords.lon}`;
      if (coords.city) {
        weatherEndpoint += `&city=${encodeURIComponent(coords.city)}`;
      }
    }

    try {
      const [weatherRes, favRes] = await Promise.all([
        apiClient.get(weatherEndpoint),
        apiClient.get('/weather/favorites/'),
      ]);
      setWeatherData(weatherRes.data);
      setFavoriteCities(favRes.data || []);
    } catch (e) {
      console.log('Error loading home data:', e?.message);
      setError(getApiErrorMessage(e, 'Unable to load weather data.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const resolveDeviceLocation = useCallback(async (requestIfMissing = false) => {
    setLocationLoading(true);
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted' && requestIfMissing) {
        perm = await Location.requestForegroundPermissionsAsync();
      }
      if (perm.status !== 'granted') {
        return { granted: false, canAskAgain: perm.canAskAgain, reason: 'denied' };
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        return { granted: true, reason: 'services_off' };
      }

      const pos = await getPositionWithTimeout(12000);
      const { latitude, longitude } = pos.coords;

      let areaName = '';
      try {
        const places = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (places && places.length > 0) {
          const p = places[0];
          areaName = p.city || p.district || p.subregion || p.name || p.region || '';
        }
      } catch (geoErr) {
        console.log('Reverse geocode fallback to backend:', geoErr?.message);
      }

      const resolved = { lat: latitude, lon: longitude, city: areaName };
      coordsRef.current = resolved;
      setLocationNotice('');
      return { granted: true, coords: resolved };
    } catch (err) {
      console.log('Location error:', err?.message);
      return { granted: true, reason: 'unavailable' };
    } finally {
      setLocationLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const initHome = async () => {
      try {
        const [hasPrompted, savedMode] = await Promise.all([
          storage.getItem('hasPromptedLocation'),
          storage.getItem('locationMode'),
        ]);

        if (!hasPrompted) {
          await storage.setItem('hasPromptedLocation', '1');
          const locResult = await resolveDeviceLocation(true);
          if (!active) return;

          if (locResult.coords) {
            setActiveMode('current');
            await storage.setItem('locationMode', 'current');
            await fetchWeatherAndFavorites('current', locResult.coords);
          } else {
            setActiveMode('default');
            await storage.setItem('locationMode', 'default');
            if (locResult.reason === 'denied') {
              setLocationNotice('Location permission denied. Showing your default city instead.');
              Alert.alert(
                'Location Access Denied',
                'Allow location access anytime from "Current Area", or search manually for your city.',
                [
                  { text: 'Search City', onPress: () => navigation.navigate('Search') },
                  { text: 'Use Default City', style: 'cancel' },
                ]
              );
            } else if (locResult.reason === 'services_off') {
              setLocationNotice('Device location (GPS) is turned off. Showing your default city.');
            }
            await fetchWeatherAndFavorites('default', null);
          }
        } else if (savedMode === 'current') {
          const locResult = await resolveDeviceLocation(false);
          if (!active) return;

          if (locResult.coords) {
            setActiveMode('current');
            await fetchWeatherAndFavorites('current', locResult.coords);
          } else {
            setActiveMode('default');
            await storage.setItem('locationMode', 'default');
            await fetchWeatherAndFavorites('default', null);
          }
        } else {
          setActiveMode('default');
          await fetchWeatherAndFavorites('default', null);
        }
      } finally {
        if (active) {
          initializedRef.current = true;
        }
      }
    };

    initHome();

    const unsubscribe = navigation.addListener('focus', () => {
      if (initializedRef.current) {
        fetchWeatherAndFavorites();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [fetchWeatherAndFavorites, navigation, resolveDeviceLocation, setActiveMode]);

  const handleSelectCurrentArea = async () => {
    const locResult = await resolveDeviceLocation(true);
    if (locResult.coords) {
      setActiveMode('current');
      await storage.setItem('locationMode', 'current');
      setLoading(true);
      await fetchWeatherAndFavorites('current', locResult.coords);
      return;
    }

    if (locResult.reason === 'denied') {
      setLocationNotice('Location permission denied. Showing your default city instead.');
      const buttons = locResult.canAskAgain
        ? [
            { text: 'Search City', onPress: () => navigation.navigate('Search') },
            { text: 'OK', style: 'cancel' },
          ]
        : [
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
            { text: 'Search City', onPress: () => navigation.navigate('Search') },
            { text: 'Cancel', style: 'cancel' },
          ];
      Alert.alert(
        'Location Permission Required',
        'Enable location access to fetch weather for your current area, or search manually.',
        buttons
      );
    } else if (locResult.reason === 'services_off') {
      Alert.alert(
        'GPS Turned Off',
        'Please enable device Location/GPS to fetch weather for your current area.'
      );
    } else {
      Alert.alert(
        'Location Unavailable',
        'Could not get your GPS coordinates right now. Please try again or search manually.'
      );
    }
  };

  const handleSelectDefaultCity = async () => {
    setLocationNotice('');
    if (locationMode === 'default' && weatherData) return;
    setActiveMode('default');
    await storage.setItem('locationMode', 'default');
    setLoading(true);
    await fetchWeatherAndFavorites('default', null);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (locationModeRef.current === 'current') {
      const locResult = await resolveDeviceLocation(false);
      if (locResult.coords) {
        await fetchWeatherAndFavorites('current', locResult.coords);
        return;
      }
    }
    await fetchWeatherAndFavorites();
  };

  const handleToggleTheme = () => {
    const nextMode = themeMode === 'light' ? 'dark' : 'light';
    updateTheme(nextMode);
    updatePreferences({ theme: nextMode }).catch(() => {});
  };

  const defaultCityName = user?.profile?.default_city || 'Delhi';
  const displayCity = weatherData?.city || (locationMode === 'current' ? 'Current Location' : defaultCityName);
  const units = user?.profile?.units || 'metric';
  const tempUnit = units === 'imperial' ? '°F' : '°C';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Top Header */}
        <View style={styles.topHeader}>
          <View>
            <Text style={[styles.greeting, { color: colors.textSecondary }]}>{getGreeting()}</Text>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Your weather</Text>
          </View>
          <TouchableOpacity
            style={[styles.themeBtn, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}
            onPress={handleToggleTheme}
            activeOpacity={0.8}
          >
            <Ionicons name={isDark ? 'moon' : 'sunny'} size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Location Mode Switcher (Current Area GPS vs Default City) */}
        <View style={styles.locationRow}>
          <TouchableOpacity
            style={[
              styles.locationPill,
              {
                backgroundColor: locationMode === 'current' ? colors.primary : colors.surface,
                borderColor: locationMode === 'current' ? colors.primary : colors.borderLight,
              },
            ]}
            onPress={handleSelectCurrentArea}
            disabled={locationLoading}
            activeOpacity={0.8}
          >
            {locationLoading ? (
              <ActivityIndicator
                size="small"
                color={locationMode === 'current' ? '#ffffff' : colors.primary}
                style={{ marginRight: 6 }}
              />
            ) : (
              <Ionicons
                name="locate"
                size={15}
                color={locationMode === 'current' ? '#ffffff' : colors.primary}
                style={{ marginRight: 6 }}
              />
            )}
            <Text
              style={[
                styles.locationPillText,
                { color: locationMode === 'current' ? '#ffffff' : colors.textPrimary },
              ]}
            >
              {locationLoading ? 'Locating...' : 'Current Area'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.locationPill,
              {
                backgroundColor: locationMode === 'default' ? colors.primary : colors.surface,
                borderColor: locationMode === 'default' ? colors.primary : colors.borderLight,
              },
            ]}
            onPress={handleSelectDefaultCity}
            activeOpacity={0.8}
          >
            <Ionicons
              name="home-outline"
              size={15}
              color={locationMode === 'default' ? '#ffffff' : colors.textSecondary}
              style={{ marginRight: 6 }}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.locationPillText,
                { color: locationMode === 'default' ? '#ffffff' : colors.textPrimary },
              ]}
            >
              {defaultCityName}
            </Text>
          </TouchableOpacity>
        </View>

        {locationNotice ? (
          <View style={[styles.noticeBanner, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
            <Text style={[styles.noticeText, { color: colors.textSecondary }]}>{locationNotice}</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Search')}>
              <Text style={[styles.noticeAction, { color: colors.primary }]}>Search city</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingHint, { color: colors.textSecondary }]}>
              Loading weather forecast...
            </Text>
          </View>
        ) : error && !weatherData ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
            <Ionicons name="cloud-offline-outline" size={36} color={colors.textSecondary} style={{ marginBottom: 10 }} />
            <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>Could not load weather</Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{error}</Text>
            <CustomButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                fetchWeatherAndFavorites();
              }}
              style={{ marginTop: 16 }}
            />
          </View>
        ) : (
          <>
            {error ? (
              <TouchableOpacity
                style={[styles.warningBanner, { backgroundColor: colors.surface, borderColor: colors.danger }]}
                onPress={() => fetchWeatherAndFavorites()}
                activeOpacity={0.8}
              >
                <Text style={[styles.warningText, { color: colors.danger }]}>
                  {error} Tap to retry.
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Primary Hero Weather Card */}
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() =>
                navigation.navigate('CityDetail', {
                  city: displayCity,
                  lat: weatherData?.lat,
                  lon: weatherData?.lon,
                  isDefault: locationMode !== 'current',
                  isCurrentLocation: locationMode === 'current',
                })
              }
            >
              <HeroWeatherCard
                city={displayCity}
                subtitle={locationMode === 'current' ? 'current location' : 'default city'}
                isCurrentLocation={locationMode === 'current'}
                temperature={weatherData?.temperature ?? '--'}
                temperatureUnit={tempUnit}
                condition={weatherData?.condition ?? 'Unavailable'}
                humidity={weatherData?.humidity ?? '--'}
                wind={weatherData?.wind ?? '--'}
              />
            </TouchableOpacity>

            {/* Hourly Forecast Horizontal Strip */}
            <HourlyForecastStrip hourly={weatherData?.hourly} />

            {/* Today's Tip Card */}
            <TodaysTipCard tip={weatherData?.tip} />

            {/* Favorite Cities Section */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Favorite cities</Text>
            </View>

            {favoriteCities.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  No favorite cities yet. Add cities from Search or Settings!
                </Text>
              </View>
            ) : (
              favoriteCities.map((city) => (
                <FavoriteCityCard
                  key={city.id}
                  name={city.name}
                  condition={city.condition}
                  temperature={city.temperature}
                  temperatureUnit="°"
                  onPress={() => navigation.navigate('CityDetail', { city: city.name, lat: city.lat, lon: city.lon })}
                />
              ))
            )}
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
    paddingTop: 16,
    paddingBottom: 30,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  greeting: {
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  themeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: '55%',
  },
  locationPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  noticeBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
  },
  noticeText: {
    fontSize: 12,
    flex: 1,
    marginRight: 10,
  },
  noticeAction: {
    fontSize: 12,
    fontWeight: '700',
  },
  loaderContainer: {
    paddingVertical: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeaderRow: {
    marginTop: 18,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    marginVertical: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
  loadingHint: {
    marginTop: 12,
    fontSize: 13,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  warningBanner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
  },
  warningText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
