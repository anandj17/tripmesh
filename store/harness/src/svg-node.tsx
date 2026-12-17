// react-native-svg as plain SVG elements, for rendering scene art to files in Node.
import React from 'react';
const el = (tag: string) => (p: any) => React.createElement(tag, p);
export default el('svg');
export const Svg = el('svg'), G = el('g'), Defs = el('defs'), LinearGradient = el('linearGradient'), Stop = el('stop'), Rect = el('rect');
export const Path = el('path'), Circle = el('circle'), Ellipse = el('ellipse'), Line = el('line'), ClipPath = el('clipPath');
