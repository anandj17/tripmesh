import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, space } from './theme';

type ToastTone = 'success' | 'error' | 'info';
type Show = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<Show>(() => {});

/** Short, non-blocking confirmations ("Expense added"). Errors that need action use Alert. */
export function ToastProvider(props: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<Show>(
    (message, tone = 'success') => {
      setToast({ message, tone });
      if (timer.current) clearTimeout(timer.current);
      Animated.spring(opacity, { toValue: 1, friction: 8, tension: 120, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setToast(null));
      }, 2200);
    },
    [opacity],
  );

  const icon = toast?.tone === 'error' ? 'alert-circle' : toast?.tone === 'info' ? 'information-circle' : 'checkmark-circle';
  const iconColor = toast?.tone === 'error' ? '#FCA5A5' : toast?.tone === 'info' ? '#7DD3FC' : '#5EEAD4';

  return (
    <ToastContext.Provider value={show}>
      {props.children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: space.lg,
            right: space.lg,
            bottom: 96,
            opacity,
            alignItems: 'center',
            transform: [
              { translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
              { scale: opacity.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
            ],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.text, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 16, maxWidth: 480 }}>
            <Ionicons name={icon} size={20} color={iconColor} />
            <Text style={{ color: '#fff', fontSize: 15, flexShrink: 1 }}>{toast.message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
