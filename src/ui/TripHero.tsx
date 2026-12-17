import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AlbumState } from '../core';
import { sceneFor, Scrim, TravelScene } from './art/Scenes';
import { IconName, PressableScale } from './components';
import { radius, space } from './theme';

/** A round, frosted button that reads on any scene. */
export function HeroButton(props: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <PressableScale
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      hitSlop={6}
      scaleTo={0.88}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(6, 22, 26, 0.32)', alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={props.icon} size={22} color="#fff" />
    </PressableScale>
  );
}

/** The trip's scene as a header "photo", with the title over it. */
export function TripHero(props: {
  trip: AlbumState;
  subtitle?: string;
  onBack: () => void;
  onTitlePress?: () => void;
  right?: React.ReactNode;
  height?: number;
  children?: React.ReactNode;
}) {
  const { trip } = props;
  return (
    <View style={{ height: props.height ?? 168, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl, overflow: 'hidden' }}>
      <TravelScene kind={sceneFor(trip.name, trip.id)} animated />
      <Scrim from={0} to={0.62} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.md }}>
        <HeroButton icon="chevron-back" label="Back" onPress={props.onBack} />
        <View style={{ flexDirection: 'row', gap: space.sm }}>{props.right}</View>
      </View>
      <Pressable onPress={props.onTitlePress} disabled={!props.onTitlePress} style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 2 }}>
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800', letterSpacing: -0.5, textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 8 }} numberOfLines={1}>
          {trip.name}
        </Text>
        {props.subtitle ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: 14, fontWeight: '500' }} numberOfLines={1}>
              {props.subtitle}
            </Text>
            {props.onTitlePress ? <Ionicons name="chevron-forward" size={14} color="rgba(255,255,255,0.88)" /> : null}
          </View>
        ) : null}
        {props.children}
      </Pressable>
    </View>
  );
}
