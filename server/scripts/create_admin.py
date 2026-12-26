from __future__ import annotations

import getpass

from src.auth import hash_password
from src.db import close_pool, get_conn, init_db


def create_admin(username: str, password: str) -> int:
    if not username.strip() or not password:
        raise ValueError("Username and password are required.")

    password_hash = hash_password(password)
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO admins (username, password_hash) 
            VALUES (%s, %s) 
            ON CONFLICT (username) DO NOTHING;
            """,
            (username.strip(), password_hash),
        )
        conn.commit()

    if cur.rowcount > 0:
        print(f"Admin '{username.strip()}' created")
    else:
        print(f"Admin '{username.strip()}' already exists (skipped).")

if __name__ == "__main__":
    try:
        init_db()
        username = input("Admin username: ").strip()
        password = getpass.getpass("Admin password: ")
        confirm = getpass.getpass("Confirm password: ")
    
        if password != confirm:
            print("Error: Passwords do not match.")
            raise SystemExit(1)
    
        create_admin(username, password)
    finally:
        close_pool()
