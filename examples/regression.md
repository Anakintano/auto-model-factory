# First regression experiment

[toy-cart-roll.csv](toy-cart-roll.csv) has 40 fictional trials of a toy cart rolling down a ramp. The features are ramp height (cm), cart mass (g), wheel diameter (cm), and surface. The numeric target is `roll_distance_cm`. This is sample data for trying the app, not a physics model or benchmark.

1. Start Auto Model Factory using the [setup instructions](../README.md), then select **Upload dataset** and choose `toy-cart-roll.csv`.
2. Select **New experiment**, name it, choose the uploaded dataset, and enter `roll_distance_cm` as the target column. Choose **Regression** and leave **Test size** at **20%**.
3. Select **Start training** and follow the status in **Recent experiments**. When it completes, open `GET /api/experiments` in the [API docs](http://localhost:8000/docs) to compare model R² scores.
