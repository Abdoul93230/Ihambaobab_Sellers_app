/**
 * « Mon badge » : badge « Vendeur officiel Ihambaobab » à partager (WhatsApp, Facebook…)
 * en deux formats (carré et story), code vendeur et compteur de boutiques parrainées.
 * L'image est générée par le serveur : la même partout (app, portail web, admin).
 */
import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Linking, Share, Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import apiClient, { BACKEND_URL } from '../config/api';
import { useAuthStore } from '../stores/authStore';
import { useTheme } from '../context/ThemeContext';

const FORMATS = [
  { key: 'square', label: 'Carré', hint: 'Post Facebook, Instagram, WhatsApp', ratio: 1 },
  { key: 'story', label: 'Story', hint: 'Statut WhatsApp, story, TikTok', ratio: 1080 / 1920 },
];

export default function MonBadgeScreen() {
  const { colors } = useTheme();
  const seller = useAuthStore((st) => st.seller);
  const sellerId = seller?.id || seller?._id;
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [format, setFormat] = useState('square');
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    if (!sellerId) return;
    try {
      const r = await apiClient.get(`/seller/badge/${sellerId}`);
      setInfo(r.data?.data || null);
    } catch {
      Toast.show({ type: 'error', text1: 'Badge indisponible', text2: 'Vérifiez votre connexion et réessayez.' });
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const track = (channel) => {
    apiClient.post(`/seller/badge/${sellerId}/share`, { channel, platform: Platform.OS }).catch(() => {});
  };

  const imageUrl = info?.images ? `${BACKEND_URL}${info.images[format]}` : null;

  // Télécharge l'image dans le cache de l'app (nécessaire pour partager ou enregistrer)
  const downloadLocal = async () => {
    const target = `${FileSystem.cacheDirectory}badge-ihambaobab-${format}.png`;
    const res = await FileSystem.downloadAsync(`${imageUrl}?dl=1&src=app`, target);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    return res.uri;
  };

  const shareImage = async () => {
    setBusy('share');
    try {
      const uri = await downloadLocal();
      if (!(await Sharing.isAvailableAsync())) throw new Error('partage indisponible');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Partager mon badge' });
      track(`image_${format}`);
    } catch {
      Toast.show({ type: 'error', text1: 'Partage impossible', text2: 'Réessayez dans un instant.' });
    } finally {
      setBusy(null);
    }
  };

  const saveImage = async () => {
    setBusy('save');
    let uri = null;
    try {
      uri = await downloadLocal();
      // Enregistrer une image dans la galerie ne demande pas l'accès aux photos
      // (Android 10+). Si le téléphone refuse, on ouvre le partage du système,
      // qui propose « Enregistrer » ou l'envoi vers Google Photos.
      const MediaLibrary = require('expo-media-library/legacy');
      try {
        await MediaLibrary.saveToLibraryAsync(uri);
        track(`save_${format}`);
        Toast.show({ type: 'success', text1: 'Badge enregistré', text2: 'Retrouvez-le dans votre galerie.' });
      } catch {
        if (!(await Sharing.isAvailableAsync())) throw new Error('partage indisponible');
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Enregistrer mon badge' });
        track(`image_${format}`);
      }
    } catch {
      Toast.show({ type: 'error', text1: 'Enregistrement impossible', text2: 'Utilisez « Partager » puis « Enregistrer ».' });
    } finally {
      setBusy(null);
    }
  };

  const shareWhatsApp = async () => {
    const url = `whatsapp://send?text=${encodeURIComponent(info.shareText)}`;
    try {
      await Linking.openURL(url);
      track('whatsapp');
    } catch {
      await Share.share({ message: info.shareText });
      track('lien');
    }
  };

  const shareLink = async () => {
    try {
      const r = await Share.share({ message: info.shareText });
      if (r.action === Share.sharedAction) track('lien');
    } catch { /* annulé */ }
  };

  const copyCode = async () => {
    await Clipboard.setStringAsync(info.code);
    Toast.show({ type: 'success', text1: 'Code copié', text2: info.code });
  };

  if (loading) {
    return (
      <View style={[s.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color="#30A08B" />
      </View>
    );
  }

  if (!info) {
    return (
      <View style={[s.center, { backgroundColor: colors.bg }]}>
        <Text style={{ color: colors.textMuted }}>Badge indisponible pour le moment.</Text>
        <TouchableOpacity onPress={() => { setLoading(true); load(); }} style={[s.btn, { marginTop: 16 }]}>
          <Text style={s.btnText}>Réessayer</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const current = FORMATS.find((f) => f.key === format);
  const r = info.referrals || { validated: 0, pending: 0 };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor="#30A08B" />}
    >
      {info.isLive ? (
        <>
          <Text style={[s.lead, { color: colors.textMuted }]}>
            Partagez votre badge à vos clients : le QR code les amène directement dans votre boutique.
          </Text>

          <View style={[s.tabs, { backgroundColor: colors.bgHover }]}>
            {FORMATS.map((f) => (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFormat(f.key)}
                style={[s.tab, format === f.key && { backgroundColor: colors.bgCard }]}
              >
                <Text style={[s.tabText, { color: format === f.key ? '#30A08B' : colors.textMuted }]}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[s.formatHint, { color: colors.textMuted }]}>{current.hint}</Text>

          <View style={[s.previewWrap, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
            <Image
              source={{ uri: imageUrl }}
              style={{ width: format === 'story' ? '62%' : '100%', aspectRatio: current.ratio, borderRadius: 12 }}
              contentFit="contain"
              transition={200}
              placeholder={null}
            />
          </View>

          <View style={s.row2}>
            <TouchableOpacity style={[s.btn, s.flex1]} onPress={shareImage} disabled={!!busy}>
              {busy === 'share' ? <ActivityIndicator color="#fff" /> : <Ionicons name="share-social" size={18} color="#fff" />}
              <Text style={s.btnText}>Partager</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.btnOutline, s.flex1, { borderColor: '#30A08B' }]} onPress={saveImage} disabled={!!busy}>
              {busy === 'save' ? <ActivityIndicator color="#30A08B" /> : <Ionicons name="download-outline" size={18} color="#30A08B" />}
              <Text style={s.btnOutlineText}>Enregistrer</Text>
            </TouchableOpacity>
          </View>

          <View style={s.row2}>
            <TouchableOpacity style={[s.btnWa, s.flex1]} onPress={shareWhatsApp}>
              <Ionicons name="logo-whatsapp" size={18} color="#fff" />
              <Text style={s.btnText}>Lien sur WhatsApp</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.btnOutline, s.flex1, { borderColor: colors.border }]} onPress={shareLink}>
              <Ionicons name="link-outline" size={18} color={colors.text} />
              <Text style={[s.btnOutlineText, { color: colors.text }]}>Autre partage</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <View style={[s.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
          <Ionicons name="ribbon-outline" size={36} color="#B2905F" />
          <Text style={[s.cardTitle, { color: colors.text, marginTop: 8 }]}>Votre badge arrive bientôt</Text>
          <Text style={[s.cardText, { color: colors.textMuted }]}>
            Il sera disponible dès que votre boutique sera en ligne. Vous pourrez alors le partager sur WhatsApp, Facebook et ailleurs.
          </Text>
        </View>
      )}

      <View style={[s.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
        <Text style={[s.cardTitle, { color: colors.text }]}>Invitez d'autres commerçants</Text>
        <Text style={[s.cardText, { color: colors.textMuted }]}>
          Un commerçant qui ouvre sa boutique avec votre code est relié à vous. Il compte dès que sa boutique est validée.
        </Text>
        <TouchableOpacity onPress={copyCode} style={[s.codeBox, { borderColor: '#B2905F' }]}>
          <Text style={[s.codeLabel, { color: colors.textMuted }]}>Mon code vendeur</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={s.code}>{info.code}</Text>
            <Ionicons name="copy-outline" size={18} color="#B17236" />
          </View>
        </TouchableOpacity>
        <View style={s.stats}>
          <View style={s.stat}>
            <Text style={s.statValue}>{r.validated}</Text>
            <Text style={[s.statLabel, { color: colors.textMuted }]}>boutique{r.validated > 1 ? 's' : ''} parrainée{r.validated > 1 ? 's' : ''}</Text>
          </View>
          <View style={[s.statSep, { backgroundColor: colors.border }]} />
          <View style={s.stat}>
            <Text style={[s.statValue, { color: '#B2905F' }]}>{r.pending}</Text>
            <Text style={[s.statLabel, { color: colors.textMuted }]}>en attente de validation</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  lead: { fontSize: 14, lineHeight: 20, marginBottom: 14 },
  tabs: { flexDirection: 'row', borderRadius: 12, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
  tabText: { fontSize: 14, fontWeight: '700' },
  formatHint: { fontSize: 12, textAlign: 'center', marginTop: 6, marginBottom: 10 },
  previewWrap: { borderWidth: 1, borderRadius: 16, padding: 12, alignItems: 'center' },
  row2: { flexDirection: 'row', gap: 10, marginTop: 12 },
  flex1: { flex: 1 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#30A08B', borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16 },
  btnWa: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#25D366', borderRadius: 12, paddingVertical: 13 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  btnOutline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderRadius: 12, paddingVertical: 12 },
  btnOutlineText: { color: '#30A08B', fontWeight: '700', fontSize: 14 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginTop: 16, alignItems: 'stretch' },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardText: { fontSize: 13, lineHeight: 19, marginTop: 6 },
  codeBox: { marginTop: 14, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 12, padding: 12, alignItems: 'center' },
  codeLabel: { fontSize: 12 },
  code: { fontSize: 24, fontWeight: '800', color: '#B17236', letterSpacing: 2, marginTop: 2 },
  stats: { flexDirection: 'row', marginTop: 14, alignItems: 'center' },
  stat: { flex: 1, alignItems: 'center' },
  statSep: { width: 1, height: 36 },
  statValue: { fontSize: 26, fontWeight: '800', color: '#30A08B' },
  statLabel: { fontSize: 12, textAlign: 'center' },
});
