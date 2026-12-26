import { ShuangpinScheme } from './types';

const BASE_SINGLE_INITIALS: Record<string, string> = {
  b: 'b',
  p: 'p',
  m: 'm',
  f: 'f',
  d: 'd',
  t: 't',
  n: 'n',
  l: 'l',
  g: 'g',
  k: 'k',
  h: 'h',
  j: 'j',
  q: 'q',
  x: 'x',
  r: 'r',
  z: 'z',
  c: 'c',
  s: 's',
  y: 'y',
  w: 'w',
};

function makeOZeroInitials(finals: Record<string, string>): Record<string, string> {
  const zeroFinals = ['a', 'o', 'e', 'er', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng'];
  const out: Record<string, string> = {};
  for (const f of zeroFinals) {
    out[f] = `o${finals[f]}`;
  }
  return out;
}

export const BUILTIN_SHUANGPIN_SCHEMES: ShuangpinScheme[] = [
  {
    id: 'quanpin',
    name: '全拼',
    description: 'shuang · pin',
    isQuanpin: true,
    initials: {
      ...BASE_SINGLE_INITIALS,
      zh: 'zh',
      ch: 'ch',
      sh: 'sh',
    },
    finals: {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'er',
      ai: 'ai',
      ei: 'ei',
      ui: 'ui',
      ao: 'ao',
      ou: 'ou',
      iu: 'iu',
      ie: 'ie',
      ue: 'ue',
      an: 'an',
      en: 'en',
      in: 'in',
      un: 'un',
      ang: 'ang',
      eng: 'eng',
      ing: 'ing',
      ong: 'ong',
      ia: 'ia',
      iao: 'iao',
      ian: 'ian',
      iang: 'iang',
      iong: 'iong',
      ua: 'ua',
      uo: 'uo',
      uai: 'uai',
      uan: 'uan',
      uang: 'uang',
    },
    zeroInitial: {
      a: 'a',
      o: 'o',
      e: 'e',
      er: 'er',
      ai: 'ai',
      ei: 'ei',
      ao: 'ao',
      ou: 'ou',
      an: 'an',
      en: 'en',
      ang: 'ang',
      eng: 'eng',
    },
    pairFinalOverrides: {
      'n:ue': 've',
      'l:ue': 've',
    },
  },
  {
    id: 'xiaohe',
    name: '小鹤双拼',
    description: 'ul · pb',
    initials: {
      ...BASE_SINGLE_INITIALS,
      zh: 'v',
      ch: 'i',
      sh: 'u',
    },
    finals: {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'r',
      ai: 'd',
      ei: 'w',
      ui: 'v',
      ao: 'c',
      ou: 'z',
      iu: 'q',
      ie: 'p',
      ue: 't',
      an: 'j',
      en: 'f',
      in: 'b',
      un: 'y',
      ang: 'h',
      eng: 'g',
      ing: 'k',
      ong: 's',
      ia: 'x',
      iao: 'n',
      ian: 'm',
      iang: 'l',
      iong: 's',
      ua: 'x',
      uo: 'o',
      uai: 'k',
      uan: 'r',
      uang: 'l',
    },
    zeroInitial: {
      a: 'aa',
      o: 'oo',
      e: 'ee',
      er: 'er',
      ai: 'ai',
      ei: 'ei',
      ao: 'ao',
      ou: 'ou',
      an: 'an',
      en: 'en',
      ang: 'ah',
      eng: 'eg',
    },
  },
  {
    id: 'microsoft',
    name: '微软双拼',
    description: 'ud · pn · 零声母 O',
    initials: {
      ...BASE_SINGLE_INITIALS,
      zh: 'v',
      ch: 'i',
      sh: 'u',
    },
    finals: {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'y',
      er: 'r',
      ai: 'l',
      ei: 'z',
      ui: 'v',
      ao: 'k',
      ou: 'b',
      iu: 'q',
      ie: 'x',
      ue: 't',
      an: 'j',
      en: 'f',
      in: 'n',
      un: 'p',
      ang: 'h',
      eng: 'g',
      ing: ';',
      ong: 's',
      ia: 'w',
      iao: 'c',
      ian: 'm',
      iang: 'd',
      iong: 's',
      ua: 'w',
      uo: 'o',
      uai: 'y',
      uan: 'r',
      uang: 'd',
    },
    zeroInitial: {
      a: 'oa',
      o: 'oo',
      e: 'oe',
      er: 'or',
      ai: 'ol',
      ei: 'oz',
      ao: 'ok',
      ou: 'ob',
      an: 'oj',
      en: 'of',
      ang: 'oh',
      eng: 'og',
    },
    pairFinalOverrides: {
      'n:ue': 'v',
      'l:ue': 'v',
    },
  },
  {
    id: 'ziranma',
    name: '自然码',
    description: 'ud · pn',
    initials: {
      ...BASE_SINGLE_INITIALS,
      zh: 'v',
      ch: 'i',
      sh: 'u',
    },
    finals: {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'r',
      ai: 'l',
      ei: 'z',
      ui: 'v',
      ao: 'k',
      ou: 'b',
      iu: 'q',
      ie: 'x',
      ue: 't',
      an: 'j',
      en: 'f',
      in: 'n',
      un: 'p',
      ang: 'h',
      eng: 'g',
      ing: 'y',
      ong: 's',
      ia: 'w',
      iao: 'c',
      ian: 'm',
      iang: 'd',
      iong: 's',
      ua: 'w',
      uo: 'o',
      uai: 'y',
      uan: 'r',
      uang: 'd',
    },
    zeroInitial: {
      a: 'aa',
      o: 'oo',
      e: 'ee',
      er: 'er',
      ai: 'ai',
      ei: 'ei',
      ao: 'ao',
      ou: 'ou',
      an: 'an',
      en: 'en',
      ang: 'ah',
      eng: 'eg',
    },
  },
  (() => {
    const finals: Record<string, string> = {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'r',
      ai: 'l',
      ei: 'z',
      ui: 'v',
      ao: 'k',
      ou: 'b',
      iu: 'q',
      ie: 'x',
      ue: 't',
      an: 'j',
      en: 'f',
      in: 'n',
      un: 'p',
      ang: 'h',
      eng: 'g',
      ing: 'y',
      ong: 's',
      ia: 'w',
      iao: 'c',
      ian: 'm',
      iang: 'd',
      iong: 's',
      ua: 'w',
      uo: 'o',
      uai: 'y',
      uan: 'r',
      uang: 'd',
    };
    return {
      id: 'sogou',
      name: '搜狗双拼',
      description: 'ud · pn · 零声母 O',
      initials: {
        ...BASE_SINGLE_INITIALS,
        zh: 'v',
        ch: 'i',
        sh: 'u',
      },
      finals,
      zeroInitial: makeOZeroInitials(finals),
    };
  })(),
  (() => {
    const finals: Record<string, string> = {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'r',
      ai: 'l',
      ei: 'q',
      ui: 'm',
      ao: 'k',
      ou: 'b',
      iu: 'r',
      ie: 'x',
      ue: 'm',
      an: 'j',
      en: 'f',
      in: 'c',
      un: 'n',
      ang: 'h',
      eng: 'g',
      ing: 'y',
      ong: 's',
      ia: 'd',
      iao: 'z',
      ian: 'w',
      iang: 't',
      iong: 's',
      ua: 'd',
      uo: 'o',
      uai: 'c',
      uan: 'p',
      uang: 't',
    };
    return {
      id: 'smartabc',
      name: '智能 ABC',
      description: 'vt · pc',
      initials: {
        ...BASE_SINGLE_INITIALS,
        zh: 'a',
        ch: 'e',
        sh: 'v',
      },
      finals,
      zeroInitial: makeOZeroInitials(finals),
    };
  })(),
  (() => {
    const finals: Record<string, string> = {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'j',
      ai: 'p',
      ei: 'k',
      ui: 'n',
      ao: 'q',
      ou: 'z',
      iu: 'j',
      ie: 'd',
      ue: 'n',
      an: 'r',
      en: 'w',
      in: 'y',
      un: 'm',
      ang: 's',
      eng: 't',
      ing: ';',
      ong: 'h',
      ia: 'x',
      iao: 'b',
      ian: 'f',
      iang: 'g',
      iong: 'h',
      ua: 'x',
      uo: 'o',
      uai: 'y',
      uan: 'l',
      uang: 'g',
    };
    return {
      id: 'ziguang',
      name: '紫光双拼',
      description: 'ig · py',
      initials: {
        ...BASE_SINGLE_INITIALS,
        zh: 'u',
        ch: 'a',
        sh: 'i',
      },
      finals,
      zeroInitial: makeOZeroInitials(finals),
    };
  })(),
  {
    id: 'pinyinpp',
    name: '拼音加加',
    description: 'ih · pl',
    initials: {
      ...BASE_SINGLE_INITIALS,
      zh: 'v',
      ch: 'u',
      sh: 'i',
    },
    finals: {
      a: 'a',
      o: 'o',
      e: 'e',
      i: 'i',
      u: 'u',
      v: 'v',
      er: 'q',
      ai: 's',
      ei: 'w',
      ui: 'v',
      ao: 'd',
      ou: 'p',
      iu: 'n',
      ie: 'm',
      ue: 'x',
      an: 'f',
      en: 'r',
      in: 'l',
      un: 'z',
      ang: 'g',
      eng: 't',
      ing: 'q',
      ong: 'y',
      ia: 'b',
      iao: 'k',
      ian: 'j',
      iang: 'h',
      iong: 'y',
      ua: 'b',
      uo: 'o',
      uai: 'x',
      uan: 'c',
      uang: 'h',
    },
    zeroInitial: {
      a: 'aa',
      o: 'oo',
      e: 'ee',
      er: 'eq',
      ai: 'as',
      ei: 'ew',
      ao: 'ad',
      ou: 'op',
      an: 'af',
      en: 'er',
      ang: 'ag',
      eng: 'et',
    },
  },
];

export function getAllSchemes(customSchemes: ShuangpinScheme[] = []): ShuangpinScheme[] {
  return [...BUILTIN_SHUANGPIN_SCHEMES, ...customSchemes];
}

export function findSchemeById(
  schemeId: string,
  customSchemes: ShuangpinScheme[] = [],
): ShuangpinScheme {
  const all = getAllSchemes(customSchemes);
  return all.find((s) => s.id === schemeId) ?? BUILTIN_SHUANGPIN_SCHEMES[0];
}

export function resolveInitialKeys(scheme: ShuangpinScheme, initialId: string): string | null {
  if (initialId === 'zero') {
    return null;
  }
  return scheme.initials[initialId] ?? initialId;
}

export function resolveFinalKeys(
  scheme: ShuangpinScheme,
  initialId: string,
  finalId: string,
): string {
  if (initialId === 'zero') {
    return scheme.zeroInitial[finalId] ?? finalId;
  }
  const pairKey = `${initialId}:${finalId}`;
  if (scheme.pairFinalOverrides && scheme.pairFinalOverrides[pairKey]) {
    return scheme.pairFinalOverrides[pairKey];
  }
  return scheme.finals[finalId] ?? finalId;
}

export function resolveFullSyllableKeys(
  scheme: ShuangpinScheme,
  initialId: string,
  finalId: string,
): string {
  const first = resolveInitialKeys(scheme, initialId) ?? '';
  const second = resolveFinalKeys(scheme, initialId, finalId);
  return `${first}${second}`;
}

export function getInitialHint(scheme: ShuangpinScheme, initialId: string): string | undefined {
  if (scheme.isQuanpin) return undefined;
  if (initialId === 'zero') return '∅';
  const mapped = scheme.initials[initialId];
  if (!mapped) return undefined;
  return mapped.toUpperCase();
}

export function getFinalHint(
  scheme: ShuangpinScheme,
  initialId: string | null,
  finalId: string,
): string | undefined {
  if (scheme.isQuanpin) return undefined;
  if (initialId === 'zero') {
    const full = scheme.zeroInitial[finalId];
    return full ? full.toUpperCase() : undefined;
  }
  if (initialId) {
    const pairKey = `${initialId}:${finalId}`;
    const override = scheme.pairFinalOverrides?.[pairKey];
    if (override) return override.toUpperCase();
  }
  const mapped = scheme.finals[finalId];
  return mapped ? mapped.toUpperCase() : undefined;
}

export function validateCustomSchemeJson(raw: unknown): {
  ok: true;
  scheme: ShuangpinScheme;
} | {
  ok: false;
  error: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'JSON 根节点必须是对象' };
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
  if (!name) {
    return { ok: false, error: '缺少方案名称字段 name' };
  }
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `custom_${Date.now()}`;

  if (!obj.initials || typeof obj.initials !== 'object') {
    return { ok: false, error: '缺少声母映射对象 initials' };
  }
  if (!obj.finals || typeof obj.finals !== 'object') {
    return { ok: false, error: '缺少韵母映射对象 finals' };
  }
  if (!obj.zeroInitial || typeof obj.zeroInitial !== 'object') {
    return { ok: false, error: '缺少零声母映射对象 zeroInitial' };
  }

  const requiredFinals = [
    'a', 'o', 'e', 'i', 'u', 'v', 'er',
    'ai', 'ei', 'ui', 'ao', 'ou', 'iu', 'ie', 'ue',
    'an', 'en', 'in', 'un', 'ang', 'eng', 'ing', 'ong',
    'ia', 'iao', 'ian', 'iang', 'iong', 'ua', 'uo', 'uai', 'uan', 'uang',
  ];
  const finalsObj = obj.finals as Record<string, unknown>;
  const missingFinals = requiredFinals.filter((f) => typeof finalsObj[f] !== 'string' || !finalsObj[f]);
  if (missingFinals.length > 0) {
    return { ok: false, error: `finals 缺少必要韵母键位: ${missingFinals.slice(0, 6).join(', ')}` };
  }

  const initials: Record<string, string> = { ...BASE_SINGLE_INITIALS };
  for (const [k, v] of Object.entries(obj.initials as Record<string, unknown>)) {
    if (typeof v === 'string' && v.length > 0) {
      initials[k] = v.toLowerCase();
    }
  }
  for (const multi of ['zh', 'ch', 'sh']) {
    if (!initials[multi]) {
      return { ok: false, error: `initials 缺少声母 ${multi} 的映射` };
    }
  }

  const finals: Record<string, string> = {};
  for (const [k, v] of Object.entries(finalsObj)) {
    if (typeof v === 'string' && v.length > 0) {
      finals[k] = v.toLowerCase();
    }
  }

  const zeroInitial: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj.zeroInitial as Record<string, unknown>)) {
    if (typeof v === 'string' && v.length > 0) {
      zeroInitial[k] = v.toLowerCase();
    }
  }

  const pairFinalOverrides: Record<string, string> = {};
  if (obj.pairFinalOverrides && typeof obj.pairFinalOverrides === 'object') {
    for (const [k, v] of Object.entries(obj.pairFinalOverrides as Record<string, unknown>)) {
      if (typeof v === 'string' && v.length > 0) {
        pairFinalOverrides[k] = v.toLowerCase();
      }
    }
  }

  return {
    ok: true,
    scheme: {
      id,
      name,
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim()
          : '自定义双拼方案',
      initials,
      finals,
      zeroInitial,
      pairFinalOverrides: Object.keys(pairFinalOverrides).length > 0 ? pairFinalOverrides : undefined,
    },
  };
}
