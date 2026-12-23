"""Create a local .env with independent, random patient and nurse passwords."""
import argparse
import secrets

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=["offline", "local_rag", "ragflow"], default="offline")
    args = parser.parse_args()
    try:
        with (ROOT / ".env").open("x", encoding="utf-8") as local:
            local.write(f"APP_MODE={args.mode}\n")
            local.write(f"DEMO_PATIENT_PASSWORD={secrets.token_urlsafe(18)}\n")
            local.write(f"DEMO_NURSE_PASSWORD={secrets.token_urlsafe(18)}\n")
    except FileExistsError:
        parser.exit(1, "Existing .env preserved. Edit it locally to change settings.\n")
    print("Local .env created with the patient and nurse demo passwords.")
