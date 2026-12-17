import React from 'react';
import { ScrollView, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { encodeInvite, SyncEngine } from '../core';
import { sceneFor, Scrim, TravelScene } from './art/Scenes';
import { Button, FadeIn, Header } from './components';
import { plural } from './format';
import type { Nav } from './nav';
import { colors, radius, shadow, space, type, ui } from './theme';

/** The trip invite, styled as a boarding pass: scan the code to board the trip. */
export function InviteScreen(props: { engine: SyncEngine; tripId: string; nav: Nav }) {
  const trip = props.engine.getAlbum(props.tripId);
  if (!trip) return null;
  const invite = encodeInvite({ albumId: trip.id, name: trip.name, key: trip.key });
  const members = Object.keys(trip.members).length;
  return (
    <View style={ui.screen}>
      <Header title="Invite to trip" onBack={props.nav.pop} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <FadeIn style={[{ backgroundColor: colors.card, borderRadius: radius.xl }, shadow.card]}>
          <View style={{ height: 120, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' }}>
            <TravelScene kind={sceneFor(trip.name, trip.id)} animated />
            <Scrim from={0.1} to={0.6} />
            <View style={{ position: 'absolute', top: space.md, left: space.lg, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="airplane" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 1.5 }}>BOARDING PASS</Text>
            </View>
            <Text style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.md, color: '#fff', fontSize: 22, fontWeight: '800', letterSpacing: -0.4 }} numberOfLines={1}>
              {trip.name}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', padding: space.lg, gap: space.lg }}>
            <PassField label="Passengers" value={plural(members, 'member')} />
            <PassField label="Boarding" value="Scan to join" />
          </View>
          <Perforation />
          <View style={{ alignItems: 'center', padding: space.lg, paddingTop: space.md, gap: space.md }}>
            <QRCode value={invite} size={220} ecl="M" color={colors.text} />
            <Text style={[type.caption, { textAlign: 'center' }]}>On their phone: TripMesh › Join › scan this code</Text>
          </View>
        </FadeIn>
        <View style={{ flexDirection: 'row', gap: space.sm, backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: space.md }}>
          <Ionicons name="key-outline" size={18} color={colors.warning} />
          <Text style={{ flex: 1, fontSize: 14, color: colors.textSoft }}>
            This code is the key to the trip. Anyone who has it can see everything in the trip, so share it only with your group.
          </Text>
        </View>
        <Button title="Share invite link" kind="secondary" icon="share-outline" onPress={() => Share.share({ message: invite })} />
      </ScrollView>
    </View>
  );
}

function PassField(props: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={type.label}>{props.label}</Text>
      <Text style={[type.heading, { fontSize: 16 }]}>{props.value}</Text>
    </View>
  );
}

/** The tear line of a ticket: notches cut into both edges and a dashed rule between. */
function Perforation() {
  return (
    <View style={{ height: 24, justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.bg }} />
      <View style={{ position: 'absolute', right: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.bg }} />
      <View style={{ marginHorizontal: 20, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.border }} />
    </View>
  );
}
