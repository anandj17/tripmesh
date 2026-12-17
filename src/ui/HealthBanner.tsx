import React, { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { offlineNetwork } from '../rn/offlineNetwork';
import { Banner } from './components';
import type { Issue } from './health';
import type { Nav } from './nav';
import { colors, space } from './theme';

/** Shows the most serious connection problem (and lets you expand the rest). */
export function HealthBanner(props: { issues: Issue[]; nav: Nav }) {
  const [expanded, setExpanded] = useState(false);
  if (props.issues.length === 0) return null;
  const shown = expanded ? props.issues : props.issues.slice(0, 1);

  const run = (i: Issue) => {
    switch (i.action?.kind) {
      case 'openSettings':
        void Linking.openSettings();
        break;
      case 'network':
        props.nav.push({ name: 'network' });
        break;
      case 'diagnostics':
        props.nav.push({ name: 'diagnostics' });
        break;
      case 'dismissWarning':
        offlineNetwork.clearWarning();
        break;
    }
  };

  return (
    <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>
      {shown.map((i) => (
        <Banner
          key={i.id}
          tone={i.tone}
          title={i.title}
          body={i.body}
          action={i.action ? { label: i.action.label, onPress: () => run(i) } : undefined}
        />
      ))}
      {props.issues.length > 1 ? (
        <Pressable onPress={() => setExpanded((e) => !e)} hitSlop={8}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>
            {expanded ? 'Show less' : `${props.issues.length - 1} more connection ${props.issues.length === 2 ? 'issue' : 'issues'}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
