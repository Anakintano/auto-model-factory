# First classification experiment

[toy-parts.csv](toy-parts.csv) contains 40 fictional toy parts, split evenly between beams and tiles. The input columns are length and width (cm), mass (g), and finish. The label is `part_family`. This dataset is for trying the workflow, not benchmarking accuracy.

1. Start Auto Model Factory using the [setup instructions](../README.md).
2. In the dashboard, select **Upload dataset** and choose `toy-parts.csv`.
3. Select **New experiment**, give it a name, and select the uploaded dataset. Enter `part_family` as the target column, choose **Classification**, and leave **Test size** at **20%**.
4. Select **Start training**. Follow progress in **Recent experiments**. Once the experiment completes, use `GET /api/experiments` in the [API docs](http://localhost:8000/docs) to see the model scores. Export a model with `GET /api/runs/{run_id}/download`.
