import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { Audio, Video, ResizeMode } from 'expo-av';
import api, { appendImageToFormData, resolveMediaUrl } from '../../src/services/api';
import storage from '../../src/services/storage';
import { FloatingHeartsBurst, PulseView } from '../../src/components/RomanticAnimations';
import chatWS from '../../src/services/websocket';
import { useAuth } from '../../src/context/AuthContext';
import { COLORS } from '../../src/theme/colors';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    // Relais TURN gratuits (indispensables en 4G/5G ou derrière NAT symétrique pour entendre la voix)
    {
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turn:openrelay.metered.ca:443?transport=tcp',
        'turns:openrelay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    ...(process.env.EXPO_PUBLIC_TURN_URL
      ? [
          {
            urls: process.env.EXPO_PUBLIC_TURN_URL,
            username: process.env.EXPO_PUBLIC_TURN_USERNAME || '',
            credential: process.env.EXPO_PUBLIC_TURN_CREDENTIAL || '',
          },
        ]
      : []),
  ],
  iceCandidatePoolSize: 6,
};

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function ChatScreen() {
  const { user, couple, refreshCouple } = useAuth();
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingMsg, setDeletingMsg] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState(0);

  // Voice message recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const mediaRecorderRef = useRef(null);
  const mediaChunksRef = useRef([]);
  const nativeRecordingRef = useRef(null);
  const recordTimerRef = useRef(null);
  const recordStartRef = useRef(0);
  const nativeSoundRef = useRef(null);

  // WebRTC Voice Call state
  const [callStatus, setCallStatus] = useState('idle'); // 'idle' | 'calling' | 'incoming' | 'connected'
  const [callerName, setCallerName] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [audioPlayBlocked, setAudioPlayBlocked] = useState(false);
  const [callMediaState, setCallMediaState] = useState('');
  const peerConnRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pendingOfferRef = useRef(null);
  const pendingIceRef = useRef([]);
  const callTimerRef = useRef(null);
  const ringIntervalRef = useRef(null);
  const ringTimeoutRef = useRef(null);
  const audioCtxRef = useRef(null);
  const isOutgoingCallRef = useRef(false);
  const callConnectedRef = useRef(false);
  const callSecondsRef = useRef(0);
  const partnerRef = useRef(null);

  const stopRingtone = useCallback(() => {
    clearInterval(ringIntervalRef.current);
    ringIntervalRef.current = null;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(0);
      } catch {}
    }
  }, []);

  const playToneBurst = useCallback((mode) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;

      const beep = (freq, start, duration, gainVal = 0.18) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      };

      if (mode === 'incoming') {
        // Warm double ringtone + phone vibration
        beep(659.25, now, 0.22, 0.22);
        beep(880.0, now + 0.24, 0.28, 0.22);
        beep(659.25, now + 0.65, 0.22, 0.22);
        beep(880.0, now + 0.89, 0.28, 0.22);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([250, 120, 250]);
        }
      } else {
        // Outgoing ringback tone ("tuuut...")
        beep(440, now, 0.7, 0.12);
      }
    } catch {}
  }, []);

  // Play ringtone automatically while calling or receiving an incoming call
  useEffect(() => {
    stopRingtone();
    if (callStatus === 'incoming' || callStatus === 'calling') {
      playToneBurst(callStatus);
      ringIntervalRef.current = setInterval(
        () => playToneBurst(callStatus),
        callStatus === 'incoming' ? 2200 : 2800
      );
    }
    return () => stopRingtone();
  }, [callStatus, playToneBurst, stopRingtone]);

  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const partner = couple?.memberships?.find((m) => String(m.user.id) !== String(user?.id))?.user;

  // Photo de fond du chat, commune au couple
  const [wallpaperMenu, setWallpaperMenu] = useState(false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const wallpaperUri = resolveMediaUrl(couple?.chat_wallpaper);

  // Récupère le changement fait par le/la partenaire quand on revient sur le chat
  useFocusEffect(
    useCallback(() => {
      refreshCouple();
    }, [])
  );

  const chooseWallpaper = async () => {
    setWallpaperMenu(false);
    setChatError('');
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Veuillez autoriser l’accès aux photos.');
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: Platform.OS !== 'web',
      aspect: [9, 16],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return;
    setWallpaperBusy(true);
    try {
      const formData = new FormData();
      await appendImageToFormData(formData, 'image', result.assets[0], 'fond.jpg');
      await api.post('/couples/wallpaper/', formData);
      await refreshCouple();
    } catch (e) {
      setChatError(e?.response?.data?.detail || 'Impossible de changer la photo de fond.');
    } finally {
      setWallpaperBusy(false);
    }
  };

  const removeWallpaper = async () => {
    setWallpaperMenu(false);
    try {
      await api.delete('/couples/wallpaper/');
      await refreshCouple();
    } catch {
      setChatError('Impossible de retirer la photo de fond.');
    }
  };
  partnerRef.current = partner;

  // 1. Mark read + fetch message history
  const markAsRead = useCallback(async () => {
    try {
      await api.post('/chat/messages/read/');
    } catch {
      // Ignore silent read receipt errors
    }
  }, []);

  const initialHistoryLoadedRef = useRef(false);

  // Hydrate recent chat messages instantly from local cache
  useEffect(() => {
    (async () => {
      try {
        const cached = await storage.getItem('cached_chat_messages');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages((prev) => (prev.length > 0 ? prev : parsed));
            setLoading(false);
          }
        }
      } catch {}
    })();
  }, []);

  const fetchMessages = useCallback(async () => {
    try {
      const res = await api.get('/chat/messages/');
      const page1 = Array.isArray(res.data) ? res.data : (res.data?.results || []);

      // On first load, if backend is paginated (20/page), fetch all remaining pages so NO older message ever disappears!
      let fullInitialList = null;
      if (!initialHistoryLoadedRef.current && !Array.isArray(res.data) && res.data?.next) {
        const collected = [...page1];
        let nextUrl = res.data.next;
        let pageGuard = 0;
        while (nextUrl && pageGuard < 40) {
          pageGuard += 1;
          try {
            // Extract relative path+query after /api so axios baseURL + auth header work cleanly
            const idx = nextUrl.indexOf('/chat/messages/');
            const relUrl = idx >= 0 ? nextUrl.slice(idx) : nextUrl;
            const nextRes = await api.get(relUrl);
            const nextItems = Array.isArray(nextRes.data) ? nextRes.data : (nextRes.data?.results || []);
            collected.push(...nextItems);
            nextUrl = !Array.isArray(nextRes.data) ? nextRes.data?.next : null;
          } catch {
            break;
          }
        }
        fullInitialList = collected;
      }
      initialHistoryLoadedRef.current = true;

      setMessages((prev) => {
        // Build merged list: fresh page1 (or fullInitialList) + any older messages already loaded
        let merged;
        if (fullInitialList) {
          const seen = new Set();
          merged = fullInitialList.filter((m) => {
            const k = String(m.id);
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        } else if (Array.isArray(res.data)) {
          // Unpaginated full list from backend
          merged = page1;
        } else {
          // Paginated poll: update latest page items (including read statuses & deletions in top window)
          // while preserving ALL older messages below page 1!
          const page1Ids = new Set(page1.map((m) => String(m.id)));
          const oldestInPage1Ms =
            page1.length > 0
              ? new Date(page1[page1.length - 1].created_at).getTime()
              : Infinity;
          const olderPreserved = prev.filter((m) => {
            if (page1Ids.has(String(m.id))) return false;
            const t = new Date(m.created_at).getTime();
            return !Number.isNaN(t) && t < oldestInPage1Ms;
          });
          merged = [...page1, ...olderPreserved];
        }

        const readSig = (arr) =>
          arr
            .slice(0, 30)
            .map((m) => `${m.id}:${(m.statuses || []).some((s) => s.status === 'read') ? 1 : 0}`)
            .join(',');
        if (
          prev.length === merged.length &&
          (merged.length === 0 || String(prev[0]?.id) === String(merged[0]?.id)) &&
          readSig(prev) === readSig(merged)
        ) {
          return prev;
        }
        try {
          storage.setItem('cached_chat_messages', JSON.stringify(merged.slice(0, 40))).catch(() => {});
        } catch {}
        return merged;
      });
      markAsRead();
    } catch (e) {
      const errDetail = e?.response?.data?.detail;
      if (errDetail) setChatError(errDetail);
      console.warn('Error fetching messages:', e);
    } finally {
      setLoading(false);
    }
  }, [markAsRead]);

  // Log a WhatsApp-style call event (missed call or completed call) in the chat
  const logCallEventInChat = useCallback(async (text) => {
    try {
      const res = await api.post('/chat/send/', {
        message_type: 'text',
        content: text,
      });
      setMessages((prev) => {
        if (prev.some((m) => String(m.id) === String(res.data.id))) return prev;
        return [res.data, ...prev];
      });
    } catch {
      // Ignore silent log errors
    }
  }, []);

  // Cleanup WebRTC call resources
  const cleanupCall = useCallback(() => {
    stopRingtone();
    clearTimeout(ringTimeoutRef.current);
    ringTimeoutRef.current = null;
    clearInterval(callTimerRef.current);
    callTimerRef.current = null;
    if (peerConnRef.current) {
      try {
        peerConnRef.current.close();
      } catch {}
      peerConnRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      try {
        remoteAudioRef.current.srcObject = null;
        if (remoteAudioRef.current.parentNode) {
          remoteAudioRef.current.parentNode.removeChild(remoteAudioRef.current);
        }
      } catch {}
      remoteAudioRef.current = null;
    }
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    isOutgoingCallRef.current = false;
    callConnectedRef.current = false;
    callSecondsRef.current = 0;
    setCallStatus('idle');
    setCallSeconds(0);
    setIsMuted(false);
    setIsSpeakerOn(true);
    setAudioPlayBlocked(false);
    setCallMediaState('');
  }, [stopRingtone]);

  // Pre-create and unlock the <audio> element INSIDE the user tap gesture (required by iOS Safari & Android Chrome)
  const ensureRemoteAudioElement = useCallback(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
    if (!remoteAudioRef.current) {
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.setAttribute('playsinline', 'true');
      audioEl.setAttribute('webkit-playsinline', 'true');
      audioEl.muted = false;
      audioEl.volume = 1.0;
      audioEl.style.position = 'fixed';
      audioEl.style.width = '1px';
      audioEl.style.height = '1px';
      audioEl.style.opacity = '0';
      audioEl.style.pointerEvents = 'none';
      document.body.appendChild(audioEl);
      remoteAudioRef.current = audioEl;
    }
    return remoteAudioRef.current;
  }, []);

  const unlockRemoteAudio = useCallback(() => {
    const audioEl = ensureRemoteAudioElement();
    if (!audioEl) return;
    audioEl.muted = false;
    audioEl.volume = isSpeakerOn ? 1.0 : 0.35;
    audioEl
      .play()
      .then(() => setAudioPlayBlocked(false))
      .catch(() => setAudioPlayBlocked(true));
  }, [ensureRemoteAudioElement, isSpeakerOn]);

  const startCallTimerOnce = useCallback(() => {
    if (callTimerRef.current) return;
    callTimerRef.current = setInterval(() => {
      callSecondsRef.current += 1;
      setCallSeconds(callSecondsRef.current);
    }, 1000);
  }, []);

  const createPeerConnection = useCallback(() => {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('Appels vocaux non supportés sur ce navigateur.');
    }
    const pc = new RTCPeerConnection(ICE_SERVERS);
    let iceRestarted = false;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        chatWS.sendCallSignal('ice', { candidate: event.candidate });
      }
    };
    pc.ontrack = (event) => {
      if (event.track) {
        event.track.enabled = true;
      }
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const audioEl = ensureRemoteAudioElement();
        if (audioEl) {
          const remoteStream =
            event.streams && event.streams[0]
              ? event.streams[0]
              : typeof MediaStream !== 'undefined' && event.track
              ? new MediaStream([event.track])
              : null;
          if (remoteStream) {
            audioEl.srcObject = remoteStream;
            audioEl.muted = false;
            audioEl.volume = 1.0;
            audioEl
              .play()
              .then(() => setAudioPlayBlocked(false))
              .catch(() => setAudioPlayBlocked(true));
          }
        }
      }
    };
    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      if (state === 'checking') {
        setCallMediaState('Connexion audio...');
      } else if (state === 'connected' || state === 'completed') {
        clearTimeout(ringTimeoutRef.current);
        stopRingtone();
        callConnectedRef.current = true;
        setCallStatus('connected');
        setCallMediaState('');
        startCallTimerOnce();
      } else if (state === 'failed') {
        if (!iceRestarted && typeof pc.restartIce === 'function') {
          iceRestarted = true;
          setCallMediaState('Reconnexion audio...');
          try {
            pc.restartIce();
          } catch {}
        } else {
          setChatError('Connexion audio impossible (réseau bloqué). Réessayez.');
          cleanupCall();
        }
      } else if (state === 'disconnected') {
        setCallMediaState('Audio instable...');
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        clearTimeout(ringTimeoutRef.current);
        stopRingtone();
        callConnectedRef.current = true;
        setCallStatus('connected');
        setCallMediaState('');
        startCallTimerOnce();
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanupCall();
      }
    };
    peerConnRef.current = pc;
    return pc;
  }, [cleanupCall, ensureRemoteAudioElement, startCallTimerOnce, stopRingtone]);

  // Start outgoing voice call
  const startVoiceCall = async () => {
    setChatError('');
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.mediaDevices) {
      setChatError('Les appels vocaux en direct fonctionnent depuis le navigateur (Chrome/Safari).');
      return;
    }
    try {
      // Unlock remote audio element synchronously inside user gesture
      ensureRemoteAudioElement();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      stream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
      localStreamRef.current = stream;
      const pc = createPeerConnection();
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);

      setCallStatus('calling');
      setCallMediaState('Appel en cours...');
      isOutgoingCallRef.current = true;
      callConnectedRef.current = false;
      callSecondsRef.current = 0;
      setCallerName(partner?.profile?.nickname || partner?.first_name || 'Mon Bae');
      chatWS.sendCallSignal('offer', { sdp: offer });

      // If partner doesn't answer after 30s -> log WhatsApp-style missed call
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = setTimeout(() => {
        if (!callConnectedRef.current && isOutgoingCallRef.current) {
          chatWS.sendCallSignal('hangup', {});
          cleanupCall();
          logCallEventInChat('📵 Appel vocal en absence');
        }
      }, 30000);
    } catch (e) {
      cleanupCall();
      setChatError('Impossible d’accéder au micro pour l’appel vocal.');
    }
  };

  // Accept incoming voice call
  const acceptVoiceCall = async () => {
    if (!pendingOfferRef.current) return;
    setChatError('');
    stopRingtone();
    try {
      // Unlock remote audio element synchronously inside user gesture
      ensureRemoteAudioElement();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      stream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
      localStreamRef.current = stream;
      const pc = createPeerConnection();
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));
      for (const cand of pendingIceRef.current) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {}
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      chatWS.sendCallSignal('answer', { sdp: answer });
      callConnectedRef.current = true;
      setCallStatus('connected');
      setCallMediaState('Connexion audio...');
      startCallTimerOnce();
    } catch (e) {
      cleanupCall();
      setChatError('Impossible de répondre à l’appel (autorisez le micro).');
    }
  };

  const endVoiceCall = (isReject = false) => {
    const wasOutgoing = isOutgoingCallRef.current;
    const wasConnected = callConnectedRef.current;
    const duration = callSecondsRef.current;

    chatWS.sendCallSignal(isReject ? 'reject' : 'hangup', {});
    cleanupCall();

    if (wasOutgoing && !wasConnected) {
      logCallEventInChat('📵 Appel vocal en absence');
    } else if (wasOutgoing && wasConnected && duration > 0) {
      logCallEventInChat(`📞 Appel vocal • ${formatDuration(duration)}`);
    }
  };

  const toggleMuteCall = () => {
    if (localStreamRef.current) {
      const nextMuted = !isMuted;
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      setIsMuted(nextMuted);
    }
  };

  const toggleSpeakerCall = async () => {
    const nextSpeaker = !isSpeakerOn;
    setIsSpeakerOn(nextSpeaker);
    if (Platform.OS === 'web' && remoteAudioRef.current) {
      remoteAudioRef.current.volume = nextSpeaker ? 1.0 : 0.35;
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.play().catch(() => {});
    } else if (Platform.OS !== 'web') {
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
          playThroughEarpieceAndroid: !nextSpeaker,
        });
      } catch {}
    }
  };

  // Cleanup call ONLY when actually leaving ChatScreen
  useEffect(() => {
    return () => {
      cleanupCall();
    };
  }, [cleanupCall]);

  useEffect(() => {
    fetchMessages();
    refreshCouple();
    chatWS.connect();
    chatWS.sendReadReceipt();

    const pollInterval = setInterval(fetchMessages, 8000);

    const removeListener = chatWS.addListener(async (data) => {
      if (data.type === 'new_message' && data.message) {
        setMessages((prev) => {
          if (prev.some((m) => String(m.id) === String(data.message.id))) return prev;
          return [data.message, ...prev];
        });
        chatWS.sendReadReceipt();
        markAsRead();
      } else if (data.type === 'typing') {
        setPartnerTyping(data.is_typing);
      } else if (data.type === 'presence') {
        setPartnerOnline(data.is_online);
      } else if (data.type === 'call_signal') {
        const { signal_type, payload, sender_name } = data;
        if (signal_type === 'offer' && payload?.sdp) {
          pendingOfferRef.current = payload.sdp;
          setCallerName(sender_name || partnerRef.current?.profile?.nickname || 'Mon Bae');
          setCallStatus('incoming');
        } else if (signal_type === 'answer' && payload?.sdp && peerConnRef.current) {
          try {
            clearTimeout(ringTimeoutRef.current);
            stopRingtone();
            callConnectedRef.current = true;
            await peerConnRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            for (const cand of pendingIceRef.current) {
              try {
                await peerConnRef.current.addIceCandidate(new RTCIceCandidate(cand));
              } catch {}
            }
            pendingIceRef.current = [];
            setCallStatus('connected');
            setCallMediaState('Connexion audio...');
            startCallTimerOnce();
          } catch {}
        } else if (signal_type === 'ice' && payload?.candidate) {
          if (peerConnRef.current && peerConnRef.current.remoteDescription) {
            try {
              await peerConnRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate));
            } catch {}
          } else {
            pendingIceRef.current.push(payload.candidate);
          }
        } else if (signal_type === 'hangup' || signal_type === 'reject') {
          const shouldLogMissed = isOutgoingCallRef.current && !callConnectedRef.current;
          cleanupCall();
          if (shouldLogMissed) {
            logCallEventInChat('📵 Appel vocal en absence');
          }
        }
      }
    });

    return () => {
      clearInterval(pollInterval);
      clearInterval(recordTimerRef.current);
      removeListener();
      clearTimeout(typingTimeoutRef.current);
    };
  }, [fetchMessages, markAsRead, cleanupCall, logCallEventInChat, stopRingtone, startCallTimerOnce]);

  const handleTextChange = (text) => {
    setInputText(text);
    chatWS.sendTyping(true);
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      chatWS.sendTyping(false);
    }, 2000);
  };

  const handleSendMessage = async (type = 'text', customContent = null) => {
    const textToSend = customContent || inputText.trim();
    if (!textToSend && type === 'text') return;
    if (sending) return;

    const replyTarget = replyingTo;
    setChatError('');
    setInputText('');
    setReplyingTo(null);
    setSending(true);
    chatWS.sendTyping(false);

    try {
      const payload = {
        message_type: type,
        content: textToSend,
      };
      if (replyTarget?.id) {
        payload.reply_to = replyTarget.id;
      }
      const res = await api.post('/chat/send/', payload);
      setMessages((prev) => {
        if (prev.some((m) => String(m.id) === String(res.data.id))) return prev;
        return [res.data, ...prev];
      });
    } catch (err) {
      const msg = err.response?.data?.detail || 'Impossible d’envoyer le message.';
      setChatError(msg);
      if (Platform.OS !== 'web') Alert.alert('Erreur', msg);
    } finally {
      setSending(false);
    }
  };

  const sendHeartPulse = () => {
    setHeartBurstKey((k) => k + 1);
    handleSendMessage('heart', '❤️ Un gros câlin et coup de cœur pour toi !');
  };

  const confirmDeleteMessage = async () => {
    if (!deleteTarget?.id || deletingMsg) return;
    setDeletingMsg(true);
    setChatError('');
    try {
      await api.delete(`/chat/messages/${deleteTarget.id}/`);
      setMessages((prev) => prev.filter((m) => String(m.id) !== String(deleteTarget.id)));
      if (replyingTo && String(replyingTo.id) === String(deleteTarget.id)) {
        setReplyingTo(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      const msg = err.response?.data?.detail || 'Impossible de retirer ce message.';
      setChatError(msg);
      setDeleteTarget(null);
    } finally {
      setDeletingMsg(false);
    }
  };

  // Voice message recording (Web MediaRecorder + Native expo-av)
  const startRecording = async () => {
    setChatError('');
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
        setChatError('Enregistrement vocal non supporté par ce navigateur.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Prefer audio/mp4 first so voice notes play on BOTH iPhone Safari and Android Chrome
        const mimeType = MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mediaChunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) mediaChunksRef.current.push(e.data);
        };
        recorder.start();
        mediaRecorderRef.current = { recorder, stream, mimeType: mimeType || 'audio/webm' };
        recordStartRef.current = Date.now();
        setRecordSeconds(0);
        setIsRecording(true);
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = setInterval(() => {
          setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
        }, 500);
      } catch {
        setChatError('Autorisez le micro pour envoyer un message vocal.');
      }
      return;
    }

    // Native iOS / Android
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Veuillez autoriser le micro.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      nativeRecordingRef.current = recording;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 500);
    } catch {
      setChatError('Impossible de démarrer l’enregistrement vocal.');
    }
  };

  const cancelRecording = async () => {
    clearInterval(recordTimerRef.current);
    setIsRecording(false);
    setRecordSeconds(0);
    if (Platform.OS === 'web' && mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.recorder.stop();
        mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
      } catch {}
      mediaRecorderRef.current = null;
    } else if (nativeRecordingRef.current) {
      try {
        await nativeRecordingRef.current.stopAndUnloadAsync();
      } catch {}
      nativeRecordingRef.current = null;
    }
  };

  const sendRecording = async () => {
    clearInterval(recordTimerRef.current);
    const duration = Math.max(1, Math.floor((Date.now() - recordStartRef.current) / 1000));
    setIsRecording(false);
    setRecordSeconds(0);
    setSending(true);
    setChatError('');

    const replyTarget = replyingTo;
    setReplyingTo(null);
    try {
      const formData = new FormData();
      formData.append('message_type', 'audio');
      formData.append('attachment_type', 'audio');
      formData.append('content', `🎙️ Message vocal (${formatDuration(duration)})`);
      formData.append('duration_seconds', String(duration));
      if (replyTarget?.id) {
        formData.append('reply_to', String(replyTarget.id));
      }

      if (Platform.OS === 'web' && mediaRecorderRef.current) {
        const { recorder, stream, mimeType } = mediaRecorderRef.current;
        const blob = await new Promise((resolve) => {
          recorder.onstop = () => {
            resolve(new Blob(mediaChunksRef.current, { type: mimeType }));
          };
          recorder.stop();
        });
        stream.getTracks().forEach((t) => t.stop());
        mediaRecorderRef.current = null;
        const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
        formData.append('file', blob, `vocal_${Date.now()}.${ext}`);
      } else if (nativeRecordingRef.current) {
        await nativeRecordingRef.current.stopAndUnloadAsync();
        const uri = nativeRecordingRef.current.getURI();
        nativeRecordingRef.current = null;
        formData.append('file', {
          uri,
          name: `vocal_${Date.now()}.m4a`,
          type: 'audio/m4a',
        });
      }

      const res = await api.post('/chat/send/', formData);
      setMessages((prev) => {
        if (prev.some((m) => String(m.id) === String(res.data.id))) return prev;
        return [res.data, ...prev];
      });
    } catch (e) {
      setChatError('Échec de l’envoi du message vocal.');
    } finally {
      setSending(false);
    }
  };

  const playNativeAudio = async (id, url) => {
    try {
      if (nativeSoundRef.current) {
        await nativeSoundRef.current.unloadAsync();
        nativeSoundRef.current = null;
      }
      if (playingAudioId === id) {
        setPlayingAudioId(null);
        return;
      }
      const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true });
      nativeSoundRef.current = sound;
      setPlayingAudioId(id);
      sound.setOnPlaybackStatusUpdate((st) => {
        if (st.didJustFinish) setPlayingAudioId(null);
      });
    } catch {
      setPlayingAudioId(null);
    }
  };

  const pickImage = async () => {
    setChatError('');
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Veuillez autoriser l’accès aux photos.');
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: Platform.OS !== 'web',
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets[0]) {
      const asset = result.assets[0];
      const replyTarget = replyingTo;
      setReplyingTo(null);
      const formData = new FormData();
      formData.append('message_type', 'image');
      formData.append('content', '📷 Photo partagée');
      if (replyTarget?.id) {
        formData.append('reply_to', String(replyTarget.id));
      }
      await appendImageToFormData(formData, 'file', asset, 'photo.jpg');

      try {
        const res = await api.post('/chat/send/', formData);
        setMessages((prev) => {
          if (prev.some((m) => String(m.id) === String(res.data.id))) return prev;
          return [res.data, ...prev];
        });
      } catch {
        const msg = 'Échec de l’envoi de la photo.';
        setChatError(msg);
        if (Platform.OS !== 'web') Alert.alert('Erreur', msg);
      }
    }
  };

  const renderMessageItem = ({ item }) => {
    const isMe = String(item.sender?.id) === String(user?.id);
    const isHeart = item.message_type === 'heart';
    const contentStr = item.content || '';
    const isMissedCall = contentStr.startsWith('📵 Appel vocal en absence');
    const isCompletedCall = contentStr.startsWith('📞 Appel vocal');
    const firstAtt = item.attachments && item.attachments.length > 0 ? item.attachments[0] : null;
    const isAudio = item.message_type === 'audio' || firstAtt?.attachment_type === 'audio';
    const mediaUrl = firstAtt ? resolveMediaUrl(firstAtt.file) : null;

    if (isMissedCall || isCompletedCall) {
      return (
        <View style={[styles.messageRow, isMe ? styles.myMessageRow : styles.partnerMessageRow]}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => callStatus === 'idle' && startVoiceCall()}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              backgroundColor: COLORS.surfaceElevated,
              borderColor: isMissedCall ? 'rgba(248,113,113,0.45)' : 'rgba(74,222,128,0.4)',
              borderWidth: 1,
              borderRadius: 18,
              paddingHorizontal: 14,
              paddingVertical: 10,
              maxWidth: '82%',
            }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: isMissedCall ? 'rgba(248,113,113,0.18)' : 'rgba(74,222,128,0.18)',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Ionicons
                name="call"
                size={18}
                color={isMissedCall ? '#F87171' : '#4ADE80'}
              />
            </View>
            <View>
              <Text style={{ color: isMissedCall ? '#FCA5A5' : COLORS.textPrimary, fontWeight: '700', fontSize: 14 }}>
                {isMissedCall
                  ? isMe
                    ? 'Appel vocal sans réponse'
                    : 'Appel vocal en absence'
                  : contentStr.replace('📞 ', '')}
              </Text>
              <Text style={{ color: COLORS.textMuted, fontSize: 11, marginTop: 2 }}>
                {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Appuyer pour rappeler
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      );
    }

    const isReadByPartner =
      isMe && (item.statuses || []).some((s) => s.status === 'read');
    const senderLabel = isMe
      ? 'Toi'
      : item.sender?.profile?.nickname || item.sender?.first_name || item.sender?.username || 'Mon Bae';
    const selectForReply = () => {
      setReplyingTo({
        id: item.id,
        sender_name: senderLabel,
        content: isAudio
          ? item.content || '🎙️ Message vocal'
          : firstAtt && !isAudio
          ? '📷 Photo'
          : (item.content || '').slice(0, 80),
        message_type: item.message_type,
      });
    };

    return (
      <View
        style={[
          styles.messageRow,
          isMe ? styles.myMessageRow : styles.partnerMessageRow,
          { flexDirection: 'row', alignItems: 'center', gap: 6 },
        ]}
      >
        {isMe && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <TouchableOpacity
              onPress={() =>
                setDeleteTarget({
                  id: item.id,
                  preview: isAudio
                    ? item.content || '🎙️ Message vocal'
                    : firstAtt && !isAudio
                    ? '📷 Photo'
                    : (item.content || '').slice(0, 80),
                })
              }
              style={{ padding: 5, opacity: 0.6 }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <Ionicons name="trash-outline" size={15} color="#FCA5A5" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={selectForReply}
              style={{
                padding: 5,
                opacity: 0.65,
              }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <Ionicons name="arrow-undo-outline" size={16} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          activeOpacity={0.92}
          onLongPress={selectForReply}
          style={[
            styles.messageBubble,
            isMe ? styles.myBubble : styles.partnerBubble,
            isHeart && styles.heartBubble,
          ]}
        >
          {/* WhatsApp-style Quoted Reply Preview (message or Instant) inside bubble */}
          {item.reply_to_details && (() => {
            const replyThumbUrl = item.reply_to_details.media_url
              ? resolveMediaUrl(item.reply_to_details.media_url)
              : null;
            return (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  backgroundColor: item.reply_to_details.is_instant
                    ? (isMe ? 'rgba(23, 21, 28, 0.18)' : 'rgba(255, 140, 66, 0.16)')
                    : (isMe ? 'rgba(23, 21, 28, 0.14)' : 'rgba(242, 167, 198, 0.12)'),
                  borderLeftWidth: 3,
                  borderLeftColor: item.reply_to_details.is_instant
                    ? (isMe ? '#17151C' : '#FF8C42')
                    : (isMe ? '#17151C' : COLORS.primaryRose),
                  borderRadius: 8,
                  paddingHorizontal: 9,
                  paddingVertical: 6,
                  marginBottom: 7,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: item.reply_to_details.is_instant
                        ? (isMe ? '#17151C' : '#FF8C42')
                        : (isMe ? '#17151C' : COLORS.primaryRose),
                      marginBottom: 2,
                    }}
                    numberOfLines={1}
                  >
                    {item.reply_to_details.is_instant
                      ? `Réponse à l’Instant de ${item.reply_to_details.sender_name}`
                      : item.reply_to_details.sender_name}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      color: isMe ? 'rgba(23, 21, 28, 0.78)' : COLORS.textSecondary,
                    }}
                    numberOfLines={2}
                  >
                    {item.reply_to_details.content}
                  </Text>
                </View>

                {!!replyThumbUrl && (
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 8,
                      overflow: 'hidden',
                      backgroundColor: 'rgba(0,0,0,0.28)',
                      position: 'relative',
                      flexShrink: 0,
                    }}
                  >
                    {item.reply_to_details.media_type === 'video' ? (
                      <>
                        {Platform.OS === 'web' ? (
                          <video
                            src={`${replyThumbUrl}#t=0.1`}
                            muted
                            playsInline
                            preload="metadata"
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              pointerEvents: 'none',
                              display: 'block',
                            }}
                          />
                        ) : (
                          <Video
                            source={{ uri: replyThumbUrl }}
                            style={{ width: '100%', height: '100%' }}
                            resizeMode={ResizeMode.COVER}
                            shouldPlay={false}
                            isMuted
                          />
                        )}
                        <View
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            justifyContent: 'center',
                            alignItems: 'center',
                            backgroundColor: 'rgba(0,0,0,0.25)',
                          }}
                        >
                          <Ionicons name="play-circle" size={20} color="#fff" />
                        </View>
                      </>
                    ) : (
                      <Image
                        source={{ uri: replyThumbUrl }}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                    )}
                  </View>
                )}
              </View>
            );
          })()}

          {firstAtt && !isAudio && mediaUrl && (
            <Image source={{ uri: mediaUrl }} style={styles.attachedImage} />
          )}

          {isAudio && mediaUrl ? (
            <View style={{ minWidth: 200 }}>
              {Platform.OS === 'web' ? (
                <audio
                  controls
                  preload="metadata"
                  src={mediaUrl}
                  style={{ width: 220, height: 36, borderRadius: 12 }}
                />
              ) : (
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}
                  onPress={() => playNativeAudio(item.id, mediaUrl)}
                >
                  <Ionicons
                    name={playingAudioId === item.id ? 'pause-circle' : 'play-circle'}
                    size={30}
                    color={isMe ? COLORS.deepBlack : COLORS.primaryRose}
                  />
                  <Text style={[styles.messageText, isMe ? styles.myMessageText : styles.partnerMessageText]}>
                    {item.content || '🎙️ Message vocal'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <Text style={[styles.messageText, isMe ? styles.myMessageText : styles.partnerMessageText]}>
              {item.content}
            </Text>
          )}

          <View style={styles.messageFooter}>
            <Text style={[styles.timeText, isMe ? styles.myTimeText : styles.partnerTimeText]}>
              {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
            {isMe && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 5, gap: 2 }}>
                <Ionicons
                  name={isReadByPartner ? 'checkmark-done' : 'checkmark'}
                  size={15}
                  color={isReadByPartner ? '#0369A1' : 'rgba(23, 21, 28, 0.52)'}
                />
                {isReadByPartner && (
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#0369A1' }}>
                    Vu
                  </Text>
                )}
              </View>
            )}
          </View>
        </TouchableOpacity>

        {!isMe && (
          <TouchableOpacity
            onPress={selectForReply}
            style={{
              padding: 6,
              opacity: 0.65,
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="arrow-undo-outline" size={16} color={COLORS.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {/* Chat Top Header */}
      <View style={styles.header}>
        <View style={styles.partnerInfo}>
          <View style={styles.avatarContainer}>
            {partner?.profile?.avatar ? (
              <Image source={{ uri: resolveMediaUrl(partner.profile.avatar) }} style={styles.headerAvatar} />
            ) : (
              <View style={[styles.headerAvatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarText}>{partner?.first_name?.[0] || 'B'}</Text>
              </View>
            )}
            <View
              style={[
                styles.onlineBadge,
                { backgroundColor: partnerOnline ? COLORS.success : COLORS.textMuted },
              ]}
            />
          </View>
          <View>
            <Text style={styles.partnerHeaderName}>
              {partner?.profile?.nickname || partner?.first_name || 'Mon Amour'}
            </Text>
            <Text style={styles.partnerHeaderStatus}>
              {partnerTyping ? '✍️ en train d’écrire...' : partnerOnline ? 'En ligne' : 'Déconnecté(e)'}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TouchableOpacity
            style={styles.callHeaderBtn}
            onPress={startVoiceCall}
            disabled={callStatus !== 'idle'}
            activeOpacity={0.75}
          >
            <Ionicons name="call" size={20} color="#4ADE80" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.heartPulseBtn}
            onPress={() => setWallpaperMenu(true)}
            disabled={wallpaperBusy}
            accessibilityLabel="Photo de fond du chat"
          >
            {wallpaperBusy ? (
              <ActivityIndicator color={COLORS.primaryRose} size="small" />
            ) : (
              <Ionicons name="color-palette-outline" size={20} color={COLORS.primaryRose} />
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.heartPulseBtn} onPress={sendHeartPulse} activeOpacity={0.7}>
            <Text style={{ fontSize: 22 }}>❤️</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active / Incoming Voice Call Banner */}
      {callStatus !== 'idle' && (
        <View style={styles.callBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.callBannerTitle}>
              {callStatus === 'incoming'
                ? `📞 Appel vocal de ${callerName}...`
                : callStatus === 'calling'
                ? `📞 Appel de ${callerName} en cours...`
                : `🎙️ En appel avec ${callerName} • ${formatDuration(callSeconds)}`}
            </Text>
            {!!callMediaState && callStatus === 'connected' && (
              <Text style={{ color: '#FDE68A', fontSize: 11.5, marginTop: 2, fontWeight: '600' }}>
                {callMediaState}
              </Text>
            )}
            {audioPlayBlocked && callStatus === 'connected' && (
              <TouchableOpacity
                onPress={unlockRemoteAudio}
                style={{
                  marginTop: 6,
                  alignSelf: 'flex-start',
                  backgroundColor: '#4ADE80',
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 12,
                }}
              >
                <Text style={{ color: '#052E16', fontSize: 12, fontWeight: '800' }}>
                  🔊 Appuyer pour activer le son
                </Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {callStatus === 'incoming' ? (
              <>
                <PulseView active mode="heartbeat">
                  <TouchableOpacity style={styles.acceptCallBtn} onPress={acceptVoiceCall}>
                    <Ionicons name="call" size={18} color="#fff" />
                  </TouchableOpacity>
                </PulseView>
                <TouchableOpacity style={styles.hangupCallBtn} onPress={() => endVoiceCall(true)}>
                  <Ionicons name="call" size={18} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  style={[styles.muteCallBtn, isSpeakerOn && { backgroundColor: COLORS.primaryRose }]}
                  onPress={toggleSpeakerCall}
                >
                  <Ionicons
                    name={isSpeakerOn ? 'volume-high' : 'volume-low'}
                    size={18}
                    color={isSpeakerOn ? COLORS.deepBlack : '#fff'}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.muteCallBtn, isMuted && { backgroundColor: '#F59E0B' }]}
                  onPress={toggleMuteCall}
                >
                  <Ionicons name={isMuted ? 'mic-off' : 'mic'} size={18} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity style={styles.hangupCallBtn} onPress={() => endVoiceCall(false)}>
                  <Ionicons name="call" size={18} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      )}

      {/* Waiting for partner banner if couple has only 1 member */}
      {couple && (!couple.memberships || couple.memberships.length < 2) && (
        <View style={{ backgroundColor: 'rgba(242,167,198,0.14)', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.surfaceBorder }}>
          <Text style={{ color: COLORS.primaryRose, fontSize: 12.5, textAlign: 'center', fontWeight: '600' }}>
            💑 Ton/ta partenaire n’a pas encore rejoint cet espace ! Partage ton code depuis Accueil.
          </Text>
        </View>
      )}

      {/* Message List */}
      <View style={{ flex: 1 }}>
      {!!wallpaperUri && (
        <>
          <Image source={{ uri: wallpaperUri }} style={styles.wallpaper} resizeMode="cover" />
          <View style={[styles.wallpaper, styles.wallpaperShade]} />
        </>
      )}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator color={COLORS.primaryRose} size="large" />
        </View>
      ) : (
        <ScrollView
          ref={flatListRef}
          style={{ flex: 1 }}
          contentContainerStyle={[styles.listContent, { flexGrow: 1, justifyContent: 'flex-end' }]}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.length === 0 ? (
            <View style={styles.centerContainer}>
              <Text style={{ color: COLORS.textMuted, fontSize: 14, textAlign: 'center' }}>
                Aucun message pour l’instant. Envoie un premier mot doux ❤️
              </Text>
            </View>
          ) : (
            [...messages].reverse().map((item) => (
              <React.Fragment key={String(item.id)}>
                {renderMessageItem({ item })}
              </React.Fragment>
            ))
          )}
        </ScrollView>
      )}
      </View>

      {/* Error Banner */}
      {!!chatError && (
        <View style={{ backgroundColor: 'rgba(239,68,68,0.16)', paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#fca5a5', fontSize: 12.5, textAlign: 'center' }}>{chatError}</Text>
        </View>
      )}

      {/* WhatsApp-style Reply Preview Bar */}
      {replyingTo && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: COLORS.surface,
            borderTopWidth: 1,
            borderTopColor: COLORS.surfaceBorder,
            paddingHorizontal: 14,
            paddingVertical: 10,
            gap: 10,
          }}
        >
          <View
            style={{
              flex: 1,
              borderLeftWidth: 3,
              borderLeftColor: COLORS.primaryRose,
              paddingLeft: 10,
            }}
          >
            <Text style={{ color: COLORS.primaryRose, fontSize: 12, fontWeight: '800' }} numberOfLines={1}>
              ↩️ Réponse à {replyingTo.sender_name}
            </Text>
            <Text style={{ color: COLORS.textSecondary, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>
              {replyingTo.content}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setReplyingTo(null)} style={{ padding: 4 }}>
            <Ionicons name="close-circle" size={22} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input Bar / Voice Recording Bar */}
      {isRecording ? (
        <View style={styles.recordingBar}>
          <TouchableOpacity style={styles.cancelRecBtn} onPress={cancelRecording}>
            <Ionicons name="trash-outline" size={20} color="#F87171" />
          </TouchableOpacity>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <PulseView active mode="heartbeat">
              <View style={styles.recDot} />
            </PulseView>
            <Text style={{ color: COLORS.textPrimary, fontWeight: '700', fontSize: 15 }}>
              Enregistrement... {formatDuration(recordSeconds)}
            </Text>
          </View>
          <TouchableOpacity style={styles.sendButton} onPress={sendRecording}>
            <Ionicons name="send" size={18} color={COLORS.deepBlack} />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.inputBar}>
          <TouchableOpacity style={styles.mediaButton} onPress={pickImage}>
            <Ionicons name="image-outline" size={24} color={COLORS.primaryRose} />
          </TouchableOpacity>

          <TextInput
            style={styles.textInput}
            placeholder="Écris un mot doux à ton Bae..."
            placeholderTextColor={COLORS.textMuted}
            value={inputText}
            onChangeText={handleTextChange}
            multiline
          />

          {inputText.trim() ? (
            <TouchableOpacity
              style={styles.sendButton}
              onPress={() => handleSendMessage('text')}
              disabled={sending}
            >
              {sending ? (
                <ActivityIndicator size="small" color={COLORS.deepBlack} />
              ) : (
                <Ionicons name="send" size={18} color={COLORS.deepBlack} />
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.micButton}
              onPress={startRecording}
              disabled={sending}
            >
              <Ionicons name="mic" size={20} color={COLORS.deepBlack} />
            </TouchableOpacity>
          )}
        </View>
      )}
      <FloatingHeartsBurst triggerKey={heartBurstKey} />

      {/* Cross-platform Delete / Unsend Message Confirmation Modal */}
      <Modal
        visible={wallpaperMenu}
        animationType="fade"
        transparent
        onRequestClose={() => setWallpaperMenu(false)}
      >
        <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setWallpaperMenu(false)}>
          <View style={styles.sheet}>
            <TouchableOpacity style={styles.sheetItem} onPress={chooseWallpaper}>
              <Text style={styles.sheetText}>🖼️ Choisir une photo de fond</Text>
            </TouchableOpacity>
            {!!wallpaperUri && (
              <TouchableOpacity style={styles.sheetItem} onPress={removeWallpaper}>
                <Text style={styles.sheetText}>🗑️ Retirer la photo</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.sheetItem} onPress={() => setWallpaperMenu(false)}>
              <Text style={[styles.sheetText, { color: COLORS.textMuted }]}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={!!deleteTarget} animationType="fade" transparent>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.76)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 24,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 360,
              backgroundColor: COLORS.surface,
              borderRadius: 24,
              padding: 22,
              borderWidth: 1,
              borderColor: COLORS.surfaceBorder,
            }}
          >
            <Text style={{ color: COLORS.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 6 }}>
              Retirer ce message ?
            </Text>
            {!!deleteTarget?.preview && (
              <Text
                style={{
                  color: COLORS.textSecondary,
                  fontSize: 13,
                  fontStyle: 'italic',
                  backgroundColor: COLORS.surfaceElevated,
                  padding: 10,
                  borderRadius: 12,
                  marginBottom: 10,
                }}
                numberOfLines={2}
              >
                « {deleteTarget.preview} »
              </Text>
            )}
            <Text style={{ color: COLORS.textMuted, fontSize: 12.5, marginBottom: 18 }}>
              Ce message sera retiré pour vous deux.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: COLORS.surfaceElevated,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
                onPress={() => setDeleteTarget(null)}
                disabled={deletingMsg}
              >
                <Text style={{ color: COLORS.textPrimary, fontWeight: '700' }}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: '#EF4444',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
                onPress={confirmDeleteMessage}
                disabled={deletingMsg}
              >
                {deletingMsg ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Retirer 🗑️</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.deepBlack,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 54,
    paddingBottom: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceBorder,
  },
  partnerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 12,
  },
  headerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: COLORS.primaryRose,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: COLORS.primaryRose,
    fontSize: 18,
    fontWeight: '800',
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  partnerHeaderName: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  partnerHeaderStatus: {
    color: COLORS.primaryRose,
    fontSize: 12,
    marginTop: 2,
  },
  callHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(74, 222, 128, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heartPulseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(242, 167, 198, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  callBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  callBannerTitle: {
    color: '#FFF9F7',
    fontSize: 13.5,
    fontWeight: '700',
  },
  acceptCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#22C55E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  muteCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#475569',
    justifyContent: 'center',
    alignItems: 'center',
  },
  hangupCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
  },
  wallpaper: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  wallpaperShade: {
    backgroundColor: 'rgba(23, 21, 28, 0.45)',
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingVertical: 10,
    paddingBottom: 26,
  },
  sheetItem: {
    paddingVertical: 15,
    alignItems: 'center',
  },
  sheetText: {
    color: COLORS.textPrimary,
    fontSize: 15.5,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  messageRow: {
    marginVertical: 4,
    flexDirection: 'row',
  },
  myMessageRow: {
    justifyContent: 'flex-end',
  },
  partnerMessageRow: {
    justifyContent: 'flex-start',
  },
  messageBubble: {
    maxWidth: '78%',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  myBubble: {
    backgroundColor: COLORS.primaryRose,
    borderBottomRightRadius: 4,
  },
  partnerBubble: {
    backgroundColor: COLORS.surfaceElevated,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  heartBubble: {
    backgroundColor: 'rgba(255, 77, 109, 0.9)',
  },
  attachedImage: {
    width: 200,
    height: 150,
    borderRadius: 12,
    marginBottom: 6,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  myMessageText: {
    color: COLORS.deepBlack,
    fontWeight: '500',
  },
  partnerMessageText: {
    color: COLORS.textPrimary,
  },
  messageFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 4,
  },
  timeText: {
    fontSize: 10,
  },
  myTimeText: {
    color: 'rgba(23, 21, 28, 0.65)',
  },
  partnerTimeText: {
    color: COLORS.textMuted,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceBorder,
  },
  recordingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#2A1621',
    borderTopWidth: 1,
    borderTopColor: '#FF3B6B',
  },
  cancelRecBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(248,113,113,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
  },
  mediaButton: {
    padding: 8,
    marginRight: 6,
  },
  textInput: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxHeight: 100,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  sendButton: {
    backgroundColor: COLORS.primaryRose,
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  micButton: {
    backgroundColor: COLORS.primaryRose,
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
});
