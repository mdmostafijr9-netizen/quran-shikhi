# Security Specification — Quran Shikhi Academy

## 1. Data Invariants
1. **Default Deny**: Every document path defaults to `read, write: if false`.
2. **Verified Identity**: Authenticated actions require `request.auth != null`, `request.auth.token.email_verified == true`, and a valid email string.
3. **Bootstrapped Super Admin**: `academymarkazulquran@gmail.com` (verified) is always a `super_admin` and cannot be locked out, demoted, or deleted.
4. **Revocable Role Registry (`/admins/{adminId}`)**: `adminId` uses a collision-free encoding of lowercase email matching `^[a-zA-Z0-9_\\-]+$`. Only `super_admin` can create, update, or delete admin/agency records. Users can only `get` their own admin record to discover their role; `list` is restricted to `admin`/`super_admin`.
5. **PII Isolation (`/bookings/{bookingId}`)**:
   - Parents/visitors may **create** bookings publicly (required for website enrollment & trial forms) ONLY when `status == 'pending'`, keys strictly match the allowlist, types/sizes match schema bounds, and `createdAt == request.time && updatedAt == request.time`.
   - Public users and non-team signed-in users CANNOT `get`, `list`, `update`, or `delete` any booking.
   - `agency` role can `get`/`list` bookings (to view campaign conversions) and manage `/campaigns/{campaignId}`, but CANNOT verify payments or delete bookings.
   - `admin` and `super_admin` can `update` only `['status', 'adminNote', 'updatedAt', 'verifiedByEmail']` on bookings and can `delete` bookings.
6. **Campaign Link Integrity (`/campaigns/{campaignId}`)**: Only active team members (`super_admin`, `admin`, `agency`) can read/create/update campaign links. `createdByUid` and `createdAt` are immutable. Only creator or `admin`/`super_admin` can delete.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Self-Role Escalation**: Unprivileged signed-in user writes `/admins/{ownKey}` with `role: 'super_admin'`. -> **PERMISSION_DENIED**.
2. **Unverified Email Spoof**: User with `email: 'academymarkazulquran@gmail.com'` and `email_verified: false` reads `/bookings`. -> **PERMISSION_DENIED**.
3. **Public PII Scrape**: Unauthenticated visitor runs `list` on `/bookings`. -> **PERMISSION_DENIED**.
4. **Non-Team Signed-In Scrape**: Random signed-in Gmail user runs `list` or `get` on `/bookings`. -> **PERMISSION_DENIED**.
5. **Booking Status Shortcutting on Create**: Public visitor creates a booking with `status: 'verified'`. -> **PERMISSION_DENIED**.
6. **Shadow Field Injection**: Public visitor creates a booking with extra field `isPaid: true`. -> **PERMISSION_DENIED**.
7. **Timestamp Forgery**: Visitor submits booking with client timestamp `createdAt: '2020-01-01T00:00:00Z'`. -> **PERMISSION_DENIED**.
8. **ID Poisoning**: Creating `/bookings/` with a 1,500-char ID or invalid characters (`$bad/id`). -> **PERMISSION_DENIED**.
9. **Agency Payment Tampering**: `agency` user updates booking `status: 'verified'` or `paidAmount: '99999'`. -> **PERMISSION_DENIED**.
10. **Agency Booking Deletion**: `agency` user deletes a booking document. -> **PERMISSION_DENIED**.
11. **Value Poisoning on Update**: `admin` updates booking `adminNote` with a 2,000-char string or boolean. -> **PERMISSION_DENIED**.
12. **Immutable Field Mutation**: `admin` updates booking `trxId`, `phone`, or `createdAt`. -> **PERMISSION_DENIED**.
