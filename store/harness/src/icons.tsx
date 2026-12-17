import React from 'react';
import { Text } from 'react-native';
import map from '../../../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
export function Ionicons(p: any) {
  const g = (map as any)[p.name];
  return <Text style={[{ fontFamily: 'Ionicons', fontSize: p.size ?? 12, color: p.color, lineHeight: p.size ?? 12 }, p.style]}>{g ? String.fromCodePoint(g) : ''}</Text>;
}
(Ionicons as any).font = {};
