'use client';

const MAX_STACK = 40;
const routeStack: string[] = [];

export function recordRouteVisit(url: string) {
  if (!url) return;
  const last = routeStack[routeStack.length - 1];
  if (last === url) return;
  // If we navigated back to the previous entry in our stack, pop instead of pushing a duplicate
  if (routeStack.length >= 2 && routeStack[routeStack.length - 2] === url) {
    routeStack.pop();
    return;
  }
  routeStack.push(url);
  if (routeStack.length > MAX_STACK) {
    routeStack.shift();
  }
}

export function getPreviousInAppRoute(currentUrl: string): string | null {
  for (let i = routeStack.length - 1; i >= 0; i--) {
    if (routeStack[i] && routeStack[i] !== currentUrl) {
      return routeStack[i];
    }
  }
  return null;
}

export function hasInAppHistory(currentUrl: string): boolean {
  return Boolean(getPreviousInAppRoute(currentUrl));
}
