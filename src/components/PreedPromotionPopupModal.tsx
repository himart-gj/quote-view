import { useBodyScrollLock } from '../utils/useBodyScrollLock';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AFFILIATE_CARDS,
  AffiliateCardId,
  calculateGeneralHiPreedSummary,
  calculateGeneralPurchaseSummary,
  calculateSubscriptionSummary,
  getHiPlusUnitMonthlySupport,
  getSubCardBenefitLabel,
  getSubscriptionSurplusMeta,
  HI_PLUS_PLANS,
  HiPlusCounts,
  HiPlusKey,
  HiPlusPayoutMethod,
  HiPlusPlanSpec,
  MAX_FREED_ACCOUNTS,
  normalizeAffiliateCardId,
  normalizeSelectedCardTierId,
  SubscriptionPhaseSegment,
  WOONGJIN_PLAN_FREED_PLANS,
} from '../types/proposal';

export type PreedPromoVariant = 'hiplus' | 'woongjin';
export type LottePromoCardUsageMode = 'use_card' | 'no_card';
export type PreedPromoRecommendationKind =
  | 'voucher_recommended'
  | 'card_spend_met'
  | 'max_saving';

export interface LottePlanPromoContext {
  isPlanApplied: boolean;
  spendManwon: number;
  cardUsageMode: LottePromoCardUsageMode;
}

export interface PreedPromoSelectOptions {
  cardUsageMode?: LottePromoCardUsageMode;
  autoActivateSubCard?: boolean;
  includeCardBenefit?: boolean;
}

export interface PreedPromoCardFallbackSource {
  selectedCardId?: AffiliateCardId;
  selectedCardTierId?: string;
  subLotteBilling5p?: boolean;
}

export interface PreedPromoTierRow {
  count: number;
  monthlySupport: number;
  totalSupport: number;
  monthlyDeposit: number;
  totalDeposit: number;
}

export interface PreedPromoRowRecommendation {
  kind: PreedPromoRecommendationKind;
  badgeLabel: string;
  starOnDeposit: boolean;
}

export interface WoongjinRowBenefitDisplay {
  benefitPrimary: string;
  benefitSub: string;
  depositPrimary: string;
  depositSub: string;
  isWaiverOnly: boolean;
  extraBillingDiscount: number;
  netEffectiveDeposit36: number;
}

export interface PreedPromoQuickPreviewSummary {
  quoteMode: 'subscription' | 'hybrid';
  tierKey: HiPlusKey;
  planName: string;
  planCode: string;
  count: number;
  comboLabel: string;
  periodLabel: string;
  representativePeriod: number;
  supportPeriodMonths: number;
  isPreed36On60Sub: boolean;
  hasMultiPhaseFeel: boolean;
  phaseSegments: SubscriptionPhaseSegment[];
  finalMonthlyFee: number;
  isSurplusZone: boolean;
  monthlySurplus: number;
  finalSubTotalFee: number;
  generalPayPrice: number;
  generalNetPrice: number;
  generalTotalSum: number;
  hybridCombinedNetTotal: number;
  subItemCount: number;
  rawBaseMonthly: number;
  billedBaseMonthly: number;
  monthlyBaseReduction: number;
  monthlyPreedSupport: number;
  hasActiveCard: boolean;
  autoActivatedCard: boolean;
  cardName: string;
  cardBenefitLabel: string;
  cardMinSpendShort: string;
  monthlyCardDiscount: number;
  totalOneTimeSubCashback: number;
  totalMonthlyDiscount: number;
  monthlyDeposit: number;
  depositMonths: number;
  deferMonths: number;
  maturityMonths: number;
  subMaturityRefund: number;
  generalPreedMaturityRefund: number;
  combinedMaturityRefund: number;
  includeCardBenefit: boolean;
  effectiveMonthlySupportDisplay: number;
}

const VOUCHER_CARD_ADD_MONTHLY_WON = 18_000;

export const HI_PLUS_VOUCHER_RECOMMENDED_COUNTS: Record<
  HiPlusKey,
  readonly number[]
> = {
  hi72: [5, 10, 12],
  hi90: [4, 10, 12],
  hi108: [10, 12],
};

export function getPreedPromoPlans(
  variant: PreedPromoVariant
): HiPlusPlanSpec[] {
  return variant === 'woongjin' ? WOONGJIN_PLAN_FREED_PLANS : HI_PLUS_PLANS;
}

export function getHiPlusCardSpendRecommendedCount(tierKey: HiPlusKey): number {
  if (tierKey === 'hi72') return 8; // 8 * 40,000 = 320,000원 (32만원)
  if (tierKey === 'hi90') return 6; // 6 * 50,000 = 300,000원 (30만원)
  return 5; // 5 * 60,000 = 300,000원 (30만원)
}

export function isHiPlusCardSpendMetCounts(
  counts?: Partial<HiPlusCounts> | null
): boolean {
  const c72 = Math.max(0, Math.floor(Number(counts?.hi72) || 0));
  const c90 = Math.max(0, Math.floor(Number(counts?.hi90) || 0));
  const c108 = Math.max(0, Math.floor(Number(counts?.hi108) || 0));
  if (c72 >= getHiPlusCardSpendRecommendedCount('hi72')) return true;
  if (c90 >= getHiPlusCardSpendRecommendedCount('hi90')) return true;
  if (c108 >= getHiPlusCardSpendRecommendedCount('hi108')) return true;
  const totalMonthlyDeposit = c72 * 40_000 + c90 * 50_000 + c108 * 60_000;
  return totalMonthlyDeposit >= 300_000;
}

export function getPreedPromoRowRecommendation(params: {
  variant: PreedPromoVariant;
  tierKey: HiPlusKey;
  count: number;
}): PreedPromoRowRecommendation | null {
  const { variant, tierKey, count } = params;
  if (variant === 'hiplus') {
    if (count === MAX_FREED_ACCOUNTS) {
      return {
        kind: 'max_saving',
        badgeLabel: '추천 · 최대',
        starOnDeposit: false,
      };
    }
    if (HI_PLUS_VOUCHER_RECOMMENDED_COUNTS[tierKey].includes(count)) {
      return {
        kind: 'voucher_recommended',
        badgeLabel: '추천',
        starOnDeposit: false,
      };
    }
    return null;
  }

  if (count === MAX_FREED_ACCOUNTS) {
    return {
      kind: 'max_saving',
      badgeLabel: '추천 · 최대',
      starOnDeposit: false,
    };
  }
  return null;
}

export function applyHiPlusPromoWithCardRule<
  T extends {
    hideSubPreed?: boolean;
    hiPlusCounts?: HiPlusCounts;
    selectedCardId?: AffiliateCardId;
    selectedCardTierId?: string;
    subLotteBilling5p?: boolean;
    subAutoTierCashback?: boolean;
    countPreedTowardCardSpend?: boolean;
    hiPlusPayoutMethod?: HiPlusPayoutMethod;
  }
>(
  prev: T,
  nextCounts: HiPlusCounts,
  options?: PreedPromoSelectOptions,
  fallbackCardSource?: PreedPromoCardFallbackSource | null
): T {
  if (options?.includeCardBenefit === false) {
    return {
      ...prev,
      hideSubPreed: false,
      hiPlusCounts: { ...nextCounts },
      selectedCardId: 'none' as AffiliateCardId,
      selectedCardTierId: '',
      subLotteBilling5p: false,
    };
  }

  const shouldActivateCard =
    options?.includeCardBenefit === true
      ? true
      : options?.autoActivateSubCard ?? isHiPlusCardSpendMetCounts(nextCounts);

  if (!shouldActivateCard) {
    return {
      ...prev,
      hideSubPreed: false,
      hiPlusCounts: { ...nextCounts },
    };
  }

  const curCardId = normalizeAffiliateCardId(prev.selectedCardId);
  const curCardSpec = AFFILIATE_CARDS.find((c) => c.id === curCardId);
  if (curCardSpec && curCardSpec.tiers.length > 0) {
    const validTierId =
      normalizeSelectedCardTierId(curCardId, prev.selectedCardTierId) ||
      curCardSpec.tiers[0].id;
    return {
      ...prev,
      hideSubPreed: false,
      hiPlusCounts: { ...nextCounts },
      selectedCardId: curCardId,
      selectedCardTierId: validTierId,
      countPreedTowardCardSpend: true,
    };
  }

  const fallbackCardId = normalizeAffiliateCardId(
    fallbackCardSource?.selectedCardId
  );
  const fallbackCardSpec = AFFILIATE_CARDS.find((c) => c.id === fallbackCardId);
  if (fallbackCardSpec && fallbackCardSpec.tiers.length > 0) {
    const validTierId =
      normalizeSelectedCardTierId(
        fallbackCardId,
        fallbackCardSource?.selectedCardTierId
      ) || fallbackCardSpec.tiers[0].id;
    return {
      ...prev,
      hideSubPreed: false,
      hiPlusCounts: { ...nextCounts },
      selectedCardId: fallbackCardId,
      selectedCardTierId: validTierId,
      subLotteBilling5p:
        fallbackCardId === 'lotte'
          ? Boolean(fallbackCardSource?.subLotteBilling5p ?? true)
          : false,
      subAutoTierCashback: prev.subAutoTierCashback ?? true,
      countPreedTowardCardSpend: true,
    };
  }

  const defaultLotte =
    AFFILIATE_CARDS.find((c) => c.id === 'lotte') || AFFILIATE_CARDS[0];
  const defaultTierId = defaultLotte?.tiers?.[0]?.id || 'lotte-30';

  return {
    ...prev,
    hideSubPreed: false,
    hiPlusCounts: { ...nextCounts },
    selectedCardId: (defaultLotte?.id || 'lotte') as AffiliateCardId,
    selectedCardTierId: defaultTierId,
    subLotteBilling5p: (defaultLotte?.id || 'lotte') === 'lotte',
    subAutoTierCashback: prev.subAutoTierCashback ?? true,
    countPreedTowardCardSpend: true,
    hiPlusPayoutMethod: prev.hiPlusPayoutMethod || 'card_bank',
  };
}

export function resolvePromoAffiliateCardMonthlyBenefit(
  quoteState?: Record<string, any> | null,
  fallbackCardSource?: PreedPromoCardFallbackSource | null
): { cardName: string; monthlyCardDiscount: number } {
  const curId = normalizeAffiliateCardId(quoteState?.selectedCardId);
  const curCard = AFFILIATE_CARDS.find((c) => c.id === curId);
  if (curCard && curCard.tiers.length > 0) {
    const tId = normalizeSelectedCardTierId(
      curId,
      quoteState?.selectedCardTierId
    );
    const tier = curCard.tiers.find((t) => t.id === tId) || curCard.tiers[0];
    return {
      cardName: curCard.shortName || curCard.name,
      monthlyCardDiscount: tier?.monthlyDiscount || VOUCHER_CARD_ADD_MONTHLY_WON,
    };
  }
  const fbId = normalizeAffiliateCardId(fallbackCardSource?.selectedCardId);
  const fbCard = AFFILIATE_CARDS.find((c) => c.id === fbId);
  if (fbCard && fbCard.tiers.length > 0) {
    const tId = normalizeSelectedCardTierId(
      fbId,
      fallbackCardSource?.selectedCardTierId
    );
    const tier = fbCard.tiers.find((t) => t.id === tId) || fbCard.tiers[0];
    return {
      cardName: fbCard.shortName || fbCard.name,
      monthlyCardDiscount: tier?.monthlyDiscount || VOUCHER_CARD_ADD_MONTHLY_WON,
    };
  }
  const defCard =
    AFFILIATE_CARDS.find((c) => c.id === 'lotte') || AFFILIATE_CARDS[0];
  const defTier = defCard?.tiers?.[0];
  return {
    cardName: defCard?.shortName || defCard?.name || '제휴카드',
    monthlyCardDiscount: defTier?.monthlyDiscount || VOUCHER_CARD_ADD_MONTHLY_WON,
  };
}

export function simulatePreedPromoPreview(params: {
  quoteState: Record<string, any>;
  tierKey: HiPlusKey;
  count: number;
  fallbackCardSource?: PreedPromoCardFallbackSource | null;
  includeCardBenefit?: boolean;
}): PreedPromoQuickPreviewSummary {
  const { quoteState, tierKey, fallbackCardSource } = params;
  const safeCount = Math.max(
    1,
    Math.min(MAX_FREED_ACCOUNTS, Math.floor(Number(params.count) || 1))
  );
  const nextCounts: HiPlusCounts = {
    hi72: tierKey === 'hi72' ? safeCount : 0,
    hi90: tierKey === 'hi90' ? safeCount : 0,
    hi108: tierKey === 'hi108' ? safeCount : 0,
  };

  const hadCardBefore =
    normalizeAffiliateCardId(quoteState?.selectedCardId) !== 'none';
  const shouldAutoActivate = isHiPlusCardSpendMetCounts(nextCounts);

  const simulatedState = applyHiPlusPromoWithCardRule(
    (quoteState || {}) as any,
    nextCounts,
    typeof params.includeCardBenefit === 'boolean'
      ? {
          includeCardBenefit: params.includeCardBenefit,
          autoActivateSubCard: params.includeCardBenefit,
        }
      : { autoActivateSubCard: shouldAutoActivate },
    fallbackCardSource
  );

  const quoteMode: 'subscription' | 'hybrid' =
    simulatedState?.quoteMode === 'hybrid' ? 'hybrid' : 'subscription';

  const subSummary = calculateSubscriptionSummary(simulatedState as any);
  const genSummary =
    quoteMode === 'hybrid'
      ? calculateGeneralPurchaseSummary(simulatedState as any)
      : null;
  const genPreedSummary =
    quoteMode === 'hybrid'
      ? calculateGeneralHiPreedSummary(
          simulatedState?.generalHiPreedCounts,
          Boolean(simulatedState?.hideHiPreed)
        )
      : null;

  const planSpec =
    HI_PLUS_PLANS.find((p) => p.id === tierKey) || HI_PLUS_PLANS[0];
  const hiSummary = subSummary.hiSummary;
  const finalMonthlyFee = Number(subSummary.finalMonthlyFee) || 0;
  const finalSubTotalFee = Number(subSummary.finalTotalFee) || 0;
  const surplusMeta = getSubscriptionSurplusMeta(
    finalMonthlyFee,
    subSummary.hiPlusPayoutMethod
  );

  const rawBaseMonthly =
    typeof subSummary.rawTotalBaseMonthly === 'number'
      ? subSummary.rawTotalBaseMonthly
      : Number(subSummary.totalBaseMonthly) || 0;
  const billedBaseMonthly = Number(subSummary.totalBaseMonthly) || 0;
  const monthlyBaseReduction = Math.max(0, rawBaseMonthly - billedBaseMonthly);
  const monthlyPreedSupport = Math.max(0, Number(subSummary.hiPlusMonthly) || 0);
  const monthlyCardDiscount = Math.max(0, Number(subSummary.cardDiscount) || 0);
  const hasActiveCard =
    monthlyCardDiscount > 0 &&
    Boolean(subSummary.currentCard) &&
    Boolean(subSummary.currentCardTier);

  const cardBenefitRaw = getSubCardBenefitLabel(subSummary.currentCard);
  const cardBenefitShort =
    cardBenefitRaw === '캐시백(현금입금)' ? '캐시백' : '청구할인';

  const generalPayPrice = genSummary ? Number(genSummary.payPrice) || 0 : 0;
  const generalNetPrice = genSummary ? Number(genSummary.rawNet) || 0 : 0;
  const generalTotalSum = genSummary ? Number(genSummary.sum) || 0 : 0;
  const hybridCombinedNetTotal =
    quoteMode === 'hybrid'
      ? generalNetPrice + finalSubTotalFee
      : finalSubTotalFee;

  const subMaturityRefund =
    Math.max(0, Number(hiSummary?.totalMaturityRefund) || 0) ||
    planSpec.maturityRefund * safeCount;
  const generalPreedMaturityRefund = genPreedSummary
    ? Math.max(0, Number(genPreedSummary.totalMaturityRefund) || 0)
    : 0;

  const effectiveCardAdd = Boolean(params.includeCardBenefit)
    ? VOUCHER_CARD_ADD_MONTHLY_WON
    : 0;

  return {
    quoteMode,
    tierKey,
    planName: planSpec.name,
    planCode: planSpec.planCode,
    count: safeCount,
    comboLabel: `${planSpec.name} × ${safeCount}개`,
    periodLabel: subSummary.periodLabel || '60개월',
    representativePeriod: Number(subSummary.representativePeriod) || 60,
    supportPeriodMonths: Number(subSummary.effectiveHiPlusPeriod) || 60,
    isPreed36On60Sub: Boolean(subSummary.isPreed36On60Sub),
    hasMultiPhaseFeel:
      Boolean(subSummary.hasMultiPhaseFeel || subSummary.isMixedPeriod) &&
      Array.isArray(subSummary.phaseSegments) &&
      subSummary.phaseSegments.length >= 2,
    phaseSegments: Array.isArray(subSummary.phaseSegments)
      ? subSummary.phaseSegments
      : [],
    finalMonthlyFee,
    isSurplusZone: surplusMeta.isSurplusZone,
    monthlySurplus: surplusMeta.monthlySurplus,
    finalSubTotalFee,
    generalPayPrice,
    generalNetPrice,
    generalTotalSum,
    hybridCombinedNetTotal,
    subItemCount: Array.isArray(subSummary.displayItems)
      ? subSummary.displayItems.length
      : 1,
    rawBaseMonthly,
    billedBaseMonthly,
    monthlyBaseReduction,
    monthlyPreedSupport,
    hasActiveCard,
    autoActivatedCard: !hadCardBefore && hasActiveCard,
    cardName:
      subSummary.currentCard?.shortName ||
      subSummary.currentCard?.name ||
      '제휴카드',
    cardBenefitLabel: cardBenefitShort,
    cardMinSpendShort: subSummary.currentCardTier?.minSpendShort || '',
    monthlyCardDiscount,
    totalOneTimeSubCashback: Math.max(
      0,
      Number(subSummary.totalSubCashback) || 0
    ),
    totalMonthlyDiscount:
      monthlyBaseReduction + monthlyPreedSupport + monthlyCardDiscount,
    monthlyDeposit:
      Math.max(0, Number(hiSummary?.totalMonthlyDeposit) || 0) ||
      planSpec.monthlyDeposit1to90 * safeCount,
    depositMonths: planSpec.depositMonths || 90,
    deferMonths: planSpec.deferMonths || 30,
    maturityMonths:
      (planSpec.depositMonths || 90) + (planSpec.deferMonths || 30),
    subMaturityRefund,
    generalPreedMaturityRefund,
    combinedMaturityRefund: subMaturityRefund + generalPreedMaturityRefund,
    includeCardBenefit: Boolean(params.includeCardBenefit),
    effectiveMonthlySupportDisplay: monthlyPreedSupport + effectiveCardAdd,
  };
}

export function resolveLotteMatchingTierKey(
  ctx?: LottePlanPromoContext | null
): HiPlusKey {
  if (!ctx || !ctx.isPlanApplied) return 'hi72';
  if (ctx.spendManwon >= 200) return 'hi108';
  if (ctx.spendManwon >= 120) return 'hi90';
  return 'hi72';
}

export function resolveLottePlanMonthlyCharge(
  ctx?: LottePlanPromoContext | null,
  fallbackUnitSupport = 20_000
): number {
  if (!ctx) return fallbackUnitSupport;
  if (!ctx.isPlanApplied) return 0;
  if (ctx.spendManwon >= 200) return 30_000;
  if (ctx.spendManwon >= 120) return 25_000;
  if (ctx.spendManwon > 0) return 20_000;
  return fallbackUnitSupport;
}

export function resolveLottePlanCodeLabelByCharge(charge: number): string {
  if (charge >= 30_000) return '108';
  if (charge >= 25_000) return '90';
  return '72';
}

export function resolveDefaultPromoTierKey(
  counts?: Partial<HiPlusCounts> | null,
  fallbackTier: HiPlusKey = 'hi72'
): HiPlusKey {
  const c72 = Math.max(0, Math.floor(Number(counts?.hi72) || 0));
  const c90 = Math.max(0, Math.floor(Number(counts?.hi90) || 0));
  const c108 = Math.max(0, Math.floor(Number(counts?.hi108) || 0));
  if (c72 > 0 && c90 === 0 && c108 === 0) return 'hi72';
  if (c90 > 0 && c72 === 0 && c108 === 0) return 'hi90';
  if (c108 > 0 && c72 === 0 && c90 === 0) return 'hi108';
  if (c72 > 0) return 'hi72';
  if (c90 > 0) return 'hi90';
  if (c108 > 0) return 'hi108';
  return fallbackTier;
}

export function describeWoongjinRowBenefit(params: {
  monthlySupport: number;
  monthlyDeposit: number;
  cardUsageMode: LottePromoCardUsageMode;
  isPlanApplied: boolean;
  planMonthlyCharge: number;
}): WoongjinRowBenefitDisplay {
  const {
    monthlySupport,
    monthlyDeposit,
    cardUsageMode,
    isPlanApplied,
    planMonthlyCharge,
  } = params;
  const netEffectiveDeposit36 = Math.max(0, monthlyDeposit - monthlySupport);

  if (cardUsageMode === 'use_card') {
    return {
      benefitPrimary: `월 ${monthlySupport.toLocaleString()}원 지원`,
      benefitSub: '',
      depositPrimary: `월 ${monthlyDeposit.toLocaleString()}원`,
      depositSub: `36개월 체감 월 ${netEffectiveDeposit36.toLocaleString()}원`,
      isWaiverOnly: false,
      extraBillingDiscount: 0,
      netEffectiveDeposit36,
    };
  }

  if (isPlanApplied && planMonthlyCharge > 0) {
    if (monthlySupport === planMonthlyCharge) {
      return {
        benefitPrimary: '청구금 무마',
        benefitSub: '미사용 청구 0원',
        depositPrimary: `월 ${monthlyDeposit.toLocaleString()}원`,
        depositSub: '',
        isWaiverOnly: true,
        extraBillingDiscount: 0,
        netEffectiveDeposit36,
      };
    }
    if (monthlySupport > planMonthlyCharge) {
      const extra = monthlySupport - planMonthlyCharge;
      return {
        benefitPrimary: `월 ${extra.toLocaleString()}원 청구할인`,
        benefitSub: '청구금 무마 포함',
        depositPrimary: `월 ${monthlyDeposit.toLocaleString()}원`,
        depositSub: '',
        isWaiverOnly: false,
        extraBillingDiscount: extra,
        netEffectiveDeposit36,
      };
    }
    const remaining = planMonthlyCharge - monthlySupport;
    return {
      benefitPrimary: `월 ${monthlySupport.toLocaleString()}원 상쇄`,
      benefitSub: `잔여 청구 ${remaining.toLocaleString()}원`,
      depositPrimary: `월 ${monthlyDeposit.toLocaleString()}원`,
      depositSub: '',
      isWaiverOnly: false,
      extraBillingDiscount: 0,
      netEffectiveDeposit36,
    };
  }

  return {
    benefitPrimary: `월 ${monthlySupport.toLocaleString()}원 청구할인`,
    benefitSub: '',
    depositPrimary: `월 ${monthlyDeposit.toLocaleString()}원`,
    depositSub: '',
    isWaiverOnly: false,
    extraBillingDiscount: monthlySupport,
    netEffectiveDeposit36,
  };
}

export function buildPreedPromoTierRows(params: {
  variant: PreedPromoVariant;
  tierKey: HiPlusKey;
  supportPeriodMonths?: number;
  maxCount?: number;
}): {
  plan: HiPlusPlanSpec;
  unitMonthlySupport: number;
  effectiveSupportMonths: number;
  rows: PreedPromoTierRow[];
} {
  const plans = getPreedPromoPlans(params.variant);
  const plan = plans.find((p) => p.id === params.tierKey) || plans[0];
  const effectiveSupportMonths =
    params.variant === 'woongjin'
      ? 36
      : params.supportPeriodMonths === 36 ||
        params.supportPeriodMonths === 48 ||
        params.supportPeriodMonths === 60
      ? params.supportPeriodMonths
      : 60;
  const unitMonthlySupport =
    params.variant === 'woongjin'
      ? plan.monthlySupport36
      : getHiPlusUnitMonthlySupport(plan, effectiveSupportMonths);
  const limit = Math.max(
    1,
    Math.min(
      MAX_FREED_ACCOUNTS,
      Math.floor(params.maxCount || MAX_FREED_ACCOUNTS)
    )
  );

  const rows: PreedPromoTierRow[] = [];
  for (let count = 1; count <= limit; count += 1) {
    rows.push({
      count,
      monthlySupport: unitMonthlySupport * count,
      totalSupport: plan.totalSupport * count,
      monthlyDeposit: plan.monthlyDeposit1to90 * count,
      totalDeposit: plan.maturityRefund * count,
    });
  }

  return {
    plan,
    unitMonthlySupport,
    effectiveSupportMonths,
    rows,
  };
}

function formatManwonClean(won: number): string {
  const man = won / 10_000;
  if (Number.isInteger(man)) {
    return `${man.toLocaleString()}만`;
  }
  if (won % 100 === 0) {
    const trimmed = Number(man.toFixed(2)).toString();
    return `${trimmed}만`;
  }
  return `${won.toLocaleString()}원`;
}

function formatMaturityManwon(won: number): string {
  if (won > 0 && won % 10_000 === 0) {
    return `${(won / 10_000).toLocaleString()}만원`;
  }
  return `${won.toLocaleString()}원`;
}

export interface WoongjinPreedTrustModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WoongjinPreedTrustModal: React.FC<
  WoongjinPreedTrustModalProps
> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const trustBanks = [
    '우리',
    '신한',
    '하나',
    '국민',
    '기업',
    '수협',
    '부산',
    'IM뱅크',
  ];

  return (
    <div
      className="no-print fixed inset-0 z-[90] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="웅진프리드라이프, 믿을 수 있는 이유"
      data-testid="woongjin-preed-trust-modal"
    >
      <div
        className="w-full max-w-[460px] max-h-[90dvh] flex flex-col rounded-2xl bg-white border border-[#BFDBFE] shadow-2xl overflow-hidden text-[#111827]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 bg-[#EFF6FF] border-b border-[#DBEAFE] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1D4ED8] text-white text-[10.5px] font-extrabold">
              <ShieldCheck className="w-3 h-3 shrink-0" />
              <span>상조 안전성 · 지급보증 안내</span>
            </div>
            <h4 className="text-sm sm:text-base font-black text-[#1E3A8A] tracking-tight mt-1 break-keep">
              웅진프리드라이프, 믿을 수 있는 이유
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="신뢰 안내 닫기"
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#DBEAFE]/70 text-[#1E3A8A] inline-flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5 bg-white">
          {/* 핵심 신뢰 배지 3개 */}
          <div className="grid grid-cols-1 gap-2">
            <div className="rounded-xl bg-[#F0F7FF] border border-[#BFDBFE] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#1E40AF] break-keep">
                업계 1위 상조 선수금
              </span>
              <span className="text-sm sm:text-[15px] font-black text-[#1D4ED8] tabular-nums whitespace-nowrap">
                2조 9,734억원
              </span>
            </div>
            <div className="rounded-xl bg-[#F0F7FF] border border-[#BFDBFE] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#1E40AF] break-keep">
                자산총계
              </span>
              <span className="text-sm sm:text-[15px] font-black text-[#1D4ED8] tabular-nums whitespace-nowrap">
                3조 2,823억원
              </span>
            </div>
            <div className="rounded-xl bg-[#F0F7FF] border border-[#BFDBFE] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#1E40AF] break-keep">
                제1금융권 지급보증·예치
              </span>
              <span className="text-sm sm:text-[15px] font-black text-[#1D4ED8] whitespace-nowrap">
                제1금융권 8곳 지급보증·예치
              </span>
            </div>
          </div>

          {/* 선수금 보전 & 보전기관 & 소비자만족지수 */}
          <div className="rounded-xl border border-[#DBEAFE] bg-[#F8FAFC] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-[#1E3A8A] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                <span>선수금 보전 비율·규모</span>
              </span>
              <span className="text-xs sm:text-[13px] font-black text-[#1D4ED8] tabular-nums">
                선수금 보전 51% 약 1.5조원
              </span>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
              <div className="text-[11px] font-extrabold text-[#334155]">
                보전기관 ({trustBanks.join('·')})
              </div>
              <div className="flex flex-wrap gap-1">
                {trustBanks.map((bank) => (
                  <span
                    key={bank}
                    className="px-2 py-0.5 rounded-md bg-white border border-[#CBD5E1] text-[11px] font-bold text-[#1E293B]"
                  >
                    {bank}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] flex items-center gap-1.5 text-xs font-extrabold text-[#1E40AF]">
              <Award className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span className="break-keep">
                소비자만족지수 상조 부문 13년 연속 1위
              </span>
            </div>
          </div>

          {/* 초록 안전망 박스 */}
          <div
            data-testid="trust-green-safety-net-box"
            className="rounded-xl bg-[#ECFDF5] border border-[#6EE7B7] px-3.5 py-3 space-y-1.5"
          >
            <div className="text-xs sm:text-[13.5px] font-black text-[#065F46] flex items-center gap-1.5 break-keep">
              <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0" />
              <span>폐업해도 이어지는 안전망, 내상조 그대로</span>
            </div>
            <p className="text-[11.5px] font-semibold text-[#047857] leading-relaxed break-keep">
              공정거래위원회 선정 참여업체로, 상조회사 폐업 시 기존 납입금액을
              100% 인정받아 추가 부담 없이 상조 서비스를 그대로 이어받을 수
              있습니다.
            </p>
          </div>

          {/* 공정거래위원회 '내상조 찾아줘' 새 창 링크 + 안내 */}
          <div className="space-y-2">
            <a
              href="https://mysangjo.or.kr"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="ftc-mysangjo-link"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shadow-xs transition"
            >
              <span className="break-keep text-center">
                공정거래위원회 &apos;내상조 찾아줘&apos;에서 확인하기
              </span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
            <p className="text-[11px] font-semibold text-[#475569] leading-snug break-keep px-0.5">
              상조회사 영업상태를 직접 확인하실 수 있습니다. 개인 계약 조회는
              보전기관(은행)을 통해 확인됩니다.
            </p>
          </div>

          {/* 하단 고지 */}
          <p className="text-[10.5px] font-medium text-[#64748B] leading-relaxed break-keep pt-1 border-t border-[#F1F5F9]">
            공정거래위원회 선불식 할부거래업자 정보공개 기준. 법정 보전 기준은
            선수금의 50%이며, 수치는 공시 시점 기준이라 변동될 수 있습니다.
          </p>
        </div>

        <div className="px-4 py-3 bg-white border-t border-[#E5E7EB] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#1E293B] text-xs sm:text-sm font-extrabold cursor-pointer transition"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};

export interface PreedPromoQuickPreviewModalProps {
  summary: PreedPromoQuickPreviewSummary;
  isCurrentActive?: boolean;
  maxSelectableCount?: number;
  onStepCount?: (nextCount: number) => void;
  onClose: () => void;
  onApply: () => void;
}

export const PreedPromoQuickPreviewModal: React.FC<
  PreedPromoQuickPreviewModalProps
> = ({
  summary,
  isCurrentActive = false,
  maxSelectableCount = MAX_FREED_ACCOUNTS,
  onStepCount,
  onClose,
  onApply,
}) => {
  const canStepPrev = Boolean(onStepCount) && summary.count > 1;
  const canStepNext =
    Boolean(onStepCount) && summary.count < maxSelectableCount;

  const cardMonthlyAdd = summary.includeCardBenefit
    ? VOUCHER_CARD_ADD_MONTHLY_WON
    : 0;
  const displayMonthlySupport = summary.monthlyPreedSupport + cardMonthlyAdd;
  const totalPeriodMonths = summary.supportPeriodMonths || 60;
  const totalPeriodSupport = displayMonthlySupport * totalPeriodMonths;

  return (
    <div
      className="no-print fixed inset-0 z-[85] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${summary.planName} ${summary.count}구좌 상세 혜택 안내`}
      data-testid="preed-promo-quick-preview-modal"
    >
      <div
        className="w-full max-w-[430px] max-h-[90dvh] flex flex-col rounded-2xl bg-white border border-[#E5E7EB] shadow-2xl overflow-hidden text-[#111827]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 헤더 */}
        <div className="px-4 py-3 bg-white border-b border-[#F1F5F9] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#fff5f7] border border-[#fecdd6] text-[#e6002d] text-[10.5px] font-extrabold tracking-tight whitespace-nowrap">
                Hi구독플러스 {summary.planCode} · {summary.count}구좌
              </span>
              <span className="text-[11px] font-bold text-[#6B7280] tabular-nums whitespace-nowrap">
                {totalPeriodMonths}개월 혜택 기준
              </span>
            </div>
            <h4 className="text-sm sm:text-[15px] font-black text-[#111827] tracking-tight mt-0.5 break-keep">
              구좌별 지원금 및 만기 환급 상세
            </h4>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onStepCount && maxSelectableCount > 1 && (
              <div className="inline-flex items-center rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-0.5">
                <button
                  type="button"
                  disabled={!canStepPrev}
                  onClick={() => canStepPrev && onStepCount(summary.count - 1)}
                  aria-label="이전 구좌 수"
                  className="min-h-[44px] min-w-[38px] rounded-lg text-[#111827] hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-1.5 text-[11.5px] font-black tabular-nums text-[#111827] whitespace-nowrap">
                  {summary.count}구좌
                </span>
                <button
                  type="button"
                  disabled={!canStepNext}
                  onClick={() => canStepNext && onStepCount(summary.count + 1)}
                  aria-label="다음 구좌 수"
                  className="min-h-[44px] min-w-[38px] rounded-lg text-[#111827] hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="상세 팝업 닫기"
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#F3F4F6] text-[#4B5563] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 본문: 1) 월 지원금 초대형 표시 -> 2) 60개월 총 지원금 -> 3) 네이비 박스 총 납부되어 돌려받을 금액 -> 4) 납부 기간 및 상세내역 타임라인 -> 5) 상조 결합 및 환급 조건 고지 */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5 bg-white">
          {/* 1. 월 지원금 초대형 표시 */}
          <div
            data-testid="promo-preview-hero-support"
            className="rounded-2xl bg-[#fff5f7] border border-[#fecdd6] px-4 py-4 text-center space-y-1.5"
          >
            <div className="text-xs font-extrabold text-[#e6002d]">
              매달 받는 월 지원금
            </div>
            <div className="text-3xl sm:text-[36px] font-black text-[#e6002d] tabular-nums tracking-tight leading-none py-0.5">
              월 {displayMonthlySupport.toLocaleString()}원
            </div>
            {summary.includeCardBenefit ? (
              <div className="text-[11.5px] font-extrabold text-[#be123c] tabular-nums break-keep">
                프리드 {formatManwonClean(summary.monthlyPreedSupport)} + 카드{' '}
                {formatManwonClean(cardMonthlyAdd)} (전월 실적 충족 시 현금 입금)
              </div>
            ) : (
              <div className="text-[11.5px] font-semibold text-[#6B7280] tabular-nums break-keep">
                Hi구독플러스 {summary.planCode} · {summary.count}구좌 기준
              </div>
            )}
          </div>

          {/* 2. 60개월 총 지원금 */}
          <div
            data-testid="promo-preview-total-support"
            className="rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] px-4 py-3 flex items-center justify-between gap-2 flex-wrap"
          >
            <span className="text-xs font-extrabold text-[#374151]">
              {totalPeriodMonths}개월 총 지원금
            </span>
            <span className="text-base sm:text-lg font-black text-[#e6002d] tabular-nums ml-auto">
              총 {totalPeriodSupport.toLocaleString()}원 (
              {formatMaturityManwon(totalPeriodSupport)})
            </span>
          </div>

          {/* 3. 네이비 박스: 총 납부되어 돌려받을 금액 */}
          <div
            data-testid="promo-preview-navy-refund-box"
            className="rounded-xl bg-[#0F172A] text-white px-4 py-3.5 flex items-center justify-between gap-3 flex-wrap shadow-xs"
          >
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold text-white">
                총 납부되어 돌려받을 금액
              </div>
              <div className="text-[11px] font-medium text-slate-300 break-keep">
                {summary.maturityMonths}회 만기 해약 신청 시 납부원금 100% 환급
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-white tabular-nums tracking-tight ml-auto">
              {summary.subMaturityRefund.toLocaleString()}원
              <span className="block text-[11px] font-bold text-slate-300 text-right">
                ({formatMaturityManwon(summary.subMaturityRefund)})
              </span>
            </div>
          </div>

          {/* 4. 납부 기간 및 상세내역 타임라인 */}
          <div
            data-testid="promo-preview-timeline"
            className="rounded-xl bg-white border border-[#E5E7EB] p-3.5 space-y-2.5"
          >
            <div className="text-xs font-extrabold text-[#111827]">
              납부 기간 및 상세내역
            </div>
            <div className="relative pl-4 space-y-2.5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[#E5E7EB]">
              <div className="relative flex items-center justify-between gap-2 text-xs">
                <span className="absolute -left-4 top-1 w-2.5 h-2.5 rounded-full bg-[#e6002d] ring-2 ring-[#fff5f7]" />
                <span className="font-bold text-[#374151] break-keep">
                  1~{summary.depositMonths}회 납입
                </span>
                <span className="font-extrabold text-[#111827] tabular-nums whitespace-nowrap">
                  월 {summary.monthlyDeposit.toLocaleString()}원
                </span>
              </div>
              <div className="relative flex items-center justify-between gap-2 text-xs">
                <span className="absolute -left-4 top-1 w-2.5 h-2.5 rounded-full bg-[#64748B] ring-2 ring-white" />
                <span className="font-bold text-[#374151] break-keep">
                  {summary.depositMonths + 1}~{summary.maturityMonths}회 거치
                </span>
                <span className="font-extrabold text-[#111827] tabular-nums whitespace-nowrap">
                  월 0원
                </span>
              </div>
              <div className="relative flex items-center justify-between gap-2 text-xs pt-1 border-t border-dashed border-[#E5E7EB]">
                <span className="absolute -left-4 top-2.5 w-2.5 h-2.5 rounded-full bg-[#0F172A] ring-2 ring-white" />
                <span className="font-extrabold text-[#0F172A] break-keep">
                  {summary.maturityMonths}회 만기 해약 신청
                </span>
                <span className="font-black text-[#e6002d] tabular-nums whitespace-nowrap">
                  납부원금 100% 환급
                </span>
              </div>
            </div>
          </div>

          {/* 5. 상조 결합 및 환급 조건 고지 */}
          <div
            data-testid="promo-preview-sangjo-notice"
            className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5 text-[11px] font-medium text-[#4B5563] leading-relaxed break-keep space-y-1"
          >
            <div className="font-extrabold text-[#111827]">
              상조 결합 및 만기 환급 조건 안내
            </div>
            <p>
              본 상품은 웅진프리드라이프 상조 결합 상품(Hi구독플러스)이며,
              라이프케어 서비스 미이용 후 {summary.maturityMonths}회 만기 해약
              신청 시 납부하신 원금 100%가 전액 환급됩니다 (중도 해약 시 해약환급금
              기준 적용).
            </p>
          </div>
        </div>

        {/* 6. 하단 버튼: 이 혜택으로 선택 & 닫기 */}
        <div className="px-4 py-3 bg-white border-t border-[#E5E7EB] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onApply}
            data-testid="promo-quick-preview-apply"
            className="flex-[1.4] min-h-[48px] py-2.5 px-3 rounded-xl bg-[#e6002d] hover:bg-[#c80026] text-white text-xs sm:text-sm font-black cursor-pointer transition shadow-xs"
          >
            이 혜택으로 선택
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="promo-quick-preview-close"
            className="flex-1 min-h-[48px] py-2.5 px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs sm:text-sm font-extrabold cursor-pointer transition"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};

export interface PreedPromotionPopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  variant: PreedPromoVariant;
  currentCounts?: Partial<HiPlusCounts> | null;
  supportPeriodMonths?: number;
  maxSelectableCount?: number;
  onSelectCounts: (
    nextCounts: HiPlusCounts,
    options?: PreedPromoSelectOptions
  ) => void;
  isCustomerViewer?: boolean;
  isModifiedFromOrigin?: boolean;
  onResetOrigin?: () => void;
  lottePlanContext?: LottePlanPromoContext | null;
  previewQuoteState?: Record<string, any> | null;
  previewCardFallback?: PreedPromoCardFallbackSource | null;
}

export const PreedPromotionPopupModal: React.FC<
  PreedPromotionPopupModalProps
> = ({
  isOpen,
  onClose,
  variant,
  currentCounts,
  supportPeriodMonths = 60,
  maxSelectableCount = MAX_FREED_ACCOUNTS,
  onSelectCounts,
  isCustomerViewer = false,
  isModifiedFromOrigin = false,
  onResetOrigin,
  lottePlanContext,
  previewQuoteState,
  previewCardFallback,
}) => {
  const defaultTierForContext: HiPlusKey =
    variant === 'woongjin'
      ? resolveLotteMatchingTierKey(lottePlanContext)
      : 'hi72';

  const [selectedTier, setSelectedTier] = useState<HiPlusKey>(() =>
    resolveDefaultPromoTierKey(currentCounts, defaultTierForContext)
  );

  const [activeCardMode, setActiveCardMode] =
    useState<LottePromoCardUsageMode>(
      () => lottePlanContext?.cardUsageMode ?? 'use_card'
    );

  const [includeCardBenefit, setIncludeCardBenefit] = useState<boolean>(false);
  const [hasTouchedCardCheck, setHasTouchedCardCheck] =
    useState<boolean>(false);
  const [isTrustModalOpen, setIsTrustModalOpen] = useState<boolean>(false);

  const [previewTarget, setPreviewTarget] = useState<{
    tier: HiPlusKey;
    count: number;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedTier(
        resolveDefaultPromoTierKey(currentCounts, defaultTierForContext)
      );
      setActiveCardMode(lottePlanContext?.cardUsageMode ?? 'use_card');
      setIncludeCardBenefit(false);
      setHasTouchedCardCheck(false);
      setIsTrustModalOpen(false);
      setPreviewTarget(null);
    }
  }, [
    isOpen,
    currentCounts,
    defaultTierForContext,
    lottePlanContext?.cardUsageMode,
  ]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isTrustModalOpen) {
          setIsTrustModalOpen(false);
        } else if (previewTarget) {
          setPreviewTarget(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, previewTarget, isTrustModalOpen]);

  const safeCounts: HiPlusCounts = useMemo(
    () => ({
      hi72: Math.max(0, Math.floor(Number(currentCounts?.hi72) || 0)),
      hi90: Math.max(0, Math.floor(Number(currentCounts?.hi90) || 0)),
      hi108: Math.max(0, Math.floor(Number(currentCounts?.hi108) || 0)),
    }),
    [currentCounts]
  );

  const totalActiveAccounts =
    safeCounts.hi72 + safeCounts.hi90 + safeCounts.hi108;

  const plans = getPreedPromoPlans(variant);
  const brandTitle = variant === 'woongjin' ? 'Hi웅진플랜' : 'Hi구독플러스';
  const isWoongjin = variant === 'woongjin';

  const effectivePreviewState = useMemo(
    () =>
      previewQuoteState || {
        quoteMode: 'subscription',
        subscriptionPeriod:
          supportPeriodMonths === 36 || supportPeriodMonths === 60
            ? supportPeriodMonths
            : 60,
        hiPlusSupportPeriod:
          supportPeriodMonths === 36 || supportPeriodMonths === 60
            ? supportPeriodMonths
            : 60,
        items: [],
      },
    [previewQuoteState, supportPeriodMonths]
  );
  const hasPreviewSupport = !isWoongjin;

  const isLottePlanApplied = lottePlanContext
    ? Boolean(lottePlanContext.isPlanApplied)
    : true;
  const matchingLotteTierKey =
    isWoongjin && lottePlanContext?.isPlanApplied
      ? resolveLotteMatchingTierKey(lottePlanContext)
      : null;

  const tierTable = useMemo(
    () =>
      buildPreedPromoTierRows({
        variant,
        tierKey: selectedTier,
        supportPeriodMonths,
        maxCount: MAX_FREED_ACCOUNTS,
      }),
    [variant, selectedTier, supportPeriodMonths]
  );

  const activePreviewSummary = useMemo(() => {
    if (!hasPreviewSupport || !previewTarget) return null;
    return simulatePreedPromoPreview({
      quoteState: effectivePreviewState,
      tierKey: previewTarget.tier,
      count: previewTarget.count,
      fallbackCardSource: previewCardFallback,
      includeCardBenefit,
    });
  }, [
    hasPreviewSupport,
    previewTarget,
    effectivePreviewState,
    previewCardFallback,
    includeCardBenefit,
  ]);

  const popupPlanMonthlyCharge = resolveLottePlanMonthlyCharge(
    lottePlanContext,
    tierTable.unitMonthlySupport
  );
  const popupPlanCodeLabel = resolveLottePlanCodeLabelByCharge(
    popupPlanMonthlyCharge
  );

  useBodyScrollLock(Boolean(isOpen));
  if (!isOpen) return null;

  const isSingleTierExactMatch = (tier: HiPlusKey, count: number): boolean => {
    const otherSum =
      (tier === 'hi72' ? 0 : safeCounts.hi72) +
      (tier === 'hi90' ? 0 : safeCounts.hi90) +
      (tier === 'hi108' ? 0 : safeCounts.hi108);
    if (otherSum !== 0 || safeCounts[tier] !== count) return false;
    if (isWoongjin && lottePlanContext) {
      return activeCardMode === lottePlanContext.cardUsageMode;
    }
    return true;
  };

  const handleChooseRow = (tier: HiPlusKey, count: number) => {
    if (count > maxSelectableCount) return;
    const next: HiPlusCounts = {
      hi72: tier === 'hi72' ? count : 0,
      hi90: tier === 'hi90' ? count : 0,
      hi108: tier === 'hi108' ? count : 0,
    };
    if (isWoongjin) {
      onSelectCounts(next, { cardUsageMode: activeCardMode });
    } else if (includeCardBenefit) {
      onSelectCounts(next, {
        includeCardBenefit: true,
        autoActivateSubCard: true,
      });
    } else if (hasTouchedCardCheck) {
      onSelectCounts(next, {
        includeCardBenefit: false,
        autoActivateSubCard: false,
      });
    } else {
      onSelectCounts(next, {
        autoActivateSubCard: isHiPlusCardSpendMetCounts(next),
      });
    }
    setPreviewTarget(null);
    onClose();
  };

  const handleClearZero = () => {
    if (isWoongjin) {
      onSelectCounts(
        { hi72: 0, hi90: 0, hi108: 0 },
        { cardUsageMode: activeCardMode }
      );
    } else {
      onSelectCounts(
        { hi72: 0, hi90: 0, hi108: 0 },
        { autoActivateSubCard: false }
      );
    }
    setPreviewTarget(null);
    onClose();
  };

  if (!isWoongjin) {
    const voucherModalNode = (
      <div
        className="no-print fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="웅진프리드라이프 상조 결합 Hi구독플러스 지원금 바우처"
        data-testid="hiplus-voucher-popup-modal"
      >
        <div
          className="w-full sm:max-w-[540px] max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white border border-[#E5E7EB] border-t-4 border-t-[#e6002d] shadow-2xl overflow-hidden text-[#111827]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* 상단 제목 영역: 배지 + 제목 + 조건줄 + 닫기 버튼 */}
          <div className="px-4 sm:px-5 pt-3.5 pb-2.5 bg-white border-b border-[#F1F5F9] shrink-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff5f7] border border-[#fecdd6] text-[#e6002d] text-[10.5px] sm:text-[11px] font-extrabold tracking-tight">
                  웅진프리드라이프 상조 결합 · Hi구독플러스
                </span>
                <h3 className="text-[15px] sm:text-[17px] font-black text-[#111827] tracking-tight leading-snug break-keep">
                  매달 지원금 받고, 낸 돈은 만기에 전액 환급
                </h3>
                <p className="text-[11px] sm:text-xs font-semibold text-[#6B7280] leading-snug break-keep">
                  라이프케어 미이용 · 120회 만기 해약 신청 기준 · 60개월 혜택 기준
                  {tierTable.effectiveSupportMonths !== 60
                    ? ` (현재 약정 ${tierTable.effectiveSupportMonths}개월 산출)`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="프로모션 팝업 닫기"
                className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1 rounded-xl hover:bg-[#F3F4F6] text-[#4B5563] inline-flex items-center justify-center cursor-pointer shrink-0 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 신뢰 버튼: 제목·조건줄 바로 아래, 구간 탭 위 (신뢰 구간만 파랑) */}
            <button
              type="button"
              onClick={() => setIsTrustModalOpen(true)}
              data-testid="open-woongjin-trust-modal"
              className="mt-2.5 w-full min-h-[50px] px-3.5 py-2 rounded-xl bg-[#EFF6FF] hover:bg-[#DBEAFE]/80 border border-[#BFDBFE] flex items-center justify-between gap-2 text-left cursor-pointer transition"
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-black text-[#1E40AF] flex items-center gap-1.5 break-keep">
                  <ShieldCheck className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                  <span>웅진프리드라이프, 믿을 수 있는 이유</span>
                </div>
                <div className="text-[10.5px] sm:text-[11px] font-bold text-[#2563EB] mt-0.5 break-keep">
                  업계 1위 · 자산 3.2조 · 제1금융권 8곳 지급보증
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#1D4ED8] shrink-0" />
            </button>
          </div>

          {/* 컨트롤 영역: 72·90·108 구간 탭 + 제휴카드 혜택 추가 토글 스위치 + 해제/복귀 */}
          <div className="px-3.5 sm:px-5 py-2.5 bg-white border-b border-[#F1F5F9] shrink-0 space-y-2">
            {/* 72 / 90 / 108 구간 탭 (1구좌당 월 지원금 병기) */}
            <div
              className="grid grid-cols-3 gap-1.5 sm:gap-2"
              role="tablist"
              aria-label="Hi구독플러스 구간 선택"
            >
              {plans.map((p) => {
                const isSelected = selectedTier === p.id;
                const activeCntInTier = safeCounts[p.id] || 0;
                const tabUnitSupport60 = p.monthlySupport60;

                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`voucher-tier-tab-${p.planCode}`}
                    onClick={() => setSelectedTier(p.id)}
                    className={`relative min-h-[52px] py-2 px-1.5 sm:px-2.5 rounded-xl border-2 text-center transition cursor-pointer flex flex-col items-center justify-center ${
                      isSelected
                        ? 'bg-[#e6002d] border-[#e6002d] text-white shadow-xs'
                        : 'bg-white border-[#E5E7EB] text-[#111827] hover:border-[#e6002d]/50'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1 flex-wrap">
                      <span className="text-sm sm:text-base font-black tabular-nums tracking-tight leading-none">
                        {p.planCode}구간
                      </span>
                      {activeCntInTier > 0 && (
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums leading-tight ${
                            isSelected
                              ? 'bg-white text-[#e6002d]'
                              : 'bg-[#e6002d] text-white'
                          }`}
                        >
                          {activeCntInTier}구좌
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-[10px] sm:text-[11px] font-extrabold mt-1 tabular-nums tracking-tight whitespace-nowrap leading-none ${
                        isSelected ? 'text-white/95' : 'text-[#e6002d]'
                      }`}
                    >
                      1구좌 {tabUnitSupport60.toLocaleString()}원
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 제휴카드 혜택 추가 토글 스위치 */}
            <button
              type="button"
              role="switch"
              aria-checked={includeCardBenefit}
              data-testid="toggle-add-affiliate-card-benefit"
              onClick={() => {
                setHasTouchedCardCheck(true);
                setIncludeCardBenefit((prev) => !prev);
              }}
              className={`w-full min-h-[50px] px-3.5 py-2 rounded-xl border flex items-center justify-between gap-2.5 text-left transition cursor-pointer ${
                includeCardBenefit
                  ? 'bg-[#fff5f7] border-[#e6002d] text-[#111827]'
                  : 'bg-[#FAFAFA] border-[#E5E7EB] text-[#111827] hover:border-[#D1D5DB]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-black text-[#111827] break-keep">
                  제휴카드 혜택 추가
                </div>
                <div
                  className={`text-[10.5px] sm:text-[11px] font-bold mt-0.5 tabular-nums break-keep ${
                    includeCardBenefit ? 'text-[#e6002d]' : 'text-[#6B7280]'
                  }`}
                >
                  +월 18,000원 · 전월 실적 충족 시 현금 입금
                </div>
              </div>

              <span
                aria-hidden="true"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                  includeCardBenefit ? 'bg-[#e6002d]' : 'bg-[#CBD5E1]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
                    includeCardBenefit ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>

            {/* 보조 상태바: 행 클릭 안내 + 미적용(0개) 해제 동선 + 초기 셋팅 복귀 */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="font-semibold text-[#6B7280] break-keep">
                행을 누르면 상세 내역 확인 · 우측{' '}
                <strong className="font-extrabold text-[#111827]">선택</strong>{' '}
                클릭 시 견적 반영
              </span>

              <div className="flex items-center gap-1.5 ml-auto">
                {isCustomerViewer && isModifiedFromOrigin && onResetOrigin && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetOrigin();
                      onClose();
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] font-extrabold text-[11px] cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>초기 셋팅 복귀</span>
                  </button>
                )}
                {totalActiveAccounts > 0 && (
                  <button
                    type="button"
                    data-testid="voucher-clear-zero-btn"
                    onClick={handleClearZero}
                    className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] border border-[#D1D5DB] text-[#374151] font-extrabold text-[11px] cursor-pointer whitespace-nowrap"
                  >
                    미적용 (0개)
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 1~12구좌 A 바우처 행 리스트 */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-3 space-y-2 bg-white">
            {tierTable.rows.map((row) => {
              const isCurrentRow = isSingleTierExactMatch(
                selectedTier,
                row.count
              );
              const isOverCap = row.count > maxSelectableCount;
              const recommendation = getPreedPromoRowRecommendation({
                variant: 'hiplus',
                tierKey: selectedTier,
                count: row.count,
              });
              const isRecommended = Boolean(recommendation);
              const displayMonthlySupport =
                row.monthlySupport +
                (includeCardBenefit ? VOUCHER_CARD_ADD_MONTHLY_WON : 0);

              const voucherCardClass = isOverCap
                ? 'opacity-45 cursor-not-allowed bg-[#F9FAFB] border border-[#E5E7EB]'
                : isRecommended
                ? 'bg-[#fff5f7] hover:bg-[#ffeef2] border-[1.5px] border-dashed border-[#e6002d] cursor-pointer'
                : isCurrentRow
                ? 'bg-[#fffafb] border-[1.5px] border-solid border-[#e6002d] cursor-pointer'
                : 'bg-white hover:bg-[#FAFAFA] border border-[#E5E7EB] cursor-pointer';

              return (
                <div
                  key={`${selectedTier}-${row.count}`}
                  role="button"
                  tabIndex={isOverCap ? -1 : 0}
                  aria-disabled={isOverCap}
                  data-testid={`promo-row-${selectedTier}-${row.count}`}
                  data-recommended={isRecommended ? 'true' : 'false'}
                  onClick={() => {
                    if (!isOverCap) {
                      setPreviewTarget({
                        tier: selectedTier,
                        count: row.count,
                      });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      !isOverCap &&
                      (e.key === 'Enter' || e.key === ' ') &&
                      e.target === e.currentTarget
                    ) {
                      e.preventDefault();
                      setPreviewTarget({
                        tier: selectedTier,
                        count: row.count,
                      });
                    }
                  }}
                  className={`relative rounded-xl px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 transition ${voucherCardClass}`}
                >
                  {/* 좌측~중앙: 구좌 + 살짝 기울어진 추천 도장 배지 + 월 지원금(크고 굵은 빨간 숫자) + 월 납부액(작고 회색 + 만기 환급 꼬리표) */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-xs font-black tabular-nums whitespace-nowrap ${
                          isCurrentRow || isRecommended
                            ? 'bg-[#e6002d]/10 text-[#e6002d]'
                            : 'bg-[#F3F4F6] text-[#111827]'
                        }`}
                      >
                        {row.count}구좌
                      </span>

                      {recommendation && (
                        <span
                          data-testid={`voucher-stamp-${selectedTier}-${row.count}`}
                          className="inline-flex items-center px-2 py-0.5 rounded-[5px] border-[1.5px] border-[#e6002d] bg-white text-[#e6002d] text-[10.5px] font-black tracking-tight whitespace-nowrap -rotate-3 shadow-[0_1px_2px_rgba(230,0,45,0.12)]"
                        >
                          {recommendation.badgeLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-lg sm:text-xl font-black text-[#e6002d] tabular-nums tracking-tight leading-tight whitespace-nowrap">
                        월 {displayMonthlySupport.toLocaleString()}원
                      </span>
                      {includeCardBenefit && (
                        <span className="text-[11px] font-extrabold text-[#e6002d]/85 tabular-nums whitespace-nowrap">
                          프리드 {formatManwonClean(row.monthlySupport)} + 카드
                          1.8만
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-[11px] sm:text-xs text-[#6B7280] font-medium tabular-nums">
                      <span className="whitespace-nowrap">
                        월 납부 {row.monthlyDeposit.toLocaleString()}원
                      </span>
                      <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10px] font-bold text-[#4B5563] whitespace-nowrap">
                        만기 환급
                      </span>
                    </div>
                  </div>

                  {/* 우측 별도 터치 영역(>=44px): 선택 / 적용중 */}
                  <div className="shrink-0 flex items-center">
                    {isOverCap ? (
                      <span className="min-h-[44px] min-w-[60px] px-2.5 rounded-xl bg-[#F3F4F6] text-[#9CA3AF] text-[11px] font-bold inline-flex items-center justify-center whitespace-nowrap">
                        한도초과
                      </span>
                    ) : isCurrentRow ? (
                      <button
                        type="button"
                        data-testid={`promo-active-${selectedTier}-${row.count}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleChooseRow(selectedTier, row.count);
                        }}
                        className="min-h-[44px] min-w-[66px] px-3 rounded-xl bg-[#e6002d] text-white text-xs font-black inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shadow-xs"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3] shrink-0" />
                        <span>적용중</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={`promo-choose-${selectedTier}-${row.count}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleChooseRow(selectedTier, row.count);
                        }}
                        className="min-h-[44px] min-w-[66px] px-3 rounded-xl bg-white hover:bg-[#e6002d] text-[#e6002d] hover:text-white border-[1.5px] border-[#e6002d] text-xs font-black inline-flex items-center justify-center whitespace-nowrap cursor-pointer transition"
                      >
                        선택
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {maxSelectableCount < MAX_FREED_ACCOUNTS && (
              <p className="text-[11px] font-semibold text-[#6B7280] break-keep px-1 pt-1">
                ※ 일반구매 Hi프리드와 합산 최대 {MAX_FREED_ACCOUNTS}구좌까지 선택
                가능합니다 (현재 {maxSelectableCount}구좌 선택 가능).
              </p>
            )}
          </div>

          {/* 하단 필수 고지: 상조 결합 상품 명시 */}
          <div className="px-4 sm:px-5 py-2.5 bg-[#FAFAFA] border-t border-[#E5E7EB] shrink-0">
            <p className="text-[10.5px] sm:text-[11px] font-semibold text-[#4B5563] break-keep leading-relaxed">
              본 혜택은 웅진프리드라이프{' '}
              <strong className="font-extrabold text-[#111827]">
                상조 결합 상품(Hi구독플러스)
              </strong>
              으로 90회 납입 · 30회 거치(월 0원) 구조이며, 라이프케어 미이용 후
              120회 만기 해약 신청 시 납부원금 100%가 전액 환급됩니다.
              {isCustomerViewer
                ? ' 고객 뷰어 변경분은 새로고침 시 초기 셋팅으로 돌아옵니다.'
                : ''}
            </p>
          </div>
        </div>

        {activePreviewSummary && previewTarget && (
          <PreedPromoQuickPreviewModal
            summary={activePreviewSummary}
            isCurrentActive={isSingleTierExactMatch(
              previewTarget.tier,
              previewTarget.count
            )}
            maxSelectableCount={maxSelectableCount}
            onStepCount={(nextCnt) =>
              setPreviewTarget({ tier: previewTarget.tier, count: nextCnt })
            }
            onClose={() => setPreviewTarget(null)}
            onApply={() =>
              handleChooseRow(previewTarget.tier, previewTarget.count)
            }
          />
        )}

        <WoongjinPreedTrustModal
          isOpen={isTrustModalOpen}
          onClose={() => setIsTrustModalOpen(false)}
        />
      </div>
    );

    return typeof document !== 'undefined'
      ? createPortal(voucherModalNode, document.body)
      : voucherModalNode;
  }

  const rowGridColsClass =
    activeCardMode === 'use_card'
      ? 'grid-cols-[52px_0.92fr_1.18fr_56px] sm:grid-cols-[72px_1fr_1.1fr_74px]'
      : 'grid-cols-[52px_1.18fr_0.92fr_56px] sm:grid-cols-[72px_1.1fr_1fr_74px]';

  const modalNode = (
    <div
      className="no-print fixed inset-0 z-[75] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${brandTitle} 프로모션 72·90·108 월 혜택 및 납부액 선택`}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131C2E] border border-[#CBD5E1] dark:border-slate-700 border-t-4 border-t-[#1D4ED8] shadow-2xl overflow-hidden text-[#111827] dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 타이틀 헤더 */}
        <div className="px-4 sm:px-5 py-3 bg-[#F8FAFC] dark:bg-slate-800/90 border-b border-[#E5E7EB] dark:border-slate-700 flex items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#1D4ED8] text-white text-[10.5px] font-extrabold whitespace-nowrap">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>만기 100% 환급</span>
              </span>
              <span className="text-[11px] font-bold text-[#4B5563] dark:text-slate-300 tabular-nums tracking-tight">
                {tierTable.effectiveSupportMonths}개월 혜택 기준
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-[#111827] dark:text-white break-keep leading-snug">
              {brandTitle} 72 · 90 · 108 월 혜택표
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="프로모션 팝업 닫기"
            className="min-h-[44px] min-w-[44px] p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#4B5563] dark:text-slate-300 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 상단 컨트롤 영역: (롯데플랜 전용) 카드 사용/미사용 전환 + 72 / 90 / 108 탭 */}
        <div className="px-3.5 sm:px-5 py-2.5 bg-white dark:bg-[#131C2E] border-b border-[#E5E7EB] dark:border-slate-700 shrink-0 space-y-2">
          <div
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/90 border border-[#E2E8F0] dark:border-slate-700"
            role="tablist"
            aria-label="롯데 플랜 카드 사용 여부 기준"
          >
            <button
              type="button"
              data-testid="woongjin-mode-use-card"
              onClick={() => setActiveCardMode('use_card')}
              className={`min-h-[44px] py-2 px-2.5 rounded-lg text-left transition cursor-pointer flex items-center justify-between gap-1.5 ${
                activeCardMode === 'use_card'
                  ? 'bg-white dark:bg-[#1D4ED8] text-[#111827] dark:text-white shadow-xs border border-[#CBD5E1] dark:border-blue-400'
                  : 'text-[#4B5563] dark:text-slate-300 hover:text-[#111827]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-black flex items-center gap-1 leading-tight">
                  <CreditCard className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-blue-200 shrink-0" />
                  <span>카드 사용 시</span>
                </div>
                <div
                  className={`text-[10.5px] font-bold mt-0.5 leading-tight break-keep ${
                    activeCardMode === 'use_card'
                      ? 'text-[#1D4ED8] dark:text-blue-100'
                      : 'text-[#6B7280] dark:text-slate-400'
                  }`}
                >
                  36개월간 매월 회비 지원
                </div>
              </div>
              {activeCardMode === 'use_card' && (
                <Check className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-white stroke-[3] shrink-0" />
              )}
            </button>

            <button
              type="button"
              data-testid="woongjin-mode-no-card"
              onClick={() => setActiveCardMode('no_card')}
              className={`min-h-[44px] py-2 px-2.5 rounded-lg text-left transition cursor-pointer flex items-center justify-between gap-1.5 ${
                activeCardMode === 'no_card'
                  ? 'bg-white dark:bg-[#1D4ED8] text-[#111827] dark:text-white shadow-xs border border-[#CBD5E1] dark:border-blue-400'
                  : 'text-[#4B5563] dark:text-slate-300 hover:text-[#111827]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-black leading-tight">
                  카드 미사용 시
                </div>
                <div
                  className={`text-[10.5px] font-bold mt-0.5 leading-tight break-keep ${
                    activeCardMode === 'no_card'
                      ? 'text-[#1D4ED8] dark:text-blue-100'
                      : 'text-[#6B7280] dark:text-slate-400'
                  }`}
                >
                  {isLottePlanApplied
                    ? '1개 청구무마 · 2개+ 청구할인'
                    : '36개월간 매월 청구할인'}
                </div>
              </div>
              {activeCardMode === 'no_card' && (
                <Check className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-white stroke-[3] shrink-0" />
              )}
            </button>
          </div>

          {/* 72 / 90 / 108 구간 탭 */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {plans.map((p) => {
              const isSelected = selectedTier === p.id;
              const activeCntInTier = safeCounts[p.id] || 0;
              const isMatchingPlan =
                matchingLotteTierKey === p.id && activeCntInTier === 0;
              const unitMonthly = p.monthlySupport36;
              const unitNet36 = Math.max(
                0,
                p.monthlyDeposit1to90 - p.monthlySupport36
              );
              const thisTabCharge = resolveLottePlanMonthlyCharge(
                lottePlanContext,
                unitMonthly
              );

              const subCaption =
                activeCardMode === 'use_card'
                  ? `월 ${formatManwonClean(unitMonthly)} 지원·체감 ${formatManwonClean(unitNet36)}`
                  : isLottePlanApplied && unitMonthly === thisTabCharge
                  ? `1개 무마 · +월 ${formatManwonClean(unitMonthly)}`
                  : isLottePlanApplied
                  ? `월 ${formatManwonClean(unitMonthly)} 상쇄·할인`
                  : `월 ${formatManwonClean(unitMonthly)} 청구할인`;

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedTier(p.id)}
                  className={`relative min-h-[48px] py-2 px-1.5 sm:px-3 rounded-xl border-2 text-center transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#111827] dark:bg-[#1D4ED8] border-[#111827] dark:border-blue-400 text-white shadow-xs'
                      : 'bg-[#F8FAFC] dark:bg-slate-800/80 border-[#D1D5DB] dark:border-slate-700 text-[#111827] dark:text-slate-200 hover:border-[#1D4ED8]'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 flex-wrap">
                    <span className="text-base sm:text-lg font-black tabular-nums tracking-tight leading-none">
                      {p.planCode}
                    </span>
                    {activeCntInTier > 0 ? (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums tracking-tight ${
                          isSelected
                            ? 'bg-white text-[#111827]'
                            : 'bg-[#1D4ED8] text-white'
                        }`}
                      >
                        {activeCntInTier}개
                      </span>
                    ) : isMatchingPlan ? (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-extrabold ${
                          isSelected
                            ? 'bg-blue-500/30 text-blue-100'
                            : 'bg-[#DBEAFE] text-[#1D4ED8]'
                        }`}
                      >
                        플랜맞춤
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`text-[10px] sm:text-[11px] font-bold mt-1 tabular-nums tracking-tight whitespace-nowrap leading-tight ${
                      isSelected
                        ? 'text-blue-200 dark:text-blue-100'
                        : 'text-[#1D4ED8] dark:text-blue-300'
                    }`}
                  >
                    {subCaption}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span className="font-bold text-[#374151] dark:text-slate-300 break-keep">
              {activeCardMode === 'use_card' ? (
                <>
                  <strong className="font-black text-[#1D4ED8] dark:text-blue-300">
                    {tierTable.plan.name}
                  </strong>{' '}
                  · 36개월간 1개당 월{' '}
                  {tierTable.unitMonthlySupport.toLocaleString()}원 지원 (체감 월{' '}
                  {Math.max(
                    0,
                    tierTable.plan.monthlyDeposit1to90 -
                      tierTable.unitMonthlySupport
                  ).toLocaleString()}
                  원)
                </>
              ) : isLottePlanApplied && popupPlanMonthlyCharge > 0 ? (
                tierTable.unitMonthlySupport === popupPlanMonthlyCharge ? (
                  <>
                    <strong className="font-black text-[#1D4ED8] dark:text-blue-300">
                      {popupPlanCodeLabel} 플랜 맞춤
                    </strong>{' '}
                    · 1개 청구금 무마, 2개부터 월{' '}
                    {tierTable.unitMonthlySupport.toLocaleString()}원씩 청구할인
                  </>
                ) : (
                  <>
                    <strong className="font-black text-[#1D4ED8] dark:text-blue-300">
                      현재 {popupPlanCodeLabel} 플랜(미사용 월{' '}
                      {popupPlanMonthlyCharge.toLocaleString()}원)
                    </strong>{' '}
                    · {tierTable.plan.name} (1개당 월{' '}
                    {tierTable.unitMonthlySupport.toLocaleString()}원 상쇄·할인)
                  </>
                )
              ) : (
                <>
                  <strong className="font-black text-[#1D4ED8] dark:text-blue-300">
                    {tierTable.plan.name}
                  </strong>{' '}
                  · 1개당 월 {tierTable.unitMonthlySupport.toLocaleString()}원
                  청구할인 / 월{' '}
                  {tierTable.plan.monthlyDeposit1to90.toLocaleString()}원 납부
                </>
              )}
            </span>

            <div className="flex items-center gap-1.5 ml-auto">
              {isCustomerViewer && isModifiedFromOrigin && onResetOrigin && (
                <button
                  type="button"
                  onClick={() => {
                    onResetOrigin();
                    onClose();
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EFF6FF] dark:bg-blue-950/60 border border-[#BFDBFE] dark:border-blue-700 text-[#1D4ED8] dark:text-blue-300 font-extrabold text-[11px] cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span>초기 셋팅 복귀</span>
                </button>
              )}
              {totalActiveAccounts > 0 && (
                <button
                  type="button"
                  onClick={handleClearZero}
                  className="min-h-[44px] px-2.5 py-1 rounded-md bg-[#F3F4F6] dark:bg-slate-800 hover:bg-[#E5E7EB] border border-[#D1D5DB] dark:border-slate-600 text-[#374151] dark:text-slate-200 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                >
                  미적용 (0개)
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 중앙 스크롤 테이블: 롯데플랜 전용 1개 ~ 12개 */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-2.5 space-y-2">
          <div className="rounded-xl border border-[#CBD5E1] dark:border-slate-700 overflow-hidden">
            <div
              className={`grid ${rowGridColsClass} items-center bg-[#111827] dark:bg-slate-800 text-white px-2.5 sm:px-3.5 py-2 text-[10.5px] sm:text-xs font-extrabold`}
            >
              <div>갯수</div>
              <div className="text-right pr-1.5 sm:pr-3">
                {activeCardMode === 'use_card'
                  ? '36개월 월 지원'
                  : '36개월 청구 혜택'}
              </div>
              <div className="text-right pr-1.5 sm:pr-3">월 납부액</div>
              <div className="text-center">선택</div>
            </div>

            <div className="divide-y divide-[#E5E7EB] dark:divide-slate-700/80 bg-white dark:bg-[#131C2E]">
              {tierTable.rows.map((row) => {
                const isCurrentRow = isSingleTierExactMatch(
                  selectedTier,
                  row.count
                );
                const isOverCap = row.count > maxSelectableCount;
                const recommendation = getPreedPromoRowRecommendation({
                  variant,
                  tierKey: selectedTier,
                  count: row.count,
                });
                const wjDisplay = describeWoongjinRowBenefit({
                  monthlySupport: row.monthlySupport,
                  monthlyDeposit: row.monthlyDeposit,
                  cardUsageMode: activeCardMode,
                  isPlanApplied: isLottePlanApplied,
                  planMonthlyCharge: popupPlanMonthlyCharge,
                });

                const rowHighlightClass = isOverCap
                  ? 'opacity-40 cursor-not-allowed bg-[#F9FAFB] dark:bg-slate-900/50'
                  : isCurrentRow
                  ? 'bg-[#EFF6FF] dark:bg-blue-950/45 border-l-4 border-l-[#1D4ED8] cursor-pointer'
                  : recommendation?.kind === 'max_saving'
                  ? 'bg-[#F0F7FF]/85 hover:bg-[#E0F2FE]/70 dark:bg-blue-950/25 dark:hover:bg-blue-950/40 border-l-4 border-l-[#1D4ED8] cursor-pointer'
                  : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60 cursor-pointer';

                return (
                  <button
                    key={`${selectedTier}-${row.count}`}
                    type="button"
                    data-testid={`promo-row-${selectedTier}-${row.count}`}
                    disabled={isOverCap}
                    onClick={() => handleChooseRow(selectedTier, row.count)}
                    className={`w-full min-h-[48px] px-2.5 sm:px-3.5 ${
                      recommendation ? 'pt-2 pb-2.5' : 'py-2.5'
                    } text-left transition ${rowHighlightClass}`}
                  >
                    {recommendation && (
                      <div className="mb-1 flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-black tracking-tight leading-tight whitespace-nowrap bg-[#DBEAFE] dark:bg-blue-900/60 text-[#1E40AF] dark:text-blue-200 border border-[#60A5FA]">
                          {recommendation.badgeLabel}
                        </span>
                      </div>
                    )}
                    <div className={`grid ${rowGridColsClass} items-center`}>
                      <div className="flex items-center">
                        <span
                          className={`inline-flex items-center justify-center min-w-[42px] sm:min-w-[54px] px-1.5 py-0.5 rounded-md text-[11px] sm:text-xs font-black tabular-nums tracking-tight whitespace-nowrap ${
                            isCurrentRow || recommendation
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-[#F3F4F6] dark:bg-slate-800 text-[#111827] dark:text-slate-100 border border-[#D1D5DB] dark:border-slate-700'
                          }`}
                        >
                          {recommendation
                            ? `★ ${row.count}개`
                            : `${row.count}개`}
                        </span>
                      </div>

                      <div className="text-right pr-1.5 sm:pr-3 tabular-nums tracking-tight min-w-0">
                        {wjDisplay.isWaiverOnly ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-700 text-[#047857] dark:text-emerald-300 text-[11.5px] sm:text-xs font-black leading-tight whitespace-nowrap">
                              {wjDisplay.benefitPrimary}
                            </span>
                            {wjDisplay.benefitSub && (
                              <div className="text-[10px] sm:text-[10.5px] font-bold text-[#059669] dark:text-emerald-400 leading-tight whitespace-nowrap">
                                {wjDisplay.benefitSub}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="text-[11.5px] sm:text-sm font-black text-[#1D4ED8] dark:text-blue-300 leading-tight whitespace-nowrap">
                              {wjDisplay.benefitPrimary}
                            </div>
                            {wjDisplay.benefitSub && (
                              <div className="text-[10px] sm:text-[10.5px] font-bold text-[#047857] dark:text-emerald-300 leading-tight whitespace-nowrap">
                                {wjDisplay.benefitSub}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="text-right pr-1.5 sm:pr-3 tabular-nums tracking-tight min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold leading-tight whitespace-nowrap text-[#111827] dark:text-slate-100">
                          {wjDisplay.depositPrimary}
                        </div>
                        {wjDisplay.depositSub && (
                          <div className="text-[10px] sm:text-[10.5px] font-extrabold text-[#E60012] dark:text-[#FF4D5A] leading-tight whitespace-nowrap mt-0.5">
                            {wjDisplay.depositSub}
                          </div>
                        )}
                      </div>

                      <div className="flex justify-center">
                        {isOverCap ? (
                          <span className="px-1.5 py-1 rounded bg-[#E5E7EB] dark:bg-slate-800 text-[#6B7280] text-[10px] font-bold whitespace-nowrap">
                            한도초과
                          </span>
                        ) : isCurrentRow ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 sm:px-2 py-1 rounded-md bg-[#1D4ED8] text-white text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap">
                            <Check className="w-3 h-3 stroke-[3] shrink-0" />
                            <span>적용중</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center px-2 sm:px-2.5 py-1 rounded-md bg-[#111827] dark:bg-slate-700 hover:bg-[#1D4ED8] text-white text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap transition">
                            선택
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {maxSelectableCount < MAX_FREED_ACCOUNTS && (
            <p className="text-[11px] font-semibold text-[#4B5563] dark:text-slate-400 break-keep px-1">
              ※ 일반구매 Hi프리드와 합산 최대 {MAX_FREED_ACCOUNTS}개까지 선택
              가능합니다 (현재 {maxSelectableCount}개 선택 가능).
            </p>
          )}
        </div>

        <div className="px-4 sm:px-5 py-2.5 bg-[#F8FAFC] dark:bg-slate-800/95 border-t-2 border-[#111827] dark:border-blue-500 shrink-0">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs sm:text-[13px] font-black text-[#111827] dark:text-white break-keep leading-snug">
                90회 납입 · 30회 거치(월 0원) · 120회 만기 시 납부원금 100% 전액
                환급
              </div>
              <p className="text-[10.5px] sm:text-[11px] font-medium text-[#4B5563] dark:text-slate-300 break-keep leading-snug">
                웅진프리드라이프 상조 결합 상품 · 라이프케어 미이용 만기 해약
                신청 기준
                {isCustomerViewer
                  ? ' · 고객 뷰어 변경분은 새로고침 시 초기 셋팅으로 돌아옵니다'
                  : ''}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalNode, document.body)
    : modalNode;
};

export interface PreedPromotionTriggerBannerProps {
  variant: PreedPromoVariant;
  currentCounts?: Partial<HiPlusCounts> | null;
  supportPeriodMonths?: number;
  maxSelectableCount?: number;
  onSelectCounts?: (
    nextCounts: HiPlusCounts,
    options?: PreedPromoSelectOptions
  ) => void;
  isLocked?: boolean;
  isCustomerViewer?: boolean;
  isModifiedFromOrigin?: boolean;
  onResetOrigin?: () => void;
  lottePlanContext?: LottePlanPromoContext | null;
  previewQuoteState?: Record<string, any> | null;
  previewCardFallback?: PreedPromoCardFallbackSource | null;
  className?: string;
}

export const PreedPromotionTriggerBanner: React.FC<
  PreedPromotionTriggerBannerProps
> = ({
  variant,
  currentCounts,
  supportPeriodMonths = 60,
  maxSelectableCount = MAX_FREED_ACCOUNTS,
  onSelectCounts,
  isLocked = false,
  isCustomerViewer = false,
  isModifiedFromOrigin = false,
  onResetOrigin,
  lottePlanContext,
  previewQuoteState,
  previewCardFallback,
  className = '',
}) => {
  const [isPopupOpen, setIsPopupOpen] = useState(false);

  const safeCounts: HiPlusCounts = {
    hi72: Math.max(0, Math.floor(Number(currentCounts?.hi72) || 0)),
    hi90: Math.max(0, Math.floor(Number(currentCounts?.hi90) || 0)),
    hi108: Math.max(0, Math.floor(Number(currentCounts?.hi108) || 0)),
  };
  const totalAccounts =
    safeCounts.hi72 + safeCounts.hi90 + safeCounts.hi108;

  const plans = getPreedPromoPlans(variant);
  const brandTitle = variant === 'woongjin' ? 'Hi웅진플랜' : 'Hi구독플러스';
  const isWoongjin = variant === 'woongjin';
  const effectiveMonths = isWoongjin
    ? 36
    : supportPeriodMonths === 36 ||
      supportPeriodMonths === 48 ||
      supportPeriodMonths === 60
    ? supportPeriodMonths
    : 60;

  if (isLocked) {
    let activeMonthlySupport = 0;
    let activeMonthlyDeposit = 0;
    let firstActiveUnitSupport = 20_000;
    const comboParts: string[] = [];

    plans.forEach((p) => {
      const cnt = safeCounts[p.id] || 0;
      if (cnt > 0) {
        const unitMonthly = isWoongjin
          ? p.monthlySupport36
          : getHiPlusUnitMonthlySupport(p, effectiveMonths);
        if (comboParts.length === 0) {
          firstActiveUnitSupport = unitMonthly;
        }
        activeMonthlySupport += unitMonthly * cnt;
        activeMonthlyDeposit += p.monthlyDeposit1to90 * cnt;
        comboParts.push(`${p.name} × ${cnt}개`);
      }
    });

    const comboText = comboParts.join(' + ');
    const cardMode: LottePromoCardUsageMode =
      lottePlanContext?.cardUsageMode ?? 'use_card';
    const isPlanApplied = lottePlanContext
      ? Boolean(lottePlanContext.isPlanApplied)
      : true;
    const quotePlanCharge = resolveLottePlanMonthlyCharge(
      lottePlanContext,
      firstActiveUnitSupport
    );
    const activeWjSummary =
      isWoongjin && totalAccounts > 0
        ? describeWoongjinRowBenefit({
            monthlySupport: activeMonthlySupport,
            monthlyDeposit: activeMonthlyDeposit,
            cardUsageMode: cardMode,
            isPlanApplied,
            planMonthlyCharge: quotePlanCharge,
          })
        : null;

    let lockedSummaryText =
      '상담 확정된 공식 견적입니다 (카드 사용금액 · 프리드 갯수 변경 잠금)';
    if (totalAccounts > 0) {
      if (!isWoongjin) {
        lockedSummaryText = `${comboText} 확정 적용 (월 ${activeMonthlySupport.toLocaleString()}원 지원 · 월 ${activeMonthlyDeposit.toLocaleString()}원 납부)`;
      } else if (activeWjSummary) {
        lockedSummaryText =
          cardMode === 'use_card'
            ? `${comboText} 확정 적용 (36개월 ${activeWjSummary.benefitPrimary} · ${activeWjSummary.depositSub})`
            : activeWjSummary.isWaiverOnly
            ? `${comboText} 확정 적용 (청구금 무마 · ${activeWjSummary.depositPrimary} 납부)`
            : activeWjSummary.extraBillingDiscount > 0 &&
              isPlanApplied &&
              quotePlanCharge > 0
            ? `${comboText} 확정 적용 (청구금 무마 + ${activeWjSummary.benefitPrimary} · ${activeWjSummary.depositPrimary} 납부)`
            : `${comboText} 확정 적용 (${activeWjSummary.benefitPrimary} · ${activeWjSummary.depositPrimary} 납부)`;
      }
    }

    return (
      <div
        className={`no-print rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#111827] dark:bg-blue-600 text-white text-[10.5px] font-extrabold whitespace-nowrap shrink-0">
            <Lock className="w-3 h-3 shrink-0" />
            <span>확정 견적 잠금</span>
          </span>
          <span className="font-bold text-[#111827] dark:text-slate-100 break-keep">
            {lockedSummaryText}
          </span>
        </div>
      </div>
    );
  }

  if (!onSelectCounts) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsPopupOpen(true)}
        data-testid={`open-preed-promo-${variant}`}
        className={`no-print w-full min-h-[52px] sm:min-h-[58px] px-5 py-3.5 rounded-xl bg-[#E60012] hover:bg-[#C8000F] active:scale-[0.995] text-white border-2 border-[#B91C1C] dark:border-rose-400 shadow-sm flex items-center justify-center gap-2.5 cursor-pointer transition ${className}`}
      >
        <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 text-rose-100" />
        <span className="text-lg sm:text-xl font-black tracking-tight leading-none break-keep">
          {isCustomerViewer
            ? '클릭하여 프로모션 직접체험'
            : `${brandTitle} 프로모션`}
        </span>
        <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 text-rose-100" />
      </button>

      <PreedPromotionPopupModal
        isOpen={isPopupOpen}
        onClose={() => setIsPopupOpen(false)}
        variant={variant}
        currentCounts={currentCounts}
        supportPeriodMonths={effectiveMonths}
        maxSelectableCount={maxSelectableCount}
        onSelectCounts={onSelectCounts}
        isCustomerViewer={isCustomerViewer}
        isModifiedFromOrigin={isModifiedFromOrigin}
        onResetOrigin={onResetOrigin}
        lottePlanContext={lottePlanContext}
        previewQuoteState={previewQuoteState}
        previewCardFallback={previewCardFallback}
      />
    </>
  );
};

export interface SubscriptionSupportFloatingButtonProps {
  currentCounts?: Partial<HiPlusCounts> | null;
  supportPeriodMonths?: number;
  maxSelectableCount?: number;
  onSelectCounts?: (
    nextCounts: HiPlusCounts,
    options?: PreedPromoSelectOptions
  ) => void;
  isLocked?: boolean;
  isCustomerViewer?: boolean;
  isModifiedFromOrigin?: boolean;
  onResetOrigin?: () => void;
  previewQuoteState?: Record<string, any> | null;
  previewCardFallback?: PreedPromoCardFallbackSource | null;
}

export const SubscriptionSupportFloatingButton: React.FC<
  SubscriptionSupportFloatingButtonProps
> = ({
  currentCounts,
  supportPeriodMonths = 60,
  maxSelectableCount = MAX_FREED_ACCOUNTS,
  onSelectCounts,
  isLocked = false,
  isCustomerViewer = false,
  isModifiedFromOrigin = false,
  onResetOrigin,
  previewQuoteState,
  previewCardFallback,
}) => {
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let idleTimer: number | null = null;
    const handleAnyScroll = () => {
      setIsScrolling(true);
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
      idleTimer = window.setTimeout(() => {
        setIsScrolling(false);
      }, 180);
    };
    window.addEventListener('scroll', handleAnyScroll, {
      passive: true,
      capture: true,
    });
    return () => {
      window.removeEventListener('scroll', handleAnyScroll, {
        capture: true,
      } as EventListenerOptions);
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
    };
  }, []);

  if (isLocked || !onSelectCounts) return null;

  const effectiveMonths =
    supportPeriodMonths === 36 ||
    supportPeriodMonths === 48 ||
    supportPeriodMonths === 60
      ? supportPeriodMonths
      : 60;

  const safeCounts = {
    hi72: Math.max(0, Math.floor(Number(currentCounts?.hi72) || 0)),
    hi90: Math.max(0, Math.floor(Number(currentCounts?.hi90) || 0)),
    hi108: Math.max(0, Math.floor(Number(currentCounts?.hi108) || 0)),
  };
  const activeCountSum =
    safeCounts.hi72 + safeCounts.hi90 + safeCounts.hi108;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsPopupOpen(true)}
        data-testid="floating-subscription-support-btn"
        data-scrolling={isScrolling ? 'true' : 'false'}
        aria-label="구독 지원금 바우처 팝업 열기"
        className={`no-print fixed right-3.5 sm:right-5 bottom-[136px] min-[480px]:bottom-24 sm:bottom-20 z-[58] min-h-[46px] min-w-[46px] rounded-full bg-[#e6002d] hover:bg-[#c80026] text-white border-2 border-white shadow-[0_8px_24px_rgba(230,0,45,0.34)] flex items-center justify-center gap-1.5 font-black tracking-tight cursor-pointer origin-bottom-right transition-all duration-200 ${
          isScrolling
            ? 'scale-90 opacity-85 px-3 py-2 text-xs'
            : 'scale-100 opacity-100 px-4 sm:px-4.5 py-2.5 sm:py-3 text-xs sm:text-sm'
        }`}
      >
        <Sparkles
          className={`shrink-0 text-white transition-all duration-200 ${
            isScrolling ? 'w-3.5 h-3.5' : 'w-4 h-4'
          }`}
        />
        <span className="whitespace-nowrap">구독 지원금</span>
        {activeCountSum > 0 && !isScrolling && (
          <span className="px-1.5 py-0.2 rounded-full bg-white text-[#e6002d] text-[10.5px] font-black tabular-nums leading-tight">
            {activeCountSum}구좌
          </span>
        )}
      </button>

      <PreedPromotionPopupModal
        isOpen={isPopupOpen}
        onClose={() => setIsPopupOpen(false)}
        variant="hiplus"
        currentCounts={currentCounts}
        supportPeriodMonths={effectiveMonths}
        maxSelectableCount={maxSelectableCount}
        onSelectCounts={onSelectCounts}
        isCustomerViewer={isCustomerViewer}
        isModifiedFromOrigin={isModifiedFromOrigin}
        onResetOrigin={onResetOrigin}
        previewQuoteState={previewQuoteState}
        previewCardFallback={previewCardFallback}
      />
    </>
  );
};
