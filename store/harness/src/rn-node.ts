// Just enough of react-native for the scene modules to load in Node.
const noop = () => ({ start() {}, stop() {} });
class Value { interpolate() { return 0; } }
export const View = () => null, Text = () => null;
export const StyleSheet = { absoluteFill: {}, create: (s: any) => s, flatten: (s: any) => s };
export const Animated = { View, Value, createAnimatedComponent: (c: any) => c, loop: noop, timing: noop, sequence: noop, delay: noop, spring: noop };
export const Easing = { inOut: () => 0, out: () => 0, in: () => 0, sin: 0, quad: 0, cubic: 0, linear: 0 };
export const Platform = { OS: 'ios' };
