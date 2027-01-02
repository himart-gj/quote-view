import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { CustomerShareQuoteView } from '../src/components/CustomerViewerRoot.tsx';
import {
  PreedPromoQuickPreviewModal,
  PreedPromotionPopupModal,
  simulatePreedPromoPreview,
} from '../src/components/PreedPromotionPopupModal.tsx';
import { createInitialState } from '../src/types/proposal.ts';

test('quote-view 고객 견적 뷰어: 구독·혼합 진입 시 우측 하단 "구독 지원금" 플로팅 버튼 및 "구독 지원금 혜택" 팝업·제휴카드 체크·보기 화면 동작 검증', () => {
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
    hiPlusCounts: { hi72: 1, hi90: 0, hi108: 0 },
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
    },
    state: subState,
  };

  const viewerHtml = renderToStaticMarkup(
    React.createElement(CustomerShareQuoteView, { payload })
  );
  assert.ok(viewerHtml.includes('data-testid="floating-subscription-support-btn"'));
  assert.ok(viewerHtml.includes('구독 지원금'));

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
  assert.ok(popupHtml.includes('구독 지원금 혜택'));
  assert.ok(popupHtml.includes('제휴카드 혜택 추가'));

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
  assert.ok(quickHtml.includes('총 적립된 목돈 금액'));
  assert.ok(quickHtml.includes('900만원'));
  assert.ok(quickHtml.includes('적립금 납부 기간'));
});
