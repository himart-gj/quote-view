import {
  AffiliateCardId,
  extractGeneralPlanData,
  GENERAL_CARD_OPTIONS,
  GeneralCardType,
  GeneralExtraBenefitItem,
  GeneralPlanData,
  getActiveCompareModes,
  HiPlusPayoutMethod,
  MAX_QUOTE_PLANS,
  normalizeAffiliateCardId,
  normalizeProductVisualKind,
  PRODUCT_VISUAL_KINDS,
  ProductVisualKind,
  normalizeSelectedCardTierId,
  normalizeSubPrepayCardType,
  normalizeSubscriptionPeriod,
  ProposalState,
  QuoteMode,
  resolveGeneralPlansFromState,
  SUB_CARE_OPTIONS,
  SubPrepayCardType,
  SubscriptionPeriod,
  switchQuoteModeInState,
} from '../types/proposal';
import {
  sanitizeHttpsProductImageUrl,
  sanitizeProductSpecList,
} from './productCatalogEnricher';

export interface ConsultantProfile {
  name: string;
  roleTitle: string;
  phone: string;
  storeName: string;
  greeting: string;
  hideStoreMap?: boolean;
}

export interface SharedQuotePayload {
  v: 1;
  createdAt: string;
  customerName?: string;
  consultant: ConsultantProfile;
  state: ProposalState;
  lockModification?: boolean;
}

const DEFAULT_STORE_NAME = '롯데하이마트 경기광주점';
const DEFAULT_ROLE_TITLE = '고객 맞춤 가전 컨설턴트';

export function normalizeConsultantRoleTitle(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (
    !trimmed ||
    trimmed === '수석 가전 컨설턴트' ||
    trimmed === '가전 전문 컨설턴트'
  ) {
    return DEFAULT_ROLE_TITLE;
  }
  return trimmed;
}
const DEFAULT_GREETING =
  '고객님 가계에 가장 유리한 플랜을 직접 비교해 보시고 편하게 연락 주세요!';
const DEFAULT_WARRANTY = 'AS연장보험';

const COMMON_CATEGORIES = [
  '냉장고',
  '김치냉장고',
  '세탁건조기',
  '워시타워',
  '세탁기',
  '건조기',
  'TV',
  '에어컨',
  '시스템에어컨',
  '식기세척기',
  '의류관리기',
  '청소기',
  '로봇청소기',
  '공기청정기',
  '정수기',
  '전기레인지',
  '안마의자',
  '전기밥솥',
  '노트북',
  '모바일',
] as const;

const SUB_CARD_IDS: AffiliateCardId[] = [
  'none',
  'lotte',
  'samsung',
  'shinhan',
  'woori',
  'lotte_members',
  'lotte_class',
];

const SUB_PREPAY_CARD_IDS: SubPrepayCardType[] = [
  'none',
  'lotte_members',
  'lotte_class',
  'samsung',
  'shinhan',
  'kb',
  'other',
];

const QUOTE_MODES: QuoteMode[] = ['general', 'subscription', 'hybrid'];

type PackedMoney = number | string;

function base64UrlToBytes(b64url: string): Uint8Array {
  const cleaned = b64url.trim().replace(/\s+/g, '');
  const padded = cleaned
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(cleaned.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function unpackMoney(packed: PackedMoney | undefined | null): number {
  if (typeof packed === 'number') return Math.max(0, Math.round(packed * 10000));
  if (typeof packed === 'string') return Math.max(0, Number(packed) || 0);
  return 0;
}

function unpackCat(val: number | string | undefined): string {
  if (typeof val === 'number' && val >= 0 && val < COMMON_CATEGORIES.length) {
    return COMMON_CATEGORIES[val];
  }
  return typeof val === 'string' ? val : '';
}

function unpackVisualKind(val: unknown): ProductVisualKind | undefined {
  const n = Number(val) || 0;
  if (n >= 1 && n <= PRODUCT_VISUAL_KINDS.length) {
    return PRODUCT_VISUAL_KINDS[n - 1];
  }
  return undefined;
}

function unpackPlanTuple(rawPlan: any, prefix: string): GeneralPlanData {
  const arr = Array.isArray(rawPlan) ? rawPlan : [];
  const rawGen = Array.isArray(arr[0]) ? arr[0] : [];
  const rawSub = Array.isArray(arr[1]) ? arr[1] : [];

  const generalItems =
    rawGen.length > 0
      ? rawGen.map((g: any[], idx: number) => {
          const onlineLowestPrice = unpackMoney(g?.[4]);
          const imageUrl = sanitizeHttpsProductImageUrl(
            typeof g?.[5] === 'string' ? g[5] : ''
          );
          const keySpecs = sanitizeProductSpecList(
            typeof g?.[6] === 'string' && g[6] ? g[6].split('|') : []
          );
          const visualKind = unpackVisualKind(g?.[7]);
          return {
            id: `${prefix}-g-${idx + 1}`,
            category: unpackCat(g?.[0]),
            modelName: String(g?.[1] || ''),
            quantity: g?.[2] ? Math.max(1, Number(g[2]) || 1) : 1,
            unitPrice: unpackMoney(g?.[3]),
            ...(onlineLowestPrice > 0 ? { onlineLowestPrice } : {}),
            ...(imageUrl ? { imageUrl } : {}),
            ...(keySpecs.length > 0 ? { keySpecs } : {}),
            ...(visualKind ? { visualKind } : {}),
          };
        })
      : [
          {
            id: `${prefix}-g-1`,
            category: '',
            modelName: '',
            quantity: 1,
            unitPrice: 0,
          },
        ];

  const subPeriod: SubscriptionPeriod = normalizeSubscriptionPeriod(arr[11], 60);
  const careService =
    typeof arr[12] === 'number' && SUB_CARE_OPTIONS[arr[12]]
      ? SUB_CARE_OPTIONS[arr[12]]
      : typeof arr[12] === 'string' && arr[12]
      ? arr[12]
      : SUB_CARE_OPTIONS[0];
  const resolvedPlanWarranty =
    typeof arr[21] === 'string' && arr[21] ? arr[21] : DEFAULT_WARRANTY;

  const items =
    rawSub.length > 0
      ? rawSub.map((s: any[], idx: number) => {
          const itemPeriod: SubscriptionPeriod = normalizeSubscriptionPeriod(
            s?.[3],
            60
          );
          const contractAmt = unpackMoney(s?.[4]);
          const rawMonthlyFee = unpackMoney(s?.[2]);
          const resolvedMonthlyFee =
            rawMonthlyFee > 0
              ? rawMonthlyFee
              : contractAmt > 0 && itemPeriod > 0
              ? Math.round(contractAmt / itemPeriod)
              : 0;
          const itemCare =
            typeof s?.[5] === 'number' && s[5] >= 1 && SUB_CARE_OPTIONS[s[5] - 1]
              ? SUB_CARE_OPTIONS[s[5] - 1]
              : typeof s?.[5] === 'string' && s[5]
              ? s[5]
              : careService;
          const itemWarranty =
            typeof s?.[6] === 'string' && s[6] ? s[6] : resolvedPlanWarranty;
          const onlineLowestPrice = unpackMoney(s?.[7]);
          const imageUrl = sanitizeHttpsProductImageUrl(
            typeof s?.[8] === 'string' ? s[8] : ''
          );
          const keySpecs = sanitizeProductSpecList(
            typeof s?.[9] === 'string' && s[9] ? s[9].split('|') : []
          );
          const visualKind = unpackVisualKind(s?.[10]);
          return {
            id: `${prefix}-s-${idx + 1}`,
            category: unpackCat(s?.[0]),
            modelName: String(s?.[1] || ''),
            monthlyFee: resolvedMonthlyFee,
            period: itemPeriod,
            careService: itemCare,
            warrantyType: itemWarranty,
            ...(contractAmt > 0 ? { contractAmount: contractAmt } : {}),
            ...(onlineLowestPrice > 0 ? { onlineLowestPrice } : {}),
            ...(imageUrl ? { imageUrl } : {}),
            ...(keySpecs.length > 0 ? { keySpecs } : {}),
            ...(visualKind ? { visualKind } : {}),
          };
        })
      : [
          {
            id: `${prefix}-s-1`,
            category: '',
            modelName: '',
            monthlyFee: 0,
            period: subPeriod,
            careService,
            warrantyType: resolvedPlanWarranty,
          },
        ];

  const cardType: GeneralCardType =
    typeof arr[2] === 'number' && GENERAL_CARD_OPTIONS[arr[2]]
      ? GENERAL_CARD_OPTIONS[arr[2]]
      : '미정';

  const rawExt = Array.isArray(arr[9]) ? arr[9] : [];
  const extraBenefits: GeneralExtraBenefitItem[] = rawExt.map(
    (e: any[], idx: number) => ({
      id: `${prefix}-e-${idx + 1}`,
      type: e?.[0] === 1 ? 'etc' : 'discount',
      description: String(e?.[1] || ''),
      amount: unpackMoney(e?.[2]),
    })
  );

  const rawHp = Array.isArray(arr[10]) ? arr[10] : [0, 0, 0, 0];

  const rawSelectedCardId =
    typeof arr[15] === 'number' && SUB_CARD_IDS[arr[15]]
      ? SUB_CARD_IDS[arr[15]]
      : typeof arr[15] === 'string' && arr[15]
      ? arr[15]
      : 'none';
  const selectedCardId: AffiliateCardId =
    normalizeAffiliateCardId(rawSelectedCardId);

  const rawPrepayCard =
    typeof arr[28] === 'number' && SUB_PREPAY_CARD_IDS[arr[28]]
      ? SUB_PREPAY_CARD_IDS[arr[28]]
      : typeof arr[28] === 'string' && arr[28]
      ? arr[28]
      : 'none';
  const subPrepayCardType: SubPrepayCardType =
    normalizeSubPrepayCardType(rawPrepayCard);

  const rawHiPlus = Array.isArray(arr[17]) ? arr[17] : [0, 0, 0];
  const hidePreedMask = Number(arr[22]) || 0;
  const hiPlusPayoutMethod: HiPlusPayoutMethod = 'card_bank';
  const countPreedTowardCardSpend = arr[24] === 0 ? false : true;

  return {
    generalItems,
    generalCardType: cardType,
    instantDiscount: unpackMoney(arr[3]),
    earnedPoints: unpackMoney(arr[4]),
    pointUsed: unpackMoney(arr[5]),
    autoTierCashback: arr[6] === 0 || arr[6] === 2 ? false : true,
    manualTierCashback: unpackMoney(arr[7]),
    extraCashback: unpackMoney(arr[8]),
    extraBenefits,
    generalHiPreedCounts: {
      hf75: Number(rawHp[0]) || 0,
      hf150: Number(rawHp[1]) || 0,
      hf225: Number(rawHp[2]) || 0,
      hf300: Number(rawHp[3]) || 0,
    },
    hideHiPreed: Boolean(hidePreedMask & 1),
    items,
    subscriptionPeriod: subPeriod,
    careService,
    warrantyType:
      typeof arr[21] === 'string' && arr[21] ? arr[21] : DEFAULT_WARRANTY,
    warrantyYears: arr[13] === 3 ? 3 : 5,
    allCare: Boolean(arr[14]),
    selectedCardId,
    selectedCardTierId: normalizeSelectedCardTierId(selectedCardId, String(arr[16] || '')),
    hiPlusCounts: {
      hi72: Number(rawHiPlus[0]) || 0,
      hi90: Number(rawHiPlus[1]) || 0,
      hi108: Number(rawHiPlus[2]) || 0,
    },
    hideSubPreed: Boolean(hidePreedMask & 2),
    ...(Boolean(hidePreedMask & 4) ? { hiPlusSupportPeriod: 36 as SubscriptionPeriod } : {}),
    hiPlusPayoutMethod,
    countPreedTowardCardSpend,
    subAutoTierCashback: arr[18] === 0 || arr[18] === 2 ? false : true,
    subManualTierCashback: unpackMoney(arr[19]),
    subExtraCashback: unpackMoney(arr[20]),
    subInstantDiscount: unpackMoney(arr[26]),
    subLotteBilling5p:
      selectedCardId === 'lotte_members' ? false : Boolean(arr[25]),
    subPrepayAmount: unpackMoney(arr[27]),
    subPrepayCardType,
    showOnlinePriceComparison: Boolean(hidePreedMask & 8),
    showSubOnlinePriceComparison: Boolean(hidePreedMask & 16),
  };
}

export function unpackCompactQuoteV2(arr: any[]): SharedQuotePayload | null {
  if (!Array.isArray(arr) || arr[0] !== 2) return null;
  const rawDate = String(arr[1] || '');
  const createdAt =
    rawDate.length === 8
      ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
      : rawDate || new Date().toISOString().slice(0, 10);
  const customerName = arr[2] ? String(arr[2]) : undefined;
  const prof = Array.isArray(arr[3]) ? arr[3] : [];
  const consultant: ConsultantProfile = {
    name: String(prof[0] || '전문 상담사'),
    phone: String(prof[1] || ''),
    roleTitle: normalizeConsultantRoleTitle(prof[2]),
    storeName: String(prof[3] || DEFAULT_STORE_NAME),
    greeting: String(prof[4] || DEFAULT_GREETING),
    ...(prof[5] ? { hideStoreMap: true } : {}),
  };

  const quoteMode: QuoteMode = QUOTE_MODES[Number(arr[4]) || 0] || 'general';
  const hasPlan2 = Array.isArray(arr[7]);

  const plan1 = unpackPlanTuple(arr[6], 'p1');
  const plan2 = hasPlan2
    ? unpackPlanTuple(arr[7], 'p2')
    : unpackPlanTuple([], 'p2');

  const rawExtra = Array.isArray(arr[10])
    ? arr[10].filter(Array.isArray).slice(0, MAX_QUOTE_PLANS - 2)
    : [];
  const extraPlans = rawExtra.map((tuple: any[], idx: number) =>
    extractGeneralPlanData(unpackPlanTuple(tuple, `p${idx + 3}`))
  );

  const generalPlans: GeneralPlanData[] =
    extraPlans.length > 0
      ? [
          extractGeneralPlanData(plan1),
          extractGeneralPlanData(plan2),
          ...extraPlans,
        ]
      : hasPlan2
      ? [extractGeneralPlanData(plan1), extractGeneralPlanData(plan2)]
      : [extractGeneralPlanData(plan1)];

  const compareMask = Number(arr[8]) || 0;
  const compareModes: QuoteMode[] = [];
  if (compareMask & 1) compareModes.push('general');
  if (compareMask & 2) compareModes.push('subscription');
  if (compareMask & 4) compareModes.push('hybrid');

  const rawActiveNum = Math.floor(Number(arr[5]) || 1);
  const activeGeneralPlan =
    generalPlans.length >= 2
      ? 1
      : rawActiveNum >= 1 && rawActiveNum <= generalPlans.length
      ? rawActiveNum
      : 1;
  const activeFields = generalPlans[activeGeneralPlan - 1] || generalPlans[0];

  const rawMc = Array.isArray(arr[9]) ? arr[9] : null;
  const rawModeExtra = Array.isArray(arr[12]) ? arr[12] : null;

  const unpackModeExtraList = (slotIdx: number, prefix: string): GeneralPlanData[] => {
    const slot = rawModeExtra && Array.isArray(rawModeExtra[slotIdx]) ? rawModeExtra[slotIdx] : [];
    return slot
      .filter(Array.isArray)
      .slice(0, MAX_QUOTE_PLANS - 1)
      .map((tuple: any[], idx: number) =>
        extractGeneralPlanData(unpackPlanTuple(tuple, `${prefix}-p${idx + 2}`))
      );
  };

  const modeConfigs = rawMc
    ? {
        ...(Array.isArray(rawMc[0])
          ? { general: unpackPlanTuple(rawMc[0], 'mc-gen') }
          : quoteMode === 'general'
          ? { general: generalPlans[0] }
          : {}),
        ...(Array.isArray(rawMc[1])
          ? { subscription: unpackPlanTuple(rawMc[1], 'mc-sub') }
          : quoteMode === 'subscription'
          ? { subscription: generalPlans[0] }
          : {}),
        ...(Array.isArray(rawMc[2])
          ? { hybrid: unpackPlanTuple(rawMc[2], 'mc-hyb') }
          : quoteMode === 'hybrid'
          ? { hybrid: generalPlans[0] }
          : {}),
      }
    : undefined;

  const buildUnpackedModePlans = (
    m: QuoteMode,
    slotIdx: number,
    prefix: string
  ): GeneralPlanData[] | undefined => {
    const extras = unpackModeExtraList(slotIdx, prefix);
    if (m === quoteMode) {
      if (generalPlans.length >= 2 || extras.length === 0) {
        return generalPlans;
      }
      return [generalPlans[0], ...extras].slice(0, MAX_QUOTE_PLANS);
    }
    const first = modeConfigs?.[m]
      ? extractGeneralPlanData(modeConfigs[m]!)
      : null;
    if (!first) return undefined;
    return [first, ...extras].slice(0, MAX_QUOTE_PLANS);
  };

  const genPlansUnpacked = buildUnpackedModePlans('general', 0, 'mp-gen');
  const subPlansUnpacked = buildUnpackedModePlans('subscription', 1, 'mp-sub');
  const hybPlansUnpacked = buildUnpackedModePlans('hybrid', 2, 'mp-hyb');

  const modePlans =
    compareModes.length >= 2 || rawMc || rawModeExtra
      ? {
          ...(genPlansUnpacked ? { general: genPlansUnpacked } : {}),
          ...(subPlansUnpacked ? { subscription: subPlansUnpacked } : {}),
          ...(hybPlansUnpacked ? { hybrid: hybPlansUnpacked } : {}),
        }
      : {
          [quoteMode]: generalPlans,
        };

  const effectivePrimaryPlans = modePlans[quoteMode] || generalPlans;

  const baseState: ProposalState = {
    quoteMode,
    ...(compareModes.length >= 2 ? { compareModes } : {}),
    ...(modeConfigs ? { modeConfigs } : {}),
    modePlans,
    activeGeneralPlan,
    generalPlans: effectivePrimaryPlans,
    generalPlan1: effectivePrimaryPlans[0],
    generalPlan2: effectivePrimaryPlans[1] ?? extractGeneralPlanData(plan2),
    ...extractGeneralPlanData(activeFields),
  };

  const state: ProposalState =
    compareModes.length >= 2 && !compareModes.includes(baseState.quoteMode)
      ? switchQuoteModeInState(baseState, compareModes[0])
      : baseState;

  const lockModification = Boolean(arr[11]);

  return {
    v: 1,
    createdAt,
    ...(customerName ? { customerName } : {}),
    consultant,
    state,
    ...(lockModification ? { lockModification: true } : {}),
  };
}

export function normalizeDecodedPayload(raw: any): SharedQuotePayload | null {
  if (!raw || typeof raw !== 'object' || !raw.state || typeof raw.state !== 'object') {
    return null;
  }
  const st = raw.state as ProposalState;
  const quoteMode: QuoteMode = QUOTE_MODES.includes(st.quoteMode)
    ? st.quoteMode
    : 'general';
  const compareModes = getActiveCompareModes({ ...st, quoteMode });
  const rawMc =
    st.modeConfigs && typeof st.modeConfigs === 'object' ? st.modeConfigs : undefined;
  const normalizedMc = rawMc
    ? {
        ...(rawMc.general ? { general: extractGeneralPlanData(rawMc.general) } : {}),
        ...(rawMc.subscription
          ? { subscription: extractGeneralPlanData(rawMc.subscription) }
          : {}),
        ...(rawMc.hybrid ? { hybrid: extractGeneralPlanData(rawMc.hybrid) } : {}),
      }
    : undefined;

  const rawMp =
    st.modePlans && typeof st.modePlans === 'object' ? st.modePlans : undefined;
  const normPlanList = (list?: GeneralPlanData[]) =>
    Array.isArray(list) && list.length > 0
      ? list.slice(0, MAX_QUOTE_PLANS).map((p) => extractGeneralPlanData(p))
      : undefined;
  const resolvedPlans = resolveGeneralPlansFromState(st);
  const normalizedMp = {
    ...(normPlanList(rawMp?.general)
      ? { general: normPlanList(rawMp?.general) }
      : normalizedMc?.general
      ? { general: [normalizedMc.general] }
      : {}),
    ...(normPlanList(rawMp?.subscription)
      ? { subscription: normPlanList(rawMp?.subscription) }
      : normalizedMc?.subscription
      ? { subscription: [normalizedMc.subscription] }
      : {}),
    ...(normPlanList(rawMp?.hybrid)
      ? { hybrid: normPlanList(rawMp?.hybrid) }
      : normalizedMc?.hybrid
      ? { hybrid: [normalizedMc.hybrid] }
      : {}),
    [quoteMode]: normPlanList(rawMp?.[quoteMode]) || resolvedPlans,
  };

  const rawActiveNum = Math.floor(Number(st.activeGeneralPlan) || 1);
  const activeGeneralPlan =
    resolvedPlans.length >= 2
      ? 1
      : rawActiveNum >= 1 && rawActiveNum <= resolvedPlans.length
      ? rawActiveNum
      : 1;
  const activePlanFields =
    resolvedPlans[activeGeneralPlan - 1] ||
    resolvedPlans[0] ||
    extractGeneralPlanData(st);
  const plan1 = resolvedPlans[0] || activePlanFields;
  const plan2 =
    resolvedPlans[1] ||
    (st.generalPlan2
      ? extractGeneralPlanData(st.generalPlan2)
      : extractGeneralPlanData(undefined));

  const baseState: ProposalState = {
    ...st,
    quoteMode,
    ...(compareModes.length >= 2 ? { compareModes } : { compareModes: undefined }),
    ...(normalizedMc ? { modeConfigs: normalizedMc } : {}),
    modePlans: normalizedMp,
    activeGeneralPlan,
    generalPlans: resolvedPlans,
    generalPlan1: plan1,
    generalPlan2: plan2,
    ...activePlanFields,
    hideHiPreed: Boolean(activePlanFields.hideHiPreed ?? st.hideHiPreed),
    hideSubPreed: Boolean(activePlanFields.hideSubPreed ?? st.hideSubPreed),
  };

  const finalState: ProposalState =
    compareModes.length >= 2 && !compareModes.includes(baseState.quoteMode)
      ? switchQuoteModeInState(baseState, compareModes[0])
      : baseState;

  const c = raw.consultant || {};
  return {
    v: 1,
    createdAt: String(raw.createdAt || new Date().toISOString().slice(0, 10)),
    ...(raw.customerName ? { customerName: String(raw.customerName) } : {}),
    consultant: {
      name: String(c.name || '전문 상담사'),
      roleTitle: normalizeConsultantRoleTitle(c.roleTitle),
      phone: String(c.phone || ''),
      storeName: String(c.storeName || DEFAULT_STORE_NAME),
      greeting: String(c.greeting || DEFAULT_GREETING),
      ...(c.hideStoreMap ? { hideStoreMap: true } : {}),
    },
    state: finalState,
    ...(raw.lockModification ? { lockModification: true } : {}),
  };
}

export function extractShareParamsFromLocation(
  searchStr?: string,
  hashStr?: string,
  pathnameStr?: string
): { shortCode?: string; token?: string } {
  try {
    const p =
      typeof pathnameStr === 'string'
        ? pathnameStr
        : typeof window !== 'undefined'
        ? window.location.pathname
        : '';
    const pathMatch = p.match(/\/q\/([A-Za-z0-9_-]{4,16})\/?$/);
    if (pathMatch && pathMatch[1]) {
      return { shortCode: pathMatch[1] };
    }
  } catch {
    // ignore
  }

  try {
    const s =
      typeof searchStr === 'string'
        ? searchStr
        : typeof window !== 'undefined'
        ? window.location.search
        : '';
    if (s) {
      const params = new URLSearchParams(s);
      const qVal = (params.get('q') || '').trim();
      if (qVal) {
        if (/^[A-Za-z0-9_-]{4,16}$/.test(qVal)) {
          return { shortCode: qVal };
        }
        return { token: qVal };
      }
      const tok = params.get('s') || params.get('share');
      if (tok && tok.trim()) return { token: tok.trim() };
    }
  } catch {
    // ignore
  }

  try {
    const h =
      typeof hashStr === 'string'
        ? hashStr
        : typeof window !== 'undefined'
        ? window.location.hash
        : '';
    const clean = h.replace(/^#/, '').trim();
    if (clean.startsWith('q=')) {
      const qVal = decodeURIComponent(clean.slice(2)).trim();
      if (qVal) {
        return /^[A-Za-z0-9_-]{4,16}$/.test(qVal)
          ? { shortCode: qVal }
          : { token: qVal };
      }
    }
    if (clean.startsWith('s=')) {
      const tok = decodeURIComponent(clean.slice(2)).trim();
      if (tok) return { token: tok };
    }
    if (clean.startsWith('share=')) {
      const tok = decodeURIComponent(clean.slice(6)).trim();
      if (tok) return { token: tok };
    }
  } catch {
    // ignore
  }
  return {};
}

export async function decodeSharedQuoteToken(
  token: string
): Promise<SharedQuotePayload | null> {
  try {
    const cleanToken = (token || '').trim();
    if (!cleanToken) return null;

    if (
      cleanToken.startsWith('2d_') ||
      cleanToken.startsWith('2_') ||
      cleanToken.startsWith('2u_')
    ) {
      let jsonBytes: Uint8Array;
      if (cleanToken.startsWith('2d_')) {
        if (typeof DecompressionStream === 'undefined') return null;
        const compressed = base64UrlToBytes(cleanToken.slice(3));
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(compressed);
        writer.close();
        const buf = await new Response(ds.readable).arrayBuffer();
        jsonBytes = new Uint8Array(buf);
      } else if (cleanToken.startsWith('2_')) {
        if (typeof DecompressionStream === 'undefined') return null;
        const compressed = base64UrlToBytes(cleanToken.slice(2));
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressed);
        writer.close();
        const buf = await new Response(ds.readable).arrayBuffer();
        jsonBytes = new Uint8Array(buf);
      } else {
        jsonBytes = base64UrlToBytes(cleanToken.slice(3));
      }
      const arr = JSON.parse(new TextDecoder().decode(jsonBytes));
      return unpackCompactQuoteV2(arr);
    }

    let jsonBytes: Uint8Array;
    if (cleanToken.startsWith('z1.')) {
      if (typeof DecompressionStream === 'undefined') return null;
      const compressed = base64UrlToBytes(cleanToken.slice(3));
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compressed);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      jsonBytes = new Uint8Array(buf);
    } else if (cleanToken.startsWith('u1.')) {
      jsonBytes = base64UrlToBytes(cleanToken.slice(3));
    } else {
      jsonBytes = base64UrlToBytes(cleanToken);
    }

    const jsonText = new TextDecoder().decode(jsonBytes);
    const parsed = JSON.parse(jsonText);
    return normalizeDecodedPayload(parsed);
  } catch {
    return null;
  }
}

const DEFAULT_CLOUDFLARE_QUOTE_API_ORIGIN = 'https://himart-gguk2.pages.dev';

function buildShortCodeCandidateEndpoints(shortCode: string): string[] {
  const encoded = encodeURIComponent(shortCode.trim());
  const candidates: string[] = [`/api/share-quote/${encoded}`];
  const configuredOrigin = String(
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string> }).env
        ?.VITE_QUOTE_API_ORIGIN) ||
      ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (configuredOrigin) {
    candidates.push(`${configuredOrigin}/api/share-quote/${encoded}`);
  }
  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/+$/, '')
      : '';
  if (currentOrigin !== DEFAULT_CLOUDFLARE_QUOTE_API_ORIGIN) {
    candidates.push(`${DEFAULT_CLOUDFLARE_QUOTE_API_ORIGIN}/api/share-quote/${encoded}`);
  }
  return Array.from(new Set(candidates));
}

export type ShortCodeResolveStatus = 'ok' | 'expired' | 'not_found' | 'invalid';

export interface ShortCodeResolveOutcome {
  status: ShortCodeResolveStatus;
  token: string | null;
}

export async function resolveShortCodeOutcome(
  shortCode: string
): Promise<ShortCodeResolveOutcome> {
  const cleaned = String(shortCode || '').trim();
  if (!cleaned || !/^[A-Za-z0-9_-]{4,16}$/.test(cleaned) || typeof fetch === 'undefined') {
    return { status: 'invalid', token: null };
  }
  let sawJson404 = false;
  for (const endpoint of buildShortCodeCandidateEndpoints(cleaned)) {
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      if (res.status === 410) {
        return { status: 'expired', token: null };
      }
      if (res.status === 400) {
        return { status: 'invalid', token: null };
      }
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (res.status === 404 && contentType.includes('json')) {
        sawJson404 = true;
        continue;
      }
      if (!res.ok) continue;
      if (contentType && !contentType.includes('json')) {
        continue;
      }
      const data = await res.json();
      if (data && typeof data.token === 'string' && data.token.trim()) {
        return { status: 'ok', token: data.token.trim() };
      }
    } catch {
      // try next candidate endpoint (e.g., github.io static host -> Cloudflare Pages API)
    }
  }
  return { status: sawJson404 ? 'not_found' : 'not_found', token: null };
}

export async function resolveShortCodeToken(shortCode: string): Promise<string | null> {
  const out = await resolveShortCodeOutcome(shortCode);
  return out.token;
}

export interface DecodedQuoteWithStatus {
  status: 'ready' | 'expired' | 'not_found' | 'empty';
  payload: SharedQuotePayload | null;
}

export async function decodeQuoteWithStatusFromCurrentUrl(
  urlQueryOrHash?: string
): Promise<DecodedQuoteWithStatus> {
  const resolveFromExtracted = async (extracted: {
    shortCode?: string;
    token?: string;
  }): Promise<DecodedQuoteWithStatus> => {
    if (extracted.shortCode) {
      const outcome = await resolveShortCodeOutcome(extracted.shortCode);
      if (outcome.status === 'expired') {
        return { status: 'expired', payload: null };
      }
      if (outcome.token) {
        const decoded = await decodeSharedQuoteToken(outcome.token);
        if (decoded) return { status: 'ready', payload: decoded };
      }
      return { status: 'not_found', payload: null };
    }
    if (extracted.token) {
      const decoded = await decodeSharedQuoteToken(extracted.token);
      return decoded
        ? { status: 'ready', payload: decoded }
        : { status: 'not_found', payload: null };
    }
    return { status: 'empty', payload: null };
  };

  if (typeof urlQueryOrHash === 'string' && urlQueryOrHash.trim()) {
    const t = urlQueryOrHash.trim();
    if (/^https?:\/\//i.test(t)) {
      try {
        const u = new URL(t);
        return resolveFromExtracted(
          extractShareParamsFromLocation(u.search, u.hash, u.pathname)
        );
      } catch {
        return { status: 'not_found', payload: null };
      }
    }
    const extracted = t.startsWith('?')
      ? extractShareParamsFromLocation(t, '', '')
      : t.startsWith('#')
      ? extractShareParamsFromLocation('', t, '')
      : t.startsWith('/q/')
      ? extractShareParamsFromLocation('', '', t)
      : { token: t };
    return resolveFromExtracted(extracted);
  }

  return resolveFromExtracted(extractShareParamsFromLocation());
}

export async function decodeQuoteFromCurrentUrl(
  urlQueryOrHash?: string
): Promise<SharedQuotePayload | null> {
  const res = await decodeQuoteWithStatusFromCurrentUrl(urlQueryOrHash);
  return res.payload;
}

export const decodeSharedQuoteFromLocation = decodeQuoteFromCurrentUrl;
