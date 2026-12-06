// Types mirror backend/schemas.py.

export interface ApiErrorDetail {
  field: string | null
  message: string
}

export interface HealthResponse {
  status: 'ok' | 'degraded'
  model_loaded: boolean
  metadata_loaded: boolean
  dataset_loaded: boolean
  dataset_hash_matches_metadata: boolean | null
  problems: string[]
}

export interface CVMetrics {
  MAE_mean: number
  MAE_std: number
  RMSE_mean: number
  RMSE_std: number
  R2_mean: number
  R2_std: number
  n_folds: number
  description: string
  note: string
}

export interface HoldoutMetrics {
  MAE: number
  MSE: number
  RMSE: number
  R2: number
}

export interface ModelMetadata {
  model_type: string
  estimator: string
  hyperparameters: Record<string, unknown>
  target_variable: string
  target_unit: string
  selected_features: string[]
  feature_input_ranges_in_training_data: Record<string, [number, number]>
  input_limits: { age: [number, number]; threshold_db_hl: [number, number] }
  primary_performance: CVMetrics
  secondary_holdout_test: HoldoutMetrics
  secondary_holdout_note: string
  runner_up_model: string | null
  selection_margin_rmse: number | null
  training_date_utc: string
  train_records: number | null
  model_comparison: ModelComparisonRow[]
  selection_rule: string | null
  selection_note: string | null
  holdout_baseline: HoldoutMetrics | null
  feature_set_comparison: FeatureSetRow[]
  feature_set_note: string | null
  feature_importance: FeatureImportance | null
  limitations: string[]
  example_input: Record<string, number>
  environment: Record<string, string>
}

export interface OverviewResponse {
  total_records: number
  raw_records: number | null
  excluded_records: number | null
  source: string
  participant_ids_available: boolean
  ear_measurements: {
    ears: string[]
    air_conduction_hz: number[]
    bone_conduction_hz: number[]
    other_measures: string[]
  }
  model_type: string | null
  runner_up_model: string | null
  model_features: string[] | null
  cv_metrics: CVMetrics | null
  limitations: string[]
}

export interface ParticipantSummary {
  source_excel_row: number
  age: number
  ac_pta_right: number
  bc_pta_right: number
  ac_pta_left: number
  bc_pta_left: number
  speech_discrimination_right_pct: number
  speech_discrimination_left_pct: number
}

export interface ParticipantPage {
  items: ParticipantSummary[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface ThresholdPoint {
  frequency_hz: number
  db_hl: number
}

export interface EarAudiogram {
  air_conduction: ThresholdPoint[]
  bone_conduction: ThresholdPoint[]
  ac_pta: number
  bc_pta: number
  speech_reception_threshold: number
  most_comfortable_level: number
  speech_discrimination_pct: number
}

export interface AudiogramResponse {
  source_excel_row: number
  age: number
  measured: true
  right: EarAudiogram
  left: EarAudiogram
  bone_conduction_not_measured_hz: number[]
  used_in_model_training: boolean | null
  model_input: Record<string, number>
}

export type PredictionRequest = Record<string, number>

export interface PredictionResponse {
  predicted_speech_discrimination_right_pct: number
  outside_training_range: boolean
  outside_training_range_columns: string[]
  warnings: string[]
  cv_metrics: CVMetrics
  model_type: string
  disclaimer: string
}

export interface ParticipantQuery {
  page?: number
  page_size?: number
  excel_row?: number
  min_age?: number
  max_age?: number
}

export interface ModelComparisonRow {
  model: string
  cv_mae: number
  cv_rmse: number
  cv_rmse_std: number
  cv_r2: number
  is_baseline: boolean
  is_selected: boolean
}

export interface FeatureSetRow {
  feature_set: string
  cv_mae: number
  cv_rmse: number
  cv_rmse_std: number
  cv_r2: number
}

export interface FeatureImportance {
  model: string
  method: string
  note: string
  items: { feature: string; permutation_mean: number; permutation_std: number }[]
}
