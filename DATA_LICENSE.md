# Data licence (CC BY 4.0)

The source code in this repository is MIT-licensed (see `LICENSE`). **The data is not.** The dataset and every
file derived from it are licensed under the
[Creative Commons Attribution 4.0 International licence (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

## Source

Tolga Barisik and Ahmet Hamdi Kepekci, "Audio Data", Mendeley Data, Version 1, published 27 August 2024.
DOI: [10.17632/662j59nd4r.1](https://doi.org/10.17632/662j59nd4r.1). Licence: CC BY 4.0.

The dataset page says the data were collected at Meltem Hospital (Istanbul, Turkey), with the hospital's
permission for data sharing. The records contain no names or participant IDs.

## Files covered and changes made

CC BY 4.0 requires attribution and an indication of any changes.

| Path | Status |
|---|---|
| `data/raw/audio_dataset.xlsx` | The original file, redistributed **unchanged** |
| `data/processed/*.csv` | **Modified:** column names translated from Turkish, right and left ears combined, one exact duplicate row removed, derived features added (`src/data/`, `src/features/`) |
| `models/speech_discrimination_model.pkl`, `models/model_metadata.json` | **Derived:** a model trained on the processed data, plus its metadata |
| `reports/` (tables, figures, validation report), notebook outputs in `notebooks/` | **Derived:** analyses of the data |

The original authors do not endorse this project or its results. Anyone reusing these files must keep the
attribution above and note their own changes.

## Notes

- **No warranty.** CC BY 4.0 provides the data as-is. This project is an educational prototype and is not a
  medical device.
- **Pickle files run code when loaded.** Only load `models/*.pkl` from a source you trust.
