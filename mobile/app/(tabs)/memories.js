import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  FlatList,
  Dimensions,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Video, ResizeMode } from 'expo-av';
import api, { appendImageToFormData, resolveMediaUrl } from '../../src/services/api';
import { downloadMediaFile } from '../../src/services/downloadMedia';
import { COLORS } from '../../src/theme/colors';

const { width } = Dimensions.get('window');
const COLUMN_WIDTH = (width - 52) / 2;

export default function MemoriesScreen() {
  const [memories, setMemories] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'albums'

  // Add memory modal state
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [memoryDate, setMemoryDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Detail Modal & Fullscreen Lightbox
  const [selectedMemory, setSelectedMemory] = useState(null);
  const [fullscreenMemory, setFullscreenMemory] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [commentText, setCommentText] = useState('');
  const [detailError, setDetailError] = useState('');

  const handleDownloadMemory = async (mem) => {
    if (!mem?.media_file) return;
    setDownloading(true);
    setDownloadStatus('');
    try {
      const url = resolveMediaUrl(mem.media_file);
      const slug = (mem.title || 'souvenir')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'souvenir';
      const ext = mem.media_type === 'video' ? 'mp4' : 'jpg';
      await downloadMediaFile(url, `manakbae-${slug}.${ext}`);
      setDownloadStatus('Téléchargement lancé ✅');
      setTimeout(() => setDownloadStatus(''), 3000);
    } catch {
      setDownloadStatus('Impossible de télécharger.');
    } finally {
      setDownloading(false);
    }
  };

  const PERSONAL_GALLERY_TAG = '__GALERIE_PERSONNELLE__';

  const fetchMemories = useCallback(async () => {
    try {
      const [memRes, albRes] = await Promise.all([
        api.get('/memories/items/'),
        api.get('/memories/albums/'),
      ]);
      const allAlbums = albRes.data.results || albRes.data || [];
      const personalAlbum = allAlbums.find((a) => a.title === PERSONAL_GALLERY_TAG);
      const personalAlbumId = personalAlbum ? String(personalAlbum.id) : null;
      const allItems = memRes.data.results || memRes.data || [];
      const onlyMemories = allItems.filter(
        (m) =>
          m.location !== PERSONAL_GALLERY_TAG &&
          (!personalAlbumId || String(m.album) !== personalAlbumId)
      );
      const visibleAlbums = allAlbums.filter((a) => a.title !== PERSONAL_GALLERY_TAG);
      setMemories(onlyMemories);
      setAlbums(visibleAlbums);
      AsyncStorage
        .setItem('memories_cache_v1', JSON.stringify({ memories: onlyMemories, albums: visibleAlbums }))
        .catch(() => {});
    } catch (e) {
      console.warn('Failed to load memories:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Affiche tout de suite la dernière version connue, puis rafraîchit en arrière-plan.
    AsyncStorage
      .getItem('memories_cache_v1')
      .then((raw) => {
        if (!raw) return;
        const cached = JSON.parse(raw);
        if (Array.isArray(cached.memories)) {
          setMemories(cached.memories);
          setAlbums(Array.isArray(cached.albums) ? cached.albums : []);
          setLoading(false);
        }
      })
      .catch(() => {});
    fetchMemories();
  }, [fetchMemories]);

  const pickMedia = async () => {
    setModalError('');
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Accès à la galerie nécessaire.');
        return;
      }
    }

    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: Platform.OS !== 'web',
        quality: 0.85,
      });

      if (!res.canceled && res.assets && res.assets[0]) {
        setSelectedAsset(res.assets[0]);
      }
    } catch (e) {
      setModalError('Impossible d’ouvrir la galerie.');
    }
  };

  const handleCreateMemory = async () => {
    setModalError('');
    if (!title.trim() || !selectedAsset) {
      const msg = 'Veuillez sélectionner une photo ou vidéo et renseigner un titre.';
      setModalError(msg);
      if (Platform.OS !== 'web') Alert.alert('Champs requis', msg);
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      formData.append('location', location.trim());
      formData.append('memory_date', memoryDate);
      const isVideo = selectedAsset.type === 'video' || (selectedAsset.mimeType || '').startsWith('video/');
      formData.append('media_type', isVideo ? 'video' : 'image');
      await appendImageToFormData(
        formData,
        'media_file',
        selectedAsset,
        isVideo ? 'video.mp4' : 'memory.jpg'
      );

      await api.post('/memories/items/', formData);
      setAddModalVisible(false);
      setTitle('');
      setDescription('');
      setLocation('');
      setSelectedAsset(null);
      setModalError('');
      fetchMemories();
    } catch (e) {
      const errData = e?.response?.data;
      const msg =
        (typeof errData === 'string' && errData) ||
        errData?.detail ||
        errData?.media_file?.[0] ||
        errData?.memory_date?.[0] ||
        'Impossible d’enregistrer ce souvenir.';
      setModalError(msg);
      if (Platform.OS !== 'web') Alert.alert('Erreur', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || !selectedMemory) return;
    setDetailError('');
    try {
      await api.post('/memories/comments/', {
        memory: selectedMemory.id,
        content: commentText.trim(),
      });
      setCommentText('');
      // Refresh memory detail
      const res = await api.get(`/memories/items/${selectedMemory.id}/`);
      setSelectedMemory(res.data);
      fetchMemories();
    } catch (e) {
      const msg = 'Impossible d’ajouter le commentaire.';
      setDetailError(msg);
      if (Platform.OS !== 'web') Alert.alert('Erreur', msg);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={COLORS.primaryRose} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Nos Souvenirs 📸</Text>
          <Text style={styles.subtitle}>Les plus beaux moments de notre histoire</Text>
        </View>
        <TouchableOpacity style={styles.addButton} onPress={() => setAddModalVisible(true)}>
          <Ionicons name="add" size={24} color={COLORS.deepBlack} />
        </TouchableOpacity>
      </View>

      {/* Grid of Memories */}
      <FlatList
        data={memories}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={styles.columnWrapper}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.memoryCard}
            onPress={() => {
              setDetailError('');
              setSelectedMemory(item);
            }}
            activeOpacity={0.85}
          >
            {item.media_type === 'video' ? (
              <View style={[styles.cardImage, { position: 'relative', backgroundColor: '#1E1420', overflow: 'hidden' }]}>
                {Platform.OS === 'web' ? (
                  <video
                    src={`${resolveMediaUrl(item.media_file)}#t=0.1`}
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
                    source={{ uri: resolveMediaUrl(item.media_file) }}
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
                    backgroundColor: 'rgba(0,0,0,0.22)',
                  }}
                >
                  <Ionicons name="play-circle" size={38} color="rgba(255,255,255,0.92)" />
                </View>
              </View>
            ) : (
              <Image source={{ uri: resolveMediaUrl(item.media_file) }} style={styles.cardImage} />
            )}
            <View style={styles.cardInfo}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.cardDate}>{item.memory_date}</Text>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="images-outline" size={48} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>Aucun souvenir pour l’instant</Text>
            <Text style={styles.emptySubtitle}>Ajoutez vos premières photos ensemble !</Text>
          </View>
        }
      />

      {/* Add Memory Modal */}
      <Modal visible={addModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nouveau Souvenir ❤️</Text>
              <TouchableOpacity onPress={() => setAddModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {!!modalError && (
                <View style={{ backgroundColor: 'rgba(239,68,68,0.16)', borderColor: '#ef4444', borderWidth: 1, borderRadius: 12, padding: 10, marginBottom: 14 }}>
                  <Text style={{ color: '#fca5a5', fontSize: 13, textAlign: 'center' }}>{modalError}</Text>
                </View>
              )}
              <TouchableOpacity style={styles.pickerBox} onPress={pickMedia}>
                {selectedAsset ? (
                  <Image source={{ uri: selectedAsset.uri }} style={styles.previewImage} />
                ) : (
                  <View style={styles.pickerPlaceholder}>
                    <Ionicons name="cloud-upload-outline" size={36} color={COLORS.primaryRose} />
                    <Text style={styles.pickerText}>Choisir une photo ou vidéo</Text>
                  </View>
                )}
              </TouchableOpacity>

              <Text style={styles.inputLabel}>Titre du souvenir</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Notre première soirée à Gorée"
                placeholderTextColor={COLORS.textMuted}
                value={title}
                onChangeText={setTitle}
              />

              <Text style={styles.inputLabel}>Date (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="2024-05-12"
                placeholderTextColor={COLORS.textMuted}
                value={memoryDate}
                onChangeText={setMemoryDate}
              />

              <Text style={styles.inputLabel}>Lieu (optionnel)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Ex: Dakar, Sénégal"
                placeholderTextColor={COLORS.textMuted}
                value={location}
                onChangeText={setLocation}
              />

              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.textInput, { minHeight: 70 }]}
                placeholder="Racontez ce moment inoubliable..."
                placeholderTextColor={COLORS.textMuted}
                value={description}
                onChangeText={setDescription}
                multiline
              />

              <TouchableOpacity
                style={styles.saveButton}
                onPress={handleCreateMemory}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.deepBlack} />
                ) : (
                  <Text style={styles.saveButtonText}>Enregistrer dans notre album</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Memory Detail Modal with Comments */}
      <Modal visible={!!selectedMemory} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '90%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedMemory?.title}</Text>
              <TouchableOpacity onPress={() => setSelectedMemory(null)}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {selectedMemory && (
                <>
                  {selectedMemory.media_type === 'video' && Platform.OS === 'web' ? (
                    <video
                      src={resolveMediaUrl(selectedMemory.media_file)}
                      controls
                      playsInline
                      style={{
                        width: '100%',
                        maxHeight: 280,
                        borderRadius: 16,
                        marginBottom: 12,
                        backgroundColor: '#000',
                      }}
                    />
                  ) : (
                    <TouchableOpacity
                      activeOpacity={0.9}
                      onPress={() => setFullscreenMemory(selectedMemory)}
                      style={{ position: 'relative', marginBottom: 12 }}
                    >
                      <Image
                        source={{ uri: resolveMediaUrl(selectedMemory.media_file) }}
                        style={[styles.detailImage, { marginBottom: 0 }]}
                      />
                      <View
                        style={{
                          position: 'absolute',
                          bottom: 10,
                          right: 10,
                          backgroundColor: 'rgba(0,0,0,0.68)',
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 12,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <Ionicons name="expand-outline" size={14} color="#fff" />
                        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Voir en entier</Text>
                      </View>
                    </TouchableOpacity>
                  )}

                  {/* Fullscreen & Download quick bar */}
                  <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                    {selectedMemory.media_type !== 'video' && (
                      <TouchableOpacity
                        style={{
                          flex: 1,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          backgroundColor: COLORS.surfaceElevated,
                          borderRadius: 12,
                          paddingVertical: 10,
                          borderWidth: 1,
                          borderColor: COLORS.surfaceBorder,
                        }}
                        onPress={() => setFullscreenMemory(selectedMemory)}
                      >
                        <Ionicons name="expand-outline" size={16} color={COLORS.primaryRose} />
                        <Text style={{ color: COLORS.textPrimary, fontSize: 13, fontWeight: '700' }}>Plein écran</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        backgroundColor: COLORS.primaryRose,
                        borderRadius: 12,
                        paddingVertical: 10,
                      }}
                      onPress={() => handleDownloadMemory(selectedMemory)}
                      disabled={downloading}
                    >
                      {downloading ? (
                        <ActivityIndicator size="small" color={COLORS.deepBlack} />
                      ) : (
                        <>
                          <Ionicons name="download-outline" size={16} color={COLORS.deepBlack} />
                          <Text style={{ color: COLORS.deepBlack, fontSize: 13, fontWeight: '800' }}>Télécharger</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  {!!downloadStatus && (
                    <Text style={{ color: '#86efac', fontSize: 12, textAlign: 'center', marginBottom: 10, fontWeight: '600' }}>
                      {downloadStatus}
                    </Text>
                  )}
                  {!!detailError && (
                    <Text style={{ color: '#fca5a5', fontSize: 12, marginBottom: 8 }}>{detailError}</Text>
                  )}
                  <Text style={styles.detailDate}>
                    🗓️ {selectedMemory.memory_date} {selectedMemory.location ? `• 📍 ${selectedMemory.location}` : ''}
                  </Text>
                  {selectedMemory.description ? (
                    <Text style={styles.detailDescription}>{selectedMemory.description}</Text>
                  ) : null}

                  {/* Comments section */}
                  <Text style={styles.commentsHeading}>Mots doux ({selectedMemory.comments?.length || 0})</Text>
                  {selectedMemory.comments?.map((c) => (
                    <View key={c.id} style={styles.commentItem}>
                      <Text style={styles.commentAuthor}>{c.user.username}</Text>
                      <Text style={styles.commentContent}>{c.content}</Text>
                    </View>
                  ))}

                  <View style={styles.commentInputRow}>
                    <TextInput
                      style={styles.commentInput}
                      placeholder="Laisser un mot tendre..."
                      placeholderTextColor={COLORS.textMuted}
                      value={commentText}
                      onChangeText={setCommentText}
                    />
                    <TouchableOpacity style={styles.sendCommentBtn} onPress={handleAddComment}>
                      <Ionicons name="heart" size={18} color={COLORS.deepBlack} />
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Fullscreen Photo Lightbox Modal */}
      <Modal visible={!!fullscreenMemory} animationType="fade" transparent>
        <View style={{ flex: 1, backgroundColor: '#000000' }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingTop: Platform.OS === 'ios' ? 54 : 24,
              paddingBottom: 14,
              backgroundColor: 'rgba(0,0,0,0.85)',
            }}
          >
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800' }} numberOfLines={1}>
                {fullscreenMemory?.title || 'Souvenir'}
              </Text>
              {!!fullscreenMemory?.memory_date && (
                <Text style={{ color: COLORS.primaryRose, fontSize: 12, marginTop: 2 }}>
                  {fullscreenMemory.memory_date}
                </Text>
              )}
            </View>
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: COLORS.primaryRose,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                marginRight: 10,
              }}
              onPress={() => handleDownloadMemory(fullscreenMemory)}
              disabled={downloading}
            >
              <Ionicons name="download-outline" size={16} color={COLORS.deepBlack} />
              <Text style={{ color: COLORS.deepBlack, fontSize: 12, fontWeight: '800' }}>Télécharger</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: 'rgba(255,255,255,0.16)',
                justifyContent: 'center',
                alignItems: 'center',
              }}
              onPress={() => setFullscreenMemory(null)}
            >
              <Ionicons name="close" size={22} color="#fff" />
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 8 }}>
            {fullscreenMemory && (
              <Image
                source={{ uri: resolveMediaUrl(fullscreenMemory.media_file) }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="contain"
              />
            )}
          </View>

          {!!downloadStatus && (
            <View style={{ paddingBottom: 24, alignItems: 'center' }}>
              <Text style={{ color: '#86efac', fontSize: 13, fontWeight: '700' }}>{downloadStatus}</Text>
            </View>
          )}
        </View>
      </Modal>
    </View>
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
    backgroundColor: COLORS.deepBlack,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 54,
    paddingBottom: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.primaryRose,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primaryRose,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 18,
    paddingBottom: 40,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  memoryCard: {
    width: COLUMN_WIDTH,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  cardImage: {
    width: '100%',
    height: 140,
    backgroundColor: COLORS.surfaceElevated,
  },
  cardInfo: {
    padding: 12,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardDate: {
    fontSize: 11,
    color: COLORS.primaryRose,
    marginTop: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 14,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 24,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.primaryRose,
  },
  pickerBox: {
    height: 160,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    overflow: 'hidden',
  },
  pickerPlaceholder: {
    alignItems: 'center',
  },
  pickerText: {
    marginTop: 8,
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  inputLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  saveButton: {
    backgroundColor: COLORS.primaryRose,
    borderRadius: 14,
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },
  saveButtonText: {
    color: COLORS.deepBlack,
    fontSize: 15,
    fontWeight: '700',
  },
  detailImage: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    marginBottom: 14,
  },
  detailDate: {
    fontSize: 13,
    color: COLORS.primaryRose,
    marginBottom: 8,
  },
  detailDescription: {
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 20,
    marginBottom: 20,
  },
  commentsHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  commentItem: {
    backgroundColor: COLORS.surfaceElevated,
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  commentAuthor: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryRose,
    marginBottom: 2,
  },
  commentContent: {
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 8,
  },
  commentInput: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    color: COLORS.textPrimary,
  },
  sendCommentBtn: {
    backgroundColor: COLORS.primaryRose,
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

