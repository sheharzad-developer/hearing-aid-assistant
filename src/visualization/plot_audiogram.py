
import pandas as pd
import matplotlib.pyplot as plt
from pathlib import Path


# Dataset location
DATA_PATH = Path("data/processed/hearing_dataset_both_ears.csv")

# Output image
OUTPUT_PATH = Path("reports/figures/audiogram_example.png")


# Audiogram frequencies
AC_FREQUENCIES = [250, 500, 1000, 2000, 4000, 8000]
BC_FREQUENCIES = [500, 1000, 2000, 4000]


def plot_audiogram(source_excel_row=None):
    # 1. Load dataset
    df = pd.read_csv(DATA_PATH)

    # 2. Select an adult participant if no row is specified
    if source_excel_row is None:
        adults = df[df["Age"] >= 18]

        if adults.empty:
            raise ValueError("No adult records found.")

        record = adults.iloc[0]
    else:
        selected = df[df["Source_Excel_Row"] == source_excel_row]

        if len(selected) != 1:
            raise ValueError(
                f"Expected one record for Excel row {source_excel_row}, "
                f"found {len(selected)}."
            )

        record = selected.iloc[0]

    age = record["Age"]
    row_number = record["Source_Excel_Row"]

    # 3. Extract air conduction measurements
    right_ac = [
        record[f"AC_{frequency}_Right"]
        for frequency in AC_FREQUENCIES
    ]

    left_ac = [
        record[f"AC_{frequency}_Left"]
        for frequency in AC_FREQUENCIES
    ]

    # 4. Extract bone conduction measurements
    right_bc = [
        record[f"BC_{frequency}_Right"]
        for frequency in BC_FREQUENCIES
    ]

    left_bc = [
        record[f"BC_{frequency}_Left"]
        for frequency in BC_FREQUENCIES
    ]

    # 5. Create chart
    fig, ax = plt.subplots(figsize=(10, 7))

    # Right ear air conduction
    ax.plot(
        AC_FREQUENCIES,
        right_ac,
        color="red",
        marker="o",
        markerfacecolor="none",
        markersize=9,
        linewidth=1.5,
        label="Right ear AC"
    )

    # Left ear air conduction
    ax.plot(
        AC_FREQUENCIES,
        left_ac,
        color="blue",
        marker="x",
        markersize=9,
        linewidth=1.5,
        label="Left ear AC"
    )

    # Right ear bone conduction
    ax.plot(
        BC_FREQUENCIES,
        right_bc,
        linestyle="none",
        color="red",
        marker="<",
        markersize=9,
        label="Right ear BC"
    )

    # Left ear bone conduction
    ax.plot(
        BC_FREQUENCIES,
        left_bc,
        linestyle="none",
        color="blue",
        marker=">",
        markersize=9,
        label="Left ear BC"
    )

    # 6. Configure audiogram axes
    ax.set_xscale("log", base=2)
    ax.set_xticks(AC_FREQUENCIES)
    ax.set_xticklabels(["250", "500", "1000", "2000", "4000", "8000"])

    # Higher dB HL values appear lower on the chart
    ax.set_ylim(120, -10)
    ax.set_yticks(range(-10, 121, 10))

    ax.set_xlim(200, 10000)

    # 7. Labels and formatting
    ax.set_title(
        f"Pure Tone Audiogram — Age {age}, Excel Row {row_number}"
    )
    ax.set_xlabel("Frequency (Hz)")
    ax.set_ylabel("Hearing Level (dB HL)")

    ax.grid(True, which="major", linestyle="--", alpha=0.5)
    ax.legend(loc="upper right")

    fig.tight_layout()

    # 8. Save chart
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUTPUT_PATH, dpi=150)

    print(f"Selected Excel row: {row_number}")
    print(f"Age: {age}")
    print(f"Audiogram saved to: {OUTPUT_PATH}")

    plt.show()


if __name__ == "__main__":
    plot_audiogram()
