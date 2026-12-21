import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../../src/services/api';
import { FadeSlideIn, FloatingHeartsBurst, PulseView, AmbientFloatingParticles } from '../../src/components/RomanticAnimations';
import { useAuth } from '../../src/context/AuthContext';
import { COLORS } from '../../src/theme/colors';

const GAME_EMOJI = {
  truth_or_dare: '🔥',
  guess_my_answer: '🔮',
  would_you_rather: '⚖️',
  most_likely_to: '👀',
  never_have_i_ever: '🙈',
  this_or_that: '⚡',
  couple_quiz: '❤️',
  who_knows_better: '🧠',
  deep_questions: '🌙',
  romantic_challenges: '✨',
  complete_sentence: '✍️',
  spicy_couples: '🌶️',
};

// Liste affichée instantanément ; le serveur la remplace dès qu'il répond.
const STATIC_GAMES = [
  {
    "id": "truth_or_dare",
    "title": "Action ou Vérité",
    "description": "Choisissez Action ou Vérité : des dizaines de révélations et de gages tendres, fun ou coquins.",
    "icon": "flame-outline"
  },
  {
    "id": "spicy_couples",
    "title": "Mode Pimenté 🔥",
    "description": "Questions passionnées et défis complices pour faire monter la température à deux.",
    "icon": "bonfire-outline"
  },
  {
    "id": "most_likely_to",
    "title": "Qui de nous deux ?",
    "description": "Désignez en même temps celui ou celle qui correspond le plus à la situation !",
    "icon": "people-outline"
  },
  {
    "id": "never_have_i_ever",
    "title": "Je n’ai jamais",
    "description": "Découvrez vos petits secrets, expériences cachées et anecdotes inavouées.",
    "icon": "hand-left-outline"
  },
  {
    "id": "would_you_rather",
    "title": "Tu préfères quoi ?",
    "description": "Des dilemmes amoureux impossibles et amusants à trancher ensemble.",
    "icon": "options-outline"
  },
  {
    "id": "this_or_that",
    "title": "Ceci ou Cela (Rapide)",
    "description": "Enchaînez des choix express pour comparer vos goûts en amour et au quotidien.",
    "icon": "flash-outline"
  },
  {
    "id": "couple_quiz",
    "title": "Quiz de Couple",
    "description": "Testez votre complicité sur vos habitudes, souvenirs et préférences.",
    "icon": "help-circle-outline"
  },
  {
    "id": "who_knows_better",
    "title": "Qui connaît mieux l’autre ?",
    "description": "Découvrez qui retient le plus de détails sur la vie et les goûts de son Bae.",
    "icon": "heart-circle-outline"
  },
  {
    "id": "deep_questions",
    "title": "Questions profondes",
    "description": "Pour mieux se comprendre, parler d’avenir et renforcer votre connexion émotionnelle.",
    "icon": "chatbubbles-outline"
  },
  {
    "id": "romantic_challenges",
    "title": "Défis Romantiques",
    "description": "Des missions douces et passionnées à réaliser en direct ou dans la semaine.",
    "icon": "sparkles-outline"
  },
  {
    "id": "complete_sentence",
    "title": "Complète ma phrase",
    "description": "Terminez la phrase spontanément pour voir si vous êtes sur la même longueur d’onde.",
    "icon": "create-outline"
  },
  {
    "id": "guess_my_answer",
    "title": "Devine ma réponse",
    "description": "Répondez secrètement puis devinez ce que votre moitié a répondu !",
    "icon": "eye-outline"
  }
];

// Pour chaque jeu : couleurs, mini-explication (carte) et consigne (pendant la partie).
const GAME_META = {
  would_you_rather: { colors: ['#7C3AED', '#C084FC'], hint: 'Deux choix, tu tranches', how: 'Touche la réponse que tu préfères. Ton Bae choisit de son côté, puis vous comparez 😏' },
  this_or_that: { colors: ['#F59E0B', '#FB7185'], hint: 'Choix express, sans réfléchir', how: 'Réponds vite, sans réfléchir ! Ton Bae fait pareil, puis vous comparez ⚡' },
  most_likely_to: { colors: ['#0EA5E9', '#6366F1'], hint: 'Lequel de vous deux ?', how: 'Écris qui de vous deux correspond le mieux à la question 👀' },
  complete_sentence: { colors: ['#10B981', '#38BDF8'], hint: 'Finis la phrase', how: 'Termine la phrase comme tu le sens. Ton Bae fait pareil ✍️' },
  couple_quiz: { colors: ['#EC4899', '#F43F5E'], hint: 'Testez votre complicité', how: 'Réponds sincèrement. Ton Bae répond aussi, vous voyez si vous êtes raccord ❤️' },
  who_knows_better: { colors: ['#8B5CF6', '#EC4899'], hint: 'Qui connaît le mieux l’autre ?', how: 'Réponds pour montrer que tu connais bien ton Bae 🧠' },
  guess_my_answer: { colors: ['#6366F1', '#A78BFA'], hint: 'Devine sa réponse', how: 'Écris ta réponse, puis devine celle de ton Bae. Sa réponse reste cachée tant que tu n’as pas répondu 🔮' },
  never_have_i_ever: { colors: ['#F97316', '#EF4444'], hint: 'Avoue tes secrets', how: 'Dis honnêtement si tu l’as déjà fait. Pas de jugement 🙈' },
  truth_or_dare: { colors: ['#EF4444', '#F97316'], hint: 'Action ou vérité ?', how: 'Réponds à la vérité ou relève le défi. Ton Bae verra ce que tu as fait 🔥' },
  spicy_couples: { colors: ['#E11D48', '#FB7185'], hint: 'Pour faire monter la température', how: 'Réponds sans filtre, c’est juste entre vous deux 🌶️' },
  deep_questions: { colors: ['#312E81', '#6366F1'], hint: 'Parler vrai, de cœur à cœur', how: 'Prends ton temps et réponds avec ton cœur 🌙' },
  romantic_challenges: { colors: ['#DB2777', '#F9A8D4'], hint: 'Petites missions d’amour', how: 'Fais la mission, puis raconte à ton Bae comment ça s’est passé ✨' },
};
const DEFAULT_META = { colors: ['#EC4899', '#A78BFA'], hint: 'Jouez à deux', how: 'Réponds, ton Bae répond aussi, puis vous comparez ❤️' };

const SECTIONS = [
  { title: '😄 Pour rire ensemble', ids: ['would_you_rather', 'this_or_that', 'most_likely_to', 'complete_sentence'] },
  { title: '🔮 Pour se découvrir', ids: ['couple_quiz', 'who_knows_better', 'guess_my_answer', 'never_have_i_ever'] },
  { title: '🔥 Pour pimenter', ids: ['truth_or_dare', 'spicy_couples'] },
  { title: '🌙 Pour se rapprocher', ids: ['deep_questions', 'romantic_challenges'] },
];

const STEPS = [
  { n: '1', label: 'Choisis un jeu' },
  { n: '2', label: 'Réponds' },
  { n: '3', label: 'Ton Bae aussi' },
];

export default function GamesScreen() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('games'); // 'games' | 'answers'
  const [gamesList, setGamesList] = useState(STATIC_GAMES);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedGame, setSelectedGame] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [fetchingQuestion, setFetchingQuestion] = useState(false);
  const [answerText, setAnswerText] = useState('');
  const [partnerGuess, setPartnerGuess] = useState('');
  const [activeSession, setActiveSession] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [celebrateKey, setCelebrateKey] = useState(0);
  const [playedCount, setPlayedCount] = useState(0);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await api.get('/games/sessions/');
      setSessions(Array.isArray(res.data) ? res.data : []);
    } catch { }
  }, []);

  const fetchGames = useCallback(async () => {
    try {
      const res = await api.get('/games/list/');
      if (Array.isArray(res.data) && res.data.length) setGamesList(res.data);
    } catch { } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGames();
    fetchSessions();
    const interval = setInterval(fetchSessions, 5000);
    return () => clearInterval(interval);
  }, [fetchGames, fetchSessions]);

  const groupedAnswers = useMemo(() => {
    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
    const map = new Map();
    for (const sess of sessions) {
      for (const ans of sess.answers || []) {
        const createdMs = ans.created_at ? new Date(ans.created_at).getTime() : Date.now();
        if (!Number.isNaN(createdMs) && createdMs < cutoffMs) {
          continue;
        }
        const qId = ans.question?.id || ans.id;
        const key = `${sess.id}_${qId}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            sessionId: sess.id,
            gameType: sess.game_type,
            gameTitle: sess.game_type_display || sess.game_type,
            question: ans.question,
            answers: [],
            latestAt: ans.created_at,
          });
        }
        const entry = map.get(key);
        entry.answers.push(ans);
        if (ans.created_at > entry.latestAt) entry.latestAt = ans.created_at;
      }
    }
    return Array.from(map.values()).sort((a, b) => (b.latestAt || '').localeCompare(a.latestAt || ''));
  }, [sessions]);

  const unansweredFromPartner = useMemo(() => {
    return groupedAnswers.filter(
      (g) =>
        g.answers.some((a) => String(a.user?.id) !== String(user?.id)) &&
        !g.answers.some((a) => String(a.user?.id) === String(user?.id))
    ).length;
  }, [groupedAnswers, user]);

  const openGameModal = async (game) => {
    setSelectedGame(game);
    setPlayedCount(0);
    setFetchingQuestion(true);
    setAnswerText('');
    setPartnerGuess('');
    setFeedbackMsg('');

    try {
      const existing = sessions.find((s) => s.game_type === game.id);
      if (existing) {
        setActiveSession(existing);
      } else {
        const sessionRes = await api.post('/games/sessions/', { game_type: game.id });
        setActiveSession(sessionRes.data);
      }
      const qRes = await api.get(`/games/question/${game.id}/`);
      setCurrentQuestion(qRes.data);
    } catch {
      setSelectedGame(null);
    } finally {
      setFetchingQuestion(false);
    }
  };

  const openQuickRandomGame = () => {
    if (!gamesList.length) return;
    const randomGame = gamesList[Math.floor(Math.random() * gamesList.length)];
    openGameModal(randomGame);
  };

  const openReplyToPartnerQuestion = (group) => {
    const gameMeta = gamesList.find((g) => g.id === group.gameType) || {
      id: group.gameType,
      title: group.gameTitle,
    };
    setSelectedGame(gameMeta);
    setActiveSession({ id: group.sessionId, game_type: group.gameType });
    setCurrentQuestion(group.question);
    setAnswerText('');
    setPartnerGuess('');
    setFeedbackMsg('');
    setFetchingQuestion(false);
  };

  const nextQuestion = async () => {
    if (!selectedGame) return;
    setFetchingQuestion(true);
    setAnswerText('');
    setPartnerGuess('');
    setFeedbackMsg('');
    try {
      const qRes = await api.get(`/games/question/${selectedGame.id}/`);
      setCurrentQuestion(qRes.data);
    } catch {
      setFeedbackMsg('Impossible de charger une autre question.');
    } finally {
      setFetchingQuestion(false);
    }
  };

  const submitAnswer = async (selectedOption = null) => {
    const finalAnswer = selectedOption || answerText.trim();
    if (!finalAnswer) {
      setFeedbackMsg('Écris ta réponse d’abord.');
      return;
    }

    setSubmitting(true);
    setFeedbackMsg('');
    try {
      await api.post(`/games/sessions/${activeSession.id}/answer/`, {
        question_id: currentQuestion.id,
        answer_text: finalAnswer,
        partner_guess: partnerGuess.trim(),
      });
      await fetchSessions();
      setCelebrateKey((k) => k + 1);
      setPlayedCount((c) => c + 1);
      setFeedbackMsg('✅ Réponse envoyée !');
      setAnswerText('');
      setPartnerGuess('');
      setTimeout(() => {
        nextQuestion();
      }, 900);
    } catch {
      setFeedbackMsg('Erreur lors de l’envoi.');
    } finally {
      setSubmitting(false);
    }
  };


  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryRose} />
      </View>
    );
  }

  const gameById = {};
  gamesList.forEach((g) => {
    gameById[g.id] = g;
  });
  const usedIds = new Set();
  const sections = SECTIONS.map((sec) => ({
    title: sec.title,
    games: sec.ids.map((id) => gameById[id]).filter(Boolean),
  }));
  sections.forEach((sec) => sec.games.forEach((g) => usedIds.add(g.id)));
  const others = gamesList.filter((g) => !usedIds.has(g.id));
  if (others.length) sections.push({ title: '✨ Autres jeux', games: others });

  const selectedMeta = GAME_META[selectedGame?.id] || DEFAULT_META;

  const renderGameCard = (game, idx) => {
    const meta = GAME_META[game.id] || DEFAULT_META;
    return (
      <FadeSlideIn key={game.id} delay={Math.min(idx * 50, 250)} style={styles.tileWrap}>
        <TouchableOpacity activeOpacity={0.85} onPress={() => openGameModal(game)}>
          <LinearGradient
            colors={meta.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.gameTile}
          >
            <View style={styles.tileEmojiCircle}>
              <Text style={styles.tileEmoji}>{GAME_EMOJI[game.id] || '❤️'}</Text>
            </View>
            <Text style={styles.tileTitle} numberOfLines={2}>
              {game.title}
            </Text>
            <Text style={styles.tileHint} numberOfLines={2}>
              {meta.hint}
            </Text>
            <View style={styles.tilePlay}>
              <Text style={styles.tilePlayText}>Jouer</Text>
              <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
            </View>
          </LinearGradient>
        </TouchableOpacity>
      </FadeSlideIn>
    );
  };

  return (
    <View style={styles.container}>
      <AmbientFloatingParticles />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Jeux à deux 💞</Text>
          <Text style={styles.subtitle}>Joue avec ton Bae. C’est simple : une question, deux réponses.</Text>
        </View>

        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'games' && styles.tabBtnActive]}
            onPress={() => setActiveTab('games')}
          >
            <Text style={[styles.tabBtnText, activeTab === 'games' && styles.tabBtnTextActive]}>🎲 Jouer</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'answers' && styles.tabBtnActive]}
            onPress={() => {
              setActiveTab('answers');
              fetchSessions();
            }}
          >
            <Text style={[styles.tabBtnText, activeTab === 'answers' && styles.tabBtnTextActive]}>
              💌 Réponses{groupedAnswers.length ? ` (${groupedAnswers.length})` : ''}
            </Text>
            {unansweredFromPartner > 0 && <View style={styles.tabDot} />}
          </TouchableOpacity>
        </View>

        {activeTab === 'games' ? (
          <>
            {/* Gros bouton principal : un seul geste pour jouer */}
            <TouchableOpacity activeOpacity={0.9} onPress={openQuickRandomGame}>
              <LinearGradient
                colors={['#F2A7C6', '#C084FC', '#818CF8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.hero}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroTitle}>Jouer tout de suite</Text>
                  <Text style={styles.heroSub}>On choisit une question pour vous. Un seul clic !</Text>
                  <View style={styles.heroBtn}>
                    <Ionicons name="play" size={15} color="#17151C" />
                    <Text style={styles.heroBtnText}>C’est parti</Text>
                  </View>
                </View>
                <PulseView mode="heartbeat">
                  <Text style={styles.heroEmoji}>🎲</Text>
                </PulseView>
              </LinearGradient>
            </TouchableOpacity>

            {/* Comment ça marche, en 3 étapes */}
            <View style={styles.stepsRow}>
              {STEPS.map((st) => (
                <View key={st.n} style={styles.stepItem}>
                  <View style={styles.stepNum}>
                    <Text style={styles.stepNumText}>{st.n}</Text>
                  </View>
                  <Text style={styles.stepLabel}>{st.label}</Text>
                </View>
              ))}
            </View>

            {unansweredFromPartner > 0 && (
              <TouchableOpacity activeOpacity={0.85} onPress={() => setActiveTab('answers')}>
                <PulseView mode="breathe">
                  <View style={styles.partnerBanner}>
                    <Text style={{ fontSize: 22 }}>💌</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.partnerBannerTitle}>
                        Ton Bae t’attend ! ({unansweredFromPartner})
                      </Text>
                      <Text style={styles.partnerBannerSub}>Touche ici pour lui répondre</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color="#FFF9F7" />
                  </View>
                </PulseView>
              </TouchableOpacity>
            )}

            {sections.map((sec) => (
              <View key={sec.title} style={{ marginTop: 22 }}>
                <Text style={styles.sectionTitle}>{sec.title}</Text>
                <View style={styles.gridTwoCol}>{sec.games.map((g, i) => renderGameCard(g, i))}</View>
              </View>
            ))}
          </>
        ) : (
          <View style={{ gap: 12 }}>
            <Text style={styles.expiryNote}>⏳ Les réponses disparaissent après 24h</Text>
            {groupedAnswers.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={{ fontSize: 40, marginBottom: 8 }}>💌</Text>
                <Text style={styles.emptyTitle}>Rien pour l’instant</Text>
                <Text style={styles.emptySub}>Joue à un jeu : vos réponses apparaîtront ici, côte à côte.</Text>
                <TouchableOpacity style={styles.emptyBtn} onPress={() => setActiveTab('games')}>
                  <Text style={styles.emptyBtnText}>🎲 Lancer un jeu</Text>
                </TouchableOpacity>
              </View>
            ) : (
              groupedAnswers.map((group) => {
                const iAnswered = group.answers.some((a) => String(a.user?.id) === String(user?.id));
                const gm = GAME_META[group.gameType] || DEFAULT_META;
                return (
                  <View key={group.key} style={styles.answerCard}>
                    <LinearGradient colors={gm.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.answerBadge}>
                      <Text style={styles.answerGameBadge}>
                        {GAME_EMOJI[group.gameType] || '❤️'} {group.gameTitle}
                      </Text>
                    </LinearGradient>
                    <Text style={styles.answerQuestion}>
                      « {group.question?.question_text || 'Question'} »
                    </Text>

                    <View style={{ gap: 8, marginTop: 12 }}>
                      {group.answers.map((ans) => {
                        const isMe = String(ans.user?.id) === String(user?.id);
                        const authorName =
                          ans.user?.profile?.nickname || ans.user?.first_name || ans.user?.username || 'Bae';
                        const isHiddenSecret = group.gameType === 'guess_my_answer' && !isMe && !iAnswered;
                        return (
                          <View
                            key={String(ans.id)}
                            style={[styles.singleAnswerBox, isMe ? styles.myAnswerBox : styles.partnerAnswerBox]}
                          >
                            <Text style={[styles.authorLabel, isMe ? { color: COLORS.primaryRose } : { color: '#A78BFA' }]}>
                              {isMe ? 'Moi' : `❤️ ${authorName}`}
                            </Text>
                            {isHiddenSecret ? (
                              <Text style={{ color: COLORS.textSecondary, fontSize: 13, fontStyle: 'italic' }}>
                                🔒 Caché ! Réponds d’abord pour voir sa réponse.
                              </Text>
                            ) : (
                              <>
                                <Text style={styles.answerContent}>{ans.answer_text}</Text>
                                {!!ans.partner_guess && (
                                  <Text style={styles.guessContent}>🔮 Devait deviner : {ans.partner_guess}</Text>
                                )}
                              </>
                            )}
                          </View>
                        );
                      })}
                    </View>

                    {!iAnswered && (
                      <TouchableOpacity style={styles.replyBtn} onPress={() => openReplyToPartnerQuestion(group)}>
                        <Text style={styles.replyBtnText}>Répondre 💬</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Fenêtre de jeu */}
      <Modal visible={!!selectedGame} animationType="slide" transparent onRequestClose={() => setSelectedGame(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <LinearGradient
              colors={selectedMeta.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.modalHeader}
            >
              <Text style={styles.modalGameType} numberOfLines={1}>
                {GAME_EMOJI[selectedGame?.id] || '❤️'} {selectedGame?.title}
              </Text>
              {playedCount > 0 && (
                <View style={styles.counterChip}>
                  <Text style={styles.counterChipText}>🔥 {playedCount}</Text>
                </View>
              )}
              <TouchableOpacity onPress={() => setSelectedGame(null)} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </LinearGradient>

            <View style={styles.modalBody}>
              <Text style={styles.howText}>{selectedMeta.how}</Text>

              {!!feedbackMsg && (
                <Text style={[styles.feedback, { color: feedbackMsg.startsWith('✅') ? '#4ADE80' : '#FCA5A5' }]}>
                  {feedbackMsg}
                </Text>
              )}

              {fetchingQuestion ? (
                <View style={styles.modalLoading}>
                  <ActivityIndicator size="large" color={COLORS.primaryRose} />
                </View>
              ) : currentQuestion ? (
                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  <View style={[styles.questionBox, { borderColor: selectedMeta.colors[1] }]}>
                    <Text style={styles.questionText}>« {currentQuestion.question_text} »</Text>
                  </View>

                  {currentQuestion.options && currentQuestion.options.length > 0 ? (
                    <View style={styles.optionsList}>
                      {currentQuestion.options.map((opt, idx) => (
                        <TouchableOpacity
                          key={idx}
                          style={styles.optionButton}
                          onPress={() => submitAnswer(opt)}
                          disabled={submitting}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.optionText}>{opt}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : (
                    <View style={styles.freeFormAnswer}>
                      <TextInput
                        style={styles.textInput}
                        placeholder="Écris ta réponse ici..."
                        placeholderTextColor={COLORS.textMuted}
                        value={answerText}
                        onChangeText={setAnswerText}
                        multiline
                      />

                      {selectedGame?.id === 'guess_my_answer' && (
                        <TextInput
                          style={styles.textInput}
                          placeholder="Et que penses-tu que ton Bae va répondre ?"
                          placeholderTextColor={COLORS.textMuted}
                          value={partnerGuess}
                          onChangeText={setPartnerGuess}
                        />
                      )}

                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => submitAnswer()}
                        disabled={submitting || !answerText.trim()}
                        style={{ opacity: !answerText.trim() ? 0.5 : 1 }}
                      >
                        <LinearGradient
                          colors={selectedMeta.colors}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={styles.submitBtn}
                        >
                          {submitting ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Text style={styles.submitBtnText}>Envoyer ❤️</Text>
                          )}
                        </LinearGradient>
                      </TouchableOpacity>
                    </View>
                  )}

                  <TouchableOpacity style={styles.skipBtn} onPress={nextQuestion} activeOpacity={0.8}>
                    <Ionicons name="shuffle" size={16} color={COLORS.textSecondary} />
                    <Text style={styles.skipBtnText}>Autre question</Text>
                  </TouchableOpacity>
                </ScrollView>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      <FloatingHeartsBurst triggerKey={celebrateKey} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.deepBlack },
  scrollContent: { padding: 18, paddingTop: 54, paddingBottom: 50 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.deepBlack },
  header: { marginBottom: 16 },
  title: { fontSize: 30, fontWeight: '900', color: COLORS.primaryRose },
  subtitle: { fontSize: 14, color: COLORS.textSecondary, marginTop: 4, lineHeight: 20 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  tabBtn: { flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  tabBtnActive: { backgroundColor: COLORS.primaryRose },
  tabBtnText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '800' },
  tabBtnTextActive: { color: COLORS.deepBlack },
  tabDot: {
    position: 'absolute',
    top: 8,
    right: 14,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.accentHeart,
  },
  hero: {
    borderRadius: 26,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroTitle: { color: '#17151C', fontSize: 23, fontWeight: '900' },
  heroSub: { color: 'rgba(23,21,28,0.8)', fontSize: 13.5, fontWeight: '600', marginTop: 4, lineHeight: 19 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    backgroundColor: '#FFF9F7',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 14,
  },
  heroBtnText: { color: '#17151C', fontSize: 14, fontWeight: '900' },
  heroEmoji: { fontSize: 64 },
  stepsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 8,
  },
  stepItem: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primaryRose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: COLORS.deepBlack, fontSize: 12, fontWeight: '900' },
  stepLabel: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  partnerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 77, 109, 0.18)',
    borderColor: COLORS.accentHeart,
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 14,
    marginTop: 16,
  },
  partnerBannerTitle: { color: '#FFF9F7', fontSize: 15, fontWeight: '900' },
  partnerBannerSub: { color: COLORS.textSecondary, fontSize: 12.5, marginTop: 2 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '900', marginBottom: 12 },
  gridTwoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  tileWrap: { width: '48.5%' },
  gameTile: {
    borderRadius: 22,
    padding: 14,
    minHeight: 168,
  },
  tileEmojiCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  tileEmoji: { fontSize: 25 },
  tileTitle: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900', lineHeight: 19 },
  tileHint: { color: 'rgba(255,255,255,0.88)', fontSize: 12, fontWeight: '600', marginTop: 4, lineHeight: 16 },
  tilePlay: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 5,
    marginTop: 12,
  },
  tilePlayText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  expiryNote: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center' },
  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 4 },
  emptySub: { color: COLORS.textSecondary, fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  emptyBtn: { backgroundColor: COLORS.primaryRose, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 11, marginTop: 16 },
  emptyBtnText: { color: COLORS.deepBlack, fontSize: 14, fontWeight: '900' },
  answerCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  answerBadge: { alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 5, marginBottom: 10 },
  answerGameBadge: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  answerQuestion: { color: COLORS.textPrimary, fontSize: 15.5, fontWeight: '700', lineHeight: 22 },
  singleAnswerBox: { borderRadius: 14, padding: 12, borderWidth: 1 },
  myAnswerBox: { backgroundColor: 'rgba(242,167,198,0.08)', borderColor: 'rgba(242,167,198,0.25)' },
  partnerAnswerBox: { backgroundColor: 'rgba(167,139,250,0.1)', borderColor: 'rgba(167,139,250,0.35)' },
  authorLabel: { fontSize: 12, fontWeight: '800', marginBottom: 3 },
  answerContent: { color: COLORS.textPrimary, fontSize: 14, lineHeight: 19 },
  guessContent: { color: COLORS.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 4 },
  replyBtn: { backgroundColor: COLORS.primaryRose, borderRadius: 14, paddingVertical: 11, alignItems: 'center', marginTop: 12 },
  replyBtnText: { color: COLORS.deepBlack, fontSize: 14, fontWeight: '900' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '88%',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 10,
  },
  modalGameType: { fontSize: 19, fontWeight: '900', color: '#FFFFFF', flex: 1 },
  counterChip: { backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  counterChipText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 20, paddingBottom: 26 },
  howText: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 18, textAlign: 'center', marginBottom: 14 },
  feedback: { fontSize: 14, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  modalLoading: { paddingVertical: 40, alignItems: 'center' },
  questionBox: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 20,
    paddingVertical: 24,
    paddingHorizontal: 18,
    marginBottom: 16,
    borderWidth: 1.5,
  },
  questionText: { fontSize: 19, fontWeight: '800', color: COLORS.textPrimary, lineHeight: 27, textAlign: 'center' },
  optionsList: { gap: 10, marginBottom: 8 },
  optionButton: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: COLORS.surfaceBorder,
  },
  optionText: { color: COLORS.textPrimary, fontSize: 15.5, fontWeight: '700', textAlign: 'center' },
  freeFormAnswer: { marginBottom: 6 },
  textInput: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 16,
    padding: 14,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    minHeight: 56,
    marginBottom: 12,
  },
  submitBtn: { borderRadius: 16, height: 52, justifyContent: 'center', alignItems: 'center' },
  submitBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 14,
    marginTop: 4,
  },
  skipBtnText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '700' },
});
