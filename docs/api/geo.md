# ProLink Geo & Map API Contract (`api/ProLink.Api`)

This document defines the HTTP contract for location-aware endpoints served by `ProLink.Api`. Existing non-location callers remain backward-compatible.

---

## 1. Authentication, Privacy & Rate Limiting

- **JWT Authentication**: Required on every endpoint below. Caller identity is read strictly from the validated JWT `sub` claim.
- **Policies**:
  - `Customer`: authenticated user with `profiles.is_suspended = false` (returns `401 unauthorized` or `403 account_suspended`).
  - `ApprovedProfessional`: authenticated user with `profiles.is_suspended = false` and `professional_profiles.status = 'approved'` (returns `401 unauthorized` or `403 not_approved`).
  - `Admin`: authenticated user with `profiles.role = 'admin'` and `profiles.is_suspended = false` (returns `401 unauthorized` or `403 forbidden`).
- **Rate Limiting**: All `/jobs/*`, `/pro/*`, and `/admin/*` endpoints pass through `SlidingWindowLimiter` keyed by user ID (returns `429 rate_limit_exceeded` with `Retry-After` header).
- **Privacy & Logging**: Coordinates and address notes are never logged on the server and are never sent to external geocoding or analytics services.

### Location Validation Rules

When a `location` object is supplied:
- `lat` must be a finite number between `-90` and `90`.
- `lng` must be a finite number between `-180` and `180`.
- `(lat, lng)` must fall inside the bounds stored in `public.service_area` (cached in `LruCache` for 10 minutes). Points outside return `400 outside_service_area`.
- `addressNote` (customer job endpoints only) is optional: ASCII/Unicode control characters are stripped, leading and trailing whitespace is trimmed, empty strings become `null`, and the resulting length must be at most `200` characters (`400 invalid_location` otherwise).
- `travelMinutes` (professional location endpoints) must be an integer between `5` and `90` inclusive (`400 validation_error` otherwise).

### Geo Error Codes

| HTTP Status | Code | Meaning |
| :---: | :--- | :--- |
| `400` | `invalid_location` | Missing or non-finite coordinates, out-of-range lat/lng, or address note longer than 200 characters |
| `400` | `outside_service_area` | Coordinates fall outside the configured `service_area` bounding box |
| `400` | `invalid_query` | Invalid query parameter (for example more than 50 job IDs or malformed UUID) |
| `400` | `validation_error` | Standard field validation error (for example `travelMinutes` outside 5 to 90) |
| `401` | `unauthorized` | Missing, malformed, or expired Bearer token |
| `403` | `not_approved` | Caller is not an approved, non-suspended professional |
| `403` | `account_suspended` | Caller account is suspended |
| `404` | `job_not_found` | Job does not exist or belongs to a different customer |
| `409` | `invalid_transition` | Job is not in `Draft` status during `PATCH /jobs/{id}` |
| `429` | `rate_limit_exceeded` | Sliding-window rate limit exceeded |

---

## 2. Customer Job Location Extensions

### `POST /jobs`
Extends job creation with an optional `location` object. When `location` is omitted or `null`, existing behavior applies (`areaId` is required and used as-is). When `location` is present, the server validates the coordinates against `service_area`, snaps them to the nearest area using `public.snap_to_area`, overrides `areaId` with the snapped area, computes `approxLat`/`approxLng` via `public.round_to_grid`, and stores the exact pin in `public.job_locations` inside the same database transaction.

- **Caller**: `Customer` policy.
- **Request Body**:
  ```json
  {
    "title": "Split AC indoor unit water leakage",
    "description": "Water is dripping from the indoor unit after 20 minutes of running.",
    "categoryId": 5,
    "areaId": 1,
    "budgetMin": 1500,
    "budgetMax": 3500,
    "urgency": "normal",
    "publish": true,
    "location": {
      "lat": 31.52041,
      "lng": 74.35872,
      "addressNote": "Gate 2, blue awning beside corner pharmacy"
    }
  }
  ```
- **Response `201 Created`**:
  ```json
  {
    "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "customerId": "11111111-1111-1111-1111-111111111111",
    "title": "Split AC indoor unit water leakage",
    "description": "Water is dripping from the indoor unit after 20 minutes of running.",
    "categoryId": 5,
    "areaId": 1,
    "areaName": "Area 01",
    "approxLat": 31.525,
    "approxLng": 74.355,
    "budgetMin": 1500,
    "budgetMax": 3500,
    "urgency": "normal",
    "status": "Open",
    "assignedProfessionalId": null,
    "workStartedAt": null,
    "professionalMarkedDoneAt": null,
    "expiresAt": "2026-11-25T12:00:00Z",
    "createdAt": "2026-11-18T12:00:00Z",
    "updatedAt": "2026-11-18T12:00:00Z",
    "matchedProfessionals": 3
  }
  ```
- **Error Codes**: `400` (`validation_error`, `invalid_location`, `outside_service_area`), `401`, `403` (`account_suspended`), `429`.

---

### `PATCH /jobs/{id}`
Extends draft editing with an optional `location` property:
- `location` omitted: keeps existing `job_locations`, `approx_lat`, and `approx_lng` unchanged.
- `location: null`: deletes any `job_locations` row and clears `approx_lat` and `approx_lng` to `null` while using `areaId`.
- `location: { lat, lng, addressNote }`: validates, snaps to nearest area, updates `area_id`, `approx_lat`, `approx_lng`, and upserts `job_locations` in the same transaction.

- **Caller**: `Customer` policy (job owner only, `status = 'Draft'`).
- **Request Body** (example clearing location):
  ```json
  {
    "title": "Split AC indoor unit drain repair",
    "description": "Updated description with full drain line check and cleaning.",
    "categoryId": 5,
    "areaId": 2,
    "budgetMin": 2000,
    "budgetMax": 4000,
    "urgency": "urgent",
    "location": null
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "customerId": "11111111-1111-1111-1111-111111111111",
    "title": "Split AC indoor unit drain repair",
    "description": "Updated description with full drain line check and cleaning.",
    "categoryId": 5,
    "areaId": 2,
    "areaName": "Area 02",
    "approxLat": null,
    "approxLng": null,
    "budgetMin": 2000,
    "budgetMax": 4000,
    "urgency": "urgent",
    "status": "Draft",
    "assignedProfessionalId": null,
    "workStartedAt": null,
    "professionalMarkedDoneAt": null,
    "expiresAt": null,
    "createdAt": "2026-11-18T12:00:00Z",
    "updatedAt": "2026-11-18T12:15:00Z",
    "matchedProfessionals": null
  }
  ```
- **Error Codes**: `400` (`invalid_id`, `validation_error`, `invalid_location`, `outside_service_area`), `401`, `403`, `404` (`job_not_found`), `409` (`invalid_transition`), `429`.

---

### `GET /jobs/{id}/offers/travel-hints`
Returns estimated travel minutes from each offering professional's saved base area to the job's area via Dijkstra on the cached area graph. Returns only offer IDs mapped to integer minutes; never exposes professional areas or coordinates.

- **Caller**: `Customer` policy (job owner only; returns `404 job_not_found` otherwise).
- **Route Parameters**:
  - `id` (`uuid`): Customer's job ID.
- **Response `200 OK`**:
  ```json
  {
    "7c9e6679-7425-40de-944b-e07fc1f90ae7": 15,
    "9f1e6679-7425-40de-944b-e07fc1f90ae8": 29
  }
  ```
- **Error Codes**: `400` (`invalid_id`), `401`, `403`, `404` (`job_not_found`), `429`.

---

## 3. Professional Location Endpoints

### `POST /pro/location/preview`
Snaps `(lat, lng)` to the nearest home area via `public.snap_to_area`, runs Dijkstra shortest paths on the area graph from that home area, and returns all areas reachable within `travelMinutes`, limited to the 12 nearest areas using `MinHeap.TopK` and ordered by minutes ascending, then area ID ascending. Performs no database writes.

- **Caller**: `ApprovedProfessional` policy.
- **Request Body**:
  ```json
  {
    "lat": 31.5204,
    "lng": 74.3587,
    "travelMinutes": 30
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "homeArea": {
      "id": 1,
      "name": "Area 01"
    },
    "covered": [
      { "areaId": 1, "name": "Area 01", "minutes": 0 },
      { "areaId": 6, "name": "Area 06", "minutes": 10 },
      { "areaId": 3, "name": "Area 03", "minutes": 12 },
      { "areaId": 2, "name": "Area 02", "minutes": 15 }
    ],
    "truncated": false
  }
  ```
- **Error Codes**: `400` (`validation_error`, `invalid_location`, `outside_service_area`), `401`, `403` (`not_approved`), `429`.

---

### `PUT /pro/location`
Performs the same snapping and Dijkstra coverage computation as `POST /pro/location/preview`, then in a single PostgreSQL transaction upserts `public.professional_locations` for the caller and replaces `public.professional_areas` with the covered area IDs (always including the home area). When areas are also edited manually on the profile page, the last saved method wins.

- **Caller**: `ApprovedProfessional` policy.
- **Request Body**:
  ```json
  {
    "lat": 31.5204,
    "lng": 74.3587,
    "travelMinutes": 30
  }
  ```
- **Response `200 OK`**:
  Same shape as `POST /pro/location/preview`.
- **Error Codes**: `400` (`validation_error`, `invalid_location`, `outside_service_area`), `401`, `403` (`not_approved`), `429`.

---

### `GET /pro/opportunities/travel-hints`
Computes estimated travel minutes from the calling professional's saved base area to each requested open or assigned job using cached per-base-area Dijkstra distances. Returns an empty JSON object `{}` if the professional has not saved a base location or if `jobIds` is empty. Jobs the caller is not permitted to see (such as another customer's draft or another professional's assigned job) are omitted.

- **Caller**: `ApprovedProfessional` policy.
- **Query Parameters**:
  - `jobIds` (optional comma-separated UUID list, at most `50` IDs).
- **Response `200 OK`**:
  ```json
  {
    "3fa85f64-5717-4562-b3fc-2c963f66afa6": 12,
    "8ab12345-1111-4444-8888-1234567890ab": 26
  }
  ```
- **Error Codes**: `400` (`invalid_query`), `401`, `403` (`not_approved`), `429`.

---

## 4. Admin Engine Reload Extension

### `POST /admin/engine/reload`
In addition to clearing existing admin caches and indices, clears the 10-minute geo `LruCache` (service area bounds, area list, area travel-time graph, and cached per-base-area Dijkstra distance tables).

- **Caller**: `Admin` policy.
- **Response `200 OK`**: Unchanged (`{ "version": 2, "reloadedAt": "..." }`).
