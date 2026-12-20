# Prepare a CSV for training

Use one header row and one record per line. Choose the target by its exact header: use **Classification** for a label and **Regression** for a number you want to estimate. Keep units and category spelling consistent within a column.

## Keep only inputs available at prediction time

The [trainer](../backend/app/main.py#L224-L251) uses every column except the target as an input. Remove row IDs, copies of the answer, and fields recorded after the outcome. For example, if you want to predict a toy part's drying time before drying starts, keep the starting room temperature and the material. Exclude the job ID and the final moisture reading, which would not be available yet.

This fictional source excerpt only illustrates the columns. Use a larger dataset for training:

```csv
job_id,room_temp_c,material,final_moisture_pct,dry_time_min
job-01,21,clay,12.1,57
job-02,23,plaster,10.5,34
job-03,22,clay,,
job-04,,plaster,9.8,39
```

With the backend's pandas installed, save your original data as `workshop_raw.csv`. Run this to make a separate, training-ready file:

```python
import pandas as pd

raw = pd.read_csv("workshop_raw.csv")
columns = ["room_temp_c", "material", "dry_time_min"]
prepared = raw[columns].dropna(subset=["dry_time_min"]).copy()
prepared["dry_time_min"] = pd.to_numeric(prepared["dry_time_min"])
prepared.to_csv("workshop_training.csv", index=False)
```

Upload `workshop_training.csv`, select **Regression**, and set the target to `dry_time_min`. The app drops missing targets from training too. The example leaves the fourth row's missing temperature blank; it is a feature, not the answer.

## Check the rows before uploading

Review duplicates and repeated measurements before training. The app randomly splits rows, so measurements of the same item can end up on both sides and make scores look better than they will be on new items. For related or time-ordered records, use a grouped or chronological evaluation outside the app before relying on the score.
