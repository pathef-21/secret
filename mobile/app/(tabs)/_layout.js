import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text, Animated } from 'react-native';
import { Tabs, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import api from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { initNotifications, showLocalNotification } from '../../src/services/notifications';
import { COLORS, glow } from '../../src/theme/colors';

function TabIcon({ name, focusedName, focused, color, size }) {
  const scale = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(scale, { toValue: focused ? 1 : 0, speed: 14, bounciness: 14, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [focused, scale]);
  const lift = scale.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const grow = scale.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  return (
    <Animated.View style={{ alignItems: 'center', transform: [{ translateY: lift }, { scale: grow }] }}>
      <Ionicons
        name={focused ? focusedName : name}
        size={size}
        color={color}
        style={focused ? { textShadowColor: COLORS.primaryRose, textShadowRadius: 12 } : undefined}
      />
      <Animated.View style={{ opacity: scale, width: 5, height: 5, borderRadius: 3, marginTop: 3, backgroundColor: COLORS.neonCyan }} />
    </Animated.View>
  );
}

export default function TabLayout() {
  const { user, couple } = useAuth();
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);
  const lastNotifiedIdRef = useRef(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (user) {
      initNotifications();
    }
  }, [user]);

  useEffect(() => {
    if (!user || !couple) return;

    const checkUnread = async () => {
      try {
        let count = 0;
        let latest = null;
        try {
          const res = await api.get('/chat/unread-count/');
          count = res.data?.unread_count || 0;
          latest = res.data?.latest_unread || null;
        } catch {
          // Fallback if backend hasn't redeployed /chat/unread-count/ yet
          const res = await api.get('/chat/messages/');
          const list = Array.isArray(res.data) ? res.data : (res.data?.results || []);
          const myId = String(user?.id || '');
          const unreadMsgs = list.filter((m) => {
            if (String(m.sender?.id || '') === myId) return false;
            const statuses = m.statuses || [];
            if (statuses.length === 0) return false;
            const myStatus = statuses.find((s) => String(s.recipient?.id || '') === myId);
            return myStatus ? myStatus.status !== 'read' : statuses.some((s) => s.status !== 'read');
          });
          count = unreadMsgs.length;
          if (unreadMsgs[0]) {
            latest = {
              id: String(unreadMsgs[0].id),
              sender_name:
                unreadMsgs[0].sender?.profile?.nickname ||
                unreadMsgs[0].sender?.first_name ||
                'Mon Bae',
              content: unreadMsgs[0].content || 'Nouveau message',
            };
          }
        }

        const isOnChat = pathname?.includes('chat');
        const visibleCount = isOnChat ? 0 : count;
        setUnreadCount(visibleCount);

        if (Platform.OS === 'web' && typeof document !== 'undefined') {
          document.title = visibleCount > 0 ? `(${visibleCount}) Man Ak Bae ❤️` : 'Man Ak Bae ❤️';
        }

        if (latest && latest.id) {
          if (initializedRef.current && latest.id !== lastNotifiedIdRef.current && !isOnChat) {
            showLocalNotification(`💌 ${latest.sender_name}`, latest.content);
          }
          lastNotifiedIdRef.current = latest.id;
        }
        initializedRef.current = true;
      } catch {
        // Ignore silent polling errors
      }
    };

    checkUnread();
    const interval = setInterval(checkUnread, 3500);
    return () => clearInterval(interval);
  }, [user, couple, pathname]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: COLORS.glassBackground,
          borderTopColor: COLORS.glassBorder,
          borderTopWidth: 1,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          height: 72,
          paddingBottom: 12,
          paddingTop: 8,
          ...glow(COLORS.violet, 18, 0.35),
        },
        tabBarActiveTintColor: COLORS.primaryRose,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.3,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Accueil',
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name="heart-outline" focusedName="heart" focused={focused} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Chat',
          tabBarIcon: ({ color, size, focused }) => (
            <View style={{ position: 'relative' }}>
              <TabIcon name="chatbubbles-outline" focusedName="chatbubbles" focused={focused} color={color} size={size} />
              {unreadCount > 0 && (
                <View
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: -10,
                    minWidth: 19,
                    height: 19,
                    borderRadius: 10,
                    backgroundColor: '#FF3B6B',
                    justifyContent: 'center',
                    alignItems: 'center',
                    paddingHorizontal: 4,
                    borderWidth: 1.5,
                    borderColor: COLORS.surface,
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </Text>
                </View>
              )}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="games"
        options={{
          title: 'Jeux',
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name="sparkles-outline" focusedName="sparkles" focused={focused} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="memories"
        options={{
          title: 'Souvenirs',
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name="images-outline" focusedName="images" focused={focused} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: 'Agenda',
          tabBarIcon: ({ color, size, focused }) => (
            <TabIcon name="calendar-outline" focusedName="calendar" focused={focused} color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
