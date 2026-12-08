"""How much the 400-tree cap costs: the same split, trained without it (slower learning rate)."""
import json
import os

import xgboost as xgb

import train

df = train.load()
tr, va, te = train.split(df)
train.PARAMS["learning_rate"] = 0.05
train.MAX_TREES = 4000
model = train.fit(tr, va, train.FEATURES)
p = model.predict(xgb.DMatrix(te[train.FEATURES], feature_names=train.FEATURES))
out = {"trees": int(model.num_boosted_rounds()), **train.scores(te.blunder.to_numpy(), p)}
print(json.dumps(out))
with open(os.path.join(train.HERE, "uncapped.json"), "w") as f:
    json.dump(out, f, indent=2)
