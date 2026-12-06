/** The required educational warning. RMSE comes from model metadata when available. */
export function disclaimerText(rmse: number | null | undefined): string {
  const value = rmse !== null && rmse !== undefined && Number.isFinite(rmse) ? rmse.toFixed(2) : '9.34'
  return (
    'Educational prototype only. Predictions are estimates from a limited research dataset and must not be used ' +
    'for diagnosis, screening, treatment, or hearing-aid settings. The model’s cross-validation RMSE is ' +
    `approximately ${value} percentage points, and errors can be substantially larger for some records.`
  )
}
