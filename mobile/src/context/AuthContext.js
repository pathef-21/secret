import React, { createContext, useState, useEffect, useContext } from 'react';
import storage from '../services/storage';
import api, { setAuthExpiredHandler } from '../services/api';
import chatWS from '../services/websocket';
import { disableWebPush } from '../services/notifications';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [couple, setCouple] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const saveCachedSession = async (userData, coupleData) => {
    try {
      if (userData) {
        await storage.setItem('cached_user', JSON.stringify(userData));
      }
      if (coupleData !== undefined) {
        if (coupleData) {
          await storage.setItem('cached_couple', JSON.stringify(coupleData));
        } else {
          await storage.deleteItem('cached_couple');
        }
      }
    } catch {}
  };

  const loadStoredSession = async () => {
    let hydratedFromCache = false;
    try {
      const accessToken = await storage.getItem('access_token');
      const refreshToken = await storage.getItem('refresh_token');

      if (!accessToken && !refreshToken) {
        setIsLoading(false);
        return;
      }

      // Instant startup: hydrate user & couple from local cache so the user NEVER stares at a 50s spinner
      try {
        const cachedUserRaw = await storage.getItem('cached_user');
        const cachedCoupleRaw = await storage.getItem('cached_couple');
        if (cachedUserRaw) {
          const parsedUser = JSON.parse(cachedUserRaw);
          if (parsedUser && parsedUser.id) {
            setUser(parsedUser);
            if (cachedCoupleRaw) {
              setCouple(JSON.parse(cachedCoupleRaw));
            }
            hydratedFromCache = true;
            setIsLoading(false);
            chatWS.connect();
          }
        }
      } catch {}

      // Silently refresh fresh user & couple from backend (single request, no duplicate race)
      const userRes = await api.get('/auth/me/');
      setUser(userRes.data);

      let latestCouple = null;
      try {
        const coupleRes = await api.get('/couples/me/');
        latestCouple = coupleRes.data;
        setCouple(latestCouple);
        chatWS.connect();
      } catch (coupleErr) {
        if (coupleErr?.response?.status === 404) {
          setCouple(null);
          latestCouple = null;
        }
      }
      await saveCachedSession(userRes.data, latestCouple);
    } catch (e) {
      const status = e?.response?.status;
      if (status === 401 || status === 403) {
        // Truly expired/revoked session -> return to login
        setUser(null);
        setCouple(null);
      } else {
        console.warn('Background session refresh failed (keeping cached session):', e?.message || e);
      }
    } finally {
      if (!hydratedFromCache) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    // Session definitively invalid (tokens purged) -> back to the login screen
    setAuthExpiredHandler(() => {
      setUser(null);
      setCouple(null);
      chatWS.disconnect();
    });
    loadStoredSession();
    return () => {
      chatWS.disconnect();
    };
  }, []);

  const login = async (email, password) => {
    const res = await api.post('/auth/login/', { email, password });
    const { access, refresh, user: userData } = res.data;

    await storage.setItem('access_token', access);
    await storage.setItem('refresh_token', refresh);
    setUser(userData);

    let coupleData = null;
    try {
      const coupleRes = await api.get('/couples/me/');
      coupleData = coupleRes.data;
      setCouple(coupleData);
      chatWS.connect();
    } catch {
      setCouple(null);
    }
    await saveCachedSession(userData, coupleData);
    return userData;
  };

  const register = async (userData) => {
    const res = await api.post('/auth/register/', userData);
    const { access, refresh, user: createdUser } = res.data;

    await storage.setItem('access_token', access);
    await storage.setItem('refresh_token', refresh);
    setUser(createdUser);
    setCouple(null);
    await saveCachedSession(createdUser, null);
    return createdUser;
  };

  const refreshCouple = async () => {
    try {
      const coupleRes = await api.get('/couples/me/');
      setCouple(coupleRes.data);
      await saveCachedSession(null, coupleRes.data);
      chatWS.connect();
      return coupleRes.data;
    } catch {
      return null;
    }
  };

  const refreshUser = async () => {
    try {
      const userRes = await api.get('/auth/me/');
      setUser(userRes.data);
      await saveCachedSession(userRes.data, undefined);
      return userRes.data;
    } catch (e) {
      console.warn('Error refreshing user:', e);
    }
  };

  const logout = async () => {
    try {
      await disableWebPush();
      const refresh = await storage.getItem('refresh_token');
      if (refresh) {
        await api.post('/auth/logout/', { refresh });
      }
    } catch (e) {
      console.warn('Logout API call error:', e);
    } finally {
      await storage.deleteItem('access_token');
      await storage.deleteItem('refresh_token');
      await storage.deleteItem('cached_user');
      await storage.deleteItem('cached_couple');
      await storage.deleteItem('cached_dashboard');
      await storage.deleteItem('cached_instants');
      await storage.deleteItem('cached_chat_messages');
      chatWS.disconnect();
      setUser(null);
      setCouple(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        couple,
        isLoading,
        login,
        register,
        logout,
        refreshCouple,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

