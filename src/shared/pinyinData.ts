import { WheelGroupMeta, WheelTrigger } from './types';

export interface InitialDef {
  id: string;
  label: string;
  trigger: WheelTrigger;
}

export interface FinalDef {
  id: string;
  label: string;
  trigger: WheelTrigger;
}

export interface SymbolDef {
  id: string;
  label: string;
  emitText: string;
  trigger: WheelTrigger;
  hint?: string;
}

export const INITIAL_WHEEL_META: Record<WheelTrigger, WheelGroupMeta> = {
  LB: { trigger: 'LB', title: '唇音 · 舌尖', shortLabel: 'b-l' },
  LT: { trigger: 'LT', title: '舌根 · 舌面', shortLabel: 'g-x' },
  RB: { trigger: 'RB', title: '平翘舌音', shortLabel: 'zh-s' },
  RT: { trigger: 'RT', title: '半元 · 零声母', shortLabel: 'y w 零' },
};

export const INITIAL_GROUPS: Record<WheelTrigger, InitialDef[]> = {
  LB: [
    { id: 'b', label: 'b', trigger: 'LB' },
    { id: 'p', label: 'p', trigger: 'LB' },
    { id: 'm', label: 'm', trigger: 'LB' },
    { id: 'f', label: 'f', trigger: 'LB' },
    { id: 'd', label: 'd', trigger: 'LB' },
    { id: 't', label: 't', trigger: 'LB' },
    { id: 'n', label: 'n', trigger: 'LB' },
    { id: 'l', label: 'l', trigger: 'LB' },
  ],
  LT: [
    { id: 'g', label: 'g', trigger: 'LT' },
    { id: 'k', label: 'k', trigger: 'LT' },
    { id: 'h', label: 'h', trigger: 'LT' },
    { id: 'j', label: 'j', trigger: 'LT' },
    { id: 'q', label: 'q', trigger: 'LT' },
    { id: 'x', label: 'x', trigger: 'LT' },
  ],
  RB: [
    { id: 'zh', label: 'zh', trigger: 'RB' },
    { id: 'ch', label: 'ch', trigger: 'RB' },
    { id: 'sh', label: 'sh', trigger: 'RB' },
    { id: 'r', label: 'r', trigger: 'RB' },
    { id: 'z', label: 'z', trigger: 'RB' },
    { id: 'c', label: 'c', trigger: 'RB' },
    { id: 's', label: 's', trigger: 'RB' },
  ],
  RT: [
    { id: 'y', label: 'y', trigger: 'RT' },
    { id: 'w', label: 'w', trigger: 'RT' },
    { id: 'zero', label: '零', trigger: 'RT' },
  ],
};

export const FINAL_WHEEL_META: Record<WheelTrigger, WheelGroupMeta> = {
  LB: { trigger: 'LB', title: '单韵母', shortLabel: 'a-er' },
  LT: { trigger: 'LT', title: '复韵母', shortLabel: 'ai-ue' },
  RB: { trigger: 'RB', title: '鼻韵母', shortLabel: 'an-ong' },
  RT: { trigger: 'RT', title: '介音三拼', shortLabel: 'ia-uang' },
};

export const FINAL_GROUPS: Record<WheelTrigger, FinalDef[]> = {
  LB: [
    { id: 'a', label: 'a', trigger: 'LB' },
    { id: 'o', label: 'o', trigger: 'LB' },
    { id: 'e', label: 'e', trigger: 'LB' },
    { id: 'i', label: 'i', trigger: 'LB' },
    { id: 'u', label: 'u', trigger: 'LB' },
    { id: 'v', label: 'ü', trigger: 'LB' },
    { id: 'er', label: 'er', trigger: 'LB' },
  ],
  LT: [
    { id: 'ai', label: 'ai', trigger: 'LT' },
    { id: 'ei', label: 'ei', trigger: 'LT' },
    { id: 'ui', label: 'ui', trigger: 'LT' },
    { id: 'ao', label: 'ao', trigger: 'LT' },
    { id: 'ou', label: 'ou', trigger: 'LT' },
    { id: 'iu', label: 'iu', trigger: 'LT' },
    { id: 'ie', label: 'ie', trigger: 'LT' },
    { id: 'ue', label: 'ue', trigger: 'LT' },
  ],
  RB: [
    { id: 'an', label: 'an', trigger: 'RB' },
    { id: 'en', label: 'en', trigger: 'RB' },
    { id: 'in', label: 'in', trigger: 'RB' },
    { id: 'un', label: 'un', trigger: 'RB' },
    { id: 'ang', label: 'ang', trigger: 'RB' },
    { id: 'eng', label: 'eng', trigger: 'RB' },
    { id: 'ing', label: 'ing', trigger: 'RB' },
    { id: 'ong', label: 'ong', trigger: 'RB' },
  ],
  RT: [
    { id: 'ia', label: 'ia', trigger: 'RT' },
    { id: 'iao', label: 'iao', trigger: 'RT' },
    { id: 'ian', label: 'ian', trigger: 'RT' },
    { id: 'iang', label: 'iang', trigger: 'RT' },
    { id: 'iong', label: 'iong', trigger: 'RT' },
    { id: 'ua', label: 'ua', trigger: 'RT' },
    { id: 'uo', label: 'uo', trigger: 'RT' },
    { id: 'uai', label: 'uai', trigger: 'RT' },
    { id: 'uan', label: 'uan', trigger: 'RT' },
    { id: 'uang', label: 'uang', trigger: 'RT' },
  ],
};

export const VALID_FINALS_BY_INITIAL: Record<string, ReadonlySet<string>> = {
  b: new Set(['a', 'o', 'i', 'u', 'ai', 'ei', 'ao', 'ie', 'an', 'en', 'in', 'ang', 'eng', 'ing', 'iao', 'ian']),
  p: new Set(['a', 'o', 'i', 'u', 'ai', 'ei', 'ao', 'ou', 'ie', 'an', 'en', 'in', 'ang', 'eng', 'ing', 'iao', 'ian']),
  m: new Set(['a', 'o', 'e', 'i', 'u', 'ai', 'ei', 'ao', 'ou', 'iu', 'ie', 'an', 'en', 'in', 'ang', 'eng', 'ing', 'iao', 'ian']),
  f: new Set(['a', 'o', 'u', 'ei', 'ou', 'an', 'en', 'ang', 'eng']),
  d: new Set(['a', 'e', 'i', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'iu', 'ie', 'an', 'en', 'un', 'ang', 'eng', 'ing', 'ong', 'ia', 'iao', 'ian', 'uo', 'uan']),
  t: new Set(['a', 'e', 'i', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'ie', 'an', 'un', 'ang', 'eng', 'ing', 'ong', 'iao', 'ian', 'uo', 'uan']),
  n: new Set(['a', 'e', 'i', 'u', 'v', 'ai', 'ei', 'ao', 'ou', 'iu', 'ie', 'ue', 'an', 'en', 'in', 'ang', 'eng', 'ing', 'ong', 'iao', 'ian', 'iang', 'uo', 'uan']),
  l: new Set(['a', 'o', 'e', 'i', 'u', 'v', 'ai', 'ei', 'ao', 'ou', 'iu', 'ie', 'ue', 'an', 'in', 'un', 'ang', 'eng', 'ing', 'ong', 'ia', 'iao', 'ian', 'iang', 'uo', 'uan']),
  g: new Set(['a', 'e', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'ua', 'uo', 'uai', 'uan', 'uang']),
  k: new Set(['a', 'e', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'ua', 'uo', 'uai', 'uan', 'uang']),
  h: new Set(['a', 'e', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'ua', 'uo', 'uai', 'uan', 'uang']),
  j: new Set(['i', 'u', 'iu', 'ie', 'ue', 'in', 'un', 'ing', 'ia', 'iao', 'ian', 'iang', 'iong', 'uan']),
  q: new Set(['i', 'u', 'iu', 'ie', 'ue', 'in', 'un', 'ing', 'ia', 'iao', 'ian', 'iang', 'iong', 'uan']),
  x: new Set(['i', 'u', 'iu', 'ie', 'ue', 'in', 'un', 'ing', 'ia', 'iao', 'ian', 'iang', 'iong', 'uan']),
  zh: new Set(['a', 'e', 'i', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'ua', 'uo', 'uai', 'uan', 'uang']),
  ch: new Set(['a', 'e', 'i', 'u', 'ai', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'ua', 'uo', 'uai', 'uan', 'uang']),
  sh: new Set(['a', 'e', 'i', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ua', 'uo', 'uai', 'uan', 'uang']),
  r: new Set(['e', 'i', 'u', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'ua', 'uo', 'uan']),
  z: new Set(['a', 'e', 'i', 'u', 'ai', 'ei', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'uo', 'uan']),
  c: new Set(['a', 'e', 'i', 'u', 'ai', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'uo', 'uan']),
  s: new Set(['a', 'e', 'i', 'u', 'ai', 'ui', 'ao', 'ou', 'an', 'en', 'un', 'ang', 'eng', 'ong', 'uo', 'uan']),
  y: new Set(['a', 'o', 'e', 'i', 'u', 'ao', 'ou', 'ue', 'an', 'in', 'un', 'ang', 'ing', 'ong', 'uan']),
  w: new Set(['a', 'o', 'u', 'ai', 'ei', 'an', 'en', 'ang', 'eng']),
  zero: new Set(['a', 'o', 'e', 'er', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng']),
};

export function isValidSyllable(initialId: string, finalId: string): boolean {
  return VALID_FINALS_BY_INITIAL[initialId]?.has(finalId) ?? false;
}

export function getInitialLabel(initialId: string): string {
  for (const trigger of ['LB', 'LT', 'RB', 'RT'] as WheelTrigger[]) {
    const found = INITIAL_GROUPS[trigger].find((item) => item.id === initialId);
    if (found) return found.label;
  }
  return initialId;
}

export const SYMBOL_WHEEL_META: Record<WheelTrigger, WheelGroupMeta> = {
  LB: { trigger: 'LB', title: '常用标点', shortLabel: '，。？！' },
  LT: { trigger: 'LT', title: '括号引号', shortLabel: '“”（）' },
  RB: { trigger: 'RB', title: '数字 1-5', shortLabel: '1-5' },
  RT: { trigger: 'RT', title: '数字 6-0', shortLabel: '6-0' },
};

export const SYMBOL_GROUPS: Record<WheelTrigger, SymbolDef[]> = {
  LB: [
    { id: 'comma', label: '，', emitText: '，', trigger: 'LB' },
    { id: 'period', label: '。', emitText: '。', trigger: 'LB' },
    { id: 'question', label: '？', emitText: '？', trigger: 'LB' },
    { id: 'exclaim', label: '！', emitText: '！', trigger: 'LB' },
    { id: 'pause', label: '、', emitText: '、', trigger: 'LB' },
    { id: 'colon', label: '：', emitText: '：', trigger: 'LB' },
    { id: 'semicolon', label: '；', emitText: '；', trigger: 'LB' },
    { id: 'ellipsis', label: '……', emitText: '……', trigger: 'LB' },
  ],
  LT: [
    { id: 'quote_l', label: '“', emitText: '“', trigger: 'LT' },
    { id: 'quote_r', label: '”', emitText: '”', trigger: 'LT' },
    { id: 'paren_l', label: '（', emitText: '（', trigger: 'LT' },
    { id: 'paren_r', label: '）', emitText: '）', trigger: 'LT' },
    { id: 'book_l', label: '《', emitText: '《', trigger: 'LT' },
    { id: 'book_r', label: '》', emitText: '》', trigger: 'LT' },
    { id: 'dash', label: '——', emitText: '——', trigger: 'LT' },
    { id: 'tilde', label: '~', emitText: '~', trigger: 'LT' },
  ],
  RB: [
    { id: 'd1', label: '1', emitText: '1', trigger: 'RB' },
    { id: 'd2', label: '2', emitText: '2', trigger: 'RB' },
    { id: 'd3', label: '3', emitText: '3', trigger: 'RB' },
    { id: 'd4', label: '4', emitText: '4', trigger: 'RB' },
    { id: 'd5', label: '5', emitText: '5', trigger: 'RB' },
    { id: 'plus', label: '+', emitText: '+', trigger: 'RB' },
    { id: 'minus', label: '-', emitText: '-', trigger: 'RB' },
  ],
  RT: [
    { id: 'd6', label: '6', emitText: '6', trigger: 'RT' },
    { id: 'd7', label: '7', emitText: '7', trigger: 'RT' },
    { id: 'd8', label: '8', emitText: '8', trigger: 'RT' },
    { id: 'd9', label: '9', emitText: '9', trigger: 'RT' },
    { id: 'd0', label: '0', emitText: '0', trigger: 'RT' },
    { id: 'dot', label: '.', emitText: '.', trigger: 'RT' },
    { id: 'slash', label: '/', emitText: '/', trigger: 'RT' },
  ],
};
