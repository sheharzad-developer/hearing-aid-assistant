import type {
  AudiogramResponse,
  HealthResponse,
  ModelMetadata,
  OverviewResponse,
  ParticipantPage,
  ParticipantSummary,
  PredictionResponse,
} from '../api/types'

export const FEATURES = [
  'Age',
  'AC_250_Right',
  'AC_500_Right',
  'AC_1000_Right',
  'AC_2000_Right',
  'AC_4000_Right',
  'AC_8000_Right',
  'BC_500_Right',
  'BC_1000_Right',
  'BC_2000_Right',
  'BC_4000_Right',
]

export const LIMITS = { age: [0, 120] as [number, number], threshold_db_hl: [-10, 120] as [number, number] }

export const EXAMPLE = {
  Age: 45,
  AC_250_Right: 20,
  AC_500_Right: 20,
  AC_1000_Right: 25,
  AC_2000_Right: 30,
  AC_4000_Right: 40,
  AC_8000_Right: 45,
  BC_500_Right: 15,
  BC_1000_Right: 20,
  BC_2000_Right: 25,
  BC_4000_Right: 35,
}

export const CV = {
  MAE_mean: 5.46,
  MAE_std: 0.85,
  RMSE_mean: 9.34,
  RMSE_std: 2.16,
  R2_mean: 0.45,
  R2_std: 0.2,
  n_folds: 15,
  description: 'Repeated stratified 5-fold CV',
  note: 'Folds overlap',
}

export const METADATA: ModelMetadata = {
  model_type: 'Gradient Boosting',
  estimator: 'GradientBoostingRegressor',
  hyperparameters: {},
  target_variable: 'Speech_Discrimination_Right',
  target_unit: 'percent',
  selected_features: FEATURES,
  feature_input_ranges_in_training_data: Object.fromEntries(FEATURES.map((f) => [f, [0, 90]])) as Record<
    string,
    [number, number]
  >,
  input_limits: LIMITS,
  primary_performance: CV,
  secondary_holdout_test: { MAE: 6.47, MSE: 108.2, RMSE: 10.4, R2: 0.65 },
  secondary_holdout_note: 'single split',
  runner_up_model: 'Random Forest',
  selection_margin_rmse: 0.12,
  training_date_utc: '2026-12-06T00:00:00+00:00',
  train_records: 258,
  model_comparison: [
    {
      model: 'Gradient Boosting',
      cv_mae: 5.4558,
      cv_rmse: 9.3434,
      cv_rmse_std: 2.1631,
      cv_r2: 0.4512,
      is_baseline: false,
      is_selected: true,
    },
    {
      model: 'Random Forest',
      cv_mae: 5.4446,
      cv_rmse: 9.4586,
      cv_rmse_std: 1.853,
      cv_r2: 0.4585,
      is_baseline: false,
      is_selected: false,
    },
    {
      model: 'Baseline (mean)',
      cv_mae: 8.4462,
      cv_rmse: 13.0828,
      cv_rmse_std: 2.8155,
      cv_r2: -0.0178,
      is_baseline: true,
      is_selected: false,
    },
  ],
  selection_rule: 'Lowest mean CV RMSE among non-baseline models. Test set not used.',
  selection_note: 'Margins smaller than the fold std mean the ranking is not firm.',
  holdout_baseline: { MAE: 11.3183, MSE: 319.288, RMSE: 17.8686, R2: -0.0268 },
  feature_set_comparison: [
    {
      feature_set: 'All right-ear thresholds + Age (11)',
      cv_mae: 5.2569,
      cv_rmse: 9.0782,
      cv_rmse_std: 1.9662,
      cv_r2: 0.4657,
    },
    { feature_set: 'Without Age (10)', cv_mae: 5.8254, cv_rmse: 10.7545, cv_rmse_std: 2.3553, cv_r2: 0.2632 },
  ],
  feature_set_note: 'Diagnostics reuse the selected hyperparameters, so they are slightly optimistic.',
  feature_importance: {
    model: 'Random Forest',
    method: 'Permutation importance on the holdout test set',
    note: 'Computed for the Random Forest (the runner-up model), not the selected model.',
    items: [
      { feature: 'BC_2000_Right', permutation_mean: 0.2067, permutation_std: 0.0364 },
      { feature: 'BC_4000_Right', permutation_mean: 0.2027, permutation_std: 0.0357 },
      { feature: 'Age', permutation_mean: 0.077, permutation_std: 0.0225 },
    ],
  },
  limitations: ['Educational prototype only'],
  example_input: EXAMPLE,
  environment: {},
}

export const PREDICTION: PredictionResponse = {
  predicted_speech_discrimination_right_pct: 97.6,
  outside_training_range: false,
  outside_training_range_columns: [],
  warnings: [],
  cv_metrics: CV,
  model_type: 'Gradient Boosting',
  disclaimer: 'Educational prototype only.',
}

// Deliberately different from the real artifacts (323 records, CV MAE 5.46), so a test that finds these
// numbers on screen proves they came from the (mocked) API rather than from hardcoded text.
export const OVERVIEW: OverviewResponse = {
  total_records: 411,
  raw_records: 413,
  excluded_records: 2,
  source: 'Test source',
  participant_ids_available: false,
  ear_measurements: {
    ears: ['Right', 'Left'],
    air_conduction_hz: [250, 500, 1000, 2000, 4000, 8000],
    bone_conduction_hz: [500, 1000, 2000, 4000],
    other_measures: [],
  },
  model_type: 'Test Regressor',
  runner_up_model: 'Other Regressor',
  model_features: ['Age'],
  cv_metrics: { ...CV, MAE_mean: 6.12, MAE_std: 0.77, RMSE_mean: 10.81, RMSE_std: 1.93, n_folds: 15 },
  limitations: ['Limitation one', 'Limitation two'],
}

export const HEALTH_OK: HealthResponse = {
  status: 'ok',
  model_loaded: true,
  metadata_loaded: true,
  dataset_loaded: true,
  dataset_hash_matches_metadata: true,
  problems: [],
}

export function participant(row: number, age: number): ParticipantSummary {
  return {
    source_excel_row: row,
    age,
    ac_pta_right: 20,
    bc_pta_right: 10,
    ac_pta_left: 22,
    bc_pta_left: 12,
    speech_discrimination_right_pct: 96,
    speech_discrimination_left_pct: 92,
  }
}

export function participantPage(
  items: ParticipantSummary[],
  page = 1,
  pageSize = 25,
  total = items.length,
): ParticipantPage {
  return { items, total, page, page_size: pageSize, total_pages: Math.max(1, Math.ceil(total / pageSize)) }
}

const ac = (values: Record<number, number>) =>
  Object.entries(values).map(([hz, db]) => ({ frequency_hz: Number(hz), db_hl: db }))

/** Measured audiogram. Right AC at 4000 Hz is deliberately absent to check that gaps stay gaps. */
export function audiogram(row: number, age = 40): AudiogramResponse {
  return {
    source_excel_row: row,
    age,
    measured: true,
    right: {
      air_conduction: ac({ 250: 15, 500: 20, 1000: 25, 2000: 30, 8000: 55 }),
      bone_conduction: ac({ 500: 10, 1000: 15, 2000: 20, 4000: 35 }),
      ac_pta: 25,
      bc_pta: 15,
      speech_reception_threshold: 25,
      most_comfortable_level: 60,
      speech_discrimination_pct: 92,
    },
    left: {
      air_conduction: ac({ 250: 10, 500: 15, 1000: 20, 2000: 25, 4000: 45, 8000: 50 }),
      bone_conduction: ac({ 500: 5, 1000: 10, 2000: 15, 4000: 30 }),
      ac_pta: 20,
      bc_pta: 10,
      speech_reception_threshold: 20,
      most_comfortable_level: 55,
      speech_discrimination_pct: 96,
    },
    bone_conduction_not_measured_hz: [250, 8000],
    used_in_model_training: true,
    model_input: {},
  }
}
