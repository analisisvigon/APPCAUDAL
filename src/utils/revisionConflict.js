/** Conflict codes returned by the session/microcycle RPCs. */
export const REVISION_CONFLICT_CODES = Object.freeze(['PT409', '40001']);

export const isRevisionConflictError = (error) => {
  const code = String(error?.code ?? error?.cause?.code ?? '').toUpperCase();
  return REVISION_CONFLICT_CODES.includes(code);
};

