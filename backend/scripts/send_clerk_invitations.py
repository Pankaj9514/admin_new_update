import csv
import os
import time
from typing import Tuple, Any

import requests

CLERK_SECRET_KEY = os.getenv("CLERK_SECRET_KEY", "")
REDIRECT_URL = os.getenv("CLERK_REDIRECT_URL", "https://app.growqr.ai/login")
CSV_PATH = os.getenv("CLERK_EMAIL_CSV", "emails.csv")


def send_invitation(email: str) -> Tuple[int, Any]:
    response = requests.post(
        "https://api.clerk.com/v1/invitations",
        headers={
            "Authorization": f"Bearer {CLERK_SECRET_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "email_address": email,
            "redirect_url": REDIRECT_URL,
            "ignore_existing": True,
            "notify": True,
            "public_metadata": {
                "source": "admin_outreach",
                "invited": True,
            },
        },
        timeout=15,
    )
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


def main() -> None:
    if not CLERK_SECRET_KEY:
        raise SystemExit("CLERK_SECRET_KEY is required in environment")

    with open(CSV_PATH, newline="", encoding="utf-8") as file:
        reader = csv.reader(file)
        for row in reader:
            if not row:
                continue
            email = row[0].strip()
            if not email or "@" not in email:
                continue

            status, result = send_invitation(email)
            if status in (200, 201):
                print(f"Sent: {email}")
            else:
                print(f"Failed: {email} - {result}")

            time.sleep(0.05)


if __name__ == "__main__":
    main()
