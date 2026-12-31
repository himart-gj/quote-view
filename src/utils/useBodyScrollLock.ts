import { useEffect, useLayoutEffect } from 'react';

// ============================================================================
// 전역 참조 카운팅 배경 스크롤 잠금 훅 (useBodyScrollLock)
// - 전체메뉴(ViewportSafePopover) 및 앱 내 모든 모달/팝업이 열릴 때 배경 홈·서브 화면 스크롤을 고정
// - 다중 중첩 모달(예: 설정 모달 위 권한 모달)이 열리고 닫힐 때도 마지막 모달이 닫힐 때만 정확히 복원
// - iOS Safari / Android Chrome / Samsung Internet / 폴드 8 울트라에서 팝업 끝까지 스크롤 시 배경 체이닝(rubber-band scroll chaining) 원천 차단
// ============================================================================

let activeLockCount = 0;
let savedHtmlOverflow = '';
let savedBodyOverflow = '';
let savedBodyOverscroll = '';
let savedHtmlOverscroll = '';
let savedPaddingRight = '';

function acquireBodyScrollLock(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (activeLockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    savedHtmlOverflow = html.style.overflow;
    savedBodyOverflow = body.style.overflow;
    savedBodyOverscroll = body.style.overscrollBehavior;
    savedHtmlOverscroll = html.style.overscrollBehavior;
    savedPaddingRight = body.style.paddingRight;

    const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';
    html.setAttribute('data-modal-scroll-locked', 'true');
  }
  activeLockCount += 1;
}

function releaseBodyScrollLock(): void {
  if (typeof document === 'undefined') return;
  if (activeLockCount <= 0) {
    activeLockCount = 0;
    return;
  }
  activeLockCount -= 1;
  if (activeLockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = savedHtmlOverflow;
    body.style.overflow = savedBodyOverflow;
    html.style.overscrollBehavior = savedHtmlOverscroll;
    body.style.overscrollBehavior = savedBodyOverscroll;
    body.style.paddingRight = savedPaddingRight;
    html.removeAttribute('data-modal-scroll-locked');
  }
}

export function getActiveBodyScrollLockCount(): number {
  return activeLockCount;
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function useBodyScrollLock(locked: boolean): void {
  useIsomorphicLayoutEffect(() => {
    if (!locked) return;
    acquireBodyScrollLock();
    return () => {
      releaseBodyScrollLock();
    };
  }, [locked]);
}
