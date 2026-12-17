import { Platform as RNPlatform } from 'react-native';
import type { Member, MemberCaps, Platform } from '../core';

/** How to get a group connected, from this phone's point of view. */
export interface Advice {
  title: string;
  body: string;
  /** host: start an offline network here; scan: scan a host's code; invite: show the trip code */
  action?: { kind: 'host' | 'scan' | 'invite' | 'showHost'; label: string };
}

export interface ConnectContext {
  me: Platform;
  others: Member[];
  /** deviceIds connected right now for this trip */
  connected: Set<string>;
  onWifi: boolean;
  /** offline network state on this phone */
  net: 'idle' | 'hosting' | 'joined';
  netName?: string;
  canHost: boolean;
  /** peers we found but couldn't reach (network blocks phone-to-phone traffic) */
  blocked: boolean;
}

export const myPlatform = (): Platform => (RNPlatform.OS === 'ios' ? 'ios' : 'android');

export const platformLabel = (p?: Platform) => (p === 'ios' ? 'iPhone' : p === 'android' ? 'Android' : 'Phone');

const names = (ms: Member[]) => {
  const n = ms.map((m) => m.name || 'someone');
  return n.length <= 2 ? n.join(' or ') : `${n.slice(0, 2).join(', ')} or another Android user`;
};

export function adviseConnection(c: ConnectContext): Advice | null {
  if (c.others.length === 0) {
    return {
      title: 'Invite your group',
      body: 'Show the trip code to your friends. They tap Join on their phone and scan it.',
      action: { kind: 'invite', label: 'Show trip code' },
    };
  }
  const missing = c.others.filter((m) => !c.connected.has(m.deviceId));
  if (missing.length === 0) return null;

  if (c.net === 'hosting') {
    return {
      title: `You're hosting “${c.netName}”`,
      body: 'Others scan your code to join the network and this trip. Keep TripMesh open.',
      action: { kind: 'showHost', label: 'Show code' },
    };
  }
  if (c.net === 'joined') {
    return {
      title: `On “${c.netName}”`,
      body: 'Waiting for the others. Make sure TripMesh is open on their phones too.',
    };
  }

  const androids = missing.filter((m) => m.platform === 'android');
  // Someone who syncs in the background only needs you to be around with the app open.
  const bg = missing.filter((m) => m.caps?.bgSync);
  if (bg.length > 0 && c.onWifi && !c.blocked) {
    return {
      title: `${names(bg)} ${bg.length === 1 ? 'syncs' : 'sync'} in the background`,
      body: 'Be on the same Wi-Fi (or their offline network) with TripMesh open, and you sync with them even if their phone is in their pocket.',
      action: c.me === 'ios' ? { kind: 'scan', label: "Scan a host's code" } : undefined,
    };
  }
  const iphones = missing.filter((m) => m.platform === 'ios');
  const unknown = missing.filter((m) => !m.platform);

  if (c.me === 'ios') {
    if (androids.length === 0 && unknown.length === 0) {
      return {
        title: 'iPhones connect by themselves',
        body: 'Open TripMesh on each iPhone and stay close. Keep Wi-Fi and Bluetooth switched on. No network is needed.',
      };
    }
    if (c.onWifi && !c.blocked) {
      return {
        title: 'Get on the same Wi-Fi',
        body: `Android phones connect over Wi-Fi. If there's no shared Wi-Fi, ask ${names(androids.length ? androids : unknown)} to tap Connect › Host on their phone, then scan their code.`,
        action: { kind: 'scan', label: "Scan a host's code" },
      };
    }
    return {
      title: androids.length ? `Ask ${names(androids)} to host` : 'Ask an Android phone to host',
      body: c.blocked
        ? "This Wi-Fi blocks phones from talking to each other. An Android phone can create a private network: they tap Connect › Host, and you scan their code."
        : 'With no shared Wi-Fi, an Android phone creates a private network: they tap Connect › Host, and you scan their code. No internet needed.',
      action: { kind: 'scan', label: "Scan a host's code" },
    };
  }

  // This phone is Android.
  if (c.onWifi && !c.blocked) {
    return {
      title: 'Get on the same Wi-Fi',
      body: 'Open TripMesh on everyone\'s phone on this Wi-Fi. No shared Wi-Fi? Host a private network and let the others scan your code.',
      action: c.canHost ? { kind: 'host', label: 'Host instead' } : undefined,
    };
  }
  return {
    title: c.blocked ? 'This Wi-Fi blocks phones from connecting' : 'Host a private network',
    body:
      (iphones.length || unknown.length) && !androids.length
        ? 'Your phone creates a Wi-Fi network (no internet needed). The iPhones scan your code to join it, and the trip at the same time.'
        : 'Your phone creates a Wi-Fi network (no internet needed). Others scan your code to join it, and the trip at the same time.',
    action: c.canHost ? { kind: 'host', label: 'Host network' } : { kind: 'scan', label: "Scan a host's code" },
  };
}

/** What a member's phone does for the group, e.g. "Syncs in the background · Nearby alerts". */
export function capsLine(caps?: MemberCaps): string {
  if (!caps) return '';
  return [caps.bgSync ? 'Syncs in the background' : '', caps.alerts ? 'Nearby alerts' : caps.beacon ? 'Bluetooth beacon' : '']
    .filter(Boolean)
    .join(' · ');
}

/** One line under each member: how you two connect. */
export function memberHint(me: Platform, them: Member, via?: string): string {
  if (via) return via === 'mpc' ? 'Connected (iPhone to iPhone)' : 'Connected over Wi-Fi';
  const p = them.platform;
  if (them.caps?.bgSync && (me === 'android' || p === 'android')) {
    return 'Syncs in the background: being on the same Wi-Fi (or their network) with TripMesh open is enough';
  }
  if (me === 'ios' && p === 'ios') return 'Connects automatically when you are close';
  if (p === 'android' && me === 'android') return 'Same Wi-Fi, or one of you hosts a network';
  if (p === 'android') return 'Same Wi-Fi, or they host a network you scan';
  if (p === 'ios') return 'Same Wi-Fi, or you host a network they scan';
  return 'Same Wi-Fi, or a hosted network';
}
