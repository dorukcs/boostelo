"""Trains BoostElo's blunder-risk model: XGBoost on one row per move from the Lichess open database.

    npm run blunder-data                                   # writes data/blunders/part-*.csv
    research/.venv/bin/python research/blunders/train.py

Players are split into train / validation / test, so the test scores come from players the model
never saw. Writes:
  public/blunders/model.json      the trees, compact, for src/analytics/blunderModel.ts
  public/blunders/reference.json  typical players per game type and 100-point band: blunder rate,
                                  predicted rate and mean SHAP per feature
  src/analytics/blunderModel.fixture.json  rows with XGBoost's own margins and SHAP values, so
                                  the browser's evaluator is tested against the real thing
  research/blunders/results.json, figures/*.png   the evaluation for README.md
"""

from __future__ import annotations

import glob
import json
import math
import os
import time

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
HERE = os.path.dirname(os.path.abspath(__file__))
FIG = os.path.join(HERE, "figures")
SEED = 7

FEATURES = [
    "rating", "ratingGap", "blitz", "initial", "increment", "ply", "phase", "winBefore",
    "clockShare", "clock", "spent", "legalMoves", "inCheck", "ownMaterial", "oppMaterial",
    "ownEnPrise", "oppEnPrise", "opponentLoss", "sessionGame", "previousResult", "lossStreak",
]
# A baseline that knows only the rating, the game type and how good the position is.
BASELINE = ["rating", "blitz", "winBefore"]
PARAMS = dict(
    objective="binary:logistic", eval_metric="logloss", tree_method="hist", max_depth=5,
    learning_rate=0.15, min_child_weight=50, subsample=0.8, colsample_bytree=0.8,
    reg_lambda=2.0, seed=SEED, nthread=os.cpu_count(),
)
# Capped so SHAP stays quick in the browser (about 1 ms a move); it costs 0.002 of AUC (README.md).
MAX_TREES = 400


def load() -> pd.DataFrame:
    files = sorted(glob.glob(os.path.join(ROOT, "data/blunders/part-*.csv")))
    dtypes = {f: "float32" for f in FEATURES} | {"blunder": "int8", "player": "string", "game": "string"}
    df = pd.concat((pd.read_csv(f, dtype=dtypes) for f in files), ignore_index=True)
    print(f"{len(df):,} moves, {df.game.nunique():,} sides, {df.player.nunique():,} players, "
          f"blunders {df.blunder.mean():.2%}")
    return df


def split(df: pd.DataFrame):
    g1 = GroupShuffleSplit(n_splits=1, test_size=0.3, random_state=SEED)
    train_idx, rest_idx = next(g1.split(df, groups=df.player))
    rest = df.iloc[rest_idx]
    g2 = GroupShuffleSplit(n_splits=1, test_size=0.5, random_state=SEED)
    valid_idx, test_idx = next(g2.split(rest, groups=rest.player))
    return df.iloc[train_idx], rest.iloc[valid_idx], rest.iloc[test_idx]


def fit(train, valid, cols):
    dtrain = xgb.DMatrix(train[cols], label=train.blunder, feature_names=cols)
    dvalid = xgb.DMatrix(valid[cols], label=valid.blunder, feature_names=cols)
    booster = xgb.train(PARAMS, dtrain, MAX_TREES, evals=[(dvalid, "valid")],
                        early_stopping_rounds=50, verbose_eval=100)
    # Keep only the trees up to the best round.
    return booster[: booster.best_iteration + 1]


def scores(y, p) -> dict:
    return {"auc": roc_auc_score(y, p), "logLoss": log_loss(y, p), "brier": brier_score_loss(y, p)}


def calibration(y, p, bins=10):
    """Predicted against observed blunder rate in deciles of the prediction."""
    order = np.argsort(p)
    out = []
    for chunk in np.array_split(order, bins):
        out.append({"predicted": float(p[chunk].mean()), "observed": float(y[chunk].mean()), "moves": int(len(chunk))})
    return out


def base_margin(booster) -> float:
    conf = json.loads(booster.save_config())
    raw = conf["learner"]["learner_model_param"]["base_score"]
    p = float(str(raw).strip("[]").split(",")[0])
    return math.log(p / (1 - p))


def export_model(booster, path):
    """The trees as flat arrays: feature (-1 for a leaf), threshold, children, missing goes left,
    value (leaves) and cover (for SHAP). XGBoost goes left when x < threshold."""
    index = {f: i for i, f in enumerate(FEATURES)}
    trees = []
    for dump in booster.get_dump(with_stats=True, dump_format="json"):
        root = json.loads(dump)
        nodes = {}

        def walk(n):
            nodes[n["nodeid"]] = n
            for c in n.get("children", []):
                walk(c)

        walk(root)
        ids = sorted(nodes)
        pos = {nid: i for i, nid in enumerate(ids)}
        t = {"f": [], "t": [], "l": [], "r": [], "m": [], "v": [], "c": []}
        for nid in ids:
            n = nodes[nid]
            if "leaf" in n:
                t["f"].append(-1); t["t"].append(0); t["l"].append(-1); t["r"].append(-1); t["m"].append(0)
                t["v"].append(round(n["leaf"], 7))
            else:
                t["f"].append(index[n["split"]]); t["t"].append(float(np.float32(n["split_condition"])))
                t["l"].append(pos[n["yes"]]); t["r"].append(pos[n["no"]]); t["m"].append(1 if n["missing"] == n["yes"] else 0)
                t["v"].append(0)
            t["c"].append(round(n["cover"], 3))
        trees.append(t)
    model = {"features": FEATURES, "baseMargin": base_margin(booster), "trees": trees}
    with open(path, "w") as f:
        json.dump(model, f, separators=(",", ":"))
    return model


def margin_of(model, x):
    """The exported model by hand, to check the export before the browser relies on it."""
    m = model["baseMargin"]
    for t in model["trees"]:
        i = 0
        while t["f"][i] >= 0:
            v = x[t["f"][i]]
            if np.isnan(v):
                i = t["l"][i] if t["m"][i] else t["r"][i]
            else:
                i = t["l"][i] if v < t["t"][i] else t["r"][i]
        m += t["v"][i]
    return m


def band_of(r):
    return (np.clip(r, 400, 2800) // 100 * 100).astype(int)


def main():
    os.makedirs(FIG, exist_ok=True)
    os.makedirs(os.path.join(ROOT, "public/blunders"), exist_ok=True)
    t0 = time.time()
    df = load()
    train, valid, test = split(df)
    print(f"train {len(train):,}, valid {len(valid):,}, test {len(test):,} moves")

    base = fit(train, valid, BASELINE)
    model = fit(train, valid, FEATURES)
    dtest = xgb.DMatrix(test[FEATURES], feature_names=FEATURES)
    y = test.blunder.to_numpy()
    p = model.predict(dtest)
    pb = base.predict(xgb.DMatrix(test[BASELINE], feature_names=BASELINE))
    results = {
        "data": {"moves": int(len(df)), "sides": int(df.game.nunique()), "players": int(df.player.nunique()),
                 "blunderRate": float(df.blunder.mean()), "testMoves": int(len(test)),
                 "testPlayers": int(test.player.nunique())},
        "trees": int(model.num_boosted_rounds()),
        "test": {"model": scores(y, p), "baseline": scores(y, pb), "baseRate": scores(y, np.full_like(p, train.blunder.mean()))},
        "calibration": calibration(y, p),
    }

    # Calibration where the site splits moves, so "expected" can be trusted in each group.
    groups = {
        "rapid": test.blitz == 0, "blitz": test.blitz == 1,
        "opening": test.phase == 0, "middlegame": test.phase == 1, "endgame": test.phase == 2,
        "clock under 10%": test.clockShare < 0.1, "clock 10-30%": (test.clockShare >= 0.1) & (test.clockShare < 0.3),
        "clock 30%+": test.clockShare >= 0.3,
        "rating < 1200": test.rating < 1200, "rating 1200-1600": (test.rating >= 1200) & (test.rating < 1600),
        "rating 1600-2000": (test.rating >= 1600) & (test.rating < 2000), "rating 2000+": test.rating >= 2000,
    }
    results["groups"] = {k: {"moves": int(m.sum()), "observed": float(y[m.to_numpy()].mean()), "predicted": float(p[m.to_numpy()].mean())}
                         for k, m in groups.items()}

    # Per-player check: predicted against actual blunders over each test player's moves.
    per = test.assign(p=p).groupby("player").agg(moves=("blunder", "size"), actual=("blunder", "sum"), expected=("p", "sum"))
    per = per[per.moves >= 300]
    results["players"] = {"withAtLeast300Moves": int(len(per)),
                          "correlationActualExpected": float(np.corrcoef(per.actual, per.expected)[0, 1]),
                          "medianRatio": float((per.actual / per.expected).median())}

    # SHAP from XGBoost itself (TreeSHAP), on a sample of the test players' moves.
    sample = test.sample(min(len(test), 400_000), random_state=SEED)
    contribs = model.predict(xgb.DMatrix(sample[FEATURES], feature_names=FEATURES), pred_contribs=True)
    shap = contribs[:, :-1]
    importance = np.abs(shap).mean(axis=0)
    results["shapImportance"] = dict(sorted(((f, float(v)) for f, v in zip(FEATURES, importance)), key=lambda kv: -kv[1]))

    # The typical player per game type and band (from every player, the test ones' SHAP included).
    ref_rows = df.sample(min(len(df), 1_500_000), random_state=SEED + 1)
    ref_contribs = model.predict(xgb.DMatrix(ref_rows[FEATURES], feature_names=FEATURES), pred_contribs=True)
    ref_p = model.predict(xgb.DMatrix(ref_rows[FEATURES], feature_names=FEATURES))
    reference = {"source": "Lichess open database, games Lichess analysed", "features": FEATURES, "bands": {}}
    for tc, flag in (("rapid", 0), ("blitz", 1)):
        reference["bands"][tc] = {}
        rows = (ref_rows.blitz == flag).to_numpy()
        bands = band_of(ref_rows.rating.to_numpy())
        for b in sorted(set(bands[rows])):
            m = rows & (bands == b)
            if m.sum() < 5000:
                continue
            reference["bands"][tc][int(b)] = {
                "moves": int(m.sum()),
                "blunderRate": round(float(ref_rows.blunder.to_numpy()[m].mean()), 5),
                "predicted": round(float(ref_p[m].mean()), 5),
                "shap": [round(float(v), 5) for v in ref_contribs[m, :-1].mean(axis=0)],
            }
    with open(os.path.join(ROOT, "public/blunders/reference.json"), "w") as f:
        json.dump(reference, f, separators=(",", ":"))

    exported = export_model(model, os.path.join(ROOT, "public/blunders/model.json"))
    check = test.sample(2000, random_state=SEED + 2)
    xs = check[FEATURES].to_numpy(dtype=np.float32)
    want = model.predict(xgb.DMatrix(check[FEATURES], feature_names=FEATURES), output_margin=True)
    got = np.array([margin_of(exported, x) for x in xs])
    results["exportMaxMarginError"] = float(np.abs(got - want).max())
    print("export check, max margin error:", results["exportMaxMarginError"])

    # Rows for the TypeScript tests: inputs, XGBoost's margin and SHAP values.
    fx = check.head(25)
    fxc = model.predict(xgb.DMatrix(fx[FEATURES], feature_names=FEATURES), pred_contribs=True)
    fxm = model.predict(xgb.DMatrix(fx[FEATURES], feature_names=FEATURES), output_margin=True)
    fixture = [{"x": [None if np.isnan(v) else float(v) for v in row], "margin": float(m), "shap": [float(v) for v in c]}
               for row, m, c in zip(fx[FEATURES].to_numpy(dtype=np.float32), fxm, fxc)]
    with open(os.path.join(ROOT, "src/analytics/blunderModel.fixture.json"), "w") as f:
        json.dump(fixture, f)

    figures(results, sample, shap, y, p)
    results["seconds"] = round(time.time() - t0)
    with open(os.path.join(HERE, "results.json"), "w") as f:
        json.dump(results, f, indent=2)
    print(json.dumps({k: results[k] for k in ("data", "trees", "test", "players")}, indent=2))


def figures(results, sample, shap, y, p):
    dark = {"figure.facecolor": "white", "axes.grid": True, "grid.alpha": 0.3}
    plt.rcParams.update(dark)

    cal = results["calibration"]
    fig, ax = plt.subplots(figsize=(5, 5))
    ax.plot([0, 0.4], [0, 0.4], color="#9a9aa3", ls="--", lw=1)
    ax.plot([c["predicted"] for c in cal], [c["observed"] for c in cal], "o-", color="#00b878")
    ax.set_xlabel("Predicted blunder chance"); ax.set_ylabel("Observed blunder rate")
    ax.set_title("Calibration on held-out players (deciles)")
    fig.tight_layout(); fig.savefig(os.path.join(FIG, "calibration.png"), dpi=150); plt.close(fig)

    imp = results["shapImportance"]
    names = list(imp)[::-1]
    fig, ax = plt.subplots(figsize=(6, 6))
    ax.barh(names, [imp[n] for n in names], color="#6b8ac9")
    ax.set_xlabel("Mean |SHAP| (log-odds)"); ax.set_title("What drives blunder risk")
    fig.tight_layout(); fig.savefig(os.path.join(FIG, "importance.png"), dpi=150); plt.close(fig)

    fig, axes = plt.subplots(2, 3, figsize=(12, 7))
    for ax, f in zip(axes.flat, ["clockShare", "winBefore", "legalMoves", "spent", "rating", "oppEnPrise"]):
        i = FEATURES.index(f)
        x = sample[f].to_numpy()
        ok = ~np.isnan(x)
        ax.scatter(x[ok][:20000], shap[ok, i][:20000], s=2, alpha=0.15, color="#338ced")
        ax.set_title(f); ax.set_ylabel("SHAP (log-odds)")
        if f == "spent":
            ax.set_xscale("symlog")
    fig.suptitle("How each feature moves the blunder risk")
    fig.tight_layout(); fig.savefig(os.path.join(FIG, "dependence.png"), dpi=150); plt.close(fig)


if __name__ == "__main__":
    main()
