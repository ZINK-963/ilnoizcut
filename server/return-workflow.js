const returnTransitions = {
  requested: ['approved', 'rejected'],
  approved: ['received', 'closed'],
  received: ['closed'],
  rejected: [],
  closed: []
};

export function canTransitionReturn(currentStatus, nextStatus) {
  return Boolean(returnTransitions[currentStatus]?.includes(nextStatus));
}

export function returnsPolicyConfigured(policy) {
  return typeof policy === 'string' && policy.trim().length > 0;
}
