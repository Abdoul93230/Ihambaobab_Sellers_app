import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import apiClient, { TIMEOUTS } from '../config/api';

// Calcul serveur sur 30 jours : rechargé au plus une fois par heure
let cache = { at: 0, data: null };
const TTL = 60 * 60 * 1000;
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} F`;

/**
 * Vendeur Starter qui vend assez sur la marketplace :
 * « Avec le Pro, vous auriez économisé X F ce mois-ci » → écran Abonnement.
 */
export default function ProSavingsCard({ colors }) {
  const navigation = useNavigation();
  const [data, setData] = useState(cache.data);

  useEffect(() => {
    if (Date.now() - cache.at < TTL) return;
    let alive = true;
    apiClient
      .get('/api/seller/pro-savings', { timeout: TIMEOUTS?.SHORT })
      .then((r) => {
        const d = r.data?.data || null;
        cache = { at: Date.now(), data: d };
        if (alive) setData(d);
      })
      .catch(() => {}); // hors ligne : rien à afficher
    return () => { alive = false; };
  }, []);

  if (!data?.show) return null;

  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('Abonnement')}
      activeOpacity={0.85}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 12,
        padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#30A08B55', backgroundColor: '#30A08B12',
      }}
    >
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#30A08B22', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="trending-down" size={20} color="#30A08B" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>
          Avec le Pro, vous auriez économisé {fcfa(data.economieNette)}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 1 }}>
          Sur vos {fcfa(data.ventes)} de ventes marketplace des 30 derniers jours : commission {data.tauxPro} % au lieu de {data.tauxActuel} %, abonnement compris.
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
}
