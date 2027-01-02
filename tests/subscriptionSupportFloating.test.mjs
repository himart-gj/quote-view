import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { CustomerShareQuoteView } from '../src/components/CustomerViewerRoot.tsx';
import {
  getPreedPromoRowRecommendation,
  HI_PLUS_VOUCHER_RECOMMENDED_COUNTS,
  PreedPromoQuickPreviewModal,
  PreedPromotionPopupModal,
  simulatePreedPromoPreview,
  WoongjinPreedTrustModal,
} from '../src/components/PreedPromotionPopupModal.tsx';
import { createInitialState } from '../src/types/proposal.ts';

test('quote-view 고객 견적 뷰어: 구독·혼합 우측 하단 "구독 지원금" 플로팅 버튼 · 인라인 프로모션 버튼 제거 · A 바우처 팝업 8대 요구사항 검증', () => {
  const subState = {
    ...createInitialState('subscription'),
    items: [
      {
        id: 's1',
        category: '세탁건조기',
        modelName: 'WD25DB8995BZ',
        monthlyFee: 75_000,
        period: 60,
        careService: '방문케어 (전문가 점검·교체)',
        warrantyYears: 5,
      },
    ],
    selectedCardId: 'lotte',
    selectedCardTierId: 'lotte-30',
    hiPlusCounts: { hi72: 5, hi90: 0, hi108: 0 },
    hideSubPreed: false,
  };

  const payload = {
    v: 1,
    createdAt: '2027-01-02',
    customerName: '고객님',
    consultant: {
      storeName: '롯데하이마트 경기광주점',
      name: '담당 상담사',
      roleTitle: '상담사',
      phone: '',
      greeting: '',
    },
    state: subState,
  };

  const viewerHtml = renderToStaticMarkup(
    React.createElement(CustomerShareQuoteView, { payload })
  );
  assert.ok(
    viewerHtml.includes('data-testid="floating-subscription-support-btn"')
  );
  assert.ok(viewerHtml.includes('구독 지원금'));
  assert.ok(!viewerHtml.includes('data-testid="open-preed-promo-hiplus"'));

  const popupHtml = renderToStaticMarkup(
    React.createElement(PreedPromotionPopupModal, {
      isOpen: true,
      onClose: () => {},
      variant: 'hiplus',
      currentCounts: subState.hiPlusCounts,
      supportPeriodMonths: 60,
      onSelectCounts: () => {},
      isCustomerViewer: true,
      previewQuoteState: subState,
    })
  );
  assert.ok(popupHtml.includes('웅진프리드라이프 상조 결합 · Hi구독플러스'));
  assert.ok(popupHtml.includes('매달 지원금 받고, 낸 돈은 만기에 전액 환급'));
  assert.ok(
    popupHtml.includes(
      '라이프케어 미이용 · 120회 만기 해약 신청 기준 · 60개월 혜택 기준'
    )
  );
  assert.ok(popupHtml.includes('웅진프리드라이프, 믿을 수 있는 이유'));
  assert.ok(popupHtml.includes('role="switch"'));
  assert.ok(popupHtml.includes('제휴카드 혜택 추가'));
  assert.ok(popupHtml.includes('+월 18,000원 · 전월 실적 충족 시 현금 입금'));
  assert.ok(popupHtml.includes('상조 결합 상품'));
  assert.ok(!popupHtml.includes('>보기<'));
  assert.ok(!popupHtml.includes('적립'));
  assert.ok(!popupHtml.includes('적금'));

  assert.deepEqual(HI_PLUS_VOUCHER_RECOMMENDED_COUNTS, {
    hi72: [5, 10, 12],
    hi90: [4, 10, 12],
    hi108: [10, 12],
  });
  assert.equal(
    getPreedPromoRowRecommendation({
      variant: 'hiplus',
      tierKey: 'hi90',
      count: 4,
    })?.badgeLabel,
    '추천'
  );
  assert.equal(
    getPreedPromoRowRecommendation({
      variant: 'hiplus',
      tierKey: 'hi108',
      count: 12,
    })?.badgeLabel,
    '추천 · 최대'
  );

  const sumChecked = simulatePreedPromoPreview({
    quoteState: subState,
    tierKey: 'hi90',
    count: 2,
    includeCardBenefit: true,
  });
  const quickHtml = renderToStaticMarkup(
    React.createElement(PreedPromoQuickPreviewModal, {
      summary: sumChecked,
      onClose: () => {},
      onApply: () => {},
    })
  );
  assert.ok(quickHtml.includes('월 48,000원'));
  assert.ok(quickHtml.includes('60개월 총 지원금'));
  assert.ok(quickHtml.includes('총 납부되어 돌려받을 금액'));
  assert.ok(quickHtml.includes('900만원'));
  assert.ok(quickHtml.includes('납부 기간 및 상세내역'));
  assert.ok(quickHtml.includes('1~90회 납입'));
  assert.ok(quickHtml.includes('91~120회 거치'));
  assert.ok(quickHtml.includes('이 혜택으로 선택'));
  assert.ok(!quickHtml.includes('적립'));
  assert.ok(!quickHtml.includes('적금'));

  const trustHtml = renderToStaticMarkup(
    React.createElement(WoongjinPreedTrustModal, {
      isOpen: true,
      onClose: () => {},
    })
  );
  assert.ok(trustHtml.includes('업계 1위'));
  assert.ok(trustHtml.includes('상조 선수금 2조 9,734억원'));
  assert.ok(trustHtml.includes('자산 3.2조'));
  assert.ok(trustHtml.includes('자산총계 3조 2,823억원'));
  assert.ok(trustHtml.includes('은행 8곳'));
  assert.ok(trustHtml.includes('제1금융권 지급보증·예치'));
  assert.ok(trustHtml.includes('선수금 보전 51% 약 1.5조원'));
  assert.ok(!trustHtml.includes('누적회원 240만'));
  assert.ok(!trustHtml.includes('240만 명'));
  assert.ok(!trustHtml.includes('2.7조'));
  assert.ok(!trustHtml.includes('제1금융권 8개 은행 선수금 예치'));
  assert.ok(trustHtml.includes('소비자만족지수 상조 부문 13년 연속 1위'));
  assert.ok(trustHtml.includes('폐업해도 이어지는 안전망, 내상조 그대로'));
  assert.ok(trustHtml.includes('https://mysangjo.or.kr'));
});
