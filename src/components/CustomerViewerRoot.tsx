import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AFFILIATE_CARDS,
  AffiliateCardId,
  calculateGeneralHiPreedSummary,
  calculateGeneralPurchaseSummary,
  calculateHiPlusSummary,
  calculateSubscriptionSummary,
  extractGeneralPlanData,
  GENERAL_HIPREED_PLANS,
  GeneralHiPreedKey,
  GeneralPlanData,
  getActiveCompareModes,
  getGeneralPlan1And2Summaries,
  getHiPlusUnitMonthlySupport,
  calculateWoongjinPlanFreedSummary,
  getLottePlanQuoteMeta,
  getRecommendedWoongjinCountsForSpend,
  getSubCardBenefitLabel,
  isLotteClassCardId,
  LottePlanCardUsageMode,
  LottePlanInstallmentMonths,
  normalizeAffiliateCardId,
  rebuildLottePlanSimState,
  getSubscriptionSurplusMeta,
  HI_PLUS_PLANS,
  HiPlusCounts,
  HiPlusKey,
  HiPlusPayoutMethod,
  isAffiliateGeneralCardType,
  MAX_FREED_ACCOUNTS,
  ProposalState,
  QuoteMode,
  recommendCardSpendHiPlusCounts,
  getModePlanSummaries,
  getPlanVisualTheme,
  resolveComparisonModePlanData,
  resolveGeneralPlansFromState,
  resolveModePlansFromState,
  switchGeneralPlanInState,
  switchQuoteModeInState,
  syncActivePlanIntoGeneralPlans,
} from '../types/proposal';
import {
  decodeQuoteWithStatusFromCurrentUrl,
  normalizeConsultantRoleTitle,
  SharedQuotePayload,
} from '../utils/viewerQuoteDecoder';
import { SpringNumberFlow } from './SpringNumberFlow';
import { LottePlanViewerSimulatorBox } from './LottePlanWoongjinBlocks';
import { CustomerProposalSheet } from './CustomerProposalSheet';
import {
  applyHiPlusPromoWithCardRule,
  PreedPromoSelectOptions,
  SubscriptionSupportFloatingButton,
} from './PreedPromotionPopupModal';
import { ProposalPreviewFreedGuide } from './ProposalPreviewFreedGuide';
import { safeCopyText, scrollToTopInstant } from '../utils/mobileQaRuntime';
import {
  ArrowDown,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Gift,
  Layers,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Printer,
  RotateCcw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';

function buildInitialViewerSimState(rawState: ProposalState): ProposalState {
  const cloned: ProposalState = JSON.parse(JSON.stringify(rawState));
  const { allPlans } = getGeneralPlan1And2Summaries(cloned);
  const validPlans = allPlans.filter((p) => p.hasData);
  if (validPlans.length >= 2 && cloned.activeGeneralPlan !== validPlans[0].planNum) {
    return switchGeneralPlanInState(cloned, validPlans[0].planNum);
  }
  return cloned;
}

function describePlanBenefitBadge(
  planData: GeneralPlanData | undefined,
  mode: QuoteMode
): string {
  if (!planData) return '';
  if (mode === 'subscription') {
    // 구독 다중 안(1안/2안/3안) 상단 카드는 월 체감가와 총 체감가만 깔끔하게 노출
    return '';
  }
  if (mode === 'general') {
    const gCnt = !planData.hideHiPreed
      ? (planData.generalHiPreedCounts?.hf75 || 0) +
        (planData.generalHiPreedCounts?.hf150 || 0) +
        (planData.generalHiPreedCounts?.hf225 || 0) +
        (planData.generalHiPreedCounts?.hf300 || 0)
      : 0;
    const hasCard = isAffiliateGeneralCardType(planData.generalCardType);
    if (gCnt > 0 && hasCard) {
      return `Hi프리드 ${gCnt}건 + ${planData.generalCardType}`;
    }
    if (gCnt > 0) {
      return `Hi프리드 ${gCnt}건`;
    }
    if (hasCard) {
      return `${planData.generalCardType} 혜택`;
    }
    return '일반 구매 설계';
  }
  return '일반 + 구독 통합 설계';
}

function formatComparisonCardPriceHierarchy(
  mode: QuoteMode,
  gSum: ReturnType<typeof calculateGeneralPurchaseSummary>,
  sSum: ReturnType<typeof calculateSubscriptionSummary>
): { mainLabel: string; mainAmount: string; subLine: string } {
  const sSurplus = getSubscriptionSurplusMeta(
    sSum.finalMonthlyFee,
    sSum.hiPlusPayoutMethod
  );
  const isMultiPhase = Boolean(
    (sSum.hasMultiPhaseFeel || sSum.isMixedPeriod) &&
      Array.isArray(sSum.phaseSegments) &&
      sSum.phaseSegments.length >= 2
  );

  const formatMonthlyDetail = (withPrefix: boolean): string => {
    const pfx = withPrefix ? '구독 ' : '';
    if (isMultiPhase) {
      return sSum.phaseSegments
        .slice(0, 2)
        .map((seg) =>
          seg.surplusFinalMonthly > 0
            ? `${seg.startMonth}~${seg.endMonth}개월 월 0원(+${seg.surplusFinalMonthly.toLocaleString()}원)`
            : `${seg.startMonth}~${seg.endMonth}개월 월 ${seg.effectiveFinalMonthly.toLocaleString()}원`
        )
        .join(' · ');
    }
    if (sSurplus.isSurplusZone) {
      return sSurplus.monthlySurplus > 0
        ? `${pfx}월 0원 (+월 ${sSurplus.monthlySurplus.toLocaleString()}원 입금)`
        : `${pfx}월 0원`;
    }
    return `${pfx}월 ${Math.max(0, sSum.finalMonthlyFee).toLocaleString()}원`;
  };

  if (mode === 'general') {
    return {
      mainLabel: '최종 체감가',
      mainAmount: `${gSum.rawNet.toLocaleString()}원`,
      subLine: `당일 실결제 ${gSum.payPrice.toLocaleString()}원`,
    };
  }

  if (mode === 'subscription') {
    const subTotalAmount =
      sSum.finalTotalFee < 0
        ? `0원 (+${Math.abs(sSum.finalTotalFee).toLocaleString()}원 입금)`
        : sSurplus.isSurplusZone && sSum.totalTermSurplus > 0 && sSum.finalTotalFee === 0
        ? `0원 (+${sSum.totalTermSurplus.toLocaleString()}원 입금)`
        : `${Math.max(0, sSum.finalTotalFee).toLocaleString()}원`;
    return {
      mainLabel: '최종 체감가',
      mainAmount: subTotalAmount,
      subLine: isMultiPhase
        ? `구독 ${formatMonthlyDetail(false)}`
        : `${formatMonthlyDetail(true)} (${sSum.periodLabel})`,
    };
  }

  const hybCombinedNet = gSum.rawNet + sSum.finalTotalFee;
  const hybTotalAmount =
    hybCombinedNet < 0
      ? `0원 (+${Math.abs(hybCombinedNet).toLocaleString()}원 입금)`
      : `${hybCombinedNet.toLocaleString()}원`;
  const hybSubMonthlyShort = isMultiPhase
    ? `구독 ${sSum.phaseSegments
        .slice(0, 2)
        .map((seg) =>
          seg.surplusFinalMonthly > 0
            ? `${seg.startMonth}~${seg.endMonth}M 월 0원`
            : `${seg.startMonth}~${seg.endMonth}M 월 ${seg.effectiveFinalMonthly.toLocaleString()}원`
        )
        .join('→')}`
    : sSurplus.isSurplusZone
    ? sSurplus.monthlySurplus > 0
      ? `구독 월 0원(+월 ${sSurplus.monthlySurplus.toLocaleString()}원)`
      : '구독 월 0원'
    : `구독 월 ${Math.max(0, sSum.finalMonthlyFee).toLocaleString()}원`;

  return {
    mainLabel: '최종 체감가',
    mainAmount: hybTotalAmount,
    subLine: `일반 일시불 ${gSum.rawNet.toLocaleString()}원 + ${hybSubMonthlyShort}`,
  };
}

interface MultiModeTabSwitcherBannerProps {
  state: ProposalState;
  originState?: ProposalState;
  onSelectMode: (mode: QuoteMode) => void;
  onSelectModeAndPlan?: (mode: QuoteMode, planNum: number) => void;
}

const MultiModeTabSwitcherBanner: React.FC<MultiModeTabSwitcherBannerProps> = ({
  state,
  originState,
  onSelectMode,
  onSelectModeAndPlan,
}) => {
  const refState = originState || state;
  const compareModes = getActiveCompareModes(refState);
  if (compareModes.length < 2) return null;

  const getModeMeta = (m: QuoteMode, idx: number) => {
    const modeSummaries = getModePlanSummaries(refState, m);
    const validPlans = modeSummaries.filter((s) => s.hasData);
    const displayPlans = validPlans.length > 0 ? validPlans : modeSummaries.slice(0, 1);
    const activePlanIdx =
      state.quoteMode === m
        ? Math.min(
            displayPlans.length,
            Math.max(1, Math.floor(Number(state.activeGeneralPlan) || 1))
          ) - 1
        : Math.min(
            displayPlans.length,
            Math.max(1, Math.floor(Number(state.modeActivePlans?.[m]) || 1))
          ) - 1;
    const primaryData =
      displayPlans[activePlanIdx]?.data ||
      displayPlans[0]?.data ||
      resolveComparisonModePlanData(refState, m);

    const gSum = calculateGeneralPurchaseSummary(primaryData);
    const sSum = calculateSubscriptionSummary(primaryData);
    const hierarchy = formatComparisonCardPriceHierarchy(m, gSum, sSum);

    const planCount = displayPlans.length;
    const planBadge =
      planCount >= 2
        ? `방식 ${idx + 1} · ${planCount}개 안 (${displayPlans.map((p) => `${p.planNum}안`).join('·')})`
        : `방식 ${idx + 1}`;

    const title =
      m === 'general'
        ? '일반구매 설계'
        : m === 'subscription'
        ? `구독구매 (${sSum.periodLabel})`
        : '일반 + 구독 혼합';

    return {
      badge: planBadge,
      title,
      mainLabel: hierarchy.mainLabel,
      mainAmount: hierarchy.mainAmount,
      sub: hierarchy.subLine,
      displayPlans,
    };
  };

  return (
    <div className="no-print rounded-2xl bg-white dark:bg-[#131C2E] border border-[#CBD5E1] dark:border-slate-700 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(25,31,40,0.05)]">
      <div className="flex items-center justify-between text-xs font-bold gap-2 flex-wrap">
        <span className="text-[#191F28] dark:text-white flex items-center gap-1.5 font-extrabold">
          <Layers className="w-3.5 h-3.5 text-[#1B64DA] dark:text-[#60A5FA] shrink-0" />
          <span>구매 방식별 견적 비교 ({compareModes.length}종)</span>
        </span>
        <span className="text-[11px] font-semibold text-[#4E5968] dark:text-slate-300">
          방식 또는 1안·2안 버튼을 눌러 바로 전환
        </span>
      </div>
      <div
        className={`grid ${
          compareModes.length === 3
            ? 'grid-cols-1 min-[560px]:grid-cols-3'
            : 'grid-cols-1 min-[380px]:grid-cols-2'
        } gap-2`}
      >
        {compareModes.map((m, idx) => {
          const active = state.quoteMode === m;
          const meta = getModeMeta(m, idx);
          return (
            <div
              key={m}
              role="button"
              tabIndex={0}
              onClick={() => onSelectMode(m)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectMode(m);
                }
              }}
              className={`p-2.5 sm:p-3 rounded-xl text-left border-2 transition cursor-pointer schedule-tactile min-w-0 flex flex-col justify-between ${
                active
                  ? 'bg-[#FDFEFF] dark:bg-[#1E293B] text-[#191F28] dark:text-white border-[#191F28] dark:border-[#60A5FA] ring-1 ring-[#191F28]/10 shadow-[0_3px_12px_rgba(15,23,42,0.08)]'
                  : 'bg-[#F4F6F9] dark:bg-slate-800/70 text-[#191F28] dark:text-slate-100 border-[#CBD5E1] dark:border-slate-700 hover:bg-white hover:border-[#1B64DA]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-0.5">
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10.5px] font-extrabold tracking-tight ${
                      active
                        ? 'bg-[#191F28] dark:bg-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-[#D1D5DB] dark:border-slate-700 text-[#4E5968] dark:text-slate-300'
                    }`}
                  >
                    {meta.badge}
                  </span>
                  {active ? (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#191F28] dark:bg-blue-600 text-[10px] font-black text-white whitespace-nowrap">
                      <Check className="w-3 h-3 stroke-[3]" />
                      <span>열람중</span>
                    </span>
                  ) : (
                    <span className="text-[10.5px] font-bold text-[#6B7280] dark:text-slate-400 whitespace-nowrap">
                      눌러서 보기 →
                    </span>
                  )}
                </div>
                <div className="text-xs sm:text-[13px] font-extrabold text-[#191F28] dark:text-white break-keep leading-snug mt-0.5">
                  {meta.title}
                </div>

                {meta.displayPlans.length >= 2 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {meta.displayPlans.map((pEntry) => {
                      const theme = getPlanVisualTheme(pEntry.planNum);
                      const isPlanSelected =
                        active && (state.activeGeneralPlan || 1) === pEntry.planNum;
                      return (
                        <button
                          key={`${m}-qv-pill-${pEntry.planNum}`}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onSelectModeAndPlan) {
                              onSelectModeAndPlan(m, pEntry.planNum);
                            } else {
                              onSelectMode(m);
                            }
                          }}
                          style={
                            isPlanSelected
                              ? {
                                  backgroundColor: theme.accentHex,
                                  borderColor: theme.accentHex,
                                  color: '#FFFFFF',
                                }
                              : {
                                  backgroundColor: theme.softBgHex,
                                  borderColor: theme.softBorderHex,
                                  color: theme.textHex,
                                }
                          }
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-black transition cursor-pointer inline-flex items-center gap-1 ${
                            isPlanSelected ? 'shadow-xs' : 'hover:opacity-95'
                          }`}
                        >
                          <span>{pEntry.planNum}안</span>
                          {isPlanSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="mt-2 pt-2 border-t border-[#E5E7EB] dark:border-slate-700/80">
                <div
                  data-testid={`mode-tab-main-${m}`}
                  className="text-[15px] sm:text-[17px] font-black tabular-nums tracking-tight break-keep leading-tight text-[#E60012] dark:text-[#FF4D5A]"
                >
                  <span className="text-[11px] font-extrabold mr-1 align-baseline whitespace-nowrap">
                    {meta.mainLabel}
                  </span>
                  <span className="whitespace-nowrap">{meta.mainAmount}</span>
                </div>
                <div
                  data-testid={`mode-tab-sub-${m}`}
                  className="text-[11px] sm:text-[11.5px] font-semibold mt-0.5 tabular-nums break-keep leading-snug text-[#4B5563] dark:text-slate-300"
                >
                  {meta.sub}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface CustomerShareQuoteViewProps {
  payload: SharedQuotePayload;
}

export const CustomerShareQuoteView: React.FC<CustomerShareQuoteViewProps> = ({
  payload,
}) => {
  const isQuoteLocked = Boolean(payload.lockModification);
  const [simState, setSimState] = useState<ProposalState>(() =>
    buildInitialViewerSimState(payload.state)
  );
  const [showCustomControls, setShowCustomControls] = useState<boolean>(false);
  const [copiedShareLink, setCopiedShareLink] = useState<boolean>(false);
  const simulatorRef = useRef<HTMLElement | null>(null);
  const [isFreedGuideModalOpen, setIsFreedGuideModalOpen] = useState<boolean>(false);
  const [hybridGuideTab, setHybridGuideTab] = useState<'guide-general' | 'guide-sub'>('guide-general');
  const [viewerDocTab, setViewerDocTab] = useState<'proposal' | 'freed-guide'>('proposal');

  useEffect(() => {
    setSimState(buildInitialViewerSimState(payload.state));
    setViewerDocTab('proposal');
    setShowCustomControls(false);
  }, [payload]);

  useEffect(() => {
    if (!isFreedGuideModalOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFreedGuideModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFreedGuideModalOpen]);
  const pendingSimAnchorTopRef = useRef<number | null>(null);

  const handleShareOrCopyLink = async () => {
    const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
    if (!currentUrl) return;
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: payload.customerName
            ? `${payload.customerName} 고객님 맞춤 가전 견적서`
            : `${payload.consultant.storeName || '롯데하이마트'} 맞춤 가전 견적서`,
          url: currentUrl,
        });
        return;
      } catch {
        // 취소 시 클립보드 복사로 폴백
      }
    }
    const ok = await safeCopyText(currentUrl);
    if (ok) {
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2200);
    }
  };

  useLayoutEffect(() => {
    scrollToTopInstant();
  }, [payload]);

  useLayoutEffect(() => {
    const prevTop = pendingSimAnchorTopRef.current;
    if (prevTop === null) return;
    pendingSimAnchorTopRef.current = null;
    const simEl = simulatorRef.current;
    if (!simEl) return;
    const delta = simEl.getBoundingClientRect().top - prevTop;
    if (Math.abs(delta) >= 1) {
      try {
        window.scrollBy({ top: delta, left: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollBy(0, delta);
      }
    }
  }, [simState]);

  const captureSimulatorAnchor = () => {
    if (simulatorRef.current) {
      pendingSimAnchorTopRef.current =
        simulatorRef.current.getBoundingClientRect().top;
    }
  };

  const activePlan = simState.activeGeneralPlan || 1;

  // 현재 보고 있는 구매방식(simState.quoteMode)의 원본 다중 설계안(1~6안) 목록 (시뮬레이터 변형 오염 차단)
  const originCurrentModeState = useMemo<ProposalState>(
    () =>
      payload.state.quoteMode === simState.quoteMode
        ? payload.state
        : switchQuoteModeInState(payload.state, simState.quoteMode),
    [payload.state, simState.quoteMode]
  );
  const originPlanList = useMemo(
    () => resolveModePlansFromState(payload.state, simState.quoteMode),
    [payload.state, simState.quoteMode]
  );
  const originAllPlans = useMemo(
    () => getGeneralPlan1And2Summaries(originCurrentModeState).allPlans,
    [originCurrentModeState]
  );
  const validSharePlans = useMemo(
    () => originAllPlans.filter((p) => p.hasData),
    [originAllPlans]
  );
  const hasBothPlans = originAllPlans.length >= 2 && validSharePlans.length >= 2;

  const handleSelectMode = (targetMode: QuoteMode) => {
    if (isQuoteLocked) return;
    setShowCustomControls(false);
    setViewerDocTab('proposal');
    setSimState((prev) => switchQuoteModeInState(prev, targetMode));
  };

  const handleSelectSharePlan = (targetPlanNum: number) => {
    if (isQuoteLocked) return;
    setShowCustomControls(false);
    setViewerDocTab('proposal');
    const cleanModeBase: ProposalState = JSON.parse(
      JSON.stringify(originCurrentModeState)
    );
    const switchedPlan = switchGeneralPlanInState(cleanModeBase, targetPlanNum);
    setSimState((prev) => ({
      ...switchedPlan,
      modeConfigs: {
        ...(prev.modeConfigs || {}),
        ...(switchedPlan.modeConfigs || {}),
      },
      modePlans: {
        ...(prev.modePlans || {}),
        ...(switchedPlan.modePlans || {}),
        [simState.quoteMode]: originPlanList,
      },
      modeActivePlans: {
        ...(prev.modeActivePlans || {}),
        [simState.quoteMode]: targetPlanNum,
      },
    }));
  };

  const handleSelectModeAndPlan = (targetMode: QuoteMode, targetPlanNum: number) => {
    if (isQuoteLocked) return;
    setShowCustomControls(false);
    setViewerDocTab('proposal');
    const targetOrigin =
      payload.state.quoteMode === targetMode
        ? payload.state
        : switchQuoteModeInState(payload.state, targetMode);
    const cleanTarget: ProposalState = JSON.parse(JSON.stringify(targetOrigin));
    const switched = switchGeneralPlanInState(cleanTarget, targetPlanNum);
    setSimState((prev) => ({
      ...switched,
      modePlans: {
        ...(prev.modePlans || {}),
        ...(switched.modePlans || {}),
      },
      modeActivePlans: {
        ...(prev.modeActivePlans || {}),
        [targetMode]: targetPlanNum,
      },
    }));
  };

  const generalSummary = calculateGeneralPurchaseSummary(simState);
  const generalHiPreed = calculateGeneralHiPreedSummary(
    simState.generalHiPreedCounts,
    Boolean(simState.hideHiPreed)
  );
  const subSummary = calculateSubscriptionSummary(simState);
  const hiPlusSummary = subSummary.hiSummary;
  const subSurplus = getSubscriptionSurplusMeta(
    subSummary.finalMonthlyFee,
    subSummary.hiPlusPayoutMethod
  );

  const showGeneral =
    simState.quoteMode === 'general' || simState.quoteMode === 'hybrid';
  const showSub =
    simState.quoteMode === 'subscription' || simState.quoteMode === 'hybrid';
  const isHybrid = simState.quoteMode === 'hybrid';

  const payloadCompareModes = useMemo(
    () => getActiveCompareModes(payload.state),
    [payload.state]
  );

  const originPlanData = useMemo(() => {
    if (originPlanList[activePlan - 1]) {
      return originPlanList[activePlan - 1];
    }
    if (originPlanList[0]) {
      return originPlanList[0];
    }
    return resolveComparisonModePlanData(payload.state, simState.quoteMode);
  }, [payload.state, simState.quoteMode, activePlan, originPlanList]);

  const originGeneralAffiliateCard = isAffiliateGeneralCardType(
    originPlanData.generalCardType
  )
    ? originPlanData.generalCardType
    : null;

  const originSubAffiliateCard = useMemo(() => {
    const cid = normalizeAffiliateCardId(originPlanData.selectedCardId);
    if (!cid || cid === 'none') return null;
    return AFFILIATE_CARDS.find((c) => c.id === cid) || null;
  }, [originPlanData.selectedCardId]);

  const combinedLifecareAccounts =
    (showGeneral && !simState.hideHiPreed ? generalHiPreed.totalAccounts : 0) +
    (showSub && !simState.hideSubPreed ? hiPlusSummary.totalAccounts : 0);
  const canAddMoreLifecare = combinedLifecareAccounts < MAX_FREED_ACCOUNTS;

  const handleAdjustHiPreed = (key: GeneralHiPreedKey, delta: number) => {
    if (isQuoteLocked) return;
    setSimState((prev) => {
      const counts = prev.generalHiPreedCounts;
      const genTotal =
        (counts.hf75 || 0) +
        (counts.hf150 || 0) +
        (counts.hf225 || 0) +
        (counts.hf300 || 0);
      const subTotal =
        prev.quoteMode === 'hybrid' && !prev.hideSubPreed
          ? (prev.hiPlusCounts.hi72 || 0) +
            (prev.hiPlusCounts.hi90 || 0) +
            (prev.hiPlusCounts.hi108 || 0)
          : 0;
      const current = counts[key] || 0;
      const nextVal = current + delta;
      if (nextVal < 0) return prev;
      if (delta > 0 && genTotal + subTotal >= MAX_FREED_ACCOUNTS) {
        return prev;
      }
      return {
        ...prev,
        generalHiPreedCounts: {
          ...counts,
          [key]: nextVal,
        },
      };
    });
  };

  const handleAdjustHiPlus = (key: HiPlusKey, delta: number) => {
    if (isQuoteLocked) return;
    setSimState((prev) => {
      const counts = prev.hiPlusCounts;
      const subTotal =
        (counts.hi72 || 0) +
        (counts.hi90 || 0) +
        (counts.hi108 || 0);
      const genTotal =
        prev.quoteMode === 'hybrid' && !prev.hideHiPreed
          ? (prev.generalHiPreedCounts.hf75 || 0) +
            (prev.generalHiPreedCounts.hf150 || 0) +
            (prev.generalHiPreedCounts.hf225 || 0) +
            (prev.generalHiPreedCounts.hf300 || 0)
          : 0;
      const current = counts[key] || 0;
      const nextVal = current + delta;
      if (nextVal < 0) return prev;
      if (delta > 0 && subTotal + genTotal >= MAX_FREED_ACCOUNTS) {
        return prev;
      }
      return {
        ...prev,
        hiPlusCounts: {
          ...counts,
          [key]: nextVal,
        },
      };
    });
  };

  const handleSelectPayoutMethod = (method: HiPlusPayoutMethod) => {
    if (isQuoteLocked) return;
    setSimState((prev) => ({
      ...prev,
      hiPlusPayoutMethod: method,
    }));
  };

  const handleToggleSelectedSubCard = (cardId: AffiliateCardId) => {
    if (isQuoteLocked) return;
    const normCardId = normalizeAffiliateCardId(cardId);
    setSimState((prev) => {
      if (normalizeAffiliateCardId(prev.selectedCardId) === normCardId) {
        return {
          ...prev,
          selectedCardId: 'none',
          selectedCardTierId: '',
          subAutoTierCashback: true,
        };
      }
      const card = AFFILIATE_CARDS.find((c) => c.id === normCardId);
      const preferredTier =
        normCardId === 'lotte_members'
          ? ''
          : normalizeAffiliateCardId(originPlanData.selectedCardId) === normCardId &&
            originPlanData.selectedCardTierId
          ? originPlanData.selectedCardTierId
          : card?.tiers?.[0]?.id || '';
      return {
        ...prev,
        selectedCardId: normCardId,
        selectedCardTierId: preferredTier,
        subAutoTierCashback: true,
        subLotteBilling5p:
          normalizeAffiliateCardId(originPlanData.selectedCardId) === normCardId
            ? Boolean(originPlanData.subLotteBilling5p)
            : isLotteClassCardId(normCardId)
            ? Boolean(prev.subLotteBilling5p ?? true)
            : false,
      };
    });
  };

  const originCleanPlan = useMemo(
    () => extractGeneralPlanData(originPlanData),
    [originPlanData]
  );
  const originLotteMeta = useMemo(
    () => getLottePlanQuoteMeta({ ...originCleanPlan, quoteMode: simState.quoteMode }),
    [originCleanPlan, simState.quoteMode]
  );
  const currentLotteMetaForCompare = useMemo(
    () => getLottePlanQuoteMeta(simState),
    [simState]
  );

  const hasAnyOriginCard = Boolean(
    (showSub && originSubAffiliateCard) ||
      (showGeneral && originGeneralAffiliateCard)
  );

  const isSameHiPlusAsOrigin =
    (simState.hiPlusCounts?.hi72 || 0) === (originCleanPlan.hiPlusCounts?.hi72 || 0) &&
    (simState.hiPlusCounts?.hi90 || 0) === (originCleanPlan.hiPlusCounts?.hi90 || 0) &&
    (simState.hiPlusCounts?.hi108 || 0) === (originCleanPlan.hiPlusCounts?.hi108 || 0);

  const isSameGenPreedAsOrigin =
    (simState.generalHiPreedCounts?.hf75 || 0) ===
      (originCleanPlan.generalHiPreedCounts?.hf75 || 0) &&
    (simState.generalHiPreedCounts?.hf150 || 0) ===
      (originCleanPlan.generalHiPreedCounts?.hf150 || 0) &&
    (simState.generalHiPreedCounts?.hf225 || 0) ===
      (originCleanPlan.generalHiPreedCounts?.hf225 || 0) &&
    (simState.generalHiPreedCounts?.hf300 || 0) ===
      (originCleanPlan.generalHiPreedCounts?.hf300 || 0);

  const isOriginPlanUnchanged =
    isSameHiPlusAsOrigin &&
    isSameGenPreedAsOrigin &&
    (!showSub ||
      (normalizeAffiliateCardId(simState.selectedCardId) ===
        normalizeAffiliateCardId(originCleanPlan.selectedCardId) &&
        simState.selectedCardTierId === originCleanPlan.selectedCardTierId &&
        Boolean(simState.subLotteBilling5p) ===
          Boolean(originCleanPlan.subLotteBilling5p))) &&
    (!showGeneral || simState.generalCardType === originCleanPlan.generalCardType) &&
    (!currentLotteMetaForCompare.isLottePlan ||
      (currentLotteMetaForCompare.cardUsageMode === originLotteMeta.cardUsageMode &&
        currentLotteMetaForCompare.installmentMonths ===
          originLotteMeta.installmentMonths &&
        currentLotteMetaForCompare.months === originLotteMeta.months &&
        currentLotteMetaForCompare.woongjinTotalAccounts ===
          originLotteMeta.woongjinTotalAccounts));

  const isOriginPresetActive = !showCustomControls && isOriginPlanUnchanged;
  const isModifiedFromOriginal = !isOriginPlanUnchanged;

  const handleResetToOriginal = () => {
    if (isQuoteLocked) return;
    setShowCustomControls(false);
    savedSubCompareRef.current = {
      hiPlusCounts: {
        hi72: Number(originCleanPlan.hiPlusCounts?.hi72) || 0,
        hi90: Number(originCleanPlan.hiPlusCounts?.hi90) || 0,
        hi108: Number(originCleanPlan.hiPlusCounts?.hi108) || 0,
      },
      selectedCardId:
        (originSubAffiliateCard?.id as AffiliateCardId) || 'none',
      selectedCardTierId:
        originCleanPlan.selectedCardTierId ||
        originSubAffiliateCard?.tiers?.[0]?.id ||
        '',
      subLotteBilling5p: Boolean(originCleanPlan.subLotteBilling5p),
    };
    handleSelectSharePlan(activePlan);
  };

  const isNoCardPresetActive =
    !showCustomControls &&
    hasAnyOriginCard &&
    isSameHiPlusAsOrigin &&
    isSameGenPreedAsOrigin &&
    (!showSub || normalizeAffiliateCardId(simState.selectedCardId) === 'none') &&
    (!showGeneral ||
      simState.generalCardType === '미정' ||
      simState.generalCardType === '일반카드');

  const handleApplyOriginPlanPreset = () => {
    if (isQuoteLocked) return;
    setShowCustomControls(false);
    setSimState((prev) => ({
      ...prev,
      ...extractGeneralPlanData(originPlanData),
    }));
  };

  const handleApplyNoCardPreset = () => {
    if (isQuoteLocked) return;
    setShowCustomControls(false);
    const base = extractGeneralPlanData(originPlanData);
    setSimState((prev) => ({
      ...prev,
      ...base,
      ...(showSub
        ? {
            selectedCardId: 'none' as AffiliateCardId,
            selectedCardTierId: '',
            subAutoTierCashback: true,
          }
        : {}),
      ...(showGeneral ? { generalCardType: '미정' } : {}),
    }));
  };

  const handleSetHiPlusCounts = (nextCounts: HiPlusCounts) => {
    if (isQuoteLocked) return;
    setSimState((prev) => ({
      ...prev,
      hiPlusCounts: { ...nextCounts },
    }));
  };

  const handleApplyHiPlusPromo = (
    nextCounts: HiPlusCounts,
    options?: PreedPromoSelectOptions
  ) => {
    if (isQuoteLocked) return;
    setSimState((prev) =>
      applyHiPlusPromoWithCardRule(prev, nextCounts, options, originCleanPlan)
    );
  };

  const maxSubAccountsAvailable =
    isHybrid && !simState.hideHiPreed
      ? Math.max(0, MAX_FREED_ACCOUNTS - generalHiPreed.totalAccounts)
      : MAX_FREED_ACCOUNTS;

  const autoSpendHiPlusPreset = useMemo(() => {
    if (!originSubAffiliateCard || originSubAffiliateCard.tiers.length === 0) {
      return null;
    }
    const activeTier =
      subSummary.currentCard &&
      subSummary.currentCard.id === originSubAffiliateCard.id &&
      subSummary.currentCardTier
        ? subSummary.currentCardTier
        : originSubAffiliateCard.tiers.find(
            (t) => t.id === originCleanPlan.selectedCardTierId
          ) || originSubAffiliateCard.tiers[0];
    if (!activeTier) return null;
    return recommendCardSpendHiPlusCounts(
      activeTier.minSpendAmount,
      maxSubAccountsAvailable
    );
  }, [
    originSubAffiliateCard,
    subSummary.currentCard,
    subSummary.currentCardTier,
    originCleanPlan.selectedCardTierId,
    simState.countPreedTowardCardSpend,
    simState.hiPlusPayoutMethod,
    maxSubAccountsAvailable,
  ]);

  const hasEverSubPreedInPlan =
    !simState.hideSubPreed &&
    (hiPlusSummary.totalAccounts > 0 ||
      (!originCleanPlan.hideSubPreed &&
        (originCleanPlan.hiPlusCounts.hi72 || 0) +
          (originCleanPlan.hiPlusCounts.hi90 || 0) +
          (originCleanPlan.hiPlusCounts.hi108 || 0) >
          0));

  const hasEverGenPreedInPlan =
    !simState.hideHiPreed &&
    (generalHiPreed.totalAccounts > 0 ||
      (!originCleanPlan.hideHiPreed &&
        (originCleanPlan.generalHiPreedCounts.hf75 || 0) +
          (originCleanPlan.generalHiPreedCounts.hf150 || 0) +
          (originCleanPlan.generalHiPreedCounts.hf225 || 0) +
          (originCleanPlan.generalHiPreedCounts.hf300 || 0) >
          0));

  const displayRoleTitle = normalizeConsultantRoleTitle(
    payload.consultant.roleTitle
  );

  const activeCompareModes = getActiveCompareModes(simState);
  const activeModeIdx = activeCompareModes.indexOf(simState.quoteMode);
  const effectivePlanNum =
    activeCompareModes.length >= 2
      ? activeModeIdx >= 0
        ? activeModeIdx + 1
        : 1
      : activePlan;
  const effectiveHasMultiplePlans =
    activeCompareModes.length >= 2 ? true : hasBothPlans;

  const cleanPhone = (payload.consultant.phone || '').replace(/[^0-9]/g, '');
  const smsBody = encodeURIComponent(
    `[${payload.consultant.storeName}] 안녕하세요 ${payload.consultant.name}님! 보내주신 맞춤 비교 견적서(${
      effectiveHasMultiplePlans ? `${effectivePlanNum}안` : '확인완료'
    }) 보고 연락드립니다.`
  );

  const lottePlanMeta = useMemo(() => getLottePlanQuoteMeta(simState), [simState]);
  const isLottePlanQuote = lottePlanMeta.isLottePlan;

  const validGeneralNames = generalSummary.displayItems
    .map((it) => (it.category || '').trim())
    .filter(Boolean);
  const generalHeaderTitle = isLottePlanQuote
    ? validGeneralNames.length === 0
      ? '롯데 플랜 제휴카드 맞춤 구매 제안서'
      : validGeneralNames.length === 1
      ? `${validGeneralNames[0]} 롯데 플랜 맞춤 제안서`
      : `${validGeneralNames[0]} 외 ${validGeneralNames.length - 1}건 롯데 플랜 제안서`
    : validGeneralNames.length === 0
    ? '맞춤 가전 패키지 구매 제안서'
    : validGeneralNames.length === 1
    ? `${validGeneralNames[0]} 맞춤 구매 제안서`
    : `${validGeneralNames[0]} 외 ${validGeneralNames.length - 1}건 맞춤 구매 제안서`;

  const validSubNames = subSummary.displayItems
    .map((it) => (it.category || '').trim())
    .filter(Boolean);
  const subHeaderTitle =
    validSubNames.length === 0
      ? `맞춤 가전 구독 제안서 (${subSummary.periodLabel})`
      : validSubNames.length === 1
      ? `${validSubNames[0]} 구독 제안서 (${subSummary.periodLabel})`
      : `${validSubNames[0]} 외 ${validSubNames.length - 1}건 구독 제안서 (${subSummary.periodLabel})`;

  const step1DiscountDetails: string[] = [];
  const step2CashbackDetails: string[] = [];
  const step2ExtraDetails: string[] = [];

  const currentCard = subSummary.currentCard;
  const currentCardTier = subSummary.currentCardTier;
  const subCardBenefitLabel = getSubCardBenefitLabel(currentCard);

  const subCashbackDetailParts: string[] = [];
  const subFormulaParts = ['월 구독료'];
  if (subSummary.cardDiscount > 0) {
    subFormulaParts.push(`제휴카드${subCardBenefitLabel}`);
  }
  if (!simState.hideSubPreed && subSummary.hiPlusMonthly > 0) {
    subFormulaParts.push('Hi구독플러스');
  }
  const subFormulaText = subFormulaParts.join(' − ');

  const hybridTotalDiscountAndSupport =
    generalSummary.totalDiscountAndBenefit + subSummary.totalSubBenefit;
  const hybridCombinedNetTotal = generalSummary.rawNet + subSummary.finalTotalFee;

  const woongjinSummary = useMemo(
    () => calculateWoongjinPlanFreedSummary(lottePlanMeta.woongjinCounts, false),
    [lottePlanMeta.woongjinCounts]
  );
  const hasEverWoongjinInPlan =
    isLottePlanQuote &&
    (woongjinSummary.totalAccounts > 0 || originLotteMeta.woongjinTotalAccounts > 0);

  const savedSubCompareRef = useRef<{
    hiPlusCounts: HiPlusCounts;
    selectedCardId: AffiliateCardId;
    selectedCardTierId: string;
    subLotteBilling5p: boolean;
  }>({
    hiPlusCounts: {
      hi72: Number(originCleanPlan.hiPlusCounts?.hi72) || 0,
      hi90: Number(originCleanPlan.hiPlusCounts?.hi90) || 0,
      hi108: Number(originCleanPlan.hiPlusCounts?.hi108) || 0,
    },
    selectedCardId:
      (originSubAffiliateCard?.id as AffiliateCardId) || 'none',
    selectedCardTierId:
      originCleanPlan.selectedCardTierId ||
      originSubAffiliateCard?.tiers?.[0]?.id ||
      '',
    subLotteBilling5p: Boolean(originCleanPlan.subLotteBilling5p),
  });

  useEffect(() => {
    savedSubCompareRef.current = {
      hiPlusCounts: {
        hi72: Number(originCleanPlan.hiPlusCounts?.hi72) || 0,
        hi90: Number(originCleanPlan.hiPlusCounts?.hi90) || 0,
        hi108: Number(originCleanPlan.hiPlusCounts?.hi108) || 0,
      },
      selectedCardId:
        (originSubAffiliateCard?.id as AffiliateCardId) || 'none',
      selectedCardTierId:
        originCleanPlan.selectedCardTierId ||
        originSubAffiliateCard?.tiers?.[0]?.id ||
        '',
      subLotteBilling5p: Boolean(originCleanPlan.subLotteBilling5p),
    };
  }, [originCleanPlan, originSubAffiliateCard]);

  const curSubAccountsForMode = !simState.hideSubPreed
    ? Number(hiPlusSummary?.totalAccounts) || 0
    : 0;
  const curSubHasCardForMode =
    (Number(subSummary.cardDiscount) || 0) > 0 &&
    Boolean(currentCard) &&
    Boolean(currentCardTier);
  const activeSubCompareMode: 'both' | 'preed' | 'card' | 'base' =
    curSubAccountsForMode > 0 && curSubHasCardForMode
      ? 'both'
      : curSubAccountsForMode > 0
      ? 'preed'
      : curSubHasCardForMode
      ? 'card'
      : 'base';

  const handleSelectSubCompareMode = (
    mode: 'both' | 'preed' | 'card' | 'base'
  ) => {
    if (isQuoteLocked) return;
    if (curSubAccountsForMode > 0) {
      savedSubCompareRef.current.hiPlusCounts = { ...simState.hiPlusCounts };
    }
    if (simState.selectedCardId && simState.selectedCardId !== 'none') {
      savedSubCompareRef.current.selectedCardId = normalizeAffiliateCardId(
        simState.selectedCardId
      );
      savedSubCompareRef.current.selectedCardTierId =
        simState.selectedCardTierId || '';
      savedSubCompareRef.current.subLotteBilling5p = Boolean(
        simState.subLotteBilling5p
      );
    }

    const snapCounts = savedSubCompareRef.current.hiPlusCounts;
    const originCounts: HiPlusCounts = {
      hi72: Number(originCleanPlan.hiPlusCounts?.hi72) || 0,
      hi90: Number(originCleanPlan.hiPlusCounts?.hi90) || 0,
      hi108: Number(originCleanPlan.hiPlusCounts?.hi108) || 0,
    };
    const fallbackCounts: HiPlusCounts =
      (snapCounts.hi72 || 0) + (snapCounts.hi90 || 0) + (snapCounts.hi108 || 0) > 0
        ? snapCounts
        : (originCounts.hi72 || 0) + (originCounts.hi90 || 0) + (originCounts.hi108 || 0) > 0
        ? originCounts
        : { hi72: 0, hi90: 0, hi108: 1 };

    const fallbackCardId: AffiliateCardId =
      savedSubCompareRef.current.selectedCardId !== 'none'
        ? savedSubCompareRef.current.selectedCardId
        : originSubAffiliateCard
        ? (originSubAffiliateCard.id as AffiliateCardId)
        : 'none';
    const fallbackTierId =
      fallbackCardId === 'lotte_members'
        ? ''
        : savedSubCompareRef.current.selectedCardTierId ||
          originCleanPlan.selectedCardTierId ||
          originSubAffiliateCard?.tiers?.[0]?.id ||
          '';

    if (mode === 'both') {
      setSimState((prev) => ({
        ...prev,
        hiPlusCounts: { ...fallbackCounts },
        selectedCardId: fallbackCardId,
        selectedCardTierId: fallbackCardId !== 'none' ? fallbackTierId : '',
        subLotteBilling5p:
          isLotteClassCardId(fallbackCardId)
            ? savedSubCompareRef.current.subLotteBilling5p
            : false,
      }));
    } else if (mode === 'preed') {
      setSimState((prev) => ({
        ...prev,
        hiPlusCounts: { ...fallbackCounts },
        selectedCardId: 'none',
        selectedCardTierId: '',
        subLotteBilling5p: false,
      }));
    } else if (mode === 'card') {
      setSimState((prev) => ({
        ...prev,
        hiPlusCounts: { hi72: 0, hi90: 0, hi108: 0 },
        selectedCardId: fallbackCardId,
        selectedCardTierId: fallbackCardId !== 'none' ? fallbackTierId : '',
        subLotteBilling5p:
          isLotteClassCardId(fallbackCardId)
            ? savedSubCompareRef.current.subLotteBilling5p
            : false,
      }));
    } else {
      setSimState((prev) => ({
        ...prev,
        hiPlusCounts: { hi72: 0, hi90: 0, hi108: 0 },
        selectedCardId: 'none',
        selectedCardTierId: '',
        subLotteBilling5p: false,
      }));
    }
  };

  const handleSetLotteCardUsageMode = (nextMode: LottePlanCardUsageMode) => {
    if (isQuoteLocked) return;
    setSimState((prev) => {
      const curMeta = getLottePlanQuoteMeta(prev);
      const shouldAutoFillOne =
        nextMode === 'no_card' &&
        curMeta.woongjinTotalAccounts === 0 &&
        curMeta.isPlanApplied;
      return rebuildLottePlanSimState(prev, {
        cardUsageMode: nextMode,
        ...(shouldAutoFillOne
          ? {
              woongjinCounts: getRecommendedWoongjinCountsForSpend(
                curMeta.spendManwon || 120
              ),
            }
          : {}),
      });
    });
  };

  const handleSetLotteInstallmentMonths = (
    nextMonths: LottePlanInstallmentMonths
  ) => {
    if (isQuoteLocked) return;
    setSimState((prev) =>
      rebuildLottePlanSimState(prev, { installmentMonths: nextMonths })
    );
  };

  const handleSetLotteWoongjinCounts = (nextCounts: HiPlusCounts) => {
    if (isQuoteLocked) return;
    setSimState((prev) =>
      rebuildLottePlanSimState(prev, { woongjinCounts: nextCounts })
    );
  };

  const handleApplyWoongjinPromo = (
    nextCounts: HiPlusCounts,
    options?: { cardUsageMode?: LottePlanCardUsageMode }
  ) => {
    if (isQuoteLocked) return;
    const nextTotal =
      (nextCounts.hi72 || 0) +
      (nextCounts.hi90 || 0) +
      (nextCounts.hi108 || 0);
    const restoredMonths: 12 | 24 | 36 =
      originLotteMeta.months === 12 || originLotteMeta.months === 24
        ? originLotteMeta.months
        : 36;
    setSimState((prev) =>
      rebuildLottePlanSimState(prev, {
        woongjinCounts: nextCounts,
        ...(options?.cardUsageMode
          ? { cardUsageMode: options.cardUsageMode }
          : {}),
        selectedMonths: nextTotal > 0 ? 36 : restoredMonths,
        hideSubPreed: false,
      })
    );
  };

  const handleAdjustLotteWoongjin = (key: HiPlusKey, delta: number) => {
    if (isQuoteLocked) return;
    setSimState((prev) => {
      const curMeta = getLottePlanQuoteMeta(prev);
      const curCounts = curMeta.woongjinCounts;
      const curTotal =
        (curCounts.hi72 || 0) +
        (curCounts.hi90 || 0) +
        (curCounts.hi108 || 0);
      const nextVal = (curCounts[key] || 0) + delta;
      if (nextVal < 0) return prev;
      if (delta > 0 && curTotal >= MAX_FREED_ACCOUNTS) return prev;
      return rebuildLottePlanSimState(prev, {
        woongjinCounts: { ...curCounts, [key]: nextVal },
      });
    });
  };

  const hasGeneralSim =
    !isLottePlanQuote &&
    showGeneral &&
    (Boolean(originGeneralAffiliateCard) || hasEverGenPreedInPlan);
  const hasLottePlanSim = isLottePlanQuote;
  const hasSubSim =
    showSub && (Boolean(originSubAffiliateCard) || hasEverSubPreedInPlan);
  const showSimulatorSection =
    !isQuoteLocked && (hasGeneralSim || hasSubSim || hasLottePlanSim);

  const hasActiveGenPreedGuide =
    showGeneral && !isLottePlanQuote && hasEverGenPreedInPlan;
  const hasActiveSubPreedGuide = showSub && hasEverSubPreedInPlan;
  const hasActiveWoongjinPreedGuide = isLottePlanQuote && hasEverWoongjinInPlan;
  const effectiveSubGuideSummary = isLottePlanQuote
    ? woongjinSummary.totalAccounts > 0
      ? woongjinSummary
      : calculateWoongjinPlanFreedSummary(
          originLotteMeta.woongjinTotalAccounts > 0
            ? originLotteMeta.woongjinCounts
            : getRecommendedWoongjinCountsForSpend(lottePlanMeta.spendManwon || 120),
          false
        )
    : hiPlusSummary.totalAccounts > 0
    ? hiPlusSummary
    : calculateHiPlusSummary(
        (originCleanPlan.hiPlusCounts.hi72 || 0) +
          (originCleanPlan.hiPlusCounts.hi90 || 0) +
          (originCleanPlan.hiPlusCounts.hi108 || 0) >
          0
          ? originCleanPlan.hiPlusCounts
          : { hi72: 0, hi90: 0, hi108: 1 },
        subSummary.effectiveHiPlusPeriod || subSummary.representativePeriod,
        Boolean(simState.hideSubPreed)
      );
  const hasAnyActivePreedGuide =
    hasActiveGenPreedGuide || hasActiveSubPreedGuide || hasActiveWoongjinPreedGuide;
  const effectiveFreedGuideTab: 'guide-general' | 'guide-sub' =
    hasActiveWoongjinPreedGuide
      ? 'guide-sub'
      : hasActiveGenPreedGuide && hasActiveSubPreedGuide
      ? hybridGuideTab
      : hasActiveSubPreedGuide
      ? 'guide-sub'
      : 'guide-general';
  const activePreedRepName = hasActiveWoongjinPreedGuide
    ? 'Hi웅진플랜'
    : hasActiveGenPreedGuide && hasActiveSubPreedGuide
    ? 'Hi프리드 · Hi구독플러스'
    : hasActiveSubPreedGuide
    ? 'Hi구독플러스'
    : 'Hi프리드';
  const activePreedGuideTitle = `${activePreedRepName} 핵심 가이드`;

  useEffect(() => {
    if (!hasAnyActivePreedGuide && viewerDocTab === 'freed-guide') {
      setViewerDocTab('proposal');
    }
  }, [hasAnyActivePreedGuide, viewerDocTab]);

  const planCompareMetrics = useMemo(() => {
    if (validSharePlans.length < 2) {
      return { cheaperPlanNum: 0, planDiffAmount: 0, planTotalSubDiff: 0 };
    }
    const priced = validSharePlans.map((p) => {
      const compareVal =
        simState.quoteMode === 'subscription'
          ? p.subSummary.finalTotalFee
          : simState.quoteMode === 'hybrid'
          ? p.genSummary.rawNet + p.subSummary.finalTotalFee
          : p.genSummary.rawNet;
      return {
        planNum: p.planNum,
        compareVal,
        subMonthlyVal: p.subSummary.finalMonthlyFee,
      };
    });
    let minItem = priced[0];
    let maxItem = priced[0];
    for (const item of priced) {
      if (item.compareVal < minItem.compareVal) minItem = item;
      if (item.compareVal > maxItem.compareVal) maxItem = item;
    }
    const diff = Math.abs(maxItem.compareVal - minItem.compareVal);
    const subTotalDiff = Math.abs(maxItem.subMonthlyVal - minItem.subMonthlyVal);
    return {
      cheaperPlanNum: diff > 0 ? minItem.planNum : 0,
      planDiffAmount: diff,
      planTotalSubDiff: subTotalDiff,
    };
  }, [validSharePlans, simState.quoteMode]);

  const { cheaperPlanNum, planDiffAmount, planTotalSubDiff } = planCompareMetrics;
  const mapSearchUrl = `https://map.naver.com/p/search/${encodeURIComponent(
    payload.consultant.storeName || '롯데하이마트'
  )}`;

  const containerMaxW =
    simState.quoteMode === 'hybrid'
      ? 'max-w-[920px] lg:max-w-5xl'
      : 'max-w-[920px]';

  return (
    <div className="customer-print-root min-h-[100dvh] bg-[#EAECEF] dark:bg-[#0B1120] text-[#111827] dark:text-slate-100 pb-36 min-[480px]:pb-28">
      {/* 상단 심플 문서 툴바 */}
      <header className="safe-top-header no-print sticky top-0 z-30 bg-white/95 dark:bg-[#131C2E]/95 backdrop-blur-md border-b border-[#D1D5DB] dark:border-slate-800 border-t-[3px] border-t-[#111827] px-3 sm:px-5 py-2">
        <div className={`${containerMaxW} mx-auto flex items-center justify-between gap-2`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-black tracking-widest text-[#111827] dark:text-slate-200 uppercase shrink-0">
                LOTTE HIMART
              </span>
              <span className="text-[11px] font-semibold text-[#6B7280] dark:text-slate-400 truncate">
                · {payload.consultant.storeName}
              </span>
            </div>
            <h1 className="text-[13px] sm:text-base font-black text-[#111827] dark:text-white break-keep leading-tight mt-0.5 truncate">
              {payload.customerName
                ? `${payload.customerName} 고객님 맞춤 견적서`
                : '고객님 전용 맞춤 가전 견적서'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              title="견적서 A4 인쇄 / PDF 저장"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-[4px] bg-white dark:bg-slate-800 hover:bg-[#F3F4F6] text-[#374151] dark:text-slate-200 border border-[#CBD5E1] dark:border-slate-700 text-[10.5px] sm:text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>A4 인쇄</span>
            </button>
            {isQuoteLocked ? (
              <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-[4px] bg-[#111827] dark:bg-blue-600 text-white text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap">
                <Lock className="w-3 h-3 shrink-0" />
                <span>확정 견적 (변경 잠금)</span>
              </span>
            ) : isModifiedFromOriginal ? (
              <button
                type="button"
                onClick={handleResetToOriginal}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-[4px] bg-[#111827] dark:bg-blue-600 hover:opacity-90 text-white text-[10.5px] sm:text-[11.5px] font-bold cursor-pointer schedule-tactile whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>원래 제안 복귀</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[#F3F4F6] dark:bg-slate-800 text-[#374151] dark:text-slate-300 text-[11px] font-bold border border-[#D1D5DB] dark:border-slate-700 whitespace-nowrap">
                <UserCheck className="w-3 h-3 text-[#374151] dark:text-slate-300 shrink-0" />
                <span>공식 견적서</span>
              </span>
            )}
          </div>
        </div>
      </header>

      <main className={`${containerMaxW} mx-auto px-2 sm:px-4 pt-2.5 sm:pt-4 space-y-3`}>
        {/* 복수 구매방식 비교 탭 */}
        {!isQuoteLocked && activeCompareModes.length >= 2 && (
          <MultiModeTabSwitcherBanner
            state={simState}
            originState={payload.state}
            onSelectMode={handleSelectMode}
            onSelectModeAndPlan={handleSelectModeAndPlan}
          />
        )}

        {/* 다중 안(1안 ~ 6안) 컬러 구분 비교 선택 바 (단독 구매방식 · 복수 구매방식 모두 노출) */}
        {!isQuoteLocked && hasBothPlans && (
          <div
            data-testid="customer-multi-plan-switcher"
            className="no-print rounded-xl bg-white dark:bg-[#131C2E] border-2 border-[#CBD5E1] dark:border-slate-700 p-3 sm:p-3.5 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.06)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-black text-[#111827] dark:text-white flex items-center gap-1.5 whitespace-nowrap">
                  <Layers className="w-4 h-4 text-[#1D4ED8] dark:text-blue-400 shrink-0" />
                  <span>
                    {activeCompareModes.length >= 2
                      ? `${
                          simState.quoteMode === 'general'
                            ? '일반구매'
                            : simState.quoteMode === 'subscription'
                            ? '구독구매'
                            : '혼합구매'
                        } 설계안 선택`
                      : '맞춤 설계안 선택'}
                  </span>
                </span>
                <div className="inline-flex items-center gap-1 flex-wrap">
                  {validSharePlans.map((p) => {
                    const th = getPlanVisualTheme(p.planNum);
                    const isCur = activePlan === p.planNum;
                    return (
                      <span
                        key={`hdr-pill-${p.planNum}`}
                        style={
                          isCur
                            ? { backgroundColor: th.accentHex, color: '#FFFFFF' }
                            : {
                                backgroundColor: th.softBgHex,
                                color: th.textHex,
                                borderColor: th.softBorderHex,
                              }
                        }
                        className={`px-1.5 py-0.5 rounded text-[10.5px] font-black leading-none ${
                          isCur ? 'shadow-2xs' : 'border'
                        }`}
                      >
                        {p.planNum}안
                      </span>
                    );
                  })}
                </div>
              </div>

              {cheaperPlanNum > 0 && (planDiffAmount > 0 || planTotalSubDiff > 0) ? (
                <span
                  style={{
                    backgroundColor: getPlanVisualTheme(cheaperPlanNum).softBgHex,
                    borderColor: getPlanVisualTheme(cheaperPlanNum).softBorderHex,
                    color: getPlanVisualTheme(cheaperPlanNum).textHex,
                  }}
                  className="px-2.5 py-0.5 rounded-md border text-[11px] font-extrabold tabular-nums break-keep"
                >
                  {simState.quoteMode === 'subscription'
                    ? `★ ${cheaperPlanNum}안 선택 시 총 ${planDiffAmount.toLocaleString()}원${planTotalSubDiff > 0 ? ` (월 ${planTotalSubDiff.toLocaleString()}원)` : ''} 절감`
                    : `★ ${cheaperPlanNum}안 선택 시 최대 ${planDiffAmount.toLocaleString()}원 절감`}
                </span>
              ) : (
                <span className="text-[11px] font-bold text-[#4B5563] dark:text-slate-300 whitespace-nowrap">
                  원하시는 안 카드를 눌러 전환하세요
                </span>
              )}
            </div>

            <div
              className={`grid grid-cols-1 min-[360px]:grid-cols-2 ${
                validSharePlans.length === 4
                  ? 'lg:grid-cols-4'
                  : validSharePlans.length >= 3
                  ? 'md:grid-cols-3'
                  : ''
              } gap-2.5`}
            >
              {validSharePlans.map((pEntry) => {
                const pNum = pEntry.planNum;
                const isSelected = activePlan === pNum;
                const pTheme = getPlanVisualTheme(pNum);
                const isCheapest = cheaperPlanNum > 0 && cheaperPlanNum === pNum;
                const gSum = pEntry.genSummary;
                const sSum = pEntry.subSummary;
                const rawPlanObj = originPlanList[pNum - 1];
                const benefitDesc = describePlanBenefitBadge(
                  rawPlanObj,
                  simState.quoteMode
                );
                const hierarchy = formatComparisonCardPriceHierarchy(
                  simState.quoteMode,
                  gSum,
                  sSum
                );
                const subPrice = hierarchy.subLine;
                return (
                  <button
                    key={pNum}
                    type="button"
                    data-testid={`customer-plan-card-${pNum}`}
                    onClick={() => handleSelectSharePlan(pNum)}
                    style={{
                      borderTopWidth: '5px',
                      borderTopColor: pTheme.accentHex,
                    }}
                    className={`p-2.5 sm:p-3 rounded-lg text-left border-2 transition cursor-pointer schedule-tactile min-w-0 flex flex-col justify-between ${
                      isSelected ? pTheme.cardActiveCls : pTheme.cardInactiveCls
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 flex-wrap mb-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span
                            style={{ backgroundColor: pTheme.accentHex }}
                            className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-black text-white tracking-tight shadow-2xs whitespace-nowrap"
                          >
                            제안 {pNum}안
                          </span>
                          {isCheapest && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] text-[10px] font-black whitespace-nowrap">
                              ★ 최저 혜택
                            </span>
                          )}
                        </div>
                        {isSelected ? (
                          <span
                            style={{ backgroundColor: pTheme.accentHex }}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black text-white whitespace-nowrap"
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                            <span>현재 열람중</span>
                          </span>
                        ) : (
                          <span
                            style={{ color: pTheme.textHex }}
                            className="text-[10.5px] font-extrabold whitespace-nowrap opacity-85"
                          >
                            눌러서 보기 →
                          </span>
                        )}
                      </div>
                      {benefitDesc && (
                        <div className="text-[11px] font-bold text-[#374151] dark:text-slate-200 break-keep mt-0.5">
                          {benefitDesc}
                        </div>
                      )}
                    </div>

                    <div className="mt-1.5 pt-1.5 border-t border-[#E5E7EB] dark:border-slate-700/80">
                      <div
                        className="text-[14px] min-[420px]:text-[15px] sm:text-[17px] font-black tabular-nums tracking-tight break-keep leading-tight text-[#E60012] dark:text-[#FF4D5A]"
                      >
                        <span className="text-[10.5px] sm:text-[11px] font-extrabold mr-1 align-baseline whitespace-nowrap">
                          {hierarchy.mainLabel}
                        </span>
                        <span className="whitespace-nowrap">{hierarchy.mainAmount}</span>
                      </div>
                      <div className="text-[11px] sm:text-[11.5px] font-semibold tabular-nums text-[#4B5563] dark:text-slate-300 break-keep mt-0.5">
                        {subPrice}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 프리드 결합이 실제로 적용된 안일 때 노출되는 문서 탭 전환 바 */}
        {hasAnyActivePreedGuide && (
          <div className="no-print grid grid-cols-2 gap-1 bg-[#D8DDE6] dark:bg-slate-800 p-1 rounded-[4px] border border-[#CBD5E1] dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewerDocTab('proposal')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-[3px] text-xs sm:text-sm transition cursor-pointer ${
                viewerDocTab !== 'freed-guide'
                  ? 'font-extrabold bg-white dark:bg-[#131C2E] text-[#111827] dark:text-white shadow-2xs'
                  : 'font-semibold text-[#4B5563] dark:text-slate-400 hover:text-[#111827]'
              }`}
            >
              {simState.quoteMode === 'subscription' ? '맞춤 구독 견적서 (A4)' : '맞춤 견적 제안서 (A4)'}
            </button>
            <button
              type="button"
              onClick={() => setViewerDocTab('freed-guide')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-[3px] text-xs sm:text-sm transition cursor-pointer inline-flex items-center justify-center gap-1 ${
                viewerDocTab === 'freed-guide'
                  ? 'font-extrabold bg-white dark:bg-[#131C2E] text-[#111827] dark:text-white shadow-2xs'
                  : 'font-semibold text-[#4B5563] dark:text-slate-400 hover:text-[#111827]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#374151] dark:text-slate-300" />
              <span>{activePreedRepName}</span>
            </button>
          </div>
        )}

        {hasAnyActivePreedGuide && viewerDocTab === 'freed-guide' ? (
          <div className="space-y-3">
            {hasActiveGenPreedGuide && hasActiveSubPreedGuide && (
              <div className="no-print rounded-[4px] bg-white dark:bg-[#131C2E] border border-[#CBD5E1] dark:border-slate-700 p-1 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setHybridGuideTab('guide-sub')}
                  className={`py-2 px-2.5 rounded-[3px] text-xs font-bold transition cursor-pointer ${
                    effectiveFreedGuideTab === 'guide-sub'
                      ? 'bg-[#111827] dark:bg-blue-600 text-white'
                      : 'text-[#4B5563] dark:text-slate-300'
                  }`}
                >
                  Hi구독플러스 ({hiPlusSummary.totalAccounts}구좌)
                </button>
                <button
                  type="button"
                  onClick={() => setHybridGuideTab('guide-general')}
                  className={`py-2 px-2.5 rounded-[3px] text-xs font-bold transition cursor-pointer ${
                    effectiveFreedGuideTab === 'guide-general'
                      ? 'bg-[#111827] dark:bg-blue-600 text-white'
                      : 'text-[#4B5563] dark:text-slate-300'
                  }`}
                >
                  Hi프리드 ({generalHiPreed.totalAccounts}건)
                </button>
              </div>
            )}

            <ProposalPreviewFreedGuide
              activeTab={effectiveFreedGuideTab}
              guideGeneralSummary={generalHiPreed}
              guideHiSummary={effectiveSubGuideSummary}
              isGuideTab={true}
              isWoongjinPlanMode={isLottePlanQuote}
              representativePeriod={isLottePlanQuote ? 36 : subSummary.effectiveHiPlusPeriod || subSummary.representativePeriod}
              scale={1}
              useMobileFluid={true}
            />

            <button
              type="button"
              onClick={() => {
                setViewerDocTab('proposal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="no-print w-full min-h-[44px] py-2.5 px-4 rounded-[4px] bg-[#111827] dark:bg-blue-600 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              ← 맞춤 견적 제안서(A4) 화면으로 돌아가기
            </button>
          </div>
        ) : (
          <>
            {/* ==================== 단일 A4 원페이지 종이 문서 컨테이너 ==================== */}
            <article
              id="customer-a4-paper"
              className="rounded-[3px] bg-white dark:bg-[#131C2E] border border-[#CBD5E1] dark:border-slate-700 shadow-[0_6px_28px_rgba(15,23,42,0.08)] overflow-hidden"
            >
              {/* A4 용지 상단 공식 레터헤드 · 담당 컨설턴트 정보 */}
              <div className="px-4 sm:px-6 lg:px-8 py-3 bg-[#FAFAFA] dark:bg-slate-800/60 border-b border-[#E5E7EB] dark:border-slate-700 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-[180px] flex-1">
                    <div className="w-6 h-6 rounded-[3px] bg-[#111827] dark:bg-slate-700 text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                      {payload.consultant.name.slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1 text-xs leading-tight flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-[#111827] dark:text-white whitespace-nowrap">
                        담당 {payload.consultant.name}
                      </span>
                      <span className="text-[11px] font-medium text-[#4B5563] dark:text-slate-400 break-keep">
                        ({displayRoleTitle})
                      </span>
                      <span className="text-[11px] font-medium text-[#6B7280] dark:text-slate-400 font-mono tabular-nums">
                        · 발행 {payload.createdAt}
                      </span>
                    </div>
                  </div>

                  <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                    {hasAnyActivePreedGuide && (
                      <button
                        type="button"
                        onClick={() =>
                          setViewerDocTab((prev) =>
                            prev === 'freed-guide' ? 'proposal' : 'freed-guide'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-[3px] bg-white dark:bg-slate-800 hover:bg-[#F3F4F6] border border-[#D1D5DB] dark:border-slate-700 text-[#111827] dark:text-slate-100 text-[11px] font-bold break-keep transition cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span>{activePreedRepName}</span>
                      </button>
                    )}
                    {showSimulatorSection && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowCustomControls(true);
                          setTimeout(() => {
                            simulatorRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }, 30);
                        }}
                        className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-[3px] bg-white dark:bg-slate-800 hover:bg-[#F3F4F6] border border-[#D1D5DB] dark:border-slate-700 text-[#111827] dark:text-slate-100 text-[11px] font-bold break-keep transition cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3 h-3 shrink-0" />
                        <span>조건 변경 비교</span>
                        <ArrowDown className="w-3 h-3 shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
                {payload.consultant.greeting && (
                  <p className="text-[11px] sm:text-xs text-[#4B5563] dark:text-slate-300 font-medium break-keep leading-snug pl-8">
                    &ldquo;{payload.consultant.greeting}&rdquo;
                  </p>
                )}
              </div>

              {/* A4 본문 견적 시트 (통합앱 ProposalPreview / ProposalPreviewSubAndHybrid 1:1 동일 구조) */}
              <CustomerProposalSheet
                activePlan={effectivePlanNum}
                createdAt={payload.createdAt}
                currentCard={currentCard}
                currentCardTier={currentCardTier}
                customerName={payload.customerName}
                embeddedInViewer={true}
                generalHeaderTitle={generalHeaderTitle}
                generalHiPreed={generalHiPreed}
                generalSummary={generalSummary}
                hasBothPlans={effectiveHasMultiplePlans}
                hideInlineSafetyBox={false}
                hiPlusSummary={hiPlusSummary}
                hybridCombinedNetTotal={hybridCombinedNetTotal}
                hybridTotalDiscountAndSupport={hybridTotalDiscountAndSupport}
                isModifiedFromOrigin={isModifiedFromOriginal}
                isQuoteLocked={isQuoteLocked}
                onApplyHiPlusPromo={
                  isQuoteLocked ? undefined : handleApplyHiPlusPromo
                }
                onApplyWoongjinPromo={
                  isQuoteLocked ? undefined : handleApplyWoongjinPromo
                }
                onOpenSubGuide={
                  hasAnyActivePreedGuide
                    ? () => setViewerDocTab('freed-guide')
                    : undefined
                }
                onResetOrigin={isQuoteLocked ? undefined : handleResetToOriginal}
                onSelectPayoutMethod={
                  isQuoteLocked ? undefined : handleSelectPayoutMethod
                }
                onSelectSubCompareMode={
                  !isQuoteLocked && simState.quoteMode === 'subscription'
                    ? handleSelectSubCompareMode
                    : undefined
                }
                originHasSubCard={Boolean(
                  (originSubAffiliateCard && originSubAffiliateCard.tiers.length > 0) ||
                    curSubHasCardForMode
                )}
                originHasSubPreed={hasEverSubPreedInPlan}
                previewCardFallback={originCleanPlan}
                originSubCardShort={
                  currentCard?.shortName ||
                  currentCard?.name ||
                  originSubAffiliateCard?.shortName ||
                  originSubAffiliateCard?.name ||
                  '제휴카드'
                }
                simState={simState}
                step1DiscountDetails={step1DiscountDetails}
                step2CashbackDetails={step2CashbackDetails}
                step2ExtraDetails={step2ExtraDetails}
                storeName={payload.consultant.storeName}
                subCardBenefitLabel={subCardBenefitLabel}
                subCashbackDetailParts={subCashbackDetailParts}
                subCompareMode={activeSubCompareMode}
                subFormulaText={subFormulaText}
                subHeaderTitle={subHeaderTitle}
                subSummary={subSummary}
              />

              {/* A4 용지 하단 공식 발행처 바닥글 (통합앱 제안서 1:1 동일) */}
              <div className="px-4 sm:px-6 lg:px-8 pb-5 sm:pb-6 bg-white dark:bg-[#131C2E]">
                <div className="pt-2.5 border-t border-[#E5E7EB] dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#6B7280] dark:text-slate-400 break-keep">
                  <span>{payload.consultant.storeName} 공식 견적 제안서</span>
                  <span>
                    상담일 기준 프로모션 · 카드사 정책에 따라 변동 가능 (담당: {payload.consultant.name})
                  </span>
                </div>
              </div>
            </article>

            {/* A4 문서 하단 조건 시뮬레이터 (무채색 정돈) */}
            {showSimulatorSection && (
              <section
                id="benefit-simulator"
                ref={simulatorRef}
                onClickCapture={captureSimulatorAnchor}
                className="no-print scroll-mt-16 rounded-[4px] bg-white dark:bg-[#131C2E] border border-[#CBD5E1] dark:border-slate-700 p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#E5E7EB] dark:border-slate-700 pb-2.5">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#111827] dark:text-white flex items-center gap-1.5">
                      <SlidersHorizontal className="w-4 h-4 text-[#374151] dark:text-slate-300 shrink-0" />
                      <span>혜택 조건 직접 비교 시뮬레이터</span>
                    </div>
                    <p className="text-[11px] font-medium text-[#6B7280] dark:text-slate-400 mt-0.5 break-keep">
                      조건을 변경하면 위 A4 견적서와 하단 최종 금액이 실시간으로 계산됩니다
                    </p>
                  </div>
                  {isModifiedFromOriginal && (
                    <span className="px-2 py-0.5 rounded-[3px] bg-[#111827] text-white text-[10.5px] font-bold shrink-0 whitespace-nowrap">
                      시뮬레이션 중
                    </span>
                  )}
                </div>

                {showSub && (
                  <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={handleApplyOriginPlanPreset}
                      className={`min-h-[36px] px-3 py-1.5 rounded-[4px] text-xs font-bold border inline-flex items-center gap-1.5 transition cursor-pointer schedule-tactile ${
                        isOriginPresetActive
                          ? 'bg-[#111827] dark:bg-blue-600 text-white border-[#111827] dark:border-blue-500'
                          : 'bg-[#F9FAFB] dark:bg-[#0B1120] text-[#374151] dark:text-slate-300 border-[#D1D5DB] dark:border-slate-700'
                      }`}
                    >
                      {isOriginPresetActive && (
                        <Check className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
                      )}
                      <span>상담사 추천안(원본)</span>
                    </button>

                    {hasAnyOriginCard && (
                      <button
                        type="button"
                        onClick={handleApplyNoCardPreset}
                        className={`min-h-[36px] px-3 py-1.5 rounded-[4px] text-xs font-bold border inline-flex items-center gap-1.5 transition cursor-pointer schedule-tactile ${
                          isNoCardPresetActive
                            ? 'bg-[#111827] dark:bg-blue-600 text-white border-[#111827] dark:border-blue-500'
                            : 'bg-[#F9FAFB] dark:bg-[#0B1120] text-[#374151] dark:text-slate-300 border-[#D1D5DB] dark:border-slate-700'
                        }`}
                      >
                        {isNoCardPresetActive && (
                          <Check className="w-3.5 h-3.5 shrink-0 stroke-[3]" />
                        )}
                        <span>제휴카드 미적용 시</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowCustomControls((v) => !v)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-[4px] text-xs font-bold border inline-flex items-center gap-1.5 transition cursor-pointer schedule-tactile ${
                        showCustomControls || (!isOriginPresetActive && !isNoCardPresetActive)
                          ? 'bg-white dark:bg-slate-800 text-[#111827] dark:text-white border-2 border-[#111827] dark:border-blue-400'
                          : 'bg-[#F9FAFB] dark:bg-[#0B1120] text-[#374151] dark:text-slate-300 border-[#D1D5DB] dark:border-slate-700'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {hasEverSubPreedInPlan || hasEverGenPreedInPlan
                          ? '상세 구좌·실적 조절'
                          : '실적 구간 조절'}
                      </span>
                      {showCustomControls ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>
                  </div>
                )}

                {(!showSub ||
                  showCustomControls ||
                  (!isOriginPresetActive && !isNoCardPresetActive)) && (
                  <div
                    className={
                      hasGeneralSim && hasSubSim
                        ? 'grid grid-cols-1 min-[640px]:grid-cols-2 gap-3.5'
                        : 'space-y-3.5'
                    }
                  >
                    {hasLottePlanSim && (
                      <LottePlanViewerSimulatorBox
                        simState={simState}
                        onSelectCardUsageMode={handleSetLotteCardUsageMode}
                        onSelectInstallmentMonths={handleSetLotteInstallmentMonths}
                        onSetWoongjinCounts={handleSetLotteWoongjinCounts}
                        onAdjustWoongjin={handleAdjustLotteWoongjin}
                        onResetOrigin={handleApplyOriginPlanPreset}
                      />
                    )}

                    {hasGeneralSim && (
                      <div className="space-y-3">
                        {originGeneralAffiliateCard && (
                          <div className="rounded-[4px] border border-[#D1D5DB] dark:border-slate-700 bg-[#F9FAFB] dark:bg-[#0B1120] p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[#111827] dark:text-white flex items-center gap-1.5">
                                <CreditCard className="w-4 h-4 text-[#374151] dark:text-slate-300" />
                                <span>일반구매 제휴카드 적용 ON/OFF</span>
                              </span>
                              <span className="text-[11px] font-medium text-[#6B7280] dark:text-slate-400">
                                터치 시 전환
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setSimState((prev) => ({
                                  ...prev,
                                  generalCardType:
                                    prev.generalCardType === originGeneralAffiliateCard
                                      ? '미정'
                                      : originGeneralAffiliateCard,
                                }))
                              }
                              className={`min-h-[38px] px-3 py-1.5 rounded-[4px] text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                                simState.generalCardType === originGeneralAffiliateCard
                                  ? 'bg-[#111827] dark:bg-blue-600 text-white border-[#111827]'
                                  : 'bg-white dark:bg-[#131C2E] text-[#374151] dark:text-slate-300 border-[#D1D5DB] dark:border-slate-700'
                              }`}
                            >
                              {simState.generalCardType === originGeneralAffiliateCard && (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>{originGeneralAffiliateCard}</span>
                            </button>
                          </div>
                        )}

                        {hasEverGenPreedInPlan && (
                          <div className="rounded-[4px] border border-[#D1D5DB] dark:border-slate-700 bg-[#F9FAFB] dark:bg-[#0B1120] p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-extrabold text-[#111827] dark:text-white flex items-center gap-1.5">
                                  <ShieldCheck className="w-4 h-4 text-[#374151] dark:text-slate-300" />
                                  <span>Hi프리드 구좌 조절</span>
                                </div>
                                <p className="text-[11px] font-medium text-[#6B7280] dark:text-slate-400 mt-0.5">
                                  합산 최대 {MAX_FREED_ACCOUNTS}구좌까지 선택하여 선지원금을 비교해 보세요
                                </p>
                              </div>
                              <span className="px-2 py-0.5 rounded-[3px] bg-white dark:bg-[#131C2E] border border-[#CBD5E1] dark:border-slate-700 text-[11.5px] font-bold text-[#111827] dark:text-white font-mono tabular-nums whitespace-nowrap">
                                {isHybrid && hasEverSubPreedInPlan
                                  ? `합산 ${combinedLifecareAccounts}/${MAX_FREED_ACCOUNTS}`
                                  : `${generalHiPreed.totalAccounts}/${MAX_FREED_ACCOUNTS}`}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
                              {GENERAL_HIPREED_PLANS.map((plan) => {
                                const cnt = simState.generalHiPreedCounts[plan.id] || 0;
                                return (
                                  <div
                                    key={plan.id}
                                    className={`rounded-[4px] border p-2.5 flex items-center justify-between gap-2 ${
                                      cnt > 0
                                        ? 'bg-white dark:bg-[#131C2E] border-[#111827] dark:border-blue-400'
                                        : 'bg-white dark:bg-[#131C2E]/80 border-[#E5E7EB] dark:border-slate-700'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-extrabold text-[#111827] dark:text-white">
                                        {plan.name}
                                      </div>
                                      <div className="text-[11px] font-bold text-[#374151] dark:text-slate-300 font-mono tabular-nums break-keep">
                                        -{(plan.supportAmount / 10000).toLocaleString()}만원 선지원
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={cnt === 0}
                                        onClick={() => handleAdjustHiPreed(plan.id, -1)}
                                        aria-label={`${plan.name} 구좌 감소`}
                                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-[4px] bg-[#F3F4F6] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-slate-700 font-bold text-sm flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                      >
                                        −
                                      </button>
                                      <span className="text-xs font-extrabold font-mono tabular-nums w-5 text-center">
                                        {cnt}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={!canAddMoreLifecare}
                                        onClick={() => handleAdjustHiPreed(plan.id, 1)}
                                        aria-label={`${plan.name} 구좌 추가`}
                                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-[4px] bg-[#111827] dark:bg-blue-600 text-white font-bold text-sm flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {!showSub && generalHiPreed.totalAccounts > 0 && (
                              <p className="text-[11px] font-medium text-[#4B5563] dark:text-slate-300 leading-relaxed break-keep">
                                150회(150개월) 별도 납입 완료 후 만기 시 원금{' '}
                                <strong className="text-[#1D4ED8] dark:text-blue-300 font-extrabold font-mono tabular-nums whitespace-nowrap">
                                  {generalHiPreed.totalMaturityRefund.toLocaleString()}원 100% 전액 환급
                                </strong>{' '}
                                (미이용 시 · 월 납입금{' '}
                                <span className="font-mono tabular-nums whitespace-nowrap">
                                  {generalHiPreed.totalMonthlyDeposit.toLocaleString()}원
                                </span>
                                )
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {hasSubSim && (
                      <div className="space-y-3">
                        {hasEverSubPreedInPlan && (
                          <div className="rounded-[4px] border border-[#D1D5DB] dark:border-slate-700 bg-[#F9FAFB] dark:bg-[#0B1120] p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-extrabold text-[#111827] dark:text-white flex items-center gap-1.5">
                                  <ShieldCheck className="w-4 h-4 text-[#374151] dark:text-slate-300" />
                                  <span>Hi구독플러스 구좌 조절</span>
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-[3px] border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-[#131C2E] text-[11.5px] font-bold font-mono tabular-nums whitespace-nowrap text-[#111827] dark:text-white">
                                {isHybrid && hasEverSubPreedInPlan && hasEverGenPreedInPlan
                                  ? `합산 ${combinedLifecareAccounts}/${MAX_FREED_ACCOUNTS}`
                                  : `${hiPlusSummary.totalAccounts}/${MAX_FREED_ACCOUNTS}`}
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetHiPlusCounts({ hi72: 0, hi90: 0, hi108: 0 })
                                }
                                className="px-2.5 py-1 rounded-[4px] bg-white dark:bg-[#131C2E] border border-[#D1D5DB] dark:border-slate-700 text-[11px] font-semibold text-[#4B5563] dark:text-slate-300 cursor-pointer"
                              >
                                초기화
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetHiPlusCounts(originCleanPlan.hiPlusCounts)
                                }
                                className="px-2.5 py-1 rounded-[4px] bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-600 text-[11px] font-bold text-[#111827] dark:text-slate-200 cursor-pointer"
                              >
                                추천 복원
                              </button>
                              {autoSpendHiPlusPreset &&
                                originSubAffiliateCard &&
                                originSubAffiliateCard.tiers.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSimState((prev) => {
                                        const preferredTier =
                                          normalizeAffiliateCardId(prev.selectedCardId) ===
                                            originSubAffiliateCard.id &&
                                          prev.selectedCardTierId
                                            ? prev.selectedCardTierId
                                            : originCleanPlan.selectedCardTierId ||
                                              originSubAffiliateCard.tiers[0]?.id ||
                                              '';
                                        return {
                                          ...prev,
                                          selectedCardId: originSubAffiliateCard.id,
                                          selectedCardTierId: preferredTier,
                                          subLotteBilling5p:
                                            isLotteClassCardId(originSubAffiliateCard.id)
                                              ? Boolean(
                                                  prev.subLotteBilling5p ||
                                                    originCleanPlan.subLotteBilling5p
                                                )
                                              : false,
                                          hiPlusCounts: { ...autoSpendHiPlusPreset },
                                        };
                                      });
                                    }}
                                    className="px-2.5 py-1 rounded-[4px] bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-600 text-[11px] font-bold text-[#111827] dark:text-slate-200 cursor-pointer"
                                  >
                                    실적 자동충족
                                  </button>
                                )}
                            </div>

                            <div className="grid grid-cols-1 min-[540px]:grid-cols-3 gap-2">
                              {HI_PLUS_PLANS.map((plan) => {
                                const cnt = simState.hiPlusCounts[plan.id] || 0;
                                const unitSupport = getHiPlusUnitMonthlySupport(
                                  plan,
                                  subSummary.effectiveHiPlusPeriod ||
                                    subSummary.representativePeriod
                                );
                                return (
                                  <div
                                    key={plan.id}
                                    className={`rounded-[4px] border p-2.5 flex flex-row min-[540px]:flex-col items-center min-[540px]:items-stretch justify-between gap-2 ${
                                      cnt > 0
                                        ? 'bg-white dark:bg-[#131C2E] border-[#111827] dark:border-blue-400'
                                        : 'bg-white dark:bg-[#131C2E]/80 border-[#E5E7EB] dark:border-slate-700'
                                    }`}
                                  >
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="text-xs font-extrabold text-[#111827] dark:text-white leading-snug">
                                        {plan.buttonLabel}
                                      </div>
                                      <div className="text-[11px] font-semibold text-[#4B5563] dark:text-slate-300 font-mono tabular-nums break-keep">
                                        상조납입금 월 {plan.monthlyDeposit1to90.toLocaleString()}원
                                      </div>
                                      <div className="text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 font-mono tabular-nums break-keep">
                                        월 할인 -{unitSupport.toLocaleString()}원
                                      </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={cnt === 0}
                                        onClick={() => handleAdjustHiPlus(plan.id, -1)}
                                        aria-label={`${plan.buttonLabel} 구좌 감소`}
                                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-[4px] bg-[#F3F4F6] dark:bg-[#1E293B] border border-[#D1D5DB] dark:border-slate-700 font-bold text-sm flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                      >
                                        −
                                      </button>
                                      <span className="text-xs font-extrabold font-mono tabular-nums min-w-[1.25rem] text-center">
                                        {cnt}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={!canAddMoreLifecare}
                                        onClick={() => handleAdjustHiPlus(plan.id, 1)}
                                        aria-label={`${plan.buttonLabel} 구좌 추가`}
                                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-[4px] bg-[#111827] dark:bg-blue-600 text-white font-bold text-sm flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {originSubAffiliateCard && (
                          <div className="rounded-[4px] border border-[#D1D5DB] dark:border-slate-700 bg-[#F9FAFB] dark:bg-[#0B1120] p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[#111827] dark:text-white flex items-center gap-1.5">
                                <CreditCard className="w-4 h-4 text-[#374151] dark:text-slate-300" />
                                <span>
                                  {originSubAffiliateCard.tiers.length > 0
                                    ? '구독 제휴카드 · 전월 실적 구간'
                                    : '구독 제휴카드 혜택'}
                                </span>
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                handleToggleSelectedSubCard(originSubAffiliateCard.id)
                              }
                              className={`min-h-[38px] px-3 py-1.5 rounded-[4px] text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                                normalizeAffiliateCardId(simState.selectedCardId) ===
                                originSubAffiliateCard.id
                                  ? 'bg-[#111827] dark:bg-blue-600 text-white border-[#111827]'
                                  : 'bg-white dark:bg-[#131C2E] text-[#374151] dark:text-slate-300 border-[#D1D5DB] dark:border-slate-700'
                              }`}
                            >
                              {normalizeAffiliateCardId(simState.selectedCardId) ===
                                originSubAffiliateCard.id && (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>{originSubAffiliateCard.name}</span>
                            </button>

                            {currentCard &&
                              currentCard.id === originSubAffiliateCard.id &&
                              (currentCard.tiers.length > 0 ? (
                                <div className="grid grid-cols-1 min-[390px]:grid-cols-3 gap-1.5">
                                  {currentCard.tiers.map((tier) => {
                                    const active = simState.selectedCardTierId === tier.id;
                                    return (
                                      <button
                                        key={tier.id}
                                        type="button"
                                        onClick={() =>
                                          setSimState((prev) => ({
                                            ...prev,
                                            selectedCardTierId: tier.id,
                                          }))
                                        }
                                        className={`px-2.5 py-2 rounded-[4px] border flex min-[390px]:block items-center justify-between text-center cursor-pointer transition ${
                                          active
                                            ? 'bg-white dark:bg-[#131C2E] border-2 border-[#111827] dark:border-blue-400'
                                            : 'bg-white/80 dark:bg-[#131C2E]/70 border-[#E5E7EB] dark:border-slate-700'
                                        }`}
                                      >
                                        <div className="text-[11px] font-semibold text-[#4B5563] dark:text-slate-300">
                                          {tier.minSpendShort} 이상
                                        </div>
                                        <div className="text-xs font-extrabold text-[#111827] dark:text-white font-mono tabular-nums whitespace-nowrap">
                                          -{(tier.monthlyDiscount / 10000).toFixed(1)}만/월
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="rounded-[4px] bg-white dark:bg-[#131C2E] border border-[#E5E7EB] dark:border-slate-700 px-3 py-2 text-[11px] font-semibold text-[#4B5563] dark:text-slate-300 break-keep">
                                  전월 실적 조건 없음 · 선납 금액대 캐시백 자동 반영
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* 프리드 안내서 전용 팝업 모달 */}
      {isFreedGuideModalOpen && hasAnyActivePreedGuide && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsFreedGuideModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={activePreedGuideTitle}
        >
          <div
            className="w-full sm:max-w-3xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-xl sm:rounded-[6px] bg-[#F2F4F6] dark:bg-[#0B1120] border border-[#CBD5E1] dark:border-slate-700 border-t-[4px] border-t-[#111827] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-white dark:bg-[#131C2E] border-b border-[#E5E7EB] dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 flex-wrap">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="w-7 h-7 rounded-[4px] bg-[#111827] text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-[#111827] dark:text-white break-keep leading-snug">
                    {activePreedGuideTitle}
                  </div>
                  <div className="text-[11px] font-medium text-[#6B7280] dark:text-slate-400 truncate">
                    만기 100% 환급 구조 · 8대 전환 서비스 · 멤버십 우대 안내
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                {hasActiveGenPreedGuide && hasActiveSubPreedGuide && (
                  <div className="inline-flex items-center p-0.5 rounded-[4px] bg-[#F3F4F6] dark:bg-[#0B1120] border border-[#D1D5DB] dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setHybridGuideTab('guide-general')}
                      className={`px-2 py-1 rounded-[3px] text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                        effectiveFreedGuideTab === 'guide-general'
                          ? 'bg-[#111827] dark:bg-blue-600 text-white'
                          : 'text-[#4B5563] dark:text-slate-300'
                      }`}
                    >
                      Hi프리드 ({generalHiPreed.totalAccounts}건)
                    </button>
                    <button
                      type="button"
                      onClick={() => setHybridGuideTab('guide-sub')}
                      className={`px-2 py-1 rounded-[3px] text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                        effectiveFreedGuideTab === 'guide-sub'
                          ? 'bg-[#111827] dark:bg-blue-600 text-white'
                          : 'text-[#4B5563] dark:text-slate-300'
                      }`}
                    >
                      Hi구독플러스 ({hiPlusSummary.totalAccounts}구좌)
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setIsFreedGuideModalOpen(false)}
                  aria-label="안내서 닫기"
                  className="p-2 rounded-[4px] hover:bg-black/5 dark:hover:bg-white/10 text-[#4B5563] dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-5 overflow-y-auto overscroll-contain flex-1 min-h-0">
              <ProposalPreviewFreedGuide
                activeTab={effectiveFreedGuideTab}
                guideGeneralSummary={generalHiPreed}
                guideHiSummary={effectiveSubGuideSummary}
                isGuideTab={true}
                isWoongjinPlanMode={isLottePlanQuote}
                representativePeriod={isLottePlanQuote ? 36 : subSummary.effectiveHiPlusPeriod || subSummary.representativePeriod}
                scale={1}
                useMobileFluid={true}
              />
            </div>

            <div className="px-4 py-2.5 bg-white dark:bg-[#131C2E] border-t border-[#E5E7EB] dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setIsFreedGuideModalOpen(false)}
                className="w-full min-h-[42px] py-2 px-4 rounded-[4px] bg-[#111827] dark:bg-blue-600 hover:opacity-95 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                안내서 닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {showSub && !isQuoteLocked && (
        <SubscriptionSupportFloatingButton
          currentCounts={simState.hiPlusCounts}
          supportPeriodMonths={
            Number(subSummary.effectiveHiPlusPeriod) ||
            Number(subSummary.representativePeriod) ||
            60
          }
          maxSelectableCount={maxSubAccountsAvailable}
          onSelectCounts={handleApplyHiPlusPromo}
          isLocked={isQuoteLocked}
          isCustomerViewer={true}
          isModifiedFromOrigin={isModifiedFromOriginal}
          onResetOrigin={handleResetToOriginal}
          previewQuoteState={simState}
          previewCardFallback={originCleanPlan}
        />
      )}

      {/* 하단 고정 컨시어지 액션 독 (단일 강조색 #1D4ED8 + 검정 잉크 정돈) */}
      <div className="safe-bottom-dock no-print fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#131C2E]/95 backdrop-blur-md border-t border-[#CBD5E1] dark:border-slate-700 px-3.5 sm:px-5 pt-2 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div
          className={`${containerMaxW} mx-auto flex flex-col min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between gap-2 min-[480px]:gap-3`}
        >
          <div className="flex flex-wrap items-baseline justify-between min-[480px]:block gap-x-2 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B7280] dark:text-slate-400">
              <span>
                {payload.consultant.storeName} · {payload.consultant.name}
              </span>
              {isModifiedFromOriginal && (
                <span className="px-1.5 py-0.5 rounded-[3px] bg-[#111827] text-white text-[10px] font-bold">
                  비교 중
                </span>
              )}
            </div>
            <div className="text-sm sm:text-lg font-black text-[#E60012] dark:text-[#FF4D5A] font-mono tabular-nums break-keep ml-auto min-[480px]:ml-0 leading-snug flex flex-wrap items-center gap-1">
              {simState.quoteMode === 'subscription' ? (
                (subSummary.hasMultiPhaseFeel || subSummary.isMixedPeriod) && subSummary.phaseSegments.length >= 2 ? (
                  <>
                    <span className="whitespace-nowrap">
                      최종 혜택가{' '}
                      <SpringNumberFlow value={Math.max(0, subSummary.finalTotalFee)} suffix="원" />
                    </span>
                    <span className="text-[11px] text-[#4B5563] dark:text-slate-300 font-semibold break-keep">
                      (36·60개월 분리)
                    </span>
                  </>
                ) : subSurplus.isSurplusZone ? (
                  <>
                    <span className="whitespace-nowrap">
                      <span className="font-sans text-xs font-extrabold mr-1">체감가</span>
                      월{'\u00A0'}0원
                    </span>
                    {subSurplus.monthlySurplus > 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] bg-[#E60012] text-white text-xs sm:text-sm font-bold whitespace-nowrap">
                        {subSurplus.surplusStickyText}
                      </span>
                    )}
                    <span className="text-[11px] text-[#4B5563] dark:text-slate-300 font-semibold break-keep">
                      {subSummary.finalTotalFee < 0
                        ? `(+${Math.abs(subSummary.finalTotalFee).toLocaleString()}원 입금)`
                        : `(혜택가 ${Math.max(0, subSummary.finalTotalFee).toLocaleString()}원)`}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="whitespace-nowrap">
                      <span className="font-sans text-xs font-extrabold mr-1">체감가</span>
                      월{'\u00A0'}
                      <SpringNumberFlow value={subSummary.finalMonthlyFee} suffix="원" />
                    </span>
                    <span className="text-[11px] text-[#4B5563] dark:text-slate-300 font-semibold break-keep">
                      (혜택가 {Math.max(0, subSummary.finalTotalFee).toLocaleString()}원)
                    </span>
                  </>
                )
              ) : simState.quoteMode === 'hybrid' ? (
                (subSummary.hasMultiPhaseFeel || subSummary.isMixedPeriod) && subSummary.phaseSegments.length >= 2 ? (
                  <>
                    <span className="whitespace-nowrap">
                      통합 혜택가 <SpringNumberFlow value={hybridCombinedNetTotal} suffix="원" />
                    </span>
                    <span className="text-[11px] text-[#4B5563] dark:text-slate-300 font-semibold break-keep">
                      (일시불 {generalSummary.rawNet.toLocaleString()}원 + 구독 {Math.max(0, subSummary.finalTotalFee).toLocaleString()}원)
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[#111827] dark:text-white whitespace-nowrap">
                      일시불 <SpringNumberFlow value={generalSummary.rawNet} suffix="원" />
                    </span>
                    <span className="text-[#6B7280] dark:text-slate-400">+</span>
                    {subSurplus.isSurplusZone ? (
                      <>
                        <span className="text-[#E60012] dark:text-[#FF4D5A] whitespace-nowrap">
                          <span className="font-sans text-xs font-extrabold mr-1">체감가</span>
                          월{'\u00A0'}0원
                        </span>
                        {subSurplus.monthlySurplus > 0 && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] bg-[#E60012] text-white text-xs sm:text-sm font-bold whitespace-nowrap">
                            {subSurplus.surplusStickyText}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[#E60012] dark:text-[#FF4D5A] whitespace-nowrap">
                        <span className="font-sans text-xs font-extrabold mr-1">체감가</span>
                        월{'\u00A0'}
                        <SpringNumberFlow value={subSummary.finalMonthlyFee} suffix="원" />
                      </span>
                    )}
                    <span className="text-[11px] text-[#4B5563] dark:text-slate-300 font-semibold break-keep">
                      (통합 {hybridCombinedNetTotal.toLocaleString()}원)
                    </span>
                  </>
                )
              ) : (
                <SpringNumberFlow value={generalSummary.rawNet} suffix="원" />
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 w-full min-[480px]:w-auto shrink-0">
            {!payload.consultant.hideStoreMap && (
              <a
                href={mapSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] min-w-[42px] p-2 rounded-[4px] bg-white dark:bg-[#1E293B] hover:bg-[#F3F4F6] text-[#111827] dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 inline-flex items-center justify-center shrink-0"
                title="매장 위치 지도 보기"
              >
                <MapPin className="w-4 h-4 text-[#374151] dark:text-slate-300" />
              </a>
            )}

            <button
              type="button"
              onClick={() => void handleShareOrCopyLink()}
              className={`min-h-[42px] px-2.5 sm:px-3 py-2 rounded-[4px] border text-xs font-bold inline-flex items-center justify-center gap-1 schedule-tactile whitespace-nowrap cursor-pointer shrink-0 transition ${
                copiedShareLink
                  ? 'bg-[#111827] text-white border-[#111827]'
                  : 'bg-white dark:bg-[#1E293B] hover:bg-[#F3F4F6] text-[#111827] dark:text-slate-100 border-[#CBD5E1] dark:border-slate-700'
              }`}
              title="가족·배우자에게 견적 링크 공유 또는 복사"
            >
              {copiedShareLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-white shrink-0" />
                  <span>복사됨</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#374151] dark:text-slate-300 shrink-0" />
                  <span className="hidden min-[400px]:inline">공유</span>
                </>
              )}
            </button>

            {cleanPhone && (
              <a
                href={`sms:${cleanPhone}${
                  typeof navigator !== 'undefined' &&
                  /iPad|iPhone|iPod/i.test(navigator.userAgent)
                    ? '&'
                    : '?'
                }body=${smsBody}`}
                className="min-h-[42px] flex-1 min-[480px]:flex-initial px-2.5 sm:px-3 py-2 rounded-[4px] bg-white dark:bg-[#1E293B] hover:bg-[#F3F4F6] text-[#111827] dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 schedule-tactile whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#374151] dark:text-slate-300 shrink-0" />
                <span>문자 문의</span>
              </a>
            )}

            {cleanPhone ? (
              <a
                href={`tel:${cleanPhone}`}
                className="min-h-[42px] flex-[1.25] min-[480px]:flex-initial px-3 sm:px-4 py-2 rounded-[4px] bg-[#111827] dark:bg-blue-600 hover:bg-[#1F2937] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 schedule-tactile whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-white shrink-0" />
                <span>담당자 통화</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => void handleShareOrCopyLink()}
                className="min-h-[42px] flex-1 min-[480px]:flex-initial px-3.5 py-2 rounded-[4px] bg-[#111827] dark:bg-blue-600 hover:bg-[#1F2937] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Gift className="w-3.5 h-3.5 text-white shrink-0" />
                <span>{copiedShareLink ? '견적 링크 복사됨' : '이 혜택 조건 보관'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const CustomerViewerRoot: React.FC = () => {
  const [payload, setPayload] = useState<SharedQuotePayload | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'expired' | 'not_found' | 'empty'>('loading');

  useEffect(() => {
    let active = true;

    const load = async () => {
      const outcome = await decodeQuoteWithStatusFromCurrentUrl();
      if (!active) return;
      if (outcome.status === 'ready' && outcome.payload) {
        setPayload(outcome.payload);
        setStatus('ready');
        if (typeof document !== 'undefined' && outcome.payload.consultant?.storeName) {
          document.title = `${outcome.payload.consultant.storeName} 맞춤 비교 견적서`;
        }
      } else {
        setPayload(null);
        setStatus(outcome.status === 'ready' ? 'empty' : outcome.status);
      }
    };

    load();
    window.addEventListener('hashchange', load);
    window.addEventListener('popstate', load);
    return () => {
      active = false;
      window.removeEventListener('hashchange', load);
      window.removeEventListener('popstate', load);
    };
  }, []);

  if (status === 'loading') {
    return (
      <div className="min-h-[100dvh] bg-[#F2F4F6] dark:bg-[#0B1120] text-[#191F28] dark:text-slate-100 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-11 h-11 rounded-xl bg-[#E60012] text-white flex items-center justify-center mb-3">
          <Sparkles className="w-5 h-5 text-white animate-pulse" />
        </div>
        <div className="text-sm sm:text-base font-black">맞춤 견적서를 불러오는 중입니다...</div>
        <p className="text-xs text-[#8B95A1] dark:text-slate-400 font-medium mt-1">
          롯데하이마트 공식 맞춤 견적 뷰어
        </p>
      </div>
    );
  }

  if (!payload || status !== 'ready') {
    const isExpired = status === 'expired' || status === 'not_found';
    return (
      <div className="min-h-[100dvh] bg-[#F2F4F6] dark:bg-[#0B1120] text-[#191F28] dark:text-slate-100 flex flex-col items-center justify-center p-5 select-none">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131C2E] border border-[#D1D6DB] dark:border-slate-700/80 border-t-[4px] border-t-[#E60012] p-6 text-center shadow-[0_4px_20px_rgba(25,31,40,0.06)] space-y-4">
          <div className="w-11 h-11 mx-auto rounded-xl bg-[#191F28] dark:bg-slate-800 text-white flex items-center justify-center">
            {isExpired ? (
              <Lock className="w-5 h-5 text-[#F87171]" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-[#60A5FA]" />
            )}
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded bg-[#E60012] text-white text-[11.5px] font-black tracking-wider">
                LOTTE HIMART
              </span>
              <span className="text-xs font-extrabold text-[#4E5968] dark:text-slate-300">공식 맞춤 견적 뷰어</span>
            </div>
            <h1 className="text-base sm:text-lg font-black tracking-tight dark:text-white">
              {status === 'expired'
                ? '열람 기간(180일)이 만료된 견적서입니다'
                : status === 'not_found'
                ? '만료되었거나 유효하지 않은 견적 링크입니다'
                : '고객 전용 맞춤 견적 뷰어'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E5968] dark:text-slate-300 leading-relaxed font-medium break-keep">
              {isExpired ? (
                <>
                  견적서 열람 유효기간(180일)이 지나 저장된 견적 데이터가 안전하게 자동 삭제되었습니다. 최신 혜택 견적이 필요하시면 담당 컨설턴트에게 새 링크를 요청해 주세요.
                </>
              ) : (
                <>
                  문자(SMS) 또는 카카오톡으로 전달받으신 <strong>전용 견적 링크</strong>를 눌러 접속해 주세요.
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <CustomerShareQuoteView payload={payload} />;
};

export default CustomerViewerRoot;
