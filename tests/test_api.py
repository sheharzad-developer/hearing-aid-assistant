"""Backend API tests (FastAPI TestClient against the real model and dataset).

Run with: python -m pytest
"""

from __future__ import annotations

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.main import create_app
from src.config import METADATA_PATH, MODEL_PATH, REPORTS_DIR, VALIDATED_DATA_PATH
from src.models.predict import EXAMPLE_RECORD, load_metadata, load_model, predict_with_flags

needs_artifacts = pytest.mark.skipif(
    not (MODEL_PATH.exists() and METADATA_PATH.exists() and VALIDATED_DATA_PATH.exists()),
    reason="run the ML pipeline first",
)
pytestmark = needs_artifacts


@pytest.fixture(scope="module")
def client():
    # Rate limiting is covered in test_security.py; this shared client makes many predictions.
    with TestClient(create_app(rate_limit=(0, 0))) as c:
        yield c


@pytest.fixture
def payload():
    return {k: float(v) for k, v in EXAMPLE_RECORD.items()}


def assert_error_shape(resp, status, code=None):
    assert resp.status_code == status, resp.text
    body = resp.json()
    assert set(body) == {"error"}
    assert {"code", "message", "details"} <= set(body["error"])
    if code:
        assert body["error"]["code"] == code
    return body["error"]


# ---------------------------------------------------------------- health/overview
def test_health_ok(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["model_loaded"] and body["metadata_loaded"] and body["dataset_loaded"]
    assert body["dataset_hash_matches_metadata"] is True
    assert body["problems"] == []


def test_overview_uses_real_counts_and_metadata(client):
    body = client.get("/api/overview").json()
    assert body["total_records"] == len(pd.read_csv(VALIDATED_DATA_PATH)) == 323
    assert body["raw_records"] == 324 and body["excluded_records"] == 1
    meta = load_metadata()
    assert body["model_type"] == meta["model_type"]
    assert body["model_features"] == meta["selected_features"]
    assert body["cv_metrics"]["RMSE_mean"] == pytest.approx(meta["primary_performance"]["RMSE_mean"])
    assert body["ear_measurements"]["bone_conduction_hz"] == [500, 1000, 2000, 4000]
    assert body["participant_ids_available"] is False
    assert body["limitations"]


def test_model_metadata_exposes_features_and_limits(client):
    body = client.get("/api/model/metadata").json()
    meta = load_metadata()
    assert body["selected_features"] == meta["selected_features"]
    assert body["input_limits"] == {"age": [0, 120], "threshold_db_hl": [-10, 120]}
    assert body["train_records"] == meta["data"]["train_records"]
    assert "train_indices" not in str(body)  # no row-level training data exposed


def test_model_metadata_comparison_and_importance_come_from_artifacts(client):
    body = client.get("/api/model/metadata").json()
    meta = load_metadata()
    rows = {r["model"]: r for r in body["model_comparison"]}
    assert set(rows) == set(meta["cv_all_models"])
    for name, m in meta["cv_all_models"].items():
        assert rows[name]["cv_rmse"] == pytest.approx(m["CV_RMSE_mean"])
    assert [r["model"] for r in body["model_comparison"] if r["is_selected"]] == [meta["model_type"]]
    assert rows["Baseline (mean)"]["is_baseline"] is True
    assert body["model_comparison"] == sorted(body["model_comparison"], key=lambda r: r["cv_rmse"])
    assert len(body["feature_set_comparison"]) == len(meta["diagnostics"]["feature_set_comparison_cv"])
    assert "optimistic" in body["feature_set_note"]

    importance = body["feature_importance"]
    table = pd.read_csv(REPORTS_DIR / "feature_importance.csv", index_col=0)
    assert importance["model"] == "Random Forest"  # labelled honestly: not the selected model
    assert {i["feature"] for i in importance["items"]} == set(table.index)
    top = importance["items"][0]
    assert top["permutation_mean"] == pytest.approx(table["RF_permutation_mean"].max())


def test_missing_importance_report_is_optional(tmp_path):
    with TestClient(create_app(importance_path=tmp_path / "none.csv")) as c:
        assert c.get("/api/health").json()["status"] == "ok"
        assert c.get("/api/model/metadata").json()["feature_importance"] is None


# ---------------------------------------------------------------- participants
def test_participant_list_pagination(client):
    body = client.get("/api/participants", params={"page": 2, "page_size": 10}).json()
    assert body["total"] == 323 and body["page"] == 2 and len(body["items"]) == 10
    assert body["total_pages"] == 33
    first = body["items"][0]
    assert set(first) == {
        "source_excel_row", "age", "ac_pta_right", "bc_pta_right", "ac_pta_left", "bc_pta_left",
        "speech_discrimination_right_pct", "speech_discrimination_left_pct",
    }


def test_participant_search_and_age_filter(client):
    one = client.get("/api/participants", params={"excel_row": 2}).json()
    assert one["total"] == 1 and one["items"][0]["age"] == 1
    assert client.get("/api/participants", params={"excel_row": 229}).json()["total"] == 0  # removed duplicate
    adults = client.get("/api/participants", params={"min_age": 60, "max_age": 70, "page_size": 500}).json()
    assert adults["total"] > 0 and all(60 <= r["age"] <= 70 for r in adults["items"])


def test_participant_list_invalid_filters(client):
    assert_error_shape(client.get("/api/participants", params={"min_age": 80, "max_age": 20}), 422, "validation_error")
    assert_error_shape(client.get("/api/participants", params={"page_size": 10000}), 422, "validation_error")


def test_audiogram_returns_actual_measurements(client):
    resp = client.get("/api/participants/2/audiogram")
    assert resp.status_code == 200
    body = resp.json()
    row = pd.read_csv(VALIDATED_DATA_PATH).query("Source_Excel_Row == 2").iloc[0]
    assert body["measured"] is True and body["age"] == row["Age"]
    right_ac = {p["frequency_hz"]: p["db_hl"] for p in body["right"]["air_conduction"]}
    assert right_ac == {f: row[f"AC_{f}_Right"] for f in (250, 500, 1000, 2000, 4000, 8000)}
    left_bc = {p["frequency_hz"]: p["db_hl"] for p in body["left"]["bone_conduction"]}
    assert left_bc == {f: row[f"BC_{f}_Left"] for f in (500, 1000, 2000, 4000)}
    # BC is never invented at 250 / 8000 Hz
    assert body["bone_conduction_not_measured_hz"] == [250, 8000]
    assert body["right"]["speech_discrimination_pct"] == pytest.approx(row["Speech_Discrimination_Right"] * 100)
    assert isinstance(body["used_in_model_training"], bool)
    assert list(body["model_input"]) == load_metadata()["selected_features"]


@pytest.mark.parametrize("row", [229, 1, 9999])
def test_audiogram_unknown_row_404(client, row):
    assert_error_shape(client.get(f"/api/participants/{row}/audiogram"), 404, "participant_not_found")


def test_audiogram_non_integer_row_422(client):
    assert_error_shape(client.get("/api/participants/abc/audiogram"), 422, "validation_error")


# ---------------------------------------------------------------- prediction
def test_valid_prediction_matches_predict_with_flags(client, payload):
    resp = client.post("/api/predict", json=payload)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    expected = predict_with_flags(pd.DataFrame([EXAMPLE_RECORD]), model=load_model(), metadata=load_metadata())
    assert body["predicted_speech_discrimination_right_pct"] == pytest.approx(
        expected["Predicted_Speech_Discrimination_Right_Pct"].iloc[0]
    )
    assert 0 <= body["predicted_speech_discrimination_right_pct"] <= 100
    assert body["outside_training_range"] is False and body["warnings"] == []
    assert body["cv_metrics"]["RMSE_mean"] > 0
    assert "Educational prototype only" in body["disclaimer"]


@pytest.mark.parametrize(
    "change, status",
    [
        ({"Age": 121}, 422),            # impossible age (rejected by predict_with_flags)
        ({"Age": -1}, 422),
        ({"AC_1000_Right": -15}, 422),  # impossible threshold
        ({"BC_4000_Right": 130}, 422),
        ({"Age": "45"}, 422),           # string
        ({"Age": True}, 422),           # boolean
        ({"Age": None}, 422),           # missing value
        ({"Unexpected": 1}, 422),       # unknown field
    ],
)
def test_invalid_prediction_inputs_rejected(client, payload, change, status):
    payload.update(change)
    err = assert_error_shape(client.post("/api/predict", json=payload), status)
    assert err["code"] in {"invalid_input", "validation_error"}


def test_range_errors_come_from_predict_with_flags(client, payload):
    payload["Age"] = 150
    err = assert_error_shape(client.post("/api/predict", json=payload), 422, "invalid_input")
    assert any("Age must be between 0 and 120" in d["message"] for d in err["details"])


def test_missing_feature_rejected(client, payload):
    del payload["BC_2000_Right"]
    err = assert_error_shape(client.post("/api/predict", json=payload), 422, "validation_error")
    assert any(d["field"] == "BC_2000_Right" for d in err["details"])


def test_non_finite_values_rejected(client, payload):
    body = str(payload).replace("'", '"').replace("45.0", "NaN", 1)
    resp = client.post("/api/predict", content=body, headers={"Content-Type": "application/json"})
    assert_error_shape(resp, 422)


def test_out_of_training_range_warning_returned(client, payload):
    payload["AC_8000_Right"] = 110  # valid (<=120) but above the training max of 95
    body = client.post("/api/predict", json=payload).json()
    assert body["outside_training_range"] is True
    assert body["outside_training_range_columns"] == ["AC_8000_Right"]
    assert body["warnings"] and "training range" in body["warnings"][0]


def test_api_passes_inputs_unaltered_to_predict_with_flags(client, payload, monkeypatch):
    """The API must hand predict_with_flags exactly the submitted values, in model order,
    together with the preloaded model and metadata (no reloading, no re-implementation)."""
    import backend.services.prediction_service as svc

    calls = []
    real = svc.predict_with_flags

    def spy(df, model=None, metadata=None, **kw):
        calls.append((df.copy(), model, metadata))
        return real(df, model=model, metadata=metadata, **kw)

    monkeypatch.setattr(svc, "predict_with_flags", spy)
    payload["AC_500_Right"] = 22.5  # unusual but valid - must not be rounded
    assert client.post("/api/predict", json=payload).status_code == 200

    (df, model, metadata), = calls
    assert list(df.columns) == load_metadata()["selected_features"]
    assert df.iloc[0].to_dict() == payload
    assert model is not None and metadata is not None
    assert model is client.app.state.resources.model


# ---------------------------------------------------------------- missing artifacts
def test_missing_metadata_and_model_return_503(tmp_path, payload):
    app = create_app(model_path=tmp_path / "none.pkl", metadata_path=tmp_path / "none.json")
    with TestClient(app) as c:
        health = c.get("/api/health").json()
        assert health["status"] == "degraded"
        assert not health["model_loaded"] and not health["metadata_loaded"]
        assert any("metadata" in p.lower() for p in health["problems"])
        assert_error_shape(c.post("/api/predict", json=payload), 503, "metadata_unavailable")
        assert_error_shape(c.get("/api/model/metadata"), 503, "metadata_unavailable")
        # Dataset endpoints still work without the model
        assert c.get("/api/participants").status_code == 200


def test_missing_model_only_returns_503(tmp_path, payload):
    with TestClient(create_app(model_path=tmp_path / "none.pkl")) as c:
        assert_error_shape(c.post("/api/predict", json=payload), 503, "model_unavailable")


def test_missing_dataset_returns_503(tmp_path):
    with TestClient(create_app(data_path=tmp_path / "none.csv")) as c:
        assert_error_shape(c.get("/api/participants"), 503, "dataset_unavailable")
        assert c.get("/api/health").json()["dataset_loaded"] is False


def test_cors_allows_vite_dev_origin(client):
    resp = client.options(
        "/api/predict",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_unknown_route_uses_error_shape(client):
    assert_error_shape(client.get("/api/does-not-exist"), 404, "not_found")


def test_malformed_json_reports_no_bogus_field(client):
    resp = client.post("/api/predict", content=b"{bad", headers={"Content-Type": "application/json"})
    assert resp.status_code == 422
    body = resp.json()["error"]
    assert body["code"] == "validation_error"
    assert body["details"][0]["field"] is None
    assert "JSON" in body["details"][0]["message"]


def test_unexpected_errors_do_not_leak_internals(client, monkeypatch):
    import backend.routers.info as info

    def boom(*_args, **_kwargs):
        raise RuntimeError("secret internal detail /Users/someone/path")

    monkeypatch.setattr(info, "_model_comparison", boom)
    with TestClient(client.app, raise_server_exceptions=False) as c:
        resp = c.get("/api/model/metadata")
    assert resp.status_code == 500
    assert resp.json() == {"error": {"code": "internal_error", "message": "Unexpected server error.", "details": []}}
    assert "secret" not in resp.text
