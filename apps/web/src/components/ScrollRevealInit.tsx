'use client';

import { useEffect } from 'react';

export function ScrollRevealInit() {
  useEffect(() => {
    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal-group]'));
    if (targets.length === 0 && groups.length === 0) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
      for (const el of targets) {
        el.setAttribute('data-revealed', 'true');
      }
      return;
    }

    const revealThresholdY = window.innerHeight * 0.94;
    const pending: HTMLElement[] = [];
    const groupChildrenMap = new Map<HTMLElement, HTMLElement[]>();
    const groupedTargets = new Set<HTMLElement>();

    for (const group of groups) {
      const children = Array.from(group.querySelectorAll<HTMLElement>('[data-reveal]'));
      if (children.length === 0) continue;

      for (const child of children) {
        groupedTargets.add(child);
        const delay = child.getAttribute('data-reveal-delay');
        if (delay) {
          child.style.setProperty('--reveal-delay', `${delay}ms`);
        }
      }

      const rect = group.getBoundingClientRect();
      if (rect.top <= revealThresholdY && rect.bottom >= 0) {
        for (const child of children) {
          child.setAttribute('data-revealed', 'true');
        }
      } else {
        for (const child of children) {
          child.setAttribute('data-revealed', 'false');
        }
        groupChildrenMap.set(group, children);
        pending.push(group);
      }
    }

    for (const el of targets) {
      if (groupedTargets.has(el)) continue;

      const delay = el.getAttribute('data-reveal-delay');
      if (delay) {
        el.style.setProperty('--reveal-delay', `${delay}ms`);
      }

      const rect = el.getBoundingClientRect();
      if (rect.top <= revealThresholdY && rect.bottom >= 0) {
        el.setAttribute('data-revealed', 'true');
      } else {
        el.setAttribute('data-revealed', 'false');
        pending.push(el);
      }
    }

    if (pending.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement;
            const groupChildren = groupChildrenMap.get(target);
            if (groupChildren) {
              for (const child of groupChildren) {
                child.setAttribute('data-revealed', 'true');
              }
            } else {
              target.setAttribute('data-revealed', 'true');
            }
            observer.unobserve(target);
          }
        }
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -36px 0px',
      }
    );

    for (const el of pending) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  return null;
}
