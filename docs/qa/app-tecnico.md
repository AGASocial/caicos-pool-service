# Exploratory checklist — Technician app (iOS Simulator)

**Tenant:** QA Sim Pools (`qa-sim-*` only). Never production, never Caicos / customer data.  
**Build:** Development or Release Simulator `.app` (`social.aga.cadenza`).  
**Automated layer:** `npm run qa:ios` (Maestro). This checklist is the **manual / exploratory** layer on top.

For each screen: expected happy path, then edge cases. Capture a screenshot on any unexpected result. Report bugs with the format in `docs/qa/exploratory-prompt.md`.

---

## 1. Login

| Check | Expected |
|-------|----------|
| Cold launch | Login form: email, password, SIGN IN |
| Valid `qa-sim-tech1@…` | Lands on Jobs / today's schedule |
| Wrong password | Inline error; stays on login |
| Empty fields | Validation / no crash |

**Edges:** double-tap SIGN IN; rotate; keyboard covering password; “Save Password?” / Face ID sheets dismissible; long email string.

## 2. Forgot password

| Check | Expected |
|-------|----------|
| Link from login | Forgot-password screen |
| Submit known sim email | Success confirmation (no secret in UI beyond the email typed) |
| Back to sign in | Login form again |

**Edges:** invalid email format; double submit; airplane mode then submit.

## 3. Today's route (Jobs)

| Check | Expected |
|-------|----------|
| Header | Today's schedule + Daily Progress |
| Cards | Upcoming jobs with Start Service (after seed) |
| Pull to refresh | Reloads without duplicate crash |

**Edges:** empty day (no seed) → empty copy; loading indicator; rotate; scroll long list.

## 4. Calendar / Properties tabs

| Check | Expected |
|-------|----------|
| Calendar | Week strip; can change day |
| Properties | List of route properties |

**Edges:** switch tabs rapidly; empty properties list copy.

## 5. Job detail — On My Way / Start / Can't service

| Check | Expected |
|-------|----------|
| Open pending job | Customer / address / status |
| On My Way | Status becomes en_route; Start Service still available |
| Start Service | Form sections: photos, notes, chemicals, checklist |
| Can't service | Separate flow / reason (if reachable) |

**Edges:** permission sheets (location); cancel halfway back to list; double-tap On My Way; DIRECTIONS (known non-interactive — note if still dead).

## 6. Photos

| Check | Expected |
|-------|----------|
| From gallery | Picker → thumb(s) appear (`job-photos-count`) |
| Take photo | Best effort on Simulator; may fail — document |
| Remove thumb | Photo removed |
| Complete without photo | Blocked / error (product requires ≥1 photo) |

**Edges:** deny photos permission; airplane mode after attach; many photos; open full-screen then close.

## 7. Notes / chemicals / checklists / voice

| Check | Expected |
|-------|----------|
| Office notes | Accepts text; keyboard dismisses |
| Chem toggle + values | Fields editable |
| Checklist / extras | Toggles work |
| Voice note | Best effort on Simulator mic |

**Edges:** very long note; decimal chem values; leave chem empty; discard voice.

## 8. Complete visit & close the day

| Check | Expected |
|-------|----------|
| Complete & Save | Returns to Jobs; progress increments |
| All visits done | “N of N jobs completed”; no Start Service left |
| Close day | No dedicated button today — progress card is the gate |

**Edges:** complete with validation error (screenshot banner); kill app mid-save; reopen.

## 9. Settings / language / logout

| Check | Expected |
|-------|----------|
| Me tab | Profile, menu rows |
| Language | English / Español switches UI strings |
| Logout | Returns to login |

**Edges:** switch language mid-job form; logout with unsaved form; rotate on settings.

## 10. Offline / permissions / system

| Check | Expected |
|-------|----------|
| Airplane mode on Jobs | Loading/error or stale data — no crash |
| Deny location | App copy for location; can still use gallery path |
| Deny camera | Take Photo shows permission messaging |
| Deny photos | Gallery blocked with messaging |

**Edges:** toggle airplane mid-upload; revoke permission in Settings app then return.

## 11. Regression smoke after Maestro

After `npm run qa:ios`, spot-check: login → one visit gallery photo → settings language → logout. Confirm JUnit + screenshots under `QA_SIM_OUTPUT_ROOT`.
