# 0001. Role-Locked Username and Password Authentication

Status: accepted

We store user accounts (`username`, salted `scrypt` password hash, generated `user_id`, and an immutable `role` of `seller` or `buyer`) in SQLite and issue HMAC-SHA256 signed bearer tokens on login. Locking each account to its registration role at both the token layer and FastAPI route dependencies guarantees strict separation between Seller listing management and Buyer purchasing/negotiation without introducing an external identity provider.

## Considered Options
- Username + generated ID without passwords (rejected: anyone guessing an ID could impersonate a Seller and alter Floor Guard prices).
- External OAuth / Firebase Auth (rejected: requires internet/console setup and adds friction for low-literacy artisan onboarding).
