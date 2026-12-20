# Use a saved model

## What the download contains

Each trained model is exported as a `.joblib` file containing the fitted scikit-learn pipeline: the preprocessing learned from the training data and the estimator. Pass raw feature values to the pipeline. It applies numerical imputation and scaling, and categorical imputation and one-hot encoding, as applicable. The artifact is not the original CSV or the experiment report.

## Keep the training environment

Use the same Python and dependency versions for prediction as for training. The [backend requirements](../backend/requirements.txt) pin direct dependencies, but not all resolved dependencies. Record `python --version` and keep a package snapshot with the model. Run `python -m pip freeze > training-requirements.txt` in the environment that trained it, or `docker compose exec -T api python -m pip freeze > training-requirements.txt` from the checkout if you trained with Compose.

## Predict on a new row

**Load only artifacts you created or received from a source you explicitly trust.** Loading an untrusted joblib file can execute code. See [joblib's loading guidance](https://joblib.readthedocs.io/en/latest/generated/joblib.load.html).

For example, suppose you trained a Random Forest regressor with `width_cm` and `height_cm` as inputs and `mass_g` as the target. Put your own exported `random-forest.joblib` in the current directory and run:

```python
import joblib
import pandas as pd

pipeline = joblib.load("random-forest.joblib")
rows = pd.DataFrame([{"width_cm": 8.5, "height_cm": 12.0}])
print(pipeline.predict(rows)[0])
```

Use the exact feature names and compatible value types from your training CSV; do not include the target column. The example prints one estimated mass in grams. Auto Model Factory exports these Python artifacts but does not provide a model import or prediction API. Cross-version loading is not supported by [scikit-learn](https://scikit-learn.org/stable/model_persistence.html#security-maintainability-limitations).
