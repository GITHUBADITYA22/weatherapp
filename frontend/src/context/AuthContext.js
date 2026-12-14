import React, { createContext, useContext, useState, useEffect } from 'react';
import apiClient, { getApiErrorMessage } from '../api/client';
import { storage } from '../utils/storage';
import { useTheme } from './ThemeContext';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const { updateTheme } = useTheme();

  useEffect(() => {
    checkAuthStatus();
  }, []);

  const persistUser = async (userData) => {
    setUser(userData);
    try {
      if (userData) {
        await storage.setItem('userProfile', JSON.stringify(userData));
      } else {
        await storage.removeItem('userProfile');
      }
    } catch (e) {}
  };

  const checkAuthStatus = async () => {
    setIsLoading(true);
    setSessionError('');
    try {
      const token = await storage.getItem('accessToken');
      if (token) {
        const res = await apiClient.get('/profile/');
        if (res.data) {
          const userData = {
            username: res.data.username,
            email: res.data.email,
            profile: {
              units: res.data.units,
              theme: res.data.theme,
              default_city: res.data.default_city,
            },
          };
          await persistUser(userData);
          if (res.data.theme) {
            updateTheme(res.data.theme);
          }
        }
      }
    } catch (e) {
      console.log('Token check failed:', e?.message);
      const status = e?.response?.status;
      if (status === 401 || status === 403) {
        await storage.removeItem('accessToken');
        await storage.removeItem('refreshToken');
        await persistUser(null);
      } else {
        // Keep session alive on transient network/cold-start timeouts using cached profile if available
        const cachedRaw = await storage.getItem('userProfile');
        if (cachedRaw) {
          try {
            const cachedUser = JSON.parse(cachedRaw);
            setUser(cachedUser);
            if (cachedUser?.profile?.theme) {
              updateTheme(cachedUser.profile.theme);
            }
          } catch (parseErr) {
            setSessionError(getApiErrorMessage(e, 'Unable to connect to server.'));
          }
        } else {
          setSessionError(getApiErrorMessage(e, 'Unable to connect to server.'));
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (username, password) => {
    const res = await apiClient.post('/login/', { username, password });
    const { tokens, user: userData } = res.data;

    await storage.setItem('accessToken', tokens.access);
    await storage.setItem('refreshToken', tokens.refresh);
    setSessionError('');

    await persistUser(userData);
    if (userData?.profile?.theme) {
      updateTheme(userData.profile.theme);
    }
    return userData;
  };

  const register = async (username, email, password) => {
    const res = await apiClient.post('/register/', { username, email, password });
    const { tokens, user: userData } = res.data;

    await storage.setItem('accessToken', tokens.access);
    await storage.setItem('refreshToken', tokens.refresh);
    setSessionError('');

    await persistUser(userData);
    if (userData?.profile?.theme) {
      updateTheme(userData.profile.theme);
    }
    return userData;
  };

  const updatePreferences = async (newPrefs) => {
    try {
      const res = await apiClient.put('/profile/', newPrefs);
      const updatedUser = {
        ...user,
        profile: {
          ...user?.profile,
          units: res.data.units,
          theme: res.data.theme,
          default_city: res.data.default_city,
        },
      };
      await persistUser(updatedUser);
      if (newPrefs.theme) {
        updateTheme(newPrefs.theme);
      }
      return res.data;
    } catch (e) {
      throw e;
    }
  };

  const logout = async () => {
    await storage.removeItem('accessToken');
    await storage.removeItem('refreshToken');
    await storage.removeItem('locationMode');
    await storage.removeItem('hasPromptedLocation');
    setSessionError('');
    await persistUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        sessionError,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        updatePreferences,
        refreshProfile: checkAuthStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
